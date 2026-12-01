export type JobDepartment =
  | 'Nursing'
  | 'Allied Health'
  | 'Therapy'
  | 'Advanced Practice'
  | 'Healthcare Administration';

export type EmploymentType =
  | 'Travel Contract'
  | 'Per Diem'
  | 'Permanent / Direct Hire'
  | 'Local Contract';

export type JobStatus = 'draft' | 'published' | 'closed' | 'archived';

export interface Job {
  id: string;
  slug: string;
  title: string;
  department: JobDepartment;
  specialty: string;
  locationCity: string;
  locationState: string;
  employmentType: EmploymentType;
  shift: string;
  durationWeeks?: number;
  payRange?: string;
  description: string;
  responsibilities: string[];
  qualifications: string[];
  benefits: string[];
  status: JobStatus;
  isUrgent: boolean;
  isPersisted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ApplicationStatus =
  | 'new'
  | 'reviewed'
  | 'contacted'
  | 'screening'
  | 'placed'
  | 'archived';

export interface Application {
  id: string;
  jobId: string;
  jobTitle: string;
  fullName: string;
  email: string;
  phone: string;
  specialty: string;
  yearsOfExperience: string;
  primaryLicenseState?: string;
  resumeUrl?: string;
  resumeFilename?: string;
  coverNote?: string;
  consentGiven: boolean;
  status: ApplicationStatus;
  adminNotes?: string;
  candidateId?: string;
  isPersisted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FacilityInquiryStatus =
  | 'new'
  | 'contacted'
  | 'in_discussion'
  | 'agreement_sent'
  | 'active_client'
  | 'closed';

export interface FacilityInquiry {
  id: string;
  facilityName: string;
  contactName: string;
  contactTitle?: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  facilityType: string;
  staffingNeeds: string;
  urgency: string;
  details?: string;
  status: FacilityInquiryStatus;
  adminNotes?: string;
  isPersisted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface JobAlert {
  id: string;
  email: string;
  specialty?: string;
  state?: string;
  employmentType?: string;
  isActive: boolean;
  unsubscribeToken: string;
  isPersisted?: boolean;
  createdAt: string;
}

export interface JobFiltersState {
  search: string;
  department: string;
  specialty: string;
  state: string;
  employmentType: string;
  sortBy: 'newest' | 'pay';
}

// ====================================================================
// ADMIN ROLES & STAFF PERMISSIONS
// ====================================================================

export type AdminRole = "super_admin" | "staff_admin";

export interface StaffPermissions {
  dashboard: boolean;
  jobs: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
  };
  applications: {
    view: boolean;
    edit: boolean;
    delete: boolean;
  };
  facilities: {
    view: boolean;
    edit: boolean;
    delete: boolean;
  };
  candidates: {
    view: boolean;
    edit: boolean;
    delete: boolean;
  };
  referrals: {
    view: boolean;
    edit: boolean;
  };
  analytics: boolean;
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: AdminRole;
  isActive: boolean;
  permissions: StaffPermissions;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSession {
  role: AdminRole;
  email?: string;
  name?: string;
  staffId?: string;
  permissions: StaffPermissions;
}

// ====================================================================
// TALENT POOL, REFERRALS & RECRUITER ATS
// ====================================================================

export type CandidateStatus =
  | 'new'
  | 'contacted'
  | 'screened'
  | 'qualified'
  | 'submitted'
  | 'interviewed'
  | 'placed'
  | 'archived';

export type CandidateSource = 'registration' | 'application' | 'referral' | 'recruiter';

export interface Candidate {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  specialty: string;
  subspecialty?: string;
  yearsExperience: number;
  currentState?: string;
  currentCity?: string;
  preferredStates: string[];
  preferredCities?: string;
  licenseType?: string;
  licenseState?: string;
  licenseNumber?: string;
  /** YYYY-MM-DD */
  licenseExpiration?: string;
  compactLicense: boolean;
  certifications: string[];
  skills?: string;
  preferredShift?: string;
  employmentPreferences: string[];
  availability?: string;
  /** YYYY-MM-DD */
  availableFrom?: string;
  willingToRelocate: boolean;
  resumePath?: string;
  resumeFilename?: string;
  source: CandidateSource;
  status: CandidateStatus;
  assignedTo?: string;
  assignedName?: string;
  nextFollowUpAt?: string;
  lastContactedAt?: string;
  profileComplete: boolean;
  consentGiven: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CandidateActivityType =
  | 'note'
  | 'call'
  | 'email'
  | 'sms'
  | 'meeting'
  | 'status_change'
  | 'assignment'
  | 'follow_up'
  | 'profile_update'
  | 'application'
  | 'referral';

export interface CandidateActivity {
  id: string;
  candidateId: string;
  type: CandidateActivityType;
  body?: string;
  meta: Record<string, string | number | boolean | null>;
  authorId?: string;
  authorName?: string;
  createdAt: string;
}

export type ReferralStatus = 'new' | 'contacted' | 'in_progress' | 'placed' | 'closed';
export type ReferralRewardStatus = 'not_eligible' | 'eligible' | 'paid';

export interface Referral {
  id: string;
  referrerName: string;
  referrerEmail: string;
  referrerPhone?: string;
  referrerRelationship?: string;
  referredName: string;
  referredEmail: string;
  referredPhone: string;
  referredSpecialty?: string;
  referredState?: string;
  notes?: string;
  resumePath?: string;
  resumeFilename?: string;
  candidateId?: string;
  status: ReferralStatus;
  rewardStatus: ReferralRewardStatus;
  rewardPaidAt?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateFilters {
  q?: string;
  specialty?: string;
  subspecialty?: string;
  /** Matches current state or any preferred state. */
  state?: string;
  city?: string;
  minYears?: number;
  licenseState?: string;
  activeLicense?: boolean;
  certifications?: string[];
  /** Available to start within this many days. */
  availableWithinDays?: number;
  employment?: string;
  shift?: string;
  relocate?: boolean;
  /** "active" = every status except archived. */
  status?: CandidateStatus | 'active' | 'all';
  /** Staff id, "super_admin", "unassigned", or "me". */
  assignedTo?: string;
  followUpDue?: boolean;
  source?: CandidateSource;
  sort?: 'newest' | 'experience' | 'follow_up' | 'name';
  page?: number;
}

export interface CandidateMatch {
  candidate: Candidate;
  score: number;
  reasons: string[];
}
