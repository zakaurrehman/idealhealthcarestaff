import type { CandidateSource, CandidateStatus, ReferralRewardStatus, ReferralStatus } from "@/types";
import { SPECIALTIES } from "./constants";

/** Registration offers every job specialty plus a catch-all. */
export const CANDIDATE_SPECIALTIES = [...SPECIALTIES, "Other Clinical Specialty"];

/** Suggestions only — candidates can type their own subspecialty. */
export const SUBSPECIALTY_SUGGESTIONS: Record<string, string[]> = {
  "ICU / Critical Care RN": [
    "Medical ICU (MICU)",
    "Surgical ICU (SICU)",
    "Neuro ICU",
    "Trauma ICU",
    "Burn ICU",
    "Pediatric ICU (PICU)",
    "Neonatal ICU (NICU)",
  ],
  "Emergency Room (ER) RN": ["Level I Trauma", "Level II Trauma", "Pediatric ER", "Freestanding ER", "Triage"],
  "Medical Surgical (Med/Surg) RN": ["Orthopedics", "Oncology", "Post-Surgical", "Bariatrics", "Medical-Surgical Telemetry"],
  "Telemetry RN": ["Cardiac Step-Down", "Progressive Care (PCU)", "Intermediate Care (IMCU)"],
  "Operating Room (OR) RN": ["Circulator", "Scrub", "Cardiovascular OR", "Robotics", "PACU", "Pre-Op"],
  "Labor & Delivery (L&D) RN": ["Antepartum", "Postpartum", "Mother-Baby", "High-Risk OB"],
  "Cardiovascular ICU (CVICU) RN": ["Open Heart Recovery", "ECMO", "Cardiac Transplant", "LVAD"],
  "Physical Therapist (PT)": ["Acute Care", "Outpatient Orthopedics", "Neuro Rehab", "Home Health", "Skilled Nursing"],
  "Occupational Therapist (OT)": ["Acute Care", "Hand Therapy", "Pediatrics", "Inpatient Rehab"],
  "Radiologic Technologist (Rad Tech)": ["CT", "MRI", "Mammography", "Interventional Radiology", "Cath Lab"],
  "Respiratory Therapist (RRT)": ["Adult Critical Care", "Neonatal/Pediatric", "Pulmonary Function", "Sleep Lab"],
  "Medical Laboratory Scientist (MLS)": ["Blood Bank", "Microbiology", "Chemistry", "Hematology"],
  "Certified Registered Nurse Anesthetist (CRNA)": ["Cardiac Anesthesia", "Obstetric Anesthesia", "Pediatric Anesthesia"],
  "Nurse Practitioner (NP) - Acute Care": ["Hospitalist", "Critical Care", "Emergency", "Cardiology"],
};

export const LICENSE_TYPES = [
  "Registered Nurse (RN)",
  "Licensed Practical / Vocational Nurse (LPN/LVN)",
  "Nurse Practitioner / APRN",
  "CRNA",
  "Physical Therapist (PT)",
  "Physical Therapist Assistant (PTA)",
  "Occupational Therapist (OT)",
  "Certified Occupational Therapy Assistant (COTA)",
  "Speech-Language Pathologist (SLP)",
  "Respiratory Therapist (RRT/CRT)",
  "Radiologic Technologist (ARRT)",
  "Medical Laboratory Scientist",
  "Other Professional License",
];
export const NO_LICENSE = "Not applicable";

export const CERTIFICATIONS = [
  "BLS",
  "ACLS",
  "PALS",
  "NRP",
  "TNCC",
  "ENPC",
  "CCRN",
  "CEN",
  "CNOR",
  "PCCN",
  "RNC-OB",
  "STABLE",
  "NIHSS",
  "AWHONN Fetal Monitoring",
  "ARRT",
  "RRT",
];

/** Vercel rejects request bodies over 4.5MB, so uploads stay safely below that. */
export const MAX_RESUME_BYTES = 4 * 1024 * 1024;
export const RESUME_EXTENSIONS = ["pdf", "doc", "docx"];

export const SHIFT_OPTIONS = ["Day", "Night", "Rotating", "Flexible"];
export const EMPLOYMENT_PREFERENCES = ["Travel", "Contract", "Permanent", "Per Diem"];

/** Availability buckets; the server turns these into an expected start date when none is given. */
export const AVAILABILITY_OPTIONS: { label: string; days: number }[] = [
  { label: "Immediately", days: 0 },
  { label: "Within 2 weeks", days: 14 },
  { label: "Within 30 days", days: 30 },
  { label: "Within 60 days", days: 60 },
  { label: "More than 60 days", days: 90 },
];

export const REFERRAL_RELATIONSHIPS = ["Colleague / coworker", "Former coworker", "Friend", "Family member", "Other"];

type Tone = "teal" | "coral" | "neutral" | "amber" | "violet" | "rose";

export const CANDIDATE_STATUSES: { value: CandidateStatus; label: string; tone: Tone }[] = [
  { value: "new", label: "New", tone: "coral" },
  { value: "contacted", label: "Contacted", tone: "amber" },
  { value: "screened", label: "Screened", tone: "violet" },
  { value: "qualified", label: "Qualified", tone: "teal" },
  { value: "submitted", label: "Submitted", tone: "teal" },
  { value: "interviewed", label: "Interviewed", tone: "violet" },
  { value: "placed", label: "Placed", tone: "teal" },
  { value: "archived", label: "Archived", tone: "neutral" },
];

export const CANDIDATE_SOURCES: { value: CandidateSource; label: string }[] = [
  { value: "registration", label: "Talent network sign-up" },
  { value: "application", label: "Job application" },
  { value: "referral", label: "Referral" },
];

export const REFERRAL_STATUSES: { value: ReferralStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "in_progress", label: "In progress" },
  { value: "placed", label: "Placed" },
  { value: "closed", label: "Closed" },
];

export const REWARD_STATUSES: { value: ReferralRewardStatus; label: string }[] = [
  { value: "not_eligible", label: "Not yet eligible" },
  { value: "eligible", label: "Reward to review" },
  { value: "paid", label: "Reward paid" },
];

export const TONE_CLASSES: Record<Tone, string> = {
  teal: "bg-brand-soft text-brand-ink ring-brand/20",
  coral: "bg-accent-soft text-accent-ink ring-accent/25",
  neutral: "bg-surface-2 text-ink-2 ring-line",
  amber: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-300/20",
  violet: "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-400/10 dark:text-violet-200 dark:ring-violet-300/20",
  rose: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-400/10 dark:text-rose-200 dark:ring-rose-300/20",
};

export function statusMeta(status: CandidateStatus) {
  return CANDIDATE_STATUSES.find((s) => s.value === status) ?? CANDIDATE_STATUSES[0];
}

/** Active only when an expiry date is on file and it has not passed. */
export function isLicenseActive(expiration?: string): boolean {
  if (!expiration) return false;
  return expiration >= new Date().toISOString().slice(0, 10);
}
