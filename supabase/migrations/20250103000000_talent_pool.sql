-- ====================================================================
-- Ideal Healthcare Staffing - Talent Pool, Referrals & Recruiter ATS
-- Safe to run more than once.
-- ====================================================================

-- 1. CANDIDATES (one profile per email address)
CREATE TABLE IF NOT EXISTS public.candidates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,              -- always stored lower-case
    phone TEXT NOT NULL,
    specialty TEXT NOT NULL,
    subspecialty TEXT,
    years_experience INTEGER NOT NULL DEFAULT 0 CHECK (years_experience BETWEEN 0 AND 60),
    current_state TEXT,
    current_city TEXT,
    preferred_states TEXT[] NOT NULL DEFAULT '{}',
    preferred_cities TEXT,
    license_type TEXT,
    license_state TEXT,
    license_number TEXT,
    license_expiration DATE,
    compact_license BOOLEAN NOT NULL DEFAULT false,
    certifications TEXT[] NOT NULL DEFAULT '{}',
    skills TEXT,
    preferred_shift TEXT,
    employment_preferences TEXT[] NOT NULL DEFAULT '{}',
    availability TEXT,
    available_from DATE,
    willing_to_relocate BOOLEAN NOT NULL DEFAULT false,
    resume_path TEXT,
    resume_filename TEXT,
    source TEXT NOT NULL DEFAULT 'registration'
        CHECK (source IN ('registration', 'application', 'referral', 'recruiter')),
    status TEXT NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'contacted', 'screened', 'qualified', 'submitted', 'interviewed', 'placed', 'archived')),
    assigned_to TEXT,                         -- staff_users.id, or 'super_admin'
    assigned_name TEXT,
    next_follow_up_at TIMESTAMP WITH TIME ZONE,
    last_contacted_at TIMESTAMP WITH TIME ZONE,
    profile_complete BOOLEAN NOT NULL DEFAULT false,
    consent_given BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_candidates_specialty ON public.candidates (specialty);
CREATE INDEX IF NOT EXISTS idx_candidates_status ON public.candidates (status);
CREATE INDEX IF NOT EXISTS idx_candidates_assigned_to ON public.candidates (assigned_to);
CREATE INDEX IF NOT EXISTS idx_candidates_current_state ON public.candidates (current_state);
CREATE INDEX IF NOT EXISTS idx_candidates_license_state ON public.candidates (license_state);
CREATE INDEX IF NOT EXISTS idx_candidates_years ON public.candidates (years_experience);
CREATE INDEX IF NOT EXISTS idx_candidates_available_from ON public.candidates (available_from);
CREATE INDEX IF NOT EXISTS idx_candidates_follow_up ON public.candidates (next_follow_up_at);
CREATE INDEX IF NOT EXISTS idx_candidates_created_at ON public.candidates (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_candidates_certifications ON public.candidates USING GIN (certifications);
CREATE INDEX IF NOT EXISTS idx_candidates_preferred_states ON public.candidates USING GIN (preferred_states);
CREATE INDEX IF NOT EXISTS idx_candidates_employment ON public.candidates USING GIN (employment_preferences);

-- 2. CANDIDATE ACTIVITY (notes, calls, status changes, follow-ups)
CREATE TABLE IF NOT EXISTS public.candidate_activities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    candidate_id UUID NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN (
        'note', 'call', 'email', 'sms', 'meeting',
        'status_change', 'assignment', 'follow_up',
        'profile_update', 'application', 'referral'
    )),
    body TEXT,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    author_id TEXT,
    author_name TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_candidate_activities_candidate ON public.candidate_activities (candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_candidate_activities_type ON public.candidate_activities (type, created_at DESC);

-- 3. REFERRALS
CREATE TABLE IF NOT EXISTS public.referrals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    referrer_name TEXT NOT NULL,
    referrer_email TEXT NOT NULL,
    referrer_phone TEXT,
    referrer_relationship TEXT,
    referred_name TEXT NOT NULL,
    referred_email TEXT NOT NULL,
    referred_phone TEXT NOT NULL,
    referred_specialty TEXT,
    referred_state TEXT,
    notes TEXT,
    resume_path TEXT,
    resume_filename TEXT,
    candidate_id UUID REFERENCES public.candidates(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'contacted', 'in_progress', 'placed', 'closed')),
    reward_status TEXT NOT NULL DEFAULT 'not_eligible'
        CHECK (reward_status IN ('not_eligible', 'eligible', 'paid')),
    reward_paid_at TIMESTAMP WITH TIME ZONE,
    admin_notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_referrals_status ON public.referrals (status);
CREATE INDEX IF NOT EXISTS idx_referrals_candidate ON public.referrals (candidate_id);
CREATE INDEX IF NOT EXISTS idx_referrals_created_at ON public.referrals (created_at DESC);

-- 4. LINK APPLICATIONS TO CANDIDATE PROFILES
ALTER TABLE public.applications
    ADD COLUMN IF NOT EXISTS candidate_id UUID REFERENCES public.candidates(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_applications_candidate ON public.applications (candidate_id);

-- 5. ROW LEVEL SECURITY: no policies, so only the server-side service role
-- (used by validated Server Actions) can read or write candidate data.
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

-- 6. BACKFILL: every past applicant becomes a talent-pool profile
INSERT INTO public.candidates (
    full_name, email, phone, specialty, years_experience, license_state,
    resume_path, resume_filename, source, consent_given, created_at, updated_at
)
SELECT DISTINCT ON (lower(a.email))
    a.full_name,
    lower(a.email),
    a.phone,
    a.specialty,
    LEAST(COALESCE(substring(a.years_of_experience FROM '(\d+)')::int, 0), 60),
    a.primary_license_state,
    CASE
        WHEN a.resume_url LIKE 'resumes/%' AND a.resume_url NOT LIKE 'resumes/local/%' THEN a.resume_url
    END,
    a.resume_filename,
    'application',
    a.consent_given,
    a.created_at,
    a.updated_at
FROM public.applications a
ORDER BY lower(a.email), a.created_at DESC
ON CONFLICT (email) DO NOTHING;

UPDATE public.applications a
SET candidate_id = c.id
FROM public.candidates c
WHERE a.candidate_id IS NULL AND lower(a.email) = c.email;

-- Make the API pick up the new tables straight away.
NOTIFY pgrst, 'reload schema';
