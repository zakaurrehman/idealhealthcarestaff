"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { submitReferral } from "@/app/actions/talent";
import ResumeField from "@/components/ResumeField";
import { US_STATES } from "@/lib/constants";
import { CANDIDATE_SPECIALTIES, REFERRAL_RELATIONSHIPS } from "@/lib/talent-options";

export default function ReferralForm() {
  const topRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [resume, setResume] = useState<File | null>(null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    setSubmitting(true);
    const fd = new FormData(form);
    if (resume) fd.set("resume", resume);
    try {
      const res = await submitReferral(fd);
      if (res.success) {
        setDone(true);
      } else {
        setError(res.error ?? "Please check the details and try again.");
        if (res.field) form.querySelector<HTMLElement>(`[name="${res.field}"]`)?.focus({ preventScroll: true });
      }
    } catch {
      setError("We couldn't reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
      topRef.current?.scrollIntoView({ block: "start" });
    }
  };

  if (done) {
    return (
      <div ref={topRef} role="status" className="scroll-mt-28 rounded-[1.75rem] border border-line bg-surface p-8 text-center shadow-soft sm:p-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
          <CheckCircle2 className="h-8 w-8" aria-hidden />
        </div>
        <h2 className="mt-5 font-display text-2xl font-medium text-ink">Thank you for the referral</h2>
        <p className="mx-auto mt-3 max-w-md leading-relaxed text-ink-2">
          A recruiter will contact them about suitable roles.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              setDone(false);
              setResume(null);
            }}
            className="btn-accent"
          >
            Refer someone else
          </button>
          <Link href="/jobs" className="btn-secondary">
            Browse open jobs
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div ref={topRef} className="scroll-mt-28">
      <form onSubmit={onSubmit} className="rounded-[1.75rem] border border-line bg-surface p-6 shadow-soft sm:p-10">
        <p className="text-sm text-ink-3">Fields marked * are required.</p>
        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        )}

        <div className="absolute -left-[9999px]" aria-hidden>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </div>

        <fieldset className="mt-6">
          <legend className="font-display text-xl font-medium text-ink">The professional you&apos;re referring</legend>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="rf-name" className="field-label">Their full name *</label>
              <input id="rf-name" name="referredName" required minLength={2} maxLength={120} autoComplete="off" className="field-input" />
            </div>
            <div>
              <label htmlFor="rf-email" className="field-label">Their email *</label>
              <input id="rf-email" name="referredEmail" type="email" required maxLength={160} autoComplete="off" className="field-input" />
            </div>
            <div>
              <label htmlFor="rf-phone" className="field-label">Their phone *</label>
              <input id="rf-phone" name="referredPhone" type="tel" required minLength={10} maxLength={40} autoComplete="off" className="field-input" />
            </div>
            <div>
              <label htmlFor="rf-spec" className="field-label">Clinical specialty *</label>
              <select id="rf-spec" name="referredSpecialty" required defaultValue="" className="field-input">
                <option value="" disabled>Choose a specialty</option>
                {CANDIDATE_SPECIALTIES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rf-state" className="field-label">State</label>
              <select id="rf-state" name="referredState" defaultValue="" className="field-input">
                <option value="">Not sure</option>
                {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="rf-notes" className="field-label">Anything we should know?</label>
              <textarea id="rf-notes" name="notes" rows={3} maxLength={1500} className="field-input resize-y" />
            </div>
            <div className="sm:col-span-2">
              <ResumeField file={resume} onChange={setResume} onError={setError} />
            </div>
          </div>
        </fieldset>

        <fieldset className="mt-10 border-t border-line pt-8">
          <legend className="float-left mb-5 w-full font-display text-xl font-medium text-ink">Your details</legend>
          <div className="clear-both grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="rf-you" className="field-label">Your name *</label>
              <input id="rf-you" name="referrerName" required minLength={2} maxLength={120} autoComplete="name" className="field-input" />
            </div>
            <div>
              <label htmlFor="rf-you-email" className="field-label">Your email *</label>
              <input id="rf-you-email" name="referrerEmail" type="email" required maxLength={160} autoComplete="email" className="field-input" />
            </div>
            <div>
              <label htmlFor="rf-you-phone" className="field-label">Your phone</label>
              <input id="rf-you-phone" name="referrerPhone" type="tel" maxLength={40} autoComplete="tel" className="field-input" />
            </div>
            <div>
              <label htmlFor="rf-rel" className="field-label">How do you know them?</label>
              <select id="rf-rel" name="referrerRelationship" defaultValue="" className="field-input">
                <option value="">Choose one</option>
                {REFERRAL_RELATIONSHIPS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          </div>
        </fieldset>

        <label className="mt-8 flex cursor-pointer items-start gap-3">
          <input required type="checkbox" name="consent" className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--brand))]" />
          <span className="text-sm leading-relaxed text-ink-3">
            They have agreed that I can share these details and that Ideal Healthcare Staffing may contact them, as
            described in the <Link href="/privacy-policy" target="_blank" className="link">Privacy Policy</Link>.
          </span>
        </label>

        <div className="mt-8 border-t border-line pt-6">
          <button type="submit" disabled={submitting} className="btn-accent btn-lg w-full sm:w-auto">
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Sending
              </>
            ) : (
              "Send referral"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
