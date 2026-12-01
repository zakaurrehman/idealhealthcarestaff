import {
  Job,
  Application,
  FacilityInquiry,
  JobAlert,
  JobFiltersState,
  ApplicationStatus,
  FacilityInquiryStatus,
  StaffUser,
  StaffPermissions,
  AdminRole
} from "@/types";
import { INITIAL_JOBS } from "./constants";
import { DEFAULT_STAFF_PERMISSIONS, normalizePermissions } from "./permissions";
import { searchPattern } from "./search";
import { supabase, getSupabaseAdmin, isSupabaseConfigured, isSupabaseAdminConfigured } from "./supabase";

// In-memory fallback stores for when Supabase is not yet configured or during development
let fallbackJobs: Job[] = [...INITIAL_JOBS];
let fallbackApplications: Application[] = [
  {
    id: "app-seed-01",
    jobId: "job-001",
    jobTitle: "Registered Nurse - Intensive Care Unit (ICU)",
    fullName: "Sarah Jenkins, BSN, RN",
    email: "sarah.jenkins.rn@example.com",
    phone: "(214) 555-0194",
    specialty: "ICU / Critical Care RN",
    yearsOfExperience: "5-7 Years",
    primaryLicenseState: "TX",
    resumeFilename: "Jenkins_Sarah_ICU_Resume.pdf",
    resumeUrl: "/uploads/mock-resume-sample.pdf",
    coverNote: "Experienced CVICU/ICU nurse looking for Dallas contract. Available for immediate credentialing.",
    consentGiven: true,
    status: "new",
    adminNotes: "Holds active TX compact license. BLS, ACLS, CCRN verified.",
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: "app-seed-02",
    jobId: "job-002",
    jobTitle: "Registered Nurse - Emergency Department",
    fullName: "Marcus Rivera, RN",
    email: "mrivera.er@example.com",
    phone: "(404) 555-0382",
    specialty: "Emergency Room (ER) RN",
    yearsOfExperience: "3-5 Years",
    primaryLicenseState: "GA",
    resumeFilename: "Marcus_Rivera_ER_2025.pdf",
    resumeUrl: "/uploads/mock-resume-sample.pdf",
    coverNote: "Emergency room nurse with Level I trauma center background. Ready to start next month.",
    consentGiven: true,
    status: "contacted",
    adminNotes: "Phone screening conducted. High candidate interest.",
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  }
];

let fallbackFacilityInquiries: FacilityInquiry[] = [
  {
    id: "inq-seed-01",
    facilityName: "Metroplex Medical Center",
    contactName: "David Vance",
    contactTitle: "Director of Clinical Nursing Staffing",
    email: "dvance@metroplexhealth.org",
    phone: "(214) 555-0820",
    city: "Dallas",
    state: "TX",
    facilityType: "Acute Care Hospital",
    staffingNeeds: "Travel Registered Nurses (13-Week Contracts)",
    urgency: "Immediate / Crisis (24-48 hrs)",
    details: "Need 6 ICU and 4 Med/Surg night-shift nurses due to upcoming expansion. Seeking rapid credentialing.",
    status: "in_discussion",
    adminNotes: "Sent master staffing agreement draft on Tuesday. Follow up on Thursday.",
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  },
  {
    id: "inq-seed-02",
    facilityName: "Piedmont Surgical Pavilion",
    contactName: "Elena Thorne",
    contactTitle: "Chief Operating Officer",
    email: "ethorne@piedmontsurgical.org",
    phone: "(404) 555-4921",
    city: "Atlanta",
    state: "GA",
    facilityType: "Ambulatory Surgery Center (ASC)",
    staffingNeeds: "Allied Health & Diagnostic Imaging",
    urgency: "Standard (2-4 Weeks)",
    details: "Looking for 2 OR circulators and 1 Surgical Tech for block time coverage.",
    status: "new",
    adminNotes: "Reviewing local candidate pool for match.",
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  }
];

let fallbackJobAlerts: JobAlert[] = [];

/** The database is missing, unreachable or refused the request. The message is safe to show. */
export class DatabaseError extends Error {}

function databaseFailed(what: string, error?: unknown): never {
  if (error) console.error(`[db] ${what}:`, error);
  throw new DatabaseError(`${what} because the database didn't respond. Please try again.`);
}

/**
 * The in-memory stores hold sample data for local development only. With a database
 * configured, or in production, they would show visitors jobs and people that don't
 * exist, or lose what was submitted while reporting success.
 */
function assertMemoryAllowed(what: string) {
  if (process.env.NODE_ENV === "production" || isSupabaseConfigured()) databaseFailed(what);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toJob(d: any): Job {
  return {
    id: d.id,
    slug: d.slug,
    title: d.title,
    department: d.department,
    specialty: d.specialty,
    locationCity: d.location_city,
    locationState: d.location_state,
    employmentType: d.employment_type,
    shift: d.shift,
    durationWeeks: d.duration_weeks,
    payRange: d.pay_range,
    description: d.description,
    responsibilities: d.responsibilities || [],
    qualifications: d.qualifications || [],
    benefits: d.benefits || [],
    status: d.status,
    isUrgent: d.is_urgent,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

function toApplication(d: any): Application {
  return {
    id: d.id,
    jobId: d.job_id,
    jobTitle: d.job_title,
    fullName: d.full_name,
    email: d.email,
    phone: d.phone,
    specialty: d.specialty,
    yearsOfExperience: d.years_of_experience,
    primaryLicenseState: d.primary_license_state,
    resumeUrl: d.resume_url,
    resumeFilename: d.resume_filename,
    coverNote: d.cover_note,
    consentGiven: d.consent_given,
    status: d.status,
    adminNotes: d.admin_notes,
    candidateId: d.candidate_id ?? undefined,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

function toInquiry(d: any): FacilityInquiry {
  return {
    id: d.id,
    facilityName: d.facility_name,
    contactName: d.contact_name,
    contactTitle: d.contact_title,
    email: d.email,
    phone: d.phone,
    city: d.city,
    state: d.state,
    facilityType: d.facility_type,
    staffingNeeds: d.staffing_needs,
    urgency: d.urgency,
    details: d.details,
    status: d.status,
    adminNotes: d.admin_notes,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

function toStaff(d: any): StaffUser {
  return {
    id: d.id,
    name: d.name,
    email: d.email,
    password: d.password,
    role: d.role as AdminRole,
    isActive: d.is_active ?? true,
    permissions: normalizePermissions(d.permissions),
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

// ====================================================================
// JOBS
// ====================================================================

export async function getJobs(filters?: Partial<JobFiltersState>): Promise<{ jobs: Job[]; total: number }> {
  if (isSupabaseConfigured() && supabase) {
    let query = supabase.from("jobs").select("*", { count: "exact" }).eq("status", "published");

    if (filters?.department && filters.department !== "all") {
      query = query.eq("department", filters.department);
    }
    if (filters?.specialty && filters.specialty !== "all") {
      query = query.eq("specialty", filters.specialty);
    }
    if (filters?.state && filters.state !== "all") {
      query = query.eq("location_state", filters.state);
    }
    if (filters?.employmentType && filters.employmentType !== "all") {
      query = query.eq("employment_type", filters.employmentType);
    }
    // Each word must appear somewhere, so "Dallas, TX" finds a job with that city and state.
    for (const word of (filters?.search ?? "").split(/[\s,;]+/).slice(0, 8)) {
      const term = searchPattern(word);
      if (!term) continue;
      const columns = ["title", "description", "specialty", "location_city", "location_state"];
      query = query.or(columns.map((c) => `${c}.ilike.*${term}*`).join(","));
    }

    if (filters?.sortBy === "pay") {
      query = query.order("pay_range", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const { data, count, error } = await query;
    if (error || !data) databaseFailed("Jobs could not be loaded", error);
    return { jobs: data.map(toJob), total: count || data.length };
  }

  assertMemoryAllowed("Jobs could not be loaded");
  let list = fallbackJobs.filter((j) => j.status === "published");

  const deptFilter = filters?.department;
  if (deptFilter && deptFilter !== "all") {
    list = list.filter((j) => j.department.toLowerCase() === deptFilter.toLowerCase());
  }
  const specFilter = filters?.specialty;
  if (specFilter && specFilter !== "all") {
    list = list.filter((j) => j.specialty.toLowerCase() === specFilter.toLowerCase());
  }
  const stateFilter = filters?.state;
  if (stateFilter && stateFilter !== "all") {
    list = list.filter((j) => j.locationState.toUpperCase() === stateFilter.toUpperCase());
  }
  const empFilter = filters?.employmentType;
  if (empFilter && empFilter !== "all") {
    list = list.filter((j) => j.employmentType.toLowerCase() === empFilter.toLowerCase());
  }
  if (filters?.search && filters.search.trim() !== "") {
    const words = filters.search.toLowerCase().split(/[\s,;]+/).filter(Boolean);
    list = list.filter((j) => {
      const text = [j.title, j.specialty, j.locationCity, j.locationState, j.description].join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }

  if (filters?.sortBy === "pay") {
    list.sort((a, b) => (b.payRange || "").localeCompare(a.payRange || ""));
  } else {
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  return { jobs: list, total: list.length };
}

export async function getAllJobsAdmin(): Promise<Job[]> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const { data, error } = await adminClient.from("jobs").select("*").order("created_at", { ascending: false });
    if (error || !data) databaseFailed("Jobs could not be loaded", error);
    return data.map(toJob);
  }
  assertMemoryAllowed("Jobs could not be loaded");
  return [...fallbackJobs].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** Any job, published or not. For the staff portal only. */
export async function getJobByIdAdmin(id: string): Promise<Job | null> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    if (!UUID.test(id)) return null;
    const { data, error } = await adminClient.from("jobs").select("*").eq("id", id).maybeSingle();
    if (error) databaseFailed("The job could not be loaded", error);
    return data ? toJob(data) : null;
  }
  assertMemoryAllowed("The job could not be loaded");
  return fallbackJobs.find((j) => j.id === id) || null;
}

export async function getJobBySlug(slug: string): Promise<Job | null> {
  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.from("jobs").select("*").eq("slug", slug).maybeSingle();
    if (error) databaseFailed("The job could not be loaded", error);
    return data ? toJob(data) : null;
  }
  assertMemoryAllowed("The job could not be loaded");
  return fallbackJobs.find((j) => j.slug === slug) || null;
}

export async function getJobById(id: string): Promise<Job | null> {
  if (isSupabaseConfigured() && supabase) {
    // "/apply/general" and mistyped links are simply not jobs; the database would reject them as errors.
    if (!UUID.test(id)) return null;
    const { data, error } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle();
    if (error) databaseFailed("The job could not be loaded", error);
    return data ? toJob(data) : null;
  }
  if (process.env.NODE_ENV === "production") return null;
  return fallbackJobs.find((j) => j.id === id) || null;
}

export async function createJob(jobData: Omit<Job, "id" | "createdAt" | "updatedAt">): Promise<Job> {
  const newJob: Job = {
    ...jobData,
    id: `job-${Date.now()}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isPersisted: false,
  };

  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const { data, error } = await adminClient
      .from("jobs")
      .insert({
        slug: newJob.slug,
        title: newJob.title,
        department: newJob.department,
        specialty: newJob.specialty,
        location_city: newJob.locationCity,
        location_state: newJob.locationState,
        employment_type: newJob.employmentType,
        shift: newJob.shift,
        duration_weeks: newJob.durationWeeks,
        pay_range: newJob.payRange,
        description: newJob.description,
        responsibilities: newJob.responsibilities,
        qualifications: newJob.qualifications,
        benefits: newJob.benefits,
        status: newJob.status,
        is_urgent: newJob.isUrgent,
      })
      .select()
      .single();
    if (error || !data) databaseFailed("The job was not saved", error);
    return { ...newJob, id: data.id, createdAt: data.created_at, updatedAt: data.updated_at, isPersisted: true };
  }

  assertMemoryAllowed("The job was not saved");
  fallbackJobs.unshift(newJob);
  return newJob;
}

export async function updateJobStatus(id: string, status: Job["status"]): Promise<Job | null> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const { data, error } = await adminClient
      .from("jobs")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .maybeSingle();
    if (error) databaseFailed("The job status was not changed", error);
    return data ? { ...toJob(data), isPersisted: true } : null;
  }

  assertMemoryAllowed("The job status was not changed");
  const job = fallbackJobs.find((j) => j.id === id);
  if (!job) return null;
  job.status = status;
  job.updatedAt = new Date().toISOString();
  return { ...job, isPersisted: false };
}

// ====================================================================
// APPLICATIONS
// ====================================================================

export async function submitApplication(
  data: Omit<Application, "id" | "createdAt" | "updatedAt" | "status">
): Promise<Application> {
  const newApp: Application = {
    ...data,
    id: `app-${Date.now()}`,
    status: "new",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isPersisted: false,
  };

  const isUuid = Boolean(data.jobId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.jobId));
  const recordPayload = {
    job_id: isUuid ? data.jobId : null,
    job_title: data.jobTitle,
    full_name: data.fullName,
    email: data.email,
    phone: data.phone,
    specialty: data.specialty,
    years_of_experience: data.yearsOfExperience,
    primary_license_state: data.primaryLicenseState || null,
    resume_url: data.resumeUrl || null,
    resume_filename: data.resumeFilename || null,
    cover_note: data.coverNote || null,
    consent_given: data.consentGiven,
    status: "new" as const,
  };

  // Secure server-side insertion: use admin client if configured to bypass RLS SELECT restriction on RETURNING clause
  if (isSupabaseAdminConfigured()) {
    const adminClient = getSupabaseAdmin();
    if (adminClient) {
      try {
        const { data: dbData, error } = await adminClient
          .from("applications")
          .insert(recordPayload)
          .select()
          .single();

        if (!error && dbData) {
          return {
            ...newApp,
            id: dbData.id,
            createdAt: dbData.created_at,
            updatedAt: dbData.updated_at,
            isPersisted: true,
          };
        }
        if (error) {
          console.warn("Supabase admin application insert error:", error);
        }
      } catch (e) {
        console.warn("Error inserting application to Supabase via admin client:", e);
      }
    }
  } else if (isSupabaseConfigured() && supabase) {
    // If only public anon client is configured, insert WITHOUT .select() to prevent RLS returning policy violation
    try {
      const { error } = await supabase.from("applications").insert(recordPayload);

      if (!error) {
        return {
          ...newApp,
          isPersisted: true,
        };
      }
      if (error) {
        console.warn("Supabase anon application insert error:", error);
      }
    } catch (e) {
      console.warn("Error inserting application to Supabase via anon client:", e);
    }
  }

  assertMemoryAllowed("The application could not be saved");
  fallbackApplications.unshift(newApp);
  return newApp;
}

export async function getApplications(statusFilter?: string): Promise<Application[]> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    let query = adminClient.from("applications").select("*").order("created_at", { ascending: false });
    if (statusFilter && statusFilter !== "all") query = query.eq("status", statusFilter);
    const { data, error } = await query;
    if (error || !data) databaseFailed("Applications could not be loaded", error);
    return data.map(toApplication);
  }

  assertMemoryAllowed("Applications could not be loaded");
  let list = [...fallbackApplications];
  if (statusFilter && statusFilter !== "all") {
    list = list.filter((a) => a.status === statusFilter);
  }
  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function updateApplicationStatus(
  id: string,
  status: ApplicationStatus,
  adminNotes?: string
): Promise<Application | null> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const updates: any = { status, updated_at: new Date().toISOString() };
    if (adminNotes !== undefined) updates.admin_notes = adminNotes;
    const { data, error } = await adminClient.from("applications").update(updates).eq("id", id).select().maybeSingle();
    if (error) databaseFailed("The application status was not changed", error);
    return data ? toApplication(data) : null;
  }

  assertMemoryAllowed("The application status was not changed");
  const app = fallbackApplications.find((a) => a.id === id);
  if (!app) return null;
  app.status = status;
  if (adminNotes !== undefined) app.adminNotes = adminNotes;
  app.updatedAt = new Date().toISOString();
  return app;
}

// ====================================================================
// FACILITY INQUIRIES
// ====================================================================

export async function submitFacilityInquiry(
  data: Omit<FacilityInquiry, "id" | "createdAt" | "updatedAt" | "status">
): Promise<FacilityInquiry> {
  const newInq: FacilityInquiry = {
    ...data,
    id: `inq-${Date.now()}`,
    status: "new",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isPersisted: false,
  };

  const recordPayload = {
    facility_name: data.facilityName,
    contact_name: data.contactName,
    contact_title: data.contactTitle || null,
    email: data.email,
    phone: data.phone,
    city: data.city,
    state: data.state,
    facility_type: data.facilityType,
    staffing_needs: data.staffingNeeds,
    urgency: data.urgency,
    details: data.details || null,
    status: "new" as const,
  };

  // Secure server-side insertion: use admin client if configured to bypass RLS SELECT restriction on RETURNING clause
  if (isSupabaseAdminConfigured()) {
    const adminClient = getSupabaseAdmin();
    if (adminClient) {
      try {
        const { data: dbData, error } = await adminClient
          .from("facility_inquiries")
          .insert(recordPayload)
          .select()
          .single();

        if (!error && dbData) {
          return {
            ...newInq,
            id: dbData.id,
            createdAt: dbData.created_at,
            updatedAt: dbData.updated_at,
            isPersisted: true,
          };
        }
        if (error) {
          console.warn("Supabase admin facility inquiry insert error:", error);
        }
      } catch (e) {
        console.warn("Error inserting facility inquiry to Supabase via admin client:", e);
      }
    }
  } else if (isSupabaseConfigured() && supabase) {
    // If only public anon client is configured, insert WITHOUT .select() to prevent RLS returning policy violation
    try {
      const { error } = await supabase.from("facility_inquiries").insert(recordPayload);

      if (!error) {
        return {
          ...newInq,
          isPersisted: true,
        };
      }
      if (error) {
        console.warn("Supabase anon facility inquiry insert error:", error);
      }
    } catch (e) {
      console.warn("Error inserting facility inquiry to Supabase via anon client:", e);
    }
  }

  assertMemoryAllowed("The facility inquiry could not be saved");
  fallbackFacilityInquiries.unshift(newInq);
  return newInq;
}

export async function getFacilityInquiries(statusFilter?: string): Promise<FacilityInquiry[]> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    let query = adminClient.from("facility_inquiries").select("*").order("created_at", { ascending: false });
    if (statusFilter && statusFilter !== "all") query = query.eq("status", statusFilter);
    const { data, error } = await query;
    if (error || !data) databaseFailed("Facility orders could not be loaded", error);
    return data.map(toInquiry);
  }

  assertMemoryAllowed("Facility orders could not be loaded");
  let list = [...fallbackFacilityInquiries];
  if (statusFilter && statusFilter !== "all") {
    list = list.filter((i) => i.status === statusFilter);
  }
  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function updateFacilityInquiryStatus(
  id: string,
  status: FacilityInquiryStatus,
  adminNotes?: string
): Promise<FacilityInquiry | null> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const updates: any = { status, updated_at: new Date().toISOString() };
    if (adminNotes !== undefined) updates.admin_notes = adminNotes;
    const { data, error } = await adminClient.from("facility_inquiries").update(updates).eq("id", id).select().maybeSingle();
    if (error) databaseFailed("The facility order status was not changed", error);
    return data ? toInquiry(data) : null;
  }

  assertMemoryAllowed("The facility order status was not changed");
  const inq = fallbackFacilityInquiries.find((i) => i.id === id);
  if (!inq) return null;
  inq.status = status;
  if (adminNotes !== undefined) inq.adminNotes = adminNotes;
  inq.updatedAt = new Date().toISOString();
  return inq;
}

// ====================================================================
// JOB ALERTS
// ====================================================================

export async function subscribeJobAlert(
  email: string,
  specialty?: string,
  state?: string,
  employmentType?: string
): Promise<{ success: boolean; message: string; isPersisted?: boolean }> {
  if (!email || !email.includes("@")) {
    return { success: false, message: "A valid email address is required.", isPersisted: false };
  }

  const newAlert: JobAlert = {
    id: `alert-${Date.now()}`,
    email,
    specialty,
    state,
    employmentType,
    isActive: true,
    unsubscribeToken: Math.random().toString(36).substring(2, 15),
    isPersisted: false,
    createdAt: new Date().toISOString(),
  };

  let isPersisted = false;

  if (isSupabaseAdminConfigured()) {
    const adminClient = getSupabaseAdmin();
    if (adminClient) {
      try {
        const { error } = await adminClient.from("job_alerts").insert({
          email,
          specialty,
          state,
          employment_type: employmentType,
          is_active: true,
        });
        if (!error) isPersisted = true;
        else console.warn("Supabase admin alert insert error:", error);
      } catch (e) {
        console.warn("Supabase admin alert exception:", e);
      }
    }
  } else if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from("job_alerts").insert({
        email,
        specialty,
        state,
        employment_type: employmentType,
        is_active: true,
      });
      if (!error) isPersisted = true;
      else console.warn("Supabase anon alert insert error:", error);
    } catch (e) {
      console.warn("Supabase anon alert exception:", e);
    }
  }

  newAlert.isPersisted = isPersisted;
  if (!isPersisted) {
    assertMemoryAllowed("The job alert could not be saved");
    fallbackJobAlerts.push(newAlert);
  }
  return {
    success: true,
    isPersisted,
    message: "Thank you for subscribing. You will receive notifications when matching opportunities become available.",
  };
}

// ====================================================================
// DATA LAYER STATUS PROBE
// ====================================================================

export interface DataLayerStatus {
  isConfigured: boolean;
  isAdminConfigured: boolean;
  mode: "database" | "fallback" | "error";
  message: string;
  details?: string;
}

export async function getDataLayerStatus(): Promise<DataLayerStatus> {
  if (!isSupabaseConfigured()) {
    return {
      isConfigured: false,
      isAdminConfigured: false,
      mode: "fallback",
      message: "In-Memory Fallback Mode",
      details: "Supabase unconfigured • Data transient in RAM",
    };
  }

  try {
    const client = isSupabaseAdminConfigured() ? getSupabaseAdmin() : supabase;
    if (!client) {
      return {
        isConfigured: true,
        isAdminConfigured: false,
        mode: "fallback",
        message: "Client Init Failed",
        details: "Falling back to in-memory dataset.",
      };
    }

    // Safe, non-destructive check against the jobs table
    const { error } = await client.from("jobs").select("id", { count: "exact", head: true });
    if (error) {
      return {
        isConfigured: true,
        isAdminConfigured: isSupabaseAdminConfigured(),
        mode: "error",
        message: "Database Error",
        details: error.message || "Table check failed. Ensure schema migrations were executed in Supabase SQL editor.",
      };
    }

    return {
      isConfigured: true,
      isAdminConfigured: isSupabaseAdminConfigured(),
      mode: "database",
      message: "Supabase Connected",
      details: isSupabaseAdminConfigured()
        ? "PostgreSQL database & service-role storage active."
        : "PostgreSQL public anon connection active.",
    };
  } catch (err: any) {
    return {
      isConfigured: true,
      isAdminConfigured: isSupabaseAdminConfigured(),
      mode: "error",
      message: "Connection Error",
      details: err?.message || "Failed to reach Supabase endpoint.",
    };
  }
}

// ====================================================================
// STAFF USERS & PERMISSIONS STORE
// ====================================================================

export { DEFAULT_STAFF_PERMISSIONS };

let fallbackStaffUsers: StaffUser[] = [];

export async function getStaffUsers(): Promise<StaffUser[]> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const { data, error } = await adminClient.from("staff_users").select("*").order("created_at", { ascending: false });
    if (error || !data) databaseFailed("Staff accounts could not be loaded", error);
    return data.map(toStaff);
  }

  assertMemoryAllowed("Staff accounts could not be loaded");
  return [...fallbackStaffUsers].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getStaffUserById(id: string): Promise<StaffUser | null> {
  const all = await getStaffUsers();
  return all.find(s => s.id === id) || null;
}

export async function getStaffUserByEmail(email: string): Promise<StaffUser | null> {
  const normEmail = email.trim().toLowerCase();
  const all = await getStaffUsers();
  return all.find(s => s.email.trim().toLowerCase() === normEmail) || null;
}

export async function createStaffUser(
  data: Omit<StaffUser, "id" | "createdAt" | "updatedAt">
): Promise<StaffUser> {
  const newUser: StaffUser = {
    id: `staff-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    password: data.password || "",
    role: data.role || "staff_admin",
    isActive: data.isActive ?? true,
    permissions: data.permissions || DEFAULT_STAFF_PERMISSIONS,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const { data: row, error } = await adminClient
      .from("staff_users")
      .insert({
        name: newUser.name,
        email: newUser.email,
        password: newUser.password,
        role: newUser.role,
        is_active: newUser.isActive,
        permissions: newUser.permissions,
      })
      .select()
      .single();
    if (error || !row) databaseFailed("The staff account was not created", error);
    return toStaff(row);
  }

  assertMemoryAllowed("The staff account was not created");
  fallbackStaffUsers = [newUser, ...fallbackStaffUsers];
  return newUser;
}

export async function updateStaffUser(
  id: string,
  updates: Partial<StaffUser>
): Promise<StaffUser | null> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const payload: Record<string, any> = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.email !== undefined) payload.email = updates.email.toLowerCase();
    if (updates.password !== undefined) payload.password = updates.password;
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.isActive !== undefined) payload.is_active = updates.isActive;
    if (updates.permissions !== undefined) payload.permissions = updates.permissions;

    const { data, error } = await adminClient.from("staff_users").update(payload).eq("id", id).select().maybeSingle();
    if (error) databaseFailed("The staff account was not changed", error);
    return data ? toStaff(data) : null;
  }

  assertMemoryAllowed("The staff account was not changed");
  const idx = fallbackStaffUsers.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  fallbackStaffUsers[idx] = { ...fallbackStaffUsers[idx], ...updates, updatedAt: new Date().toISOString() };
  return fallbackStaffUsers[idx];
}

export async function deleteStaffUser(id: string): Promise<boolean> {
  const adminClient = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;
  if (adminClient) {
    const { error } = await adminClient.from("staff_users").delete().eq("id", id);
    if (error) databaseFailed("The staff account was not removed", error);
    return true;
  }

  assertMemoryAllowed("The staff account was not removed");
  fallbackStaffUsers = fallbackStaffUsers.filter((s) => s.id !== id);
  return true;
}
