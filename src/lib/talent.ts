import type {
  Candidate,
  CandidateActivity,
  CandidateActivityType,
  CandidateFilters,
  CandidateMatch,
  CandidateSource,
  CandidateStatus,
  Job,
  Referral,
  ReferralRewardStatus,
  ReferralStatus,
} from "@/types";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "./supabase";
import { getApplications, getStaffUsers } from "./db";
import { AVAILABILITY_OPTIONS, CANDIDATE_SPECIALTIES, MAX_RESUME_BYTES, isLicenseActive } from "./talent-options";

/* ====================================================================
   Talent pool data layer. Uses Supabase (service role) when configured,
   otherwise an in-memory store so local development works without a DB.
   ==================================================================== */

export const CANDIDATE_PAGE_SIZE = 25;
const MIGRATION_FILE = "supabase/migrations/20250103000000_talent_pool.sql";

export class TalentStoreError extends Error {
  constructor(message: string, public setupNeeded = false) {
    super(message);
  }
}

type DbError = { code?: string; message?: string } | null;

function isMissingTable(error: DbError) {
  return Boolean(
    error &&
      (error.code === "42P01" ||
        error.code === "PGRST205" ||
        /does not exist|could not find the table/i.test(error.message || ""))
  );
}

function fail(error: DbError, context: string): never {
  console.error(`[talent] ${context}:`, error);
  if (isMissingTable(error)) {
    throw new TalentStoreError(`Talent pool tables are not set up yet. Run ${MIGRATION_FILE} in the Supabase SQL editor.`, true);
  }
  throw new TalentStoreError(`${context}: ${error?.message || "database error"}`);
}

function db() {
  if (isSupabaseAdminConfigured()) return getSupabaseAdmin();
  // Memory is per-process: in production it would silently lose real candidates.
  if (process.env.NODE_ENV === "production") {
    throw new TalentStoreError("The candidate database is not configured. Add the Supabase keys to the hosting environment.", true);
  }
  return null;
}

/** Reads every row in 1,000-row pages (PostgREST caps a single response). */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: DbError }>,
  context: string
): Promise<T[]> {
  const out: T[] = [];
  const size = 1000;
  for (let from = 0; from < 100_000; from += size) {
    const { data, error } = await build(from, from + size - 1);
    if (error) fail(error, context);
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

function addDaysIso(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** End of the current day in Los Angeles (company HQ), as a UTC ISO string. */
export function endOfBusinessDay(): string {
  const now = new Date();
  const laWall = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const offset = laWall.getTime() - now.getTime();
  const end = new Date(laWall);
  end.setHours(23, 59, 59, 999);
  return new Date(end.getTime() - offset).toISOString();
}

/**
 * Keeps PostgREST filter strings well-formed: letters, digits and a few safe symbols only.
 * Everything else becomes a wildcard, so "(214) 555" still finds "(214) 555-0194".
 */
function cleanTerm(value: string) {
  return value
    .slice(0, 80)
    .replace(/[^\p{L}\p{N}@.+'-]+/gu, "*")
    .replace(/^\*+|\*+$/g, "");
}

/* ── Row mapping ─────────────────────────────────────────────────── */

type Row = Record<string, any>;

function toCandidate(d: Row): Candidate {
  return {
    id: d.id,
    fullName: d.full_name,
    email: d.email,
    phone: d.phone,
    specialty: d.specialty,
    subspecialty: d.subspecialty ?? undefined,
    yearsExperience: d.years_experience ?? 0,
    currentState: d.current_state ?? undefined,
    currentCity: d.current_city ?? undefined,
    preferredStates: d.preferred_states ?? [],
    preferredCities: d.preferred_cities ?? undefined,
    licenseType: d.license_type ?? undefined,
    licenseState: d.license_state ?? undefined,
    licenseNumber: d.license_number ?? undefined,
    licenseExpiration: d.license_expiration ?? undefined,
    compactLicense: Boolean(d.compact_license),
    certifications: d.certifications ?? [],
    skills: d.skills ?? undefined,
    preferredShift: d.preferred_shift ?? undefined,
    employmentPreferences: d.employment_preferences ?? [],
    availability: d.availability ?? undefined,
    availableFrom: d.available_from ?? undefined,
    willingToRelocate: Boolean(d.willing_to_relocate),
    resumePath: d.resume_path ?? undefined,
    resumeFilename: d.resume_filename ?? undefined,
    source: d.source,
    status: d.status,
    assignedTo: d.assigned_to ?? undefined,
    assignedName: d.assigned_name ?? undefined,
    nextFollowUpAt: d.next_follow_up_at ?? undefined,
    lastContactedAt: d.last_contacted_at ?? undefined,
    profileComplete: Boolean(d.profile_complete),
    consentGiven: d.consent_given ?? true,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

const CANDIDATE_COLUMNS: Record<keyof Candidate, string> = {
  id: "id",
  fullName: "full_name",
  email: "email",
  phone: "phone",
  specialty: "specialty",
  subspecialty: "subspecialty",
  yearsExperience: "years_experience",
  currentState: "current_state",
  currentCity: "current_city",
  preferredStates: "preferred_states",
  preferredCities: "preferred_cities",
  licenseType: "license_type",
  licenseState: "license_state",
  licenseNumber: "license_number",
  licenseExpiration: "license_expiration",
  compactLicense: "compact_license",
  certifications: "certifications",
  skills: "skills",
  preferredShift: "preferred_shift",
  employmentPreferences: "employment_preferences",
  availability: "availability",
  availableFrom: "available_from",
  willingToRelocate: "willing_to_relocate",
  resumePath: "resume_path",
  resumeFilename: "resume_filename",
  source: "source",
  status: "status",
  assignedTo: "assigned_to",
  assignedName: "assigned_name",
  nextFollowUpAt: "next_follow_up_at",
  lastContactedAt: "last_contacted_at",
  profileComplete: "profile_complete",
  consentGiven: "consent_given",
  createdAt: "created_at",
  updatedAt: "updated_at",
};

function toRow(patch: Partial<Candidate>): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(patch)) {
    const col = CANDIDATE_COLUMNS[key as keyof Candidate];
    if (col && col !== "id" && value !== undefined) row[col] = value === "" ? null : value;
  }
  return row;
}

function toActivity(d: Row): CandidateActivity {
  return {
    id: d.id,
    candidateId: d.candidate_id,
    type: d.type,
    body: d.body ?? undefined,
    meta: d.meta ?? {},
    authorId: d.author_id ?? undefined,
    authorName: d.author_name ?? undefined,
    createdAt: d.created_at,
  };
}

function toReferral(d: Row): Referral {
  return {
    id: d.id,
    referrerName: d.referrer_name,
    referrerEmail: d.referrer_email,
    referrerPhone: d.referrer_phone ?? undefined,
    referrerRelationship: d.referrer_relationship ?? undefined,
    referredName: d.referred_name,
    referredEmail: d.referred_email,
    referredPhone: d.referred_phone,
    referredSpecialty: d.referred_specialty ?? undefined,
    referredState: d.referred_state ?? undefined,
    notes: d.notes ?? undefined,
    resumePath: d.resume_path ?? undefined,
    resumeFilename: d.resume_filename ?? undefined,
    candidateId: d.candidate_id ?? undefined,
    status: d.status,
    rewardStatus: d.reward_status,
    rewardPaidAt: d.reward_paid_at ?? undefined,
    adminNotes: d.admin_notes ?? undefined,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

/* ── In-memory fallback (development without Supabase) ──────────── */

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function seedCandidate(partial: Partial<Candidate> & Pick<Candidate, "id" | "fullName" | "email" | "specialty">): Candidate {
  return {
    phone: "(555) 010-0000",
    yearsExperience: 3,
    preferredStates: [],
    compactLicense: false,
    certifications: ["BLS"],
    employmentPreferences: ["Travel"],
    willingToRelocate: false,
    source: "registration",
    status: "new",
    profileComplete: true,
    consentGiven: true,
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
    ...partial,
  };
}

interface MemoryStore {
  candidates: Candidate[];
  activities: CandidateActivity[];
  referrals: Referral[];
}
const shared = globalThis as typeof globalThis & { __ihsTalent?: MemoryStore };
const memory: MemoryStore = (shared.__ihsTalent ??= {
  candidates: [
    seedCandidate({
      id: "cand-seed-1",
      fullName: "Sarah Jenkins, BSN, RN",
      email: "sarah.jenkins.rn@example.com",
      phone: "(214) 555-0194",
      specialty: "ICU / Critical Care RN",
      subspecialty: "Medical ICU (MICU)",
      yearsExperience: 6,
      currentState: "TX",
      currentCity: "Dallas",
      preferredStates: ["TX", "OK"],
      licenseType: "Registered Nurse (RN)",
      licenseState: "TX",
      licenseNumber: "RN-884213",
      licenseExpiration: addDaysIso(400),
      compactLicense: true,
      certifications: ["BLS", "ACLS", "CCRN"],
      skills: "Ventilator management, CRRT, titrating drips, Epic",
      preferredShift: "Night",
      employmentPreferences: ["Travel", "Contract"],
      availability: "Within 2 weeks",
      availableFrom: addDaysIso(14),
      source: "application",
      status: "screened",
      createdAt: daysAgo(40),
      updatedAt: daysAgo(2),
    }),
    seedCandidate({
      id: "cand-seed-2",
      fullName: "Marcus Rivera, RN",
      email: "mrivera.er@example.com",
      phone: "(404) 555-0382",
      specialty: "Emergency Room (ER) RN",
      subspecialty: "Level I Trauma",
      yearsExperience: 4,
      currentState: "GA",
      currentCity: "Atlanta",
      preferredStates: ["GA", "FL", "TX"],
      licenseType: "Registered Nurse (RN)",
      licenseState: "GA",
      licenseNumber: "RN-220931",
      licenseExpiration: addDaysIso(200),
      compactLicense: true,
      certifications: ["BLS", "ACLS", "PALS", "TNCC"],
      preferredShift: "Rotating",
      employmentPreferences: ["Travel"],
      availability: "Immediately",
      availableFrom: todayIso(),
      willingToRelocate: true,
      status: "contacted",
      nextFollowUpAt: daysAgo(1),
      createdAt: daysAgo(12),
      updatedAt: daysAgo(1),
    }),
    seedCandidate({
      id: "cand-seed-3",
      fullName: "Emily Carter, RN",
      email: "emily.carter@example.com",
      specialty: "ICU / Critical Care RN",
      subspecialty: "Neuro ICU",
      yearsExperience: 1,
      currentState: "TX",
      currentCity: "Houston",
      licenseType: "Registered Nurse (RN)",
      licenseState: "TX",
      licenseNumber: "RN-993310",
      licenseExpiration: addDaysIso(600),
      certifications: ["BLS", "ACLS"],
      preferredShift: "Day",
      employmentPreferences: ["Permanent"],
      availability: "Within 30 days",
      availableFrom: addDaysIso(30),
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5),
    }),
    seedCandidate({
      id: "cand-seed-4",
      fullName: "Daniel Brooks, PT, DPT",
      email: "dbrooks.pt@example.com",
      specialty: "Physical Therapist (PT)",
      subspecialty: "Acute Care",
      yearsExperience: 8,
      currentState: "CA",
      currentCity: "San Diego",
      preferredStates: ["CA", "AZ"],
      licenseType: "Physical Therapist (PT)",
      licenseState: "CA",
      licenseNumber: "PT-45120",
      licenseExpiration: addDaysIso(-20),
      certifications: ["BLS"],
      preferredShift: "Day",
      employmentPreferences: ["Contract", "Per Diem"],
      availability: "Within 60 days",
      availableFrom: addDaysIso(60),
      source: "referral",
      status: "qualified",
      createdAt: daysAgo(70),
      updatedAt: daysAgo(10),
    }),
    seedCandidate({
      id: "cand-seed-5",
      fullName: "Olivia Nguyen, RN",
      email: "olivia.nguyen@example.com",
      specialty: "Operating Room (OR) RN",
      subspecialty: "Circulator",
      yearsExperience: 5,
      currentState: "FL",
      currentCity: "Tampa",
      preferredStates: ["FL", "TX"],
      licenseType: "Registered Nurse (RN)",
      licenseState: "FL",
      licenseNumber: "RN-551208",
      licenseExpiration: addDaysIso(300),
      compactLicense: true,
      certifications: ["BLS", "ACLS", "CNOR"],
      preferredShift: "Day",
      employmentPreferences: ["Travel"],
      availability: "Immediately",
      availableFrom: todayIso(),
      status: "placed",
      createdAt: daysAgo(100),
      updatedAt: daysAgo(20),
    }),
  ],
  activities: [],
  referrals: [],
});

/* ── Resume storage ──────────────────────────────────────────────── */

const RESUME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Checks size, extension and the file's real signature (not just the browser-reported type). */
export async function validateResume(file: File): Promise<{ ok: true; bytes: Buffer; ext: string } | { ok: false; error: string }> {
  if (file.size > MAX_RESUME_BYTES) return { ok: false, error: "Resume file size exceeds the 4MB maximum limit." };
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!RESUME_TYPES[ext]) return { ok: false, error: "Please upload your resume as a PDF, DOC or DOCX file." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const sig = bytes.subarray(0, 4).toString("hex");
  const valid =
    (ext === "pdf" && bytes.subarray(0, 4).toString("latin1") === "%PDF") ||
    (ext === "docx" && sig === "504b0304") ||
    (ext === "doc" && sig === "d0cf11e0");
  if (!valid) return { ok: false, error: "That file doesn't look like a valid PDF or Word document." };
  return { ok: true, bytes, ext };
}

/** Uploads to the private `resumes` bucket. Returns no path when storage isn't configured. */
export async function storeResume(file: File, folder: "candidates" | "referrals" | "resumes") {
  const check = await validateResume(file);
  if (!check.ok) return { error: check.error };
  const filename = file.name.replace(/[^a-zA-Z0-9.-]/g, "_").slice(-120);
  const client = db();
  if (!client) return { filename };
  const path = `${folder}/${new Date().toISOString().slice(0, 7)}/${Date.now()}_${filename}`;
  const { data, error } = await client.storage.from("resumes").upload(path, check.bytes, {
    contentType: RESUME_TYPES[check.ext],
    upsert: false,
  });
  if (error || !data) {
    console.error("[talent] resume upload failed:", error);
    return { error: "We couldn't upload your resume right now. Please try again." };
  }
  return { path: data.path, filename };
}

const RESUME_PREFIXES = ["resumes/", "candidates/", "referrals/"];

export function isResumePath(path: string) {
  return RESUME_PREFIXES.some((p) => path.startsWith(p)) && !path.includes("..") && !path.startsWith("resumes/local/");
}

export async function getResumeSignedUrl(path: string, downloadName?: string): Promise<string | null> {
  const client = db();
  if (!client || !isResumePath(path)) return null;
  const { data, error } = await client.storage
    .from("resumes")
    .createSignedUrl(path, 300, downloadName ? { download: downloadName } : undefined);
  if (error || !data) return null;
  return data.signedUrl;
}

/* ── Candidates: website intake ──────────────────────────────────── */

export type CandidateInput = Partial<Omit<Candidate, "id" | "status" | "source" | "createdAt" | "updatedAt">> &
  Pick<Candidate, "fullName" | "email" | "phone" | "specialty">;

export interface ActivityAuthor {
  id?: string;
  name?: string;
}

/** Expected start date: the one given, else derived from the availability bucket. */
export function deriveAvailableFrom(availability?: string, availableFrom?: string) {
  if (availableFrom) return availableFrom;
  const bucket = AVAILABILITY_OPTIONS.find((o) => o.label === availability);
  return bucket ? addDaysIso(bucket.days) : undefined;
}

function isEmpty(v: unknown) {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
}

const AUDITED: Partial<Record<keyof Candidate, string>> = {
  fullName: "Name",
  phone: "Phone",
  specialty: "Specialty",
  yearsExperience: "Years of experience",
  currentState: "State",
  licenseType: "License type",
  licenseState: "License state",
  licenseNumber: "License number",
  licenseExpiration: "License expiration",
  resumePath: "CV",
};

/**
 * Creates the profile, or updates the existing one with the same email.
 * - registration: the person's own full profile, so it overwrites.
 * - application: the person's own short form, so it fills gaps and brings a newer CV.
 * - referral: someone else's words, so it only fills gaps and never records consent.
 * The public forms can't prove who owns an email address, so every replaced value is
 * kept in the activity history. Status and recruiter assignment never change here.
 */
export async function saveCandidateFromWebsite(
  input: CandidateInput,
  opts: { source: "registration" | "application" | "referral"; body: string; meta?: CandidateActivity["meta"] }
): Promise<{ candidate: Candidate; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const own = opts.source !== "referral";
  const full = opts.source === "registration";
  const existing = await findCandidateByEmail(email);

  let candidate: Candidate;
  const replaced: string[] = [];
  if (!existing) {
    const inserted = await insertCandidate({ ...input, email, consentGiven: own, source: opts.source, profileComplete: full });
    // Another submission with this email landed first — merge into that profile instead.
    if (!inserted) return saveCandidateFromWebsite(input, opts);
    candidate = inserted;
  } else {
    const patch: Row = {};
    for (const [key, value] of Object.entries(input) as [keyof Candidate, unknown][]) {
      if (key === "email" || key === "consentGiven" || isEmpty(value)) continue;
      const current = existing[key];
      const gap = isEmpty(current) || (key === "yearsExperience" && current === 0);
      const newerCv = own && (key === "resumePath" || key === "resumeFilename");
      if (!gap && !full && !newerCv) continue;
      if (!gap && current !== value && AUDITED[key]) replaced.push(AUDITED[key] + ": " + String(current));
      patch[key] = value;
    }
    if (full) patch.profileComplete = true;
    if (own && !existing.consentGiven) patch.consentGiven = true;
    candidate = Object.keys(patch).length ? await patchCandidate(existing.id, patch) : existing;
  }

  const body = replaced.length ? opts.body + "\nReplaced values:\n" + replaced.join("\n") : opts.body;
  const type = full ? "profile_update" : opts.source === "application" ? "application" : "referral";
  await addActivity(candidate.id, type, body, opts.meta ?? {}, { name: "Website" });
  return { candidate, created: !existing };
}

async function findCandidateByEmail(email: string): Promise<Candidate | null> {
  const client = db();
  if (!client) return memory.candidates.find((c) => c.email === email) ?? null;
  const { data, error } = await client.from("candidates").select("*").eq("email", email).maybeSingle();
  if (error) fail(error, "Looking up candidate");
  return data ? toCandidate(data) : null;
}

const EMPTY_PROFILE = { certifications: [], employmentPreferences: [], yearsExperience: 0, profileComplete: false };

async function insertCandidate(c: Partial<Candidate>): Promise<Candidate | null> {
  const client = db();
  if (!client) {
    const now = new Date().toISOString();
    const given = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as unknown as Candidate;
    const candidate = seedCandidate({
      ...EMPTY_PROFILE,
      ...given,
      id: `cand-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      status: "new",
      createdAt: now,
      updatedAt: now,
    });
    memory.candidates.unshift(candidate);
    return candidate;
  }
  const { data, error } = await client.from("candidates").insert(toRow(c)).select().single();
  if (error?.code === "23505") return null;
  if (error || !data) fail(error, "Saving candidate");
  return toCandidate(data);
}

async function patchCandidate(id: string, patch: Partial<Candidate>): Promise<Candidate> {
  const client = db();
  const updatedAt = new Date().toISOString();
  if (!client) {
    const i = memory.candidates.findIndex((c) => c.id === id);
    if (i === -1) throw new TalentStoreError("Candidate not found.");
    memory.candidates[i] = { ...memory.candidates[i], ...patch, updatedAt };
    return memory.candidates[i];
  }
  const { data, error } = await client
    .from("candidates")
    .update({ ...toRow(patch), updated_at: updatedAt })
    .eq("id", id)
    .select()
    .single();
  if (error || !data) fail(error, "Updating candidate");
  return toCandidate(data);
}

/** Links a job application to its candidate profile (best effort, never blocks the application). */
export async function linkApplicationToCandidate(applicationId: string, candidateId: string) {
  const client = db();
  if (!client) return;
  const { error } = await client.from("applications").update({ candidate_id: candidateId }).eq("id", applicationId);
  if (error) console.warn("[talent] could not link application to candidate:", error.message);
}

/* ── Candidates: recruiter operations ───────────────────────────── */

function matchesFilters(c: Candidate, f: CandidateFilters, viewerId?: string): boolean {
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = [c.fullName, c.email, c.phone, c.skills, c.subspecialty, c.licenseNumber].join(" ").toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (f.specialty && c.specialty !== f.specialty) return false;
  if (f.subspecialty && !(c.subspecialty || "").toLowerCase().includes(f.subspecialty.toLowerCase())) return false;
  if (f.state && c.currentState !== f.state && !c.preferredStates.includes(f.state)) return false;
  if (f.city) {
    const city = f.city.toLowerCase();
    if (!(c.currentCity || "").toLowerCase().includes(city) && !(c.preferredCities || "").toLowerCase().includes(city)) return false;
  }
  if (f.minYears && c.yearsExperience < f.minYears) return false;
  if (f.licenseState && c.licenseState !== f.licenseState) return false;
  if (f.activeLicense && !isLicenseActive(c.licenseExpiration)) return false;
  if (f.certifications?.length && !f.certifications.every((x) => c.certifications.includes(x))) return false;
  if (f.availableWithinDays !== undefined && !(c.availableFrom && c.availableFrom <= addDaysIso(f.availableWithinDays))) return false;
  if (f.employment && !c.employmentPreferences.includes(f.employment)) return false;
  if (f.shift && c.preferredShift !== f.shift && c.preferredShift !== "Flexible") return false;
  if (f.relocate && !c.willingToRelocate) return false;
  const status = f.status ?? "active";
  if (status === "active" && c.status === "archived") return false;
  if (status !== "active" && status !== "all" && c.status !== status) return false;
  if (f.assignedTo) {
    const target = f.assignedTo === "me" ? viewerId : f.assignedTo;
    if (f.assignedTo === "unassigned" ? Boolean(c.assignedTo) : c.assignedTo !== target) return false;
  }
  if (f.followUpDue && !(c.nextFollowUpAt && c.nextFollowUpAt <= endOfBusinessDay())) return false;
  if (f.source && c.source !== f.source) return false;
  return true;
}

function sortCandidates(list: Candidate[], sort: CandidateFilters["sort"]) {
  const by = {
    newest: (a: Candidate, b: Candidate) => b.createdAt.localeCompare(a.createdAt),
    experience: (a: Candidate, b: Candidate) => b.yearsExperience - a.yearsExperience,
    follow_up: (a: Candidate, b: Candidate) => (a.nextFollowUpAt || "9").localeCompare(b.nextFollowUpAt || "9"),
    name: (a: Candidate, b: Candidate) => a.fullName.localeCompare(b.fullName),
  }[sort ?? "newest"];
  return list.sort(by);
}

export async function searchCandidates(
  f: CandidateFilters,
  viewerId?: string
): Promise<{ candidates: Candidate[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const from = (page - 1) * CANDIDATE_PAGE_SIZE;
  const client = db();

  if (!client) {
    const list = sortCandidates(memory.candidates.filter((c) => matchesFilters(c, f, viewerId)), f.sort);
    return { candidates: list.slice(from, from + CANDIDATE_PAGE_SIZE), total: list.length, page, pageSize: CANDIDATE_PAGE_SIZE };
  }

  let q = client.from("candidates").select("*", { count: "exact" });
  const term = f.q ? cleanTerm(f.q) : "";
  if (term) {
    q = q.or(
      ["full_name", "email", "phone", "skills", "subspecialty", "license_number"].map((col) => `${col}.ilike.*${term}*`).join(",")
    );
  }
  if (f.specialty) q = q.eq("specialty", f.specialty);
  if (f.subspecialty) {
    const sub = cleanTerm(f.subspecialty);
    if (sub) q = q.ilike("subspecialty", `%${sub.replace(/\*/g, "%")}%`);
  }
  if (f.state && /^[A-Z]{2}$/.test(f.state)) q = q.or(`current_state.eq.${f.state},preferred_states.cs.{${f.state}}`);
  if (f.city) {
    const city = cleanTerm(f.city);
    if (city) q = q.or(`current_city.ilike.*${city}*,preferred_cities.ilike.*${city}*`);
  }
  if (f.minYears) q = q.gte("years_experience", f.minYears);
  if (f.licenseState && /^[A-Z]{2}$/.test(f.licenseState)) q = q.eq("license_state", f.licenseState);
  if (f.activeLicense) q = q.gte("license_expiration", todayIso());
  if (f.certifications?.length) q = q.contains("certifications", f.certifications);
  if (f.availableWithinDays !== undefined) q = q.lte("available_from", addDaysIso(f.availableWithinDays));
  if (f.employment) q = q.contains("employment_preferences", [f.employment]);
  if (f.shift) q = q.in("preferred_shift", [f.shift, "Flexible"]);
  if (f.relocate) q = q.eq("willing_to_relocate", true);
  const status = f.status ?? "active";
  if (status === "active") q = q.neq("status", "archived");
  else if (status !== "all") q = q.eq("status", status);
  if (f.assignedTo === "unassigned") q = q.is("assigned_to", null);
  else if (f.assignedTo) q = q.eq("assigned_to", f.assignedTo === "me" ? viewerId ?? "" : f.assignedTo);
  if (f.followUpDue) q = q.lte("next_follow_up_at", endOfBusinessDay());
  if (f.source) q = q.eq("source", f.source);

  const order = {
    newest: ["created_at", false],
    experience: ["years_experience", false],
    follow_up: ["next_follow_up_at", true],
    name: ["full_name", true],
  } as const;
  const [col, ascending] = order[f.sort ?? "newest"];
  q = q.order(col, { ascending, nullsFirst: false }).range(from, from + CANDIDATE_PAGE_SIZE - 1);

  const { data, error, count } = await q;
  if (error) fail(error, "Searching candidates");
  return { candidates: (data ?? []).map(toCandidate), total: count ?? 0, page, pageSize: CANDIDATE_PAGE_SIZE };
}

export interface CandidateDetail {
  candidate: Candidate;
  activities: CandidateActivity[];
  applications: { id: string; jobTitle: string; status: string; createdAt: string }[];
  referrals: Referral[];
}

export async function getCandidateDetail(id: string): Promise<CandidateDetail | null> {
  const client = db();
  if (!client) {
    const candidate = memory.candidates.find((c) => c.id === id);
    if (!candidate) return null;
    const apps = (await getApplications()).filter((a) => a.candidateId === id || a.email.toLowerCase() === candidate.email);
    return {
      candidate,
      activities: memory.activities.filter((a) => a.candidateId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      applications: apps.map((a) => ({ id: a.id, jobTitle: a.jobTitle, status: a.status, createdAt: a.createdAt })),
      referrals: memory.referrals.filter((r) => r.candidateId === id),
    };
  }

  const { data, error } = await client.from("candidates").select("*").eq("id", id).maybeSingle();
  if (error) fail(error, "Loading candidate");
  if (!data) return null;
  const candidate = toCandidate(data);

  const [acts, appsById, appsByEmail, refs] = await Promise.all([
    client.from("candidate_activities").select("*").eq("candidate_id", id).order("created_at", { ascending: false }).limit(200),
    client.from("applications").select("id, job_title, status, created_at").eq("candidate_id", id),
    client.from("applications").select("id, job_title, status, created_at").eq("email", candidate.email),
    client.from("referrals").select("*").eq("candidate_id", id).order("created_at", { ascending: false }),
  ]);
  if (acts.error) fail(acts.error, "Loading candidate activity");
  const apps = new Map<string, Row>();
  for (const a of [...(appsById.data ?? []), ...(appsByEmail.data ?? [])]) apps.set(a.id, a);

  return {
    candidate,
    activities: (acts.data ?? []).map(toActivity),
    applications: [...apps.values()]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((a) => ({ id: a.id, jobTitle: a.job_title, status: a.status, createdAt: a.created_at })),
    referrals: (refs.data ?? []).map(toReferral),
  };
}

export async function updateCandidate(id: string, patch: Partial<Candidate>): Promise<Candidate> {
  return patchCandidate(id, patch);
}

export async function addActivity(
  candidateId: string,
  type: CandidateActivityType,
  body: string,
  meta: CandidateActivity["meta"],
  author: ActivityAuthor
): Promise<CandidateActivity> {
  const client = db();
  if (!client) {
    const activity: CandidateActivity = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      candidateId,
      type,
      body: body || undefined,
      meta,
      authorId: author.id,
      authorName: author.name,
      createdAt: new Date().toISOString(),
    };
    memory.activities.unshift(activity);
    return activity;
  }
  const { data, error } = await client
    .from("candidate_activities")
    .insert({ candidate_id: candidateId, type, body: body || null, meta, author_id: author.id ?? null, author_name: author.name ?? null })
    .select()
    .single();
  if (error || !data) fail(error, "Saving activity");
  return toActivity(data);
}

export async function deleteCandidate(id: string): Promise<void> {
  const client = db();
  if (!client) {
    memory.candidates = memory.candidates.filter((c) => c.id !== id);
    memory.activities = memory.activities.filter((a) => a.candidateId !== id);
    return;
  }
  const { data } = await client.from("candidates").select("resume_path").eq("id", id).maybeSingle();
  const { error } = await client.from("candidates").delete().eq("id", id);
  if (error) fail(error, "Deleting candidate");
  // CVs under resumes/ and referrals/ still belong to an application or referral record.
  if (data?.resume_path?.startsWith("candidates/")) await client.storage.from("resumes").remove([data.resume_path]);
}

/* ── Job matching ────────────────────────────────────────────────── */

const EMPLOYMENT_TO_PREFERENCE: Record<string, string> = {
  "Travel Contract": "Travel",
  "Local Contract": "Contract",
  "Permanent / Direct Hire": "Permanent",
  "Per Diem": "Per Diem",
};

/** Reads a minimum like "2+ years" from the job's qualifications or description. */
export function requiredYears(job: Job): number | undefined {
  const text = [...(job.qualifications ?? []), job.description].join(" ");
  const m = text.match(/(\d{1,2})\s*\+?\s*(?:or more\s+)?years?/i);
  return m ? Number(m[1]) : undefined;
}

function specialtyKeyword(s: string) {
  return (s.match(/\(([^)]+)\)/)?.[1] || s.split(/[ /-]/)[0]).toLowerCase();
}

function related(a: string, b: string) {
  const [x, y] = [specialtyKeyword(a), specialtyKeyword(b)];
  return x === y || (x.endsWith("icu") && y.endsWith("icu"));
}

export function scoreCandidate(c: Candidate, job: Job): CandidateMatch {
  const reasons: string[] = [];
  let score = 0;
  const st = job.locationState;

  if (c.specialty === job.specialty) {
    score += 40;
    reasons.push(c.subspecialty ? `${c.specialty} · ${c.subspecialty}` : c.specialty);
  } else if (related(c.specialty, job.specialty)) {
    score += 20;
    reasons.push(`Related specialty: ${c.specialty}`);
  } else {
    // Location and license never make up for the wrong clinical background.
    return { candidate: c, score: 0, reasons };
  }

  if (c.currentState === st) {
    score += 20;
    reasons.push(`Lives in ${st}`);
  } else if (c.preferredStates.includes(st)) {
    score += 15;
    reasons.push(`Wants to work in ${st}`);
  } else if (c.willingToRelocate) {
    score += 5;
    reasons.push("Open to relocation");
  }

  if (c.licenseState === st) {
    score += 15;
    reasons.push(`Licensed in ${st}`);
  }
  if (isLicenseActive(c.licenseExpiration)) {
    score += 10;
    reasons.push("Active license");
  } else if (c.licenseExpiration) {
    score -= 10;
    reasons.push("License expired");
  }

  const need = requiredYears(job);
  if (need !== undefined) {
    if (c.yearsExperience >= need) {
      score += 10;
      reasons.push(`${c.yearsExperience} yrs experience (needs ${need}+)`);
    } else {
      score -= 15;
      reasons.push(`Only ${c.yearsExperience} yrs (needs ${need}+)`);
    }
  } else if (c.yearsExperience >= 2) {
    score += 5;
    reasons.push(`${c.yearsExperience} yrs experience`);
  }

  const pref = EMPLOYMENT_TO_PREFERENCE[job.employmentType];
  if (pref && c.employmentPreferences.includes(pref)) {
    score += 5;
    reasons.push(`Prefers ${pref.toLowerCase()}`);
  }
  if (c.availableFrom && c.availableFrom <= addDaysIso(30)) {
    score += 5;
    reasons.push("Available within 30 days");
  }

  return { candidate: c, score: Math.max(0, Math.min(100, score)), reasons };
}

export async function matchCandidatesForJob(job: Job): Promise<CandidateMatch[]> {
  const client = db();
  let pool: Candidate[];
  if (!client) {
    pool = memory.candidates.filter((c) => c.status !== "archived" && c.status !== "placed");
  } else {
    const specialties = [...new Set([job.specialty, ...CANDIDATE_SPECIALTIES.filter((x) => related(x, job.specialty))])];
    const { data, error } = await client
      .from("candidates")
      .select("*")
      .in("specialty", specialties)
      .not("status", "in", "(archived,placed)")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) fail(error, "Matching candidates");
    pool = (data ?? []).map(toCandidate);
  }
  return pool
    .map((c) => scoreCandidate(c, job))
    .filter((m) => m.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);
}

/* ── Referrals ───────────────────────────────────────────────────── */

export async function createReferral(r: Omit<Referral, "id" | "status" | "rewardStatus" | "createdAt" | "updatedAt">): Promise<Referral> {
  const client = db();
  if (!client) {
    const now = new Date().toISOString();
    const referral: Referral = { ...r, id: `ref-${Date.now()}`, status: "new", rewardStatus: "not_eligible", createdAt: now, updatedAt: now };
    memory.referrals.unshift(referral);
    return referral;
  }
  const { data, error } = await client
    .from("referrals")
    .insert({
      referrer_name: r.referrerName,
      referrer_email: r.referrerEmail,
      referrer_phone: r.referrerPhone || null,
      referrer_relationship: r.referrerRelationship || null,
      referred_name: r.referredName,
      referred_email: r.referredEmail,
      referred_phone: r.referredPhone,
      referred_specialty: r.referredSpecialty || null,
      referred_state: r.referredState || null,
      notes: r.notes || null,
      resume_path: r.resumePath || null,
      resume_filename: r.resumeFilename || null,
      candidate_id: r.candidateId || null,
      admin_notes: r.adminNotes || null,
    })
    .select()
    .single();
  if (error || !data) fail(error, "Saving referral");
  return toReferral(data);
}

export async function listReferrals(): Promise<Referral[]> {
  const client = db();
  if (!client) return [...memory.referrals];
  const rows = await fetchAll<Row>(
    (from, to) => client.from("referrals").select("*").order("created_at", { ascending: false }).range(from, to),
    "Loading referrals"
  );
  return rows.map(toReferral);
}

export async function updateReferral(
  id: string,
  patch: { status?: ReferralStatus; rewardStatus?: ReferralRewardStatus; adminNotes?: string }
): Promise<Referral> {
  const client = db();
  const now = new Date().toISOString();
  const rewardPaidAt = patch.rewardStatus === "paid" ? now : patch.rewardStatus ? null : undefined;
  if (!client) {
    const i = memory.referrals.findIndex((r) => r.id === id);
    if (i === -1) throw new TalentStoreError("Referral not found.");
    memory.referrals[i] = {
      ...memory.referrals[i],
      ...patch,
      ...(rewardPaidAt !== undefined ? { rewardPaidAt: rewardPaidAt ?? undefined } : {}),
      updatedAt: now,
    };
    return memory.referrals[i];
  }
  const row: Row = { updated_at: now };
  if (patch.status) row.status = patch.status;
  if (patch.rewardStatus) row.reward_status = patch.rewardStatus;
  if (rewardPaidAt !== undefined) row.reward_paid_at = rewardPaidAt;
  if (patch.adminNotes !== undefined) row.admin_notes = patch.adminNotes || null;
  const { data, error } = await client.from("referrals").update(row).eq("id", id).select().single();
  if (error || !data) fail(error, "Updating referral");
  return toReferral(data);
}

/** When a referred candidate is placed, their referral becomes reward-eligible. */
export async function markReferralsPlaced(candidateId: string) {
  const client = db();
  if (!client) {
    memory.referrals = memory.referrals.map((r) =>
      r.candidateId === candidateId && r.status !== "placed"
        ? { ...r, status: "placed", rewardStatus: r.rewardStatus === "paid" ? "paid" : "eligible" }
        : r
    );
    return;
  }
  const { error } = await client
    .from("referrals")
    .update({ status: "placed", reward_status: "eligible", updated_at: new Date().toISOString() })
    .eq("candidate_id", candidateId)
    .neq("reward_status", "paid");
  if (error) console.warn("[talent] could not update referral after placement:", error.message);
}

/* ── Recruiters & analytics ─────────────────────────────────────── */

export const SUPER_ADMIN_ASSIGNEE = "super_admin";

export async function listRecruiters(): Promise<{ id: string; name: string }[]> {
  const staff = await getStaffUsers();
  return [
    { id: SUPER_ADMIN_ASSIGNEE, name: "Super Admin" },
    ...staff.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name })),
  ];
}

export interface TalentAnalytics {
  generatedAt: string;
  totals: {
    candidates: number;
    activePipeline: number;
    newThisMonth: number;
    newLastMonth: number;
    submittedThisMonth: number;
    placedThisMonth: number;
    followUpsDue: number;
    overdue: number;
    referrals: number;
    referralsPlaced: number;
    rewardsDue: number;
  };
  byStatus: { status: CandidateStatus; count: number }[];
  bySource: { source: CandidateSource; count: number }[];
  topSpecialties: { specialty: string; count: number }[];
  monthly: {
    month: string;
    registration: number;
    application: number;
    referral: number;
    recruiter: number;
    submitted: number;
    placed: number;
  }[];
  recruiters: {
    id: string;
    name: string;
    assigned: number;
    active: number;
    contacts30d: number;
    submitted: number;
    placed: number;
    overdue: number;
  }[];
  followUps: { id: string; fullName: string; specialty: string; nextFollowUpAt: string; assignedName?: string }[];
}

type LightCandidate = Pick<Candidate, "id" | "fullName" | "specialty" | "status" | "source" | "assignedTo" | "assignedName" | "nextFollowUpAt" | "createdAt">;
type LightActivity = Pick<CandidateActivity, "type" | "meta" | "authorId" | "authorName" | "createdAt">;

const STATUS_ORDER: CandidateStatus[] = ["new", "contacted", "screened", "qualified", "submitted", "interviewed", "placed", "archived"];
const CONTACT_TYPES: CandidateActivityType[] = ["call", "email", "sms", "meeting"];

function monthKey(iso: string) {
  return iso.slice(0, 7);
}

export async function getTalentAnalytics(): Promise<TalentAnalytics> {
  const client = db();
  const now = new Date();
  const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)).toISOString();

  let candidates: LightCandidate[];
  let activities: LightActivity[];
  let referrals: Pick<Referral, "status" | "rewardStatus">[];

  if (!client) {
    candidates = memory.candidates;
    activities = memory.activities.filter((a) => a.createdAt >= sixMonthsAgo);
    referrals = memory.referrals;
  } else {
    const [c, a, r] = await Promise.all([
      fetchAll<Row>(
        (from, to) =>
          client
            .from("candidates")
            .select("id, full_name, specialty, status, source, assigned_to, assigned_name, next_follow_up_at, created_at")
            .range(from, to),
        "Loading analytics"
      ),
      fetchAll<Row>(
        (from, to) =>
          client
            .from("candidate_activities")
            .select("type, meta, author_id, author_name, created_at")
            .in("type", ["status_change", ...CONTACT_TYPES])
            .gte("created_at", sixMonthsAgo)
            .range(from, to),
        "Loading analytics activity"
      ),
      fetchAll<Row>((from, to) => client.from("referrals").select("status, reward_status").range(from, to), "Loading referral analytics"),
    ]);
    candidates = c.map((d) => ({
      id: d.id,
      fullName: d.full_name,
      specialty: d.specialty,
      status: d.status,
      source: d.source,
      assignedTo: d.assigned_to ?? undefined,
      assignedName: d.assigned_name ?? undefined,
      nextFollowUpAt: d.next_follow_up_at ?? undefined,
      createdAt: d.created_at,
    }));
    activities = a.map((d) => ({ type: d.type, meta: d.meta ?? {}, authorId: d.author_id, authorName: d.author_name, createdAt: d.created_at }));
    referrals = r.map((d) => ({ status: d.status, rewardStatus: d.reward_status }));
  }

  const nowIso = now.toISOString();
  const dueBy = endOfBusinessDay();
  const thisMonth = monthKey(nowIso);
  const lastMonth = monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString());
  const months = Array.from({ length: 6 }, (_, i) =>
    monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)).toISOString())
  );
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const moves = activities.filter((a) => a.type === "status_change");
  const movedTo = (status: string, month?: string) =>
    moves.filter((a) => a.meta?.to === status && (!month || monthKey(a.createdAt) === month));

  const monthly = months.map((month) => {
    const added = candidates.filter((c) => monthKey(c.createdAt) === month);
    return {
      month,
      registration: added.filter((c) => c.source === "registration").length,
      application: added.filter((c) => c.source === "application").length,
      referral: added.filter((c) => c.source === "referral").length,
      recruiter: added.filter((c) => c.source === "recruiter").length,
      submitted: movedTo("submitted", month).length,
      placed: movedTo("placed", month).length,
    };
  });

  const recruiterList = await listRecruiters();
  const names = new Map(recruiterList.map((r) => [r.id, r.name]));
  for (const c of candidates) if (c.assignedTo && !names.has(c.assignedTo)) names.set(c.assignedTo, c.assignedName || "Former staff");

  const recruiters = [...names.entries()]
    .map(([id, name]) => {
      const mine = candidates.filter((c) => c.assignedTo === id);
      const byMe = activities.filter((a) => a.authorId === id);
      return {
        id,
        name,
        assigned: mine.length,
        active: mine.filter((c) => c.status !== "placed" && c.status !== "archived").length,
        contacts30d: byMe.filter((a) => CONTACT_TYPES.includes(a.type) && a.createdAt >= thirtyDaysAgo).length,
        submitted: byMe.filter((a) => a.type === "status_change" && a.meta?.to === "submitted").length,
        placed: byMe.filter((a) => a.type === "status_change" && a.meta?.to === "placed").length,
        overdue: mine.filter((c) => c.nextFollowUpAt && c.nextFollowUpAt < nowIso).length,
      };
    })
    .filter((r) => r.assigned || r.contacts30d || r.submitted || r.placed || recruiterList.some((x) => x.id === r.id))
    .sort((a, b) => b.placed - a.placed || b.submitted - a.submitted || b.assigned - a.assigned);

  const specialtyCounts = new Map<string, number>();
  for (const c of candidates) specialtyCounts.set(c.specialty, (specialtyCounts.get(c.specialty) ?? 0) + 1);

  const due = candidates
    .filter((c) => c.nextFollowUpAt && c.nextFollowUpAt <= dueBy && c.status !== "archived")
    .sort((a, b) => a.nextFollowUpAt!.localeCompare(b.nextFollowUpAt!));

  return {
    generatedAt: nowIso,
    totals: {
      candidates: candidates.length,
      activePipeline: candidates.filter((c) => c.status !== "placed" && c.status !== "archived").length,
      newThisMonth: candidates.filter((c) => monthKey(c.createdAt) === thisMonth).length,
      newLastMonth: candidates.filter((c) => monthKey(c.createdAt) === lastMonth).length,
      submittedThisMonth: movedTo("submitted", thisMonth).length,
      placedThisMonth: movedTo("placed", thisMonth).length,
      followUpsDue: due.length,
      overdue: due.filter((c) => c.nextFollowUpAt! < nowIso).length,
      referrals: referrals.length,
      referralsPlaced: referrals.filter((r) => r.status === "placed").length,
      rewardsDue: referrals.filter((r) => r.rewardStatus === "eligible").length,
    },
    byStatus: STATUS_ORDER.map((status) => ({ status, count: candidates.filter((c) => c.status === status).length })),
    bySource: (["registration", "application", "referral", "recruiter"] as CandidateSource[]).map((source) => ({
      source,
      count: candidates.filter((c) => c.source === source).length,
    })),
    topSpecialties: [...specialtyCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([specialty, count]) => ({ specialty, count })),
    monthly,
    recruiters,
    followUps: due.slice(0, 12).map((c) => ({
      id: c.id,
      fullName: c.fullName,
      specialty: c.specialty,
      nextFollowUpAt: c.nextFollowUpAt!,
      assignedName: c.assignedName,
    })),
  };
}
