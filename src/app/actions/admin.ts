"use server";

import { cookies, headers } from "next/headers";
import {
  DatabaseError,
  createJob,
  updateJobStatus,
  updateApplicationStatus,
  updateFacilityInquiryStatus,
  getAllJobsAdmin,
  getApplications,
  getFacilityInquiries,
  getStaffUsers,
  getStaffUserById,
  getStaffUserByEmail,
  createStaffUser,
  updateStaffUser,
  deleteStaffUser
} from "@/lib/db";
import {
  Job,
  ApplicationStatus,
  FacilityInquiryStatus,
  StaffUser,
  StaffPermissions,
  AdminRole,
  AdminSession
} from "@/types";
import {
  createSessionToken,
  verifySessionToken,
  hashPassword,
  isHashedPassword,
  verifyPassword,
  passcodeMatches,
  toPublicStaff,
  SESSION_MAX_AGE,
} from "@/lib/auth";
import { FULL_PERMISSIONS, normalizePermissions } from "@/lib/permissions";
import { allowLoginAttempt, clearLoginAttempts } from "@/lib/login-limit";

const ADMIN_COOKIE_NAME = "ihs_admin_session";

/** Turns a failed save into an error the portal can show, instead of an unhandled crash. */
async function safely<T extends { success: boolean; error?: string }>(run: () => Promise<T>): Promise<T | { success: false; error: string }> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DatabaseError) return { success: false, error: e.message };
    console.error("[admin] action failed:", e);
    return { success: false, error: "Something went wrong and nothing was changed. Please try again." };
  }
}

async function setSessionCookie(session: AdminSession): Promise<boolean> {
  const token = createSessionToken(session);
  if (!token) return false;
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE,
    path: "/",
  });
  return true;
}
const isProduction = process.env.NODE_ENV === "production";
function cleanEnvValue(val?: string): string | undefined {
  if (!val) return undefined;
  let trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed || undefined;
}

function getExpectedAdminPassword(): string | undefined {
  const isProd = process.env.NODE_ENV === "production";
  const pass =
    cleanEnvValue(process.env.ADMIN_PASSWORD) ||
    cleanEnvValue(process.env.ADMIN_PASS) ||
    cleanEnvValue(process.env.SUPER_ADMIN_PASSWORD) ||
    cleanEnvValue(process.env.ADMIN_SECRET);

  if (pass) return pass;

  if (!isProd) {
    return "ideal2025!";
  }

  return undefined;
}

/** Optional Super Admin login email (ADMIN_EMAIL). Lower-cased for comparison. */
function getSuperAdminEmail(): string | undefined {
  return cleanEnvValue(process.env.ADMIN_EMAIL)?.toLowerCase();
}

const SUPER_ADMIN_PERMISSIONS: StaffPermissions = FULL_PERMISSIONS;

export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const cookie = cookieStore.get(ADMIN_COOKIE_NAME);

  // Only cryptographically signed, unexpired sessions are accepted.
  const session = verifySessionToken(cookie?.value);
  if (!session) return null;

  if (session.role === "super_admin") {
    return { ...session, permissions: SUPER_ADMIN_PERMISSIONS };
  }

  // Staff sessions are re-checked against the live record on every request.
  if (!session.staffId) return null;
  const liveStaff = await getStaffUserById(session.staffId);
  if (!liveStaff || !liveStaff.isActive) return null;
  return { ...session, role: liveStaff.role, permissions: normalizePermissions(liveStaff.permissions) };
}

export async function checkAdminAuth(): Promise<boolean> {
  const session = await getAdminSession();
  return Boolean(session);
}

const LOGIN_FAILED = { success: false as const, error: "Incorrect email or password." };

/** The visitor's network address, as set by the hosting platform rather than by the visitor. */
async function clientNetwork() {
  const h = await headers();
  return h.get("x-vercel-forwarded-for") || h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

// Checked when there is no account, so a wrong email costs the same time as a wrong password.
const DECOY_HASH = hashPassword("no-such-account");

/**
 * Every refusal gives the same message and takes about the same time, so the form never
 * reveals which emails have accounts.
 */
export async function adminLogin(
  password: string,
  email?: string
): Promise<{ success: boolean; error?: string; session?: AdminSession }> {
  const startedAt = Date.now();
  const result = await safely(() => attemptLogin(String(password ?? ""), String(email ?? "")));
  if (!result.success) {
    await new Promise((r) => setTimeout(r, Math.max(0, 900 - (Date.now() - startedAt))));
  }
  return result;
}

async function attemptLogin(
  password: string,
  email: string
): Promise<{ success: boolean; error?: string; session?: AdminSession }> {
  const cleanEmail = email.trim().toLowerCase().slice(0, 200);
  const cleanPass = password.trim().slice(0, 200);
  const superAdminEmail = getSuperAdminEmail();

  if (!cleanPass) {
    return { success: false, error: "Password or passcode is required." };
  }
  if (superAdminEmail && !cleanEmail) {
    return { success: false, error: "Please enter your email address." };
  }

  const network = await clientNetwork();
  if (!(await allowLoginAttempt(cleanEmail, network))) {
    return { success: false, error: "Too many sign-in attempts. Please wait 15 minutes and try again." };
  }

  // Default testing passwords never work in production
  if (isProduction && (cleanPass === "ideal2025!" || cleanPass === "staff2025!")) return LOGIN_FAILED;

  // 1. Super Admin
  // With ADMIN_EMAIL configured, only that exact email + ADMIN_PASSWORD grants
  // Super Admin. Without it, the legacy passcode-only login (blank email) works.
  const isSuperAdminAttempt = superAdminEmail
    ? cleanEmail === superAdminEmail
    : !cleanEmail || cleanEmail === "admin" || cleanEmail.includes("admin@");

  if (isSuperAdminAttempt) {
    const expectedPassword = getExpectedAdminPassword();
    if (!expectedPassword) console.error("[login] ADMIN_PASSWORD is not set on this server.");
    if (expectedPassword && passcodeMatches(cleanPass, expectedPassword)) {
      const superSession: AdminSession = {
        role: "super_admin",
        name: "Super Administrator",
        email: superAdminEmail || "admin@idealhealthcarestaff.com",
        permissions: SUPER_ADMIN_PERMISSIONS,
      };
      if (!(await setSessionCookie(superSession))) {
        return { success: false, error: "Session signing is not configured. Set ADMIN_SECRET_TOKEN on the server." };
      }
      await clearLoginAttempts(cleanEmail, network);
      return { success: true, session: superSession };
    }
    if (superAdminEmail || !cleanEmail) {
      verifyPassword(cleanPass, DECOY_HASH);
      return LOGIN_FAILED;
    }
  }

  // 2. Staff
  const staffUser = await getStaffUserByEmail(cleanEmail);
  // An account with no stored password can never be logged into.
  if (!staffUser?.password) {
    verifyPassword(cleanPass, DECOY_HASH);
    return LOGIN_FAILED;
  }
  if (!verifyPassword(cleanPass, staffUser.password)) return LOGIN_FAILED;

  // Only someone who knows the password learns that the account is switched off.
  if (!staffUser.isActive) {
    return { success: false, error: "This staff account has been deactivated by Super Admin." };
  }

  // Transparently upgrade legacy plain-text passwords to a hash.
  if (!isHashedPassword(staffUser.password)) {
    await updateStaffUser(staffUser.id, { password: hashPassword(cleanPass) });
  }

  const staffSession: AdminSession = {
    role: staffUser.role,
    name: staffUser.name,
    email: staffUser.email,
    staffId: staffUser.id,
    permissions: normalizePermissions(staffUser.permissions),
  };
  if (!(await setSessionCookie(staffSession))) {
    return { success: false, error: "Session signing is not configured. Set ADMIN_SECRET_TOKEN on the server." };
  }
  await clearLoginAttempts(cleanEmail, network);
  return { success: true, session: staffSession };
}

export async function adminLogout(): Promise<{ success: boolean }> {
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_COOKIE_NAME);
  return { success: true };
}

export async function adminCreateJob(formData: FormData): Promise<{ success: boolean; error?: string; job?: Job; isPersisted?: boolean }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session) {
      return { success: false, error: "Unauthorized session. Please log in." };
    }

    if (session.role !== "super_admin" && !session.permissions?.jobs?.create) {
      return { success: false, error: "Permission denied: Staff Admin cannot create jobs." };
    }

    try {
      const title = (formData.get("title") as string)?.trim();
      const department = (formData.get("department") as any) || "Nursing";
      const specialty = (formData.get("specialty") as string)?.trim();
      const locationCity = (formData.get("locationCity") as string)?.trim();
      const locationState = (formData.get("locationState") as string)?.trim().toUpperCase();
      const employmentType = (formData.get("employmentType") as any) || "Travel Contract";
      const shift = (formData.get("shift") as string)?.trim() || "12-Hour Days (3x12)";
      const durationWeeks = parseInt(formData.get("durationWeeks") as string) || 13;
      const payRange = (formData.get("payRange") as string)?.trim() || undefined;
      const description = (formData.get("description") as string)?.trim();
      const status = (formData.get("status") as any) || "published";
      const isUrgent = formData.get("isUrgent") === "true";

      const responsibilitiesRaw = (formData.get("responsibilities") as string) || "";
      const qualificationsRaw = (formData.get("qualifications") as string) || "";
      const benefitsRaw = (formData.get("benefits") as string) || "";

      if (!title || !specialty || !locationCity || !locationState || !description) {
        return { success: false, error: "Required fields missing." };
      }

      const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${locationCity.toLowerCase()}-${locationState.toLowerCase()}-${Date.now().toString().slice(-4)}`;

      const job = await createJob({
        slug,
        title,
        department,
        specialty,
        locationCity,
        locationState,
        employmentType,
        shift,
        durationWeeks,
        payRange,
        description,
        responsibilities: responsibilitiesRaw.split("\n").map(s => s.trim()).filter(Boolean),
        qualifications: qualificationsRaw.split("\n").map(s => s.trim()).filter(Boolean),
        benefits: benefitsRaw.split("\n").map(s => s.trim()).filter(Boolean),
        status,
        isUrgent,
      });

      return { success: true, job, isPersisted: Boolean(job.isPersisted) };
    } catch (err: any) {
      if (err instanceof DatabaseError) throw err;
      return { success: false, error: err?.message || "Failed to create job." };
    }
  });
}

export async function adminSetJobStatus(id: string, status: Job["status"]): Promise<{ success: boolean; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session) return { success: false, error: "Unauthorized session." };

    if (session.role !== "super_admin" && !session.permissions?.jobs?.edit) {
      return { success: false, error: "Permission denied: Staff Admin cannot edit jobs." };
    }

    const updated = await updateJobStatus(id, status);
    if (!updated) return { success: false, error: "Job not found." };
    return { success: true };
  });
}

export async function adminSetApplicationStatus(
  id: string,
  status: ApplicationStatus,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session) return { success: false, error: "Unauthorized session." };

    if (session.role !== "super_admin" && !session.permissions?.applications?.edit) {
      return { success: false, error: "Permission denied: Staff Admin cannot update applications." };
    }

    const updated = await updateApplicationStatus(id, status, notes);
    if (!updated) return { success: false, error: "Application not found." };
    return { success: true };
  });
}

export async function adminSetInquiryStatus(
  id: string,
  status: FacilityInquiryStatus,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session) return { success: false, error: "Unauthorized session." };

    if (session.role !== "super_admin" && !session.permissions?.facilities?.edit) {
      return { success: false, error: "Permission denied: Staff Admin cannot update facility orders." };
    }

    const updated = await updateFacilityInquiryStatus(id, status, notes);
    if (!updated) return { success: false, error: "Facility inquiry not found." };
    return { success: true };
  });
}

export async function adminImportCsvJobs(
  rows: Array<{
    title: string;
    department?: string;
    specialty: string;
    city: string;
    state: string;
    employment_type?: string;
    shift?: string;
    pay_range?: string;
    description: string;
  }>
): Promise<{ imported: number; failed: number; errors: string[] }> {
  const session = await getAdminSession();
  if (!session || session.role !== "super_admin") {
    return { imported: 0, failed: rows.length, errors: ["Unauthorized: CSV Import requires Super Admin access."] };
  }

  let imported = 0;
  let failed = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.title || !row.specialty || !row.city || !row.state || !row.description) {
      failed++;
      errors.push(`Row ${i + 1}: Missing required field (Title, Specialty, City, State, or Description).`);
      continue;
    }

    try {
      const slug = `${row.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${row.city.toLowerCase()}-${row.state.toLowerCase()}-${Date.now().toString().slice(-4)}-${i}`;
      await createJob({
        slug,
        title: row.title.trim(),
        department: (row.department as any) || "Nursing",
        specialty: row.specialty.trim(),
        locationCity: row.city.trim(),
        locationState: row.state.trim().toUpperCase(),
        employmentType: (row.employment_type as any) || "Travel Contract",
        shift: row.shift?.trim() || "12-Hour Day/Night Variable",
        durationWeeks: 13,
        payRange: row.pay_range?.trim(),
        description: row.description.trim(),
        responsibilities: [
          "Execute acute clinical care per hospital protocols.",
          "Coordinate patient care plans with multidisciplinary clinicians.",
          "Maintain accurate electronic medical records.",
        ],
        qualifications: [
          `Active state license in ${row.state.toUpperCase()} or Multi-State Compact.`,
          "AHA BLS / ACLS certifications as applicable.",
          "Minimum 1-2 years specialty experience.",
        ],
        benefits: [
          "Competitive weekly pay package with tax-free travel stipends.",
          "Day-one comprehensive health, dental, and vision insurance.",
        ],
        status: "published",
        isUrgent: false,
      });
      imported++;
    } catch (e: any) {
      failed++;
      errors.push(`Row ${i + 1} (${row.title}): ${e?.message || "Import error"}`);
    }
  }

  return { imported, failed, errors };
}

// ====================================================================
// STAFF MANAGEMENT ACTIONS (SUPER ADMIN ONLY)
// ====================================================================

export async function adminGetStaffUsers(): Promise<{ success: boolean; staff?: StaffUser[]; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session || session.role !== "super_admin") {
      return { success: false, error: "Unauthorized: Requires Super Admin access." };
    }

    const staff = await getStaffUsers();
    return { success: true, staff: staff.map(toPublicStaff) };
  });
}

export async function adminCreateStaffUser(data: {
  name: string;
  email: string;
  password?: string;
  permissions: StaffPermissions;
}): Promise<{ success: boolean; staff?: StaffUser; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session || session.role !== "super_admin") {
      return { success: false, error: "Unauthorized: Requires Super Admin access." };
    }

    const name = data.name.trim();
    const email = data.email.trim().toLowerCase();

    if (!name || !email || !email.includes("@")) {
      return { success: false, error: "Valid staff name and email are required." };
    }

    if (email === getSuperAdminEmail()) {
      return { success: false, error: "This email is reserved for the Super Admin account." };
    }

    const existing = await getStaffUserByEmail(email);
    if (existing) {
      return { success: false, error: "A staff account with this email already exists." };
    }

    const cleanPassword = data.password?.trim();
    if (!cleanPassword || cleanPassword.length < 8) {
      return { success: false, error: "Staff account requires a secure password of at least 8 characters." };
    }

    if (isProduction && (cleanPassword === "staff2025!" || cleanPassword === "ideal2025!")) {
      return { success: false, error: "Default testing passwords ('staff2025!', 'ideal2025!') are prohibited in production." };
    }

    try {
      const newStaff = await createStaffUser({
        name,
        email,
        password: hashPassword(cleanPassword),
        role: "staff_admin",
        isActive: true,
        permissions: normalizePermissions(data.permissions),
      });
      return { success: true, staff: toPublicStaff(newStaff) };
    } catch (e: any) {
      if (e instanceof DatabaseError) throw e;
      return { success: false, error: e?.message || "Failed to create staff account." };
    }
  });
}

export async function adminUpdateStaffPermissions(
  id: string,
  permissions: StaffPermissions
): Promise<{ success: boolean; staff?: StaffUser; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session || session.role !== "super_admin") {
      return { success: false, error: "Unauthorized: Requires Super Admin access." };
    }

    const updated = await updateStaffUser(id, { permissions: normalizePermissions(permissions) });
    if (!updated) return { success: false, error: "Staff account not found." };
    return { success: true, staff: toPublicStaff(updated) };
  });
}

export async function adminToggleStaffActive(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; staff?: StaffUser; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session || session.role !== "super_admin") {
      return { success: false, error: "Unauthorized: Requires Super Admin access." };
    }

    const updated = await updateStaffUser(id, { isActive });
    if (!updated) return { success: false, error: "Staff account not found." };
    return { success: true, staff: toPublicStaff(updated) };
  });
}

export async function adminResetStaffPassword(
  id: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session || session.role !== "super_admin") {
      return { success: false, error: "Unauthorized: Requires Super Admin access." };
    }

    const cleanPass = newPassword?.trim();
    if (!cleanPass || cleanPass.length < 8) {
      return { success: false, error: "Password must be at least 8 characters long." };
    }

    if (isProduction && (cleanPass === "staff2025!" || cleanPass === "ideal2025!")) {
      return { success: false, error: "Default testing passwords ('staff2025!', 'ideal2025!') cannot be assigned in production." };
    }

    const updated = await updateStaffUser(id, { password: hashPassword(cleanPass) });
    if (!updated) return { success: false, error: "Staff account not found." };
    return { success: true };
  });
}

export async function adminDeleteStaffUser(
  id: string
): Promise<{ success: boolean; error?: string }> {
  return safely(async () => {
    const session = await getAdminSession();
    if (!session || session.role !== "super_admin") {
      return { success: false, error: "Unauthorized: Requires Super Admin access." };
    }

    const ok = await deleteStaffUser(id);
    return { success: ok };
  });
}
