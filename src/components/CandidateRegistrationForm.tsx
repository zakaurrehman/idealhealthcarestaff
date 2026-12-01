"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, Loader2, Lock, X } from "lucide-react";
import { submitCandidateRegistration } from "@/app/actions/talent";
import ResumeField from "@/components/ResumeField";
import { US_STATES } from "@/lib/constants";
import {
  AVAILABILITY_OPTIONS,
  CANDIDATE_SPECIALTIES,
  CERTIFICATIONS,
  EMPLOYMENT_PREFERENCES,
  LICENSE_TYPES,
  NO_LICENSE,
  SHIFT_OPTIONS,
  SUBSPECIALTY_SUGGESTIONS,
} from "@/lib/talent-options";

const STEPS = ["Contact", "Clinical profile", "License", "Preferences & CV"];

/** Which step each server-validated field lives on. */
const FIELD_STEP: Record<string, number> = {
  specialty: 1,
  yearsExperience: 1,
  licenseType: 2,
  licenseState: 2,
  licenseNumber: 2,
  licenseExpiration: 2,
  preferredStates: 3,
  preferredShift: 3,
  employmentPreferences: 3,
  availability: 3,
  availableFrom: 3,
  willingToRelocate: 3,
  resume: 3,
  consent: 3,
};

const stateName = (code: string) => US_STATES.find((s) => s.code === code)?.name ?? code;

function Pill({
  type,
  name,
  value,
  label = value,
  required,
}: {
  type: "checkbox" | "radio";
  name: string;
  value: string;
  label?: string;
  required?: boolean;
}) {
  return (
    <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink-2 transition-colors hover:border-brand/50 has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:text-brand-ink has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/20">
      <input type={type} name={name} value={value} required={required} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      <Check className="hidden h-3.5 w-3.5 peer-checked:block" strokeWidth={3} aria-hidden />
      {label}
    </label>
  );
}

export default function CandidateRegistrationForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [resume, setResume] = useState<File | null>(null);
  const [specialty, setSpecialty] = useState("");
  const [licenseType, setLicenseType] = useState("");
  const [states, setStates] = useState<string[]>([]);
  const licensed = licenseType !== NO_LICENSE;

  const goTo = (next: number) => {
    setStep(next);
    topRef.current?.scrollIntoView({ block: "start" });
  };

  /** Returns a problem on the given step, focusing the first invalid input. */
  const checkStep = (index: number): string | null => {
    const fieldset = formRef.current?.querySelector<HTMLFieldSetElement>(`fieldset[data-step="${index}"]`);
    for (const el of fieldset?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? []) {
      if (el.checkValidity()) continue;
      // A hidden step must be shown before its input can take focus.
      requestAnimationFrame(() => el.reportValidity());
      return "Please complete the highlighted field.";
    }
    if (index === 3) {
      const fd = new FormData(formRef.current!);
      if (!states.length) return "Please add at least one state you would like to work in.";
      if (!fd.getAll("employmentPreferences").length) return "Please choose at least one employment type.";
      if (!resume) return "Please attach your CV or resume.";
    }
    return null;
  };

  const next = () => {
    const problem = checkStep(step);
    setError(problem);
    if (!problem) goTo(step + 1);
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (step < STEPS.length - 1) return next();

    for (let i = 0; i < STEPS.length; i++) {
      const problem = checkStep(i);
      if (problem) {
        setError(problem);
        if (i !== step) goTo(i);
        return;
      }
    }

    setError(null);
    setSubmitting(true);
    const fd = new FormData(e.currentTarget);
    fd.set("resume", resume!);
    try {
      const res = await submitCandidateRegistration(fd);
      if (res.success) {
        setDone(true);
        topRef.current?.scrollIntoView({ block: "start" });
      } else {
        setError(res.error ?? "Please check your details and try again.");
        goTo(res.field ? FIELD_STEP[res.field] ?? 0 : step);
      }
    } catch {
      setError("We couldn't reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div ref={topRef} role="status" className="scroll-mt-28 rounded-[1.75rem] border border-line bg-surface p-8 text-center shadow-soft sm:p-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
          <CheckCircle2 className="h-8 w-8" aria-hidden />
        </div>
        <h2 className="mt-5 font-display text-2xl font-medium text-ink">You&apos;re in our talent network</h2>
        <p className="mx-auto mt-3 max-w-md leading-relaxed text-ink-2">
          Your profile and CV are with our recruitment team. We&apos;ll contact you when a role fits your specialty,
          license and preferences.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/jobs" className="btn-accent">
            Browse open jobs
          </Link>
          <Link href="/refer" className="btn-secondary">
            Refer a colleague
          </Link>
        </div>
      </div>
    );
  }

  const fieldsetProps = (index: number) => ({
    "data-step": index,
    hidden: step !== index,
    className: "rise mt-8 [&[hidden]]:hidden",
    style: { "--rise": "14px" } as React.CSSProperties,
  });

  return (
    <div ref={topRef} className="scroll-mt-28">
      <form
        ref={formRef}
        onSubmit={onSubmit}
        noValidate
        className="rounded-[1.75rem] border border-line bg-surface p-6 shadow-soft sm:p-10"
      >
        <ol className="grid grid-cols-4 gap-2" aria-label="Registration steps">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined}>
              <span className="block h-1.5 overflow-hidden rounded-full bg-line">
                <span
                  className="block h-full origin-left rounded-full bg-brand transition-transform duration-500"
                  style={{ transform: `scaleX(${i <= step ? 1 : 0})` }}
                />
              </span>
              <span className={`mt-2 hidden text-xs font-semibold sm:block ${i <= step ? "text-brand-ink" : "text-ink-3"}`}>{label}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-ink-3">
          Step {step + 1} of {STEPS.length}: <span className="font-semibold text-ink">{STEPS[step]}</span>. Fields marked * are
          required.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        )}

        {/* Bots fill every input; people never see this one. */}
        <div className="absolute -left-[9999px]" aria-hidden>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </div>

        {/* ── 1. Contact ─────────────────────────────────────── */}
        <fieldset {...fieldsetProps(0)}>
          <legend className="font-display text-xl font-medium text-ink">How can we reach you?</legend>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="rg-name" className="field-label">Full name *</label>
              <input id="rg-name" name="fullName" required minLength={2} maxLength={120} autoComplete="name" className="field-input" />
            </div>
            <div>
              <label htmlFor="rg-email" className="field-label">Email address *</label>
              <input id="rg-email" name="email" type="email" required maxLength={160} autoComplete="email" className="field-input" />
            </div>
            <div>
              <label htmlFor="rg-phone" className="field-label">Contact number *</label>
              <input id="rg-phone" name="phone" type="tel" required minLength={10} maxLength={40} autoComplete="tel" className="field-input" />
            </div>
            <div>
              <label htmlFor="rg-state" className="field-label">Current state *</label>
              <select id="rg-state" name="currentState" required defaultValue="" autoComplete="address-level1" className="field-input">
                <option value="" disabled>Choose a state</option>
                {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rg-city" className="field-label">Current city *</label>
              <input id="rg-city" name="currentCity" required maxLength={80} autoComplete="address-level2" className="field-input" />
            </div>
          </div>
        </fieldset>

        {/* ── 2. Clinical profile ────────────────────────────── */}
        <fieldset {...fieldsetProps(1)}>
          <legend className="font-display text-xl font-medium text-ink">Your clinical background</legend>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="rg-specialty" className="field-label">Clinical specialty *</label>
              <select
                id="rg-specialty"
                name="specialty"
                required
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="field-input"
              >
                <option value="" disabled>Choose a specialty</option>
                {CANDIDATE_SPECIALTIES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rg-sub" className="field-label">Subspecialty</label>
              <input id="rg-sub" name="subspecialty" list="rg-sub-list" maxLength={120} className="field-input" placeholder="Choose or type your own" />
              <datalist id="rg-sub-list">
                {(SUBSPECIALTY_SUGGESTIONS[specialty] ?? []).map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rg-years" className="field-label">Years of clinical experience *</label>
              <input id="rg-years" name="yearsExperience" type="number" inputMode="numeric" required min={0} max={60} step={1} className="field-input sm:max-w-[12rem]" />
            </div>
            <div className="sm:col-span-2" role="group" aria-labelledby="rg-cert-label">
              <span id="rg-cert-label" className="field-label">Certifications</span>
              <div className="flex flex-wrap gap-2">
                {CERTIFICATIONS.map((c) => <Pill key={c} type="checkbox" name="certifications" value={c} />)}
              </div>
              <label htmlFor="rg-cert-other" className="sr-only">Other certifications</label>
              <input id="rg-cert-other" name="otherCertifications" maxLength={400} className="field-input mt-3" placeholder="Others, separated by commas" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rg-skills" className="field-label">Clinical skills and areas of expertise</label>
              <textarea id="rg-skills" name="skills" rows={3} maxLength={2000} className="field-input resize-y" placeholder="For example: CRRT, ventilator management, charge experience, Epic" />
            </div>
          </div>
        </fieldset>

        {/* ── 3. License ─────────────────────────────────────── */}
        <fieldset {...fieldsetProps(2)}>
          <legend className="font-display text-xl font-medium text-ink">Your professional license</legend>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="rg-lic" className="field-label">Nursing or professional license *</label>
              <select id="rg-lic" name="licenseType" required value={licenseType} onChange={(e) => setLicenseType(e.target.value)} className="field-input">
                <option value="" disabled>Choose a license</option>
                {LICENSE_TYPES.map((l) => <option key={l} value={l}>{l}</option>)}
                <option value={NO_LICENSE}>My role doesn&apos;t require a license</option>
              </select>
            </div>
            {licensed && (
              <>
                <div>
                  <label htmlFor="rg-lic-state" className="field-label">License state *</label>
                  <select id="rg-lic-state" name="licenseState" required defaultValue="" className="field-input">
                    <option value="" disabled>Choose a state</option>
                    {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="rg-lic-num" className="field-label">License number *</label>
                  <input id="rg-lic-num" name="licenseNumber" required maxLength={60} autoComplete="off" className="field-input" />
                </div>
                <div>
                  <label htmlFor="rg-lic-exp" className="field-label">License expiration date *</label>
                  <input id="rg-lic-exp" name="licenseExpiration" type="date" required className="field-input" />
                </div>
                <label className="flex cursor-pointer items-center gap-3 self-end pb-3 text-sm text-ink-2">
                  <input type="checkbox" name="compactLicense" className="h-4 w-4 accent-[rgb(var(--brand))]" />
                  This is a compact (multistate) license
                </label>
              </>
            )}
          </div>
        </fieldset>

        {/* ── 4. Preferences & CV ────────────────────────────── */}
        <fieldset {...fieldsetProps(3)}>
          <legend className="font-display text-xl font-medium text-ink">What are you looking for?</legend>
          <div className="mt-5 grid gap-6 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="rg-pref" className="field-label">Preferred work states *</label>
              <select
                id="rg-pref"
                value=""
                onChange={(e) => e.target.value && setStates((s) => [...s, e.target.value])}
                className="field-input"
              >
                <option value="">Add a state</option>
                {US_STATES.filter((s) => !states.includes(s.code)).map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
              {states.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {states.map((code) => (
                    <li key={code}>
                      <input type="hidden" name="preferredStates" value={code} />
                      <button
                        type="button"
                        onClick={() => setStates((s) => s.filter((x) => x !== code))}
                        className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-2 text-sm font-medium text-brand-ink hover:bg-brand/20"
                        aria-label={`Remove ${stateName(code)}`}
                      >
                        {stateName(code)}
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rg-pref-city" className="field-label">Preferred cities</label>
              <input id="rg-pref-city" name="preferredCities" maxLength={300} className="field-input" placeholder="For example: Houston, Dallas" />
            </div>
            <div role="radiogroup" aria-labelledby="rg-shift-label">
              <span id="rg-shift-label" className="field-label">Preferred shift *</span>
              <div className="flex flex-wrap gap-2">
                {SHIFT_OPTIONS.map((s) => <Pill key={s} type="radio" name="preferredShift" value={s} required />)}
              </div>
            </div>
            <div role="group" aria-labelledby="rg-emp-label">
              <span id="rg-emp-label" className="field-label">Employment preference *</span>
              <div className="flex flex-wrap gap-2">
                {EMPLOYMENT_PREFERENCES.map((p) => <Pill key={p} type="checkbox" name="employmentPreferences" value={p} />)}
              </div>
            </div>
            <div>
              <label htmlFor="rg-avail" className="field-label">Availability *</label>
              <select id="rg-avail" name="availability" required defaultValue="" className="field-input">
                <option value="" disabled>Choose one</option>
                {AVAILABILITY_OPTIONS.map((o) => <option key={o.label} value={o.label}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rg-start" className="field-label">Expected start date</label>
              <input id="rg-start" name="availableFrom" type="date" className="field-input" />
            </div>
            <div className="sm:col-span-2" role="radiogroup" aria-labelledby="rg-relo-label">
              <span id="rg-relo-label" className="field-label">Are you willing to relocate? *</span>
              <div className="flex flex-wrap gap-2">
                <Pill type="radio" name="willingToRelocate" value="yes" label="Yes" required />
                <Pill type="radio" name="willingToRelocate" value="no" label="No" required />
              </div>
            </div>
            <div className="sm:col-span-2">
              <ResumeField file={resume} onChange={setResume} onError={setError} required />
            </div>
            <label className="flex cursor-pointer items-start gap-3 sm:col-span-2">
              <input required type="checkbox" name="consent" className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--brand))]" />
              <span className="text-sm leading-relaxed text-ink-3">
                I agree that Ideal Healthcare Staffing may store my profile and CV in its talent pool and contact me by
                phone, email or SMS about staffing opportunities, as described in the{" "}
                <Link href="/privacy-policy" target="_blank" className="link">Privacy Policy</Link>.
              </span>
            </label>
          </div>
        </fieldset>

        <div className="mt-10 flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                goTo(step - 1);
              }}
              className="btn-secondary"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back
            </button>
          ) : (
            <p className="flex items-center gap-2 text-sm text-ink-3">
              <Lock className="h-4 w-4 shrink-0" aria-hidden />
              Stored privately. Never shared without your consent.
            </p>
          )}
          <button type="submit" disabled={submitting} className="btn-accent btn-lg">
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Saving your profile
              </>
            ) : step < STEPS.length - 1 ? (
              <>
                Continue
                <ArrowRight className="h-4 w-4" aria-hidden />
              </>
            ) : (
              "Join the talent network"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
