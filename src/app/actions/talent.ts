"use server";

import type {
  AdminSession,
  Candidate,
  CandidateActivity,
  CandidateFilters,
  CandidateMatch,
  CandidateStatus,
  Referral,
  ReferralRewardStatus,
  ReferralStatus,
} from "@/types";
import { getAdminSession } from "@/app/actions/admin";
import { getJobById } from "@/lib/db";
import { sendNotificationEmail } from "@/lib/email";
import { US_STATES } from "@/lib/constants";
import {
  AVAILABILITY_OPTIONS,
  CANDIDATE_SOURCES,
  CANDIDATE_SPECIALTIES,
  CANDIDATE_STATUSES,
  CERTIFICATIONS,
  EMPLOYMENT_PREFERENCES,
  LICENSE_TYPES,
  NO_LICENSE,
  REFERRAL_RELATIONSHIPS,
  REFERRAL_STATUSES,
  REWARD_STATUSES,
  SHIFT_OPTIONS,
  statusMeta,
} from "@/lib/talent-options";
import {
  SUPER_ADMIN_ASSIGNEE,
  TalentStoreError,
  addActivity,
  createReferral,
  deleteCandidate,
  deriveAvailableFrom,
  getCandidateDetail,
  getTalentAnalytics,
  listRecruiters,
  listReferrals,
  markReferralsPlaced,
  matchCandidatesForJob,
  saveCandidateFromWebsite,
  searchCandidates,
  storeResume,
  updateCandidate,
  updateReferral,
  type CandidateDetail,
  type TalentAnalytics,
} from "@/lib/talent";

/* ====================================================================
   Shared validation
   ==================================================================== */

const STATE_CODES = new Set(US_STATES.map((s) => s.code));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(fd: FormData, name: string, max = 160) {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function list(fd: FormData, name: string) {
  return fd.getAll(name).filter((v): v is string => typeof v === "string");
}

function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const phoneOk = (v: string) => v.replace(/\D/g, "").length >= 10;
const stateOk = (v: string) => STATE_CODES.has(v);

const escapeHtml = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Alerts staff by email. Contains contact basics only; licences and CVs stay in the portal. */
async function notify(subject: string, rows: [string, string][]) {
  const to = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!to) return;
  await sendNotificationEmail({
    to,
    subject: subject.replace(/[\r\n]+/g, " "),
    html: `${rows.map(([k, v]) => `<p><strong>${k}:</strong> ${escapeHtml(v || "Not given")}</p>`).join("")}
<p>Sign in to the staff portal to see the full profile.</p>`,
  });
}

export interface PublicFormResult {
  success: boolean;
  error?: string;
  /** Name of the input the error belongs to, so the form can jump to it. */
  field?: string;
}

const invalid = (field: string, error: string): PublicFormResult => ({ success: false, field, error });

function publicFailure(e: unknown, context: string): PublicFormResult {
  console.error(`${context}:`, e);
  return { success: false, error: "We couldn't save your details just now. Please try again, or call us and we'll take them by phone." };
}

/* ====================================================================
   Public: talent network registration
   ==================================================================== */

export async function submitCandidateRegistration(fd: FormData): Promise<PublicFormResult> {
  try {
    if (text(fd, "website")) return { success: true }; // honeypot: bots fill hidden fields

    const fullName = text(fd, "fullName", 120);
    const email = text(fd, "email", 160).toLowerCase();
    const phone = text(fd, "phone", 40);
    const currentState = text(fd, "currentState", 2);
    const currentCity = text(fd, "currentCity", 80);
    if (fullName.length < 2) return invalid("fullName", "Please enter your full name.");
    if (!EMAIL.test(email)) return invalid("email", "Please enter a valid email address.");
    if (!phoneOk(phone)) return invalid("phone", "Please enter a phone number with at least 10 digits.");
    if (!stateOk(currentState)) return invalid("currentState", "Please choose the state you live in.");
    if (!currentCity) return invalid("currentCity", "Please enter the city you live in.");

    const specialty = text(fd, "specialty");
    const yearsRaw = text(fd, "yearsExperience", 3);
    const yearsExperience = Number(yearsRaw);
    if (!CANDIDATE_SPECIALTIES.includes(specialty)) return invalid("specialty", "Please choose your clinical specialty.");
    if (!yearsRaw || !Number.isInteger(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) {
      return invalid("yearsExperience", "Please enter your years of clinical experience as a whole number from 0 to 60.");
    }

    const licenseType = text(fd, "licenseType");
    const licensed = licenseType !== NO_LICENSE;
    const licenseState = licensed ? text(fd, "licenseState", 2) : "";
    const licenseNumber = licensed ? text(fd, "licenseNumber", 60) : "";
    const licenseExpiration = licensed ? text(fd, "licenseExpiration", 10) : "";
    if (licensed && !LICENSE_TYPES.includes(licenseType)) return invalid("licenseType", "Please choose your license type.");
    if (licensed && !stateOk(licenseState)) return invalid("licenseState", "Please choose the state that issued your license.");
    if (licensed && !licenseNumber) return invalid("licenseNumber", "Please enter your license number.");
    if (licensed && !isDate(licenseExpiration)) return invalid("licenseExpiration", "Please enter your license expiration date.");

    const other = text(fd, "otherCertifications", 400)
      .split(",")
      .map((c) => c.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 15);
    const certifications = [...new Set([...list(fd, "certifications").filter((c) => CERTIFICATIONS.includes(c)), ...other])];

    const preferredShift = text(fd, "preferredShift", 20);
    const employmentPreferences = list(fd, "employmentPreferences").filter((p) => EMPLOYMENT_PREFERENCES.includes(p));
    const preferredStates = [...new Set(list(fd, "preferredStates").filter(stateOk))];
    const availability = text(fd, "availability", 40);
    const availableFrom = text(fd, "availableFrom", 10);
    const relocate = text(fd, "willingToRelocate", 3);
    if (!preferredStates.length) return invalid("preferredStates", "Please add at least one state you would like to work in.");
    if (!SHIFT_OPTIONS.includes(preferredShift)) return invalid("preferredShift", "Please choose your preferred shift.");
    if (!employmentPreferences.length) return invalid("employmentPreferences", "Please choose at least one employment type.");
    if (!AVAILABILITY_OPTIONS.some((o) => o.label === availability)) return invalid("availability", "Please tell us when you are available.");
    if (availableFrom && !isDate(availableFrom)) return invalid("availableFrom", "Please enter a valid start date.");
    if (relocate !== "yes" && relocate !== "no") return invalid("willingToRelocate", "Please tell us whether you would relocate.");
    if (!fd.get("consent")) return invalid("consent", "Please agree to the privacy terms so we can store your profile.");

    const resume = fd.get("resume");
    if (!(resume instanceof File) || resume.size === 0) return invalid("resume", "Please attach your CV or resume.");
    const stored = await storeResume(resume, "candidates");
    if (stored.error) return invalid("resume", stored.error);

    const { created } = await saveCandidateFromWebsite(
      {
        fullName,
        email,
        phone,
        specialty,
        subspecialty: text(fd, "subspecialty", 120),
        yearsExperience,
        currentState,
        currentCity,
        preferredStates,
        preferredCities: text(fd, "preferredCities", 300),
        licenseType,
        licenseState,
        licenseNumber,
        licenseExpiration,
        compactLicense: licensed && Boolean(fd.get("compactLicense")),
        certifications,
        skills: text(fd, "skills", 2000),
        preferredShift,
        employmentPreferences,
        availability,
        availableFrom: deriveAvailableFrom(availability, availableFrom),
        willingToRelocate: relocate === "yes",
        resumePath: stored.path,
        resumeFilename: stored.filename,
      },
      { source: "registration", body: "Registered through the talent network form" }
    );

    await notify(`${created ? "New" : "Updated"} talent profile: ${fullName}`, [
      ["Candidate", fullName],
      ["Email", email],
      ["Phone", phone],
      ["Specialty", `${specialty}, ${yearsExperience} years`],
      ["Location", `${currentCity}, ${currentState}`],
    ]);
    return { success: true };
  } catch (e) {
    return publicFailure(e, "Candidate registration failed");
  }
}

/* ====================================================================
   Public: referrals
   ==================================================================== */

export async function submitReferral(fd: FormData): Promise<PublicFormResult> {
  try {
    if (text(fd, "website")) return { success: true };

    const referrerName = text(fd, "referrerName", 120);
    const referrerEmail = text(fd, "referrerEmail", 160).toLowerCase();
    const referrerPhone = text(fd, "referrerPhone", 40);
    const relationship = text(fd, "referrerRelationship", 60);
    const referredName = text(fd, "referredName", 120);
    const referredEmail = text(fd, "referredEmail", 160).toLowerCase();
    const referredPhone = text(fd, "referredPhone", 40);
    const referredSpecialty = text(fd, "referredSpecialty");
    const referredState = text(fd, "referredState", 2);
    const notes = text(fd, "notes", 1500);

    if (referrerName.length < 2) return invalid("referrerName", "Please enter your name.");
    if (!EMAIL.test(referrerEmail)) return invalid("referrerEmail", "Please enter a valid email address for yourself.");
    if (referrerPhone && !phoneOk(referrerPhone)) return invalid("referrerPhone", "Please enter a phone number with at least 10 digits.");
    if (referredName.length < 2) return invalid("referredName", "Please enter the professional's name.");
    if (!EMAIL.test(referredEmail)) return invalid("referredEmail", "Please enter a valid email address for the professional.");
    if (!phoneOk(referredPhone)) return invalid("referredPhone", "Please enter a phone number with at least 10 digits.");
    if (referredEmail === referrerEmail) return invalid("referredEmail", "To add yourself, please use the talent network form instead.");
    if (!CANDIDATE_SPECIALTIES.includes(referredSpecialty)) return invalid("referredSpecialty", "Please choose their clinical specialty.");
    if (referredState && !stateOk(referredState)) return invalid("referredState", "Please choose a valid state.");
    if (!fd.get("consent")) return invalid("consent", "Please confirm they have agreed to be contacted.");

    const resume = fd.get("resume");
    let stored: { path?: string; filename?: string; error?: string } = {};
    if (resume instanceof File && resume.size > 0) {
      stored = await storeResume(resume, "referrals");
      if (stored.error) return invalid("resume", stored.error);
    }

    const { candidate, created } = await saveCandidateFromWebsite(
      {
        fullName: referredName,
        email: referredEmail,
        phone: referredPhone,
        specialty: referredSpecialty,
        currentState: referredState || undefined,
        resumePath: stored.path,
        resumeFilename: stored.path ? stored.filename : undefined,
      },
      { source: "referral", body: `Referred by ${referrerName}${notes ? `\n${notes}` : ""}` }
    );
    await createReferral({
      referrerName,
      referrerEmail,
      referrerPhone: referrerPhone || undefined,
      referrerRelationship: REFERRAL_RELATIONSHIPS.includes(relationship) ? relationship : undefined,
      referredName,
      referredEmail,
      referredPhone,
      referredSpecialty,
      referredState: referredState || undefined,
      notes: notes || undefined,
      resumePath: stored.path,
      resumeFilename: stored.filename,
      candidateId: candidate.id,
      adminNotes: created ? undefined : "Already in the talent pool when referred.",
    });

    await notify(`New referral: ${referredName}`, [
      ["Referred professional", referredName],
      ["Email", referredEmail],
      ["Phone", referredPhone],
      ["Specialty", referredSpecialty],
      ["Referred by", `${referrerName} (${referrerEmail})`],
    ]);
    return { success: true };
  } catch (e) {
    return publicFailure(e, "Referral failed");
  }
}

/* ====================================================================
   Staff portal. Every action re-checks the session and permission.
   ==================================================================== */

export type AdminResult<T> = { success: true; data: T } | { success: false; error: string; setupNeeded?: boolean };

type Need = "candidates.view" | "candidates.edit" | "candidates.delete" | "referrals.view" | "referrals.edit" | "analytics";

function allowed(session: AdminSession, need: Need) {
  if (session.role === "super_admin") return true;
  if (need === "analytics") return session.permissions.analytics;
  const [mod, action] = need.split(".") as ["candidates" | "referrals", "view" | "edit" | "delete"];
  return Boolean((session.permissions[mod] as Record<string, boolean>)[action]);
}

interface Actor {
  id: string;
  name: string;
}

async function guarded<T>(need: Need, run: (actor: Actor) => Promise<T>): Promise<AdminResult<T>> {
  const session = await getAdminSession();
  if (!session) return { success: false, error: "Your session has expired. Please sign in again." };
  if (!allowed(session, need)) return { success: false, error: "Your account doesn't have permission to do this." };
  try {
    const actor = { id: session.staffId ?? SUPER_ADMIN_ASSIGNEE, name: session.name || session.email || "Super Admin" };
    return { success: true, data: await run(actor) };
  } catch (e) {
    if (e instanceof TalentStoreError) return { success: false, error: e.message, setupNeeded: e.setupNeeded };
    console.error("Talent action failed:", e);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

const str = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) || undefined : undefined);
const oneOf = (v: unknown, options: readonly string[]) => (typeof v === "string" && options.includes(v) ? v : undefined);
const int = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

/** Server actions are public endpoints, so filters are rebuilt from known values. */
function cleanFilters(f: CandidateFilters): CandidateFilters {
  return {
    q: str(f.q),
    specialty: oneOf(f.specialty, CANDIDATE_SPECIALTIES),
    subspecialty: str(f.subspecialty),
    state: oneOf(f.state, [...STATE_CODES]),
    city: str(f.city),
    minYears: int(f.minYears, 1, 60),
    licenseState: oneOf(f.licenseState, [...STATE_CODES]),
    activeLicense: f.activeLicense === true,
    certifications: Array.isArray(f.certifications) ? f.certifications.filter((c) => CERTIFICATIONS.includes(c)) : undefined,
    availableWithinDays: int(f.availableWithinDays, 0, 365),
    employment: oneOf(f.employment, EMPLOYMENT_PREFERENCES),
    shift: oneOf(f.shift, SHIFT_OPTIONS),
    relocate: f.relocate === true,
    status: (oneOf(f.status, ["active", "all", ...CANDIDATE_STATUSES.map((s) => s.value)]) as CandidateFilters["status"]) ?? "active",
    assignedTo: str(f.assignedTo, 60),
    followUpDue: f.followUpDue === true,
    source: oneOf(f.source, CANDIDATE_SOURCES.map((s) => s.value)) as CandidateFilters["source"],
    sort: (oneOf(f.sort, ["newest", "experience", "follow_up", "name"]) as CandidateFilters["sort"]) ?? "newest",
    page: int(f.page, 1, 10_000) ?? 1,
  };
}

export async function adminSearchCandidates(
  filters: CandidateFilters
): Promise<AdminResult<{ candidates: Candidate[]; total: number; page: number; pageSize: number }>> {
  return guarded("candidates.view", (actor) => searchCandidates(cleanFilters(filters ?? {}), actor.id));
}

export async function adminGetCandidate(id: string): Promise<AdminResult<CandidateDetail>> {
  return guarded("candidates.view", async () => {
    const detail = await getCandidateDetail(String(id));
    if (!detail) throw new TalentStoreError("This candidate no longer exists.");
    return detail;
  });
}

export async function adminListRecruiters(): Promise<AdminResult<{ id: string; name: string }[]>> {
  return guarded("candidates.view", () => listRecruiters());
}

export async function adminMatchCandidates(jobId: string): Promise<AdminResult<CandidateMatch[]>> {
  return guarded("candidates.view", async () => {
    const job = await getJobById(String(jobId));
    if (!job) throw new TalentStoreError("This job no longer exists.");
    return matchCandidatesForJob(job);
  });
}

async function load(id: string) {
  const detail = await getCandidateDetail(String(id));
  if (!detail) throw new TalentStoreError("This candidate no longer exists.");
  return detail.candidate;
}

export async function adminSetCandidateStatus(id: string, status: CandidateStatus, jobId?: string): Promise<AdminResult<Candidate>> {
  return guarded("candidates.edit", async (actor) => {
    if (!CANDIDATE_STATUSES.some((s) => s.value === status)) throw new TalentStoreError("Unknown status.");
    const before = await load(id);
    if (before.status === status) return before;
    const job = jobId ? await getJobById(String(jobId)) : null;
    const updated = await updateCandidate(before.id, { status });
    await addActivity(
      before.id,
      "status_change",
      `${statusMeta(before.status).label} → ${statusMeta(status).label}${job ? ` for ${job.title}, ${job.locationCity}, ${job.locationState}` : ""}`,
      { from: before.status, to: status, jobId: job?.id ?? null },
      actor
    );
    if (status === "placed") await markReferralsPlaced(before.id);
    return updated;
  });
}

export async function adminAssignCandidate(id: string, recruiterId: string | null): Promise<AdminResult<Candidate>> {
  return guarded("candidates.edit", async (actor) => {
    const before = await load(id);
    const recruiter = recruiterId ? (await listRecruiters()).find((r) => r.id === recruiterId) : null;
    if (recruiterId && !recruiter) throw new TalentStoreError("That recruiter account is not active.");
    const updated = await updateCandidate(before.id, { assignedTo: recruiter?.id ?? "", assignedName: recruiter?.name ?? "" });
    await addActivity(
      before.id,
      "assignment",
      recruiter ? `Assigned to ${recruiter.name}` : "Recruiter unassigned",
      { from: before.assignedTo ?? null, to: recruiter?.id ?? null },
      actor
    );
    return updated;
  });
}

export async function adminSetFollowUp(id: string, when: string | null): Promise<AdminResult<Candidate>> {
  return guarded("candidates.edit", async (actor) => {
    const date = when ? new Date(when) : null;
    if (date && Number.isNaN(date.getTime())) throw new TalentStoreError("Please choose a valid follow-up date.");
    const before = await load(id);
    const updated = await updateCandidate(before.id, { nextFollowUpAt: date ? date.toISOString() : "" });
    await addActivity(
      before.id,
      "follow_up",
      date ? "Follow-up scheduled" : "Follow-up completed",
      { dueAt: date ? date.toISOString() : before.nextFollowUpAt ?? null },
      actor
    );
    return updated;
  });
}

const NOTE_TYPES = ["note", "call", "email", "sms", "meeting"] as const;

export async function adminAddCandidateNote(
  id: string,
  type: (typeof NOTE_TYPES)[number],
  body: string
): Promise<AdminResult<{ activity: CandidateActivity; candidate: Candidate }>> {
  return guarded("candidates.edit", async (actor) => {
    if (!NOTE_TYPES.includes(type)) throw new TalentStoreError("Unknown note type.");
    const clean = str(body, 4000);
    if (!clean) throw new TalentStoreError("Please write something before saving.");
    let candidate = await load(id);
    const activity = await addActivity(candidate.id, type, clean, {}, actor);
    if (type !== "note") candidate = await updateCandidate(candidate.id, { lastContactedAt: new Date().toISOString() });
    return { activity, candidate };
  });
}

export async function adminDeleteCandidate(id: string): Promise<AdminResult<true>> {
  return guarded("candidates.delete", async () => {
    const candidate = await load(id);
    await deleteCandidate(candidate.id);
    return true as const;
  });
}

export async function adminListReferrals(): Promise<AdminResult<Referral[]>> {
  return guarded("referrals.view", () => listReferrals());
}

export async function adminUpdateReferral(
  id: string,
  patch: { status?: ReferralStatus; rewardStatus?: ReferralRewardStatus; adminNotes?: string }
): Promise<AdminResult<Referral>> {
  return guarded("referrals.edit", async () => {
    const status = oneOf(patch?.status, REFERRAL_STATUSES.map((s) => s.value)) as ReferralStatus | undefined;
    const rewardStatus = oneOf(patch?.rewardStatus, REWARD_STATUSES.map((s) => s.value)) as ReferralRewardStatus | undefined;
    const adminNotes = typeof patch?.adminNotes === "string" ? patch.adminNotes.slice(0, 2000) : undefined;
    return updateReferral(String(id), { status, rewardStatus, adminNotes });
  });
}

export async function adminGetTalentAnalytics(): Promise<AdminResult<TalentAnalytics>> {
  return guarded("analytics", () => getTalentAnalytics());
}
