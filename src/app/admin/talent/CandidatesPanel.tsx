"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BadgeCheck, CalendarClock, ChevronLeft, ChevronRight, MapPin, Search, SlidersHorizontal, Target, UserRound, X } from "lucide-react";
import { adminListRecruiters, adminMatchCandidates, adminSearchCandidates } from "@/app/actions/talent";
import type { Candidate, CandidateFilters, CandidateMatch, Job } from "@/types";
import { US_STATES } from "@/lib/constants";
import {
  CANDIDATE_SOURCES,
  CANDIDATE_SPECIALTIES,
  CANDIDATE_STATUSES,
  CERTIFICATIONS,
  EMPLOYMENT_PREFERENCES,
  SHIFT_OPTIONS,
  isLicenseActive,
} from "@/lib/talent-options";
import CandidateDrawer from "./CandidateDrawer";
import { PanelHeading, PanelNotice, PanelSkeleton, StatusBadge, experienceLabel, formatDate, formatDateTime, isPast, type PanelError } from "./shared";

const EMPTY: CandidateFilters = { status: "active", sort: "newest", page: 1 };

const AVAILABILITY_FILTERS = [
  { value: 0, label: "Available now" },
  { value: 14, label: "Within 2 weeks" },
  { value: 30, label: "Within 30 days" },
  { value: 60, label: "Within 60 days" },
];

/** Filters a recruiter sees as applied (sort, page and the default status don't count). */
function activeCount(f: CandidateFilters) {
  return Object.entries(f).filter(([k, v]) => {
    if (k === "sort" || k === "page" || (k === "status" && v === "active")) return false;
    return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "" && v !== false;
  }).length;
}

export default function CandidatesPanel({
  canEdit,
  canDelete,
  jobs,
  matchJob,
  onClearMatch,
  openId,
  onOpen,
  notify,
}: {
  canEdit: boolean;
  canDelete: boolean;
  jobs: Job[];
  matchJob: Job | null;
  onClearMatch: () => void;
  openId: string | null;
  onOpen: (id: string | null) => void;
  notify: (message: string) => void;
}) {
  const [filters, setFilters] = useState<CandidateFilters>(EMPTY);
  const [showMore, setShowMore] = useState(false);
  const [result, setResult] = useState<{ candidates: Candidate[]; total: number; page: number; pageSize: number } | null>(null);
  const [matches, setMatches] = useState<CandidateMatch[] | null>(null);
  const [recruiters, setRecruiters] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<PanelError | null>(null);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);

  const set = (patch: Partial<CandidateFilters>) => setFilters((f) => ({ ...f, page: 1, ...patch }));

  const refresh = useCallback(async () => {
    // Only the latest request may update the screen; slower earlier ones are dropped.
    const id = ++request.current;
    setLoading(true);
    try {
      if (matchJob) {
        const res = await adminMatchCandidates(matchJob.id);
        if (id !== request.current) return;
        setError(res.success ? null : { message: res.error, setupNeeded: res.setupNeeded });
        setMatches(res.success ? res.data : null);
      } else {
        const res = await adminSearchCandidates(filters);
        if (id !== request.current) return;
        setError(res.success ? null : { message: res.error, setupNeeded: res.setupNeeded });
        setResult(res.success ? res.data : null);
      }
    } catch {
      if (id === request.current) setError({ message: "The server couldn't be reached. Check your connection and try again." });
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [filters, matchJob]);

  useEffect(() => {
    const t = setTimeout(refresh, 250);
    return () => clearTimeout(t);
  }, [refresh]);

  useEffect(() => {
    adminListRecruiters()
      .then((res) => res.success && setRecruiters(res.data))
      .catch(() => {});
  }, []);

  const count = activeCount(filters);
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const rows: { candidate: Candidate; match?: CandidateMatch }[] = matchJob
    ? (matches ?? []).map((m) => ({ candidate: m.candidate, match: m }))
    : (result?.candidates ?? []).map((candidate) => ({ candidate }));
  const ready = matchJob ? matches : result;

  return (
    <div className="space-y-6">
      <PanelHeading title="Talent pool" description="Every candidate from registrations, applications and referrals.">
        {!matchJob && (
          <div className="flex items-center gap-2">
            <label htmlFor="cf-sort" className="sr-only">Sort candidates</label>
            <select
              id="cf-sort"
              value={filters.sort}
              onChange={(e) => set({ sort: e.target.value as CandidateFilters["sort"] })}
              className="field-input w-auto py-2.5 text-sm"
            >
              <option value="newest">Newest first</option>
              <option value="experience">Most experience</option>
              <option value="follow_up">Follow-up date</option>
              <option value="name">Name</option>
            </select>
          </div>
        )}
      </PanelHeading>

      {matchJob ? (
        <div className="flex flex-col gap-4 rounded-[1.5rem] border border-brand/30 bg-brand-soft p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Target className="mt-1 h-5 w-5 shrink-0 text-brand-ink" aria-hidden />
            <div>
              <p className="font-semibold text-ink">Best matches for {matchJob.title}</p>
              <p className="text-sm text-ink-2">
                {matchJob.locationCity}, {matchJob.locationState}. Scored on specialty, location, license, experience, contract type and
                availability.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClearMatch} className="btn-secondary btn-sm shrink-0">
            <X className="h-4 w-4" aria-hidden />
            Back to all candidates
          </button>
        </div>
      ) : (
        <section aria-label="Candidate filters" className="rounded-[1.5rem] border border-line bg-surface p-4 shadow-soft sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="relative sm:col-span-2 lg:col-span-4">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <input
                type="search"
                aria-label="Search candidates"
                placeholder="Name, email, phone, skill or license no."
                value={filters.q ?? ""}
                onChange={(e) => set({ q: e.target.value })}
                className="field-input py-2.5 pl-11 text-sm"
              />
            </div>
            <Select className="lg:col-span-3" label="Specialty" value={filters.specialty} onChange={(v) => set({ specialty: v })} any="All specialties" options={CANDIDATE_SPECIALTIES.map((s) => [s, s])} />
            <Select className="lg:col-span-2" label="State" value={filters.state} onChange={(v) => set({ state: v })} any="Any state" options={US_STATES.map((s) => [s.code, s.name])} />
            <Select
              className="lg:col-span-3"
              label="Minimum experience"
              value={filters.minYears?.toString()}
              onChange={(v) => set({ minYears: v ? Number(v) : undefined })}
              any="Any experience"
              options={[1, 2, 3, 5, 8, 10, 15].map((n) => [String(n), `${n}+ years`])}
            />
            <Select
              className="lg:col-span-3"
              label="Status"
              value={filters.status}
              onChange={(v) => set({ status: (v ?? "active") as CandidateFilters["status"] })}
              options={[["active", "All except archived"], ...CANDIDATE_STATUSES.map((s) => [s.value, s.label] as [string, string]), ["all", "Everything"]]}
            />
            <Select
              className="lg:col-span-3"
              label="Recruiter"
              value={filters.assignedTo}
              onChange={(v) => set({ assignedTo: v })}
              any="Any recruiter"
              options={[["me", "Assigned to me"], ["unassigned", "Unassigned"], ...recruiters.map((r) => [r.id, r.name] as [string, string])]}
            />
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6 lg:justify-end">
              <Toggle on={filters.activeLicense} onClick={() => set({ activeLicense: !filters.activeLicense })}>Active license</Toggle>
              <Toggle on={filters.followUpDue} onClick={() => set({ followUpDue: !filters.followUpDue })}>Follow-up due</Toggle>
              <button type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)} className="btn-secondary btn-sm">
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
                {showMore ? "Fewer filters" : "More filters"}
              </button>
            </div>
          </div>

          {showMore && (
            <div className="mt-4 space-y-4 border-t border-line pt-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <TextFilter label="Subspecialty" value={filters.subspecialty} onChange={(v) => set({ subspecialty: v })} />
                <TextFilter label="City" value={filters.city} onChange={(v) => set({ city: v })} />
                <Select label="License state" value={filters.licenseState} onChange={(v) => set({ licenseState: v })} any="Any license state" options={US_STATES.map((s) => [s.code, s.name])} />
                <Select
                  label="Availability"
                  value={filters.availableWithinDays?.toString()}
                  onChange={(v) => set({ availableWithinDays: v ? Number(v) : undefined })}
                  any="Any availability"
                  options={AVAILABILITY_FILTERS.map((a) => [String(a.value), a.label])}
                />
                <Select label="Employment preference" value={filters.employment} onChange={(v) => set({ employment: v })} any="Any employment type" options={EMPLOYMENT_PREFERENCES.map((p) => [p, p])} />
                <Select label="Shift" value={filters.shift} onChange={(v) => set({ shift: v })} any="Any shift" options={SHIFT_OPTIONS.map((s) => [s, s])} />
                <Select label="Source" value={filters.source} onChange={(v) => set({ source: v as CandidateFilters["source"] })} any="Any source" options={CANDIDATE_SOURCES.map((s) => [s.value, s.label])} />
                <div className="flex items-center">
                  <Toggle on={filters.relocate} onClick={() => set({ relocate: !filters.relocate })}>Willing to relocate</Toggle>
                </div>
              </div>
              <div role="group" aria-label="Certifications" className="flex flex-wrap gap-2">
                {CERTIFICATIONS.map((c) => {
                  const on = filters.certifications?.includes(c) ?? false;
                  return (
                    <Toggle
                      key={c}
                      on={on}
                      onClick={() =>
                        set({ certifications: on ? filters.certifications!.filter((x) => x !== c) : [...(filters.certifications ?? []), c] })
                      }
                    >
                      {c}
                    </Toggle>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="flex min-h-9 items-center justify-between gap-4" aria-live="polite">
        <p className="text-sm text-ink-2">
          {ready && (
            <>
              <strong className="font-semibold text-ink">{matchJob ? rows.length : result?.total}</strong>{" "}
              {(matchJob ? rows.length : result?.total) === 1 ? "candidate" : "candidates"}
            </>
          )}
          {loading && <span className="ml-2 text-ink-3">Updating…</span>}
        </p>
        {!matchJob && count > 0 && (
          <button type="button" onClick={() => setFilters({ ...EMPTY, sort: filters.sort })} className="text-sm font-semibold text-brand-ink hover:underline">
            Clear {count} {count === 1 ? "filter" : "filters"}
          </button>
        )}
      </div>

      {error ? (
        <PanelNotice error={error} />
      ) : !ready ? (
        <PanelSkeleton />
      ) : rows.length === 0 ? (
        <div className="rounded-[1.5rem] border border-line bg-surface p-10 text-center">
          <p className="font-display text-lg font-medium text-ink">{matchJob ? "No suitable candidates yet" : "No candidates match these filters"}</p>
          <p className="mt-1 text-sm text-ink-3">
            {matchJob ? "As more people register, matches will appear here." : "Try removing a filter or widening the location."}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ candidate: c, match }) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                className="grid w-full gap-x-6 gap-y-3 rounded-[1.5rem] border border-line bg-surface p-5 text-left shadow-soft transition-colors hover:border-brand/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 lg:grid-cols-12 lg:items-center"
              >
                <span className="min-w-0 lg:col-span-4">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{c.fullName}</span>
                    <StatusBadge status={c.status} />
                  </span>
                  <span className="mt-1 block text-sm text-ink-2">
                    {c.specialty}
                    {c.subspecialty && <span className="text-ink-3">, {c.subspecialty}</span>}
                  </span>
                </span>
                <span className="space-y-1 text-sm text-ink-2 lg:col-span-3">
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
                    {[c.currentCity, c.currentState].filter(Boolean).join(", ") || "Location not given"}
                  </span>
                  <span className="block text-ink-3">{experienceLabel(c) ? `${experienceLabel(c)} experience` : "Experience not given"}</span>
                </span>
                <span className="space-y-1 text-sm text-ink-2 lg:col-span-3">
                  <span className="flex items-center gap-2">
                    <BadgeCheck className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
                    {c.licenseState ? `${c.licenseState} license` : "No license on file"}
                    {c.licenseExpiration && (
                      <span className={isLicenseActive(c.licenseExpiration) ? "text-brand-ink" : "font-semibold text-rose-700 dark:text-rose-300"}>
                        {isLicenseActive(c.licenseExpiration) ? "active" : "expired"}
                      </span>
                    )}
                  </span>
                  <span className="block text-ink-3">{c.availableFrom ? `Available ${formatDate(c.availableFrom)}` : "Availability not given"}</span>
                </span>
                <span className="space-y-1 text-sm lg:col-span-2">
                  <span className="flex items-center gap-2 text-ink-2">
                    <UserRound className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
                    {c.assignedName || "Unassigned"}
                  </span>
                  {c.nextFollowUpAt && (
                    <span className={`flex items-center gap-2 ${isPast(c.nextFollowUpAt) ? "font-semibold text-accent-ink" : "text-ink-3"}`}>
                      <CalendarClock className="h-4 w-4 shrink-0" aria-hidden />
                      {isPast(c.nextFollowUpAt) ? "Overdue " : ""}
                      {formatDateTime(c.nextFollowUpAt)}
                    </span>
                  )}
                </span>
                {match && (
                  <span className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm lg:col-span-12">
                    <span className="rounded-full bg-brand px-3 py-1 font-semibold text-brand-on">{match.score}% match</span>
                    {match.reasons.map((r) => (
                      <span key={r} className="rounded-full bg-surface-2 px-3 py-1 text-ink-2">{r}</span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {!matchJob && !error && result && pages > 1 && (
        <nav aria-label="Candidate pages" className="flex items-center justify-center gap-4">
          <button type="button" disabled={result.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: result.page - 1 }))} className="btn-secondary btn-sm">
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Previous
          </button>
          <span className="text-sm text-ink-2">Page {result.page} of {pages}</span>
          <button type="button" disabled={result.page >= pages} onClick={() => setFilters((f) => ({ ...f, page: result.page + 1 }))} className="btn-secondary btn-sm">
            Next
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </nav>
      )}

      {openId && (
        <CandidateDrawer
          key={openId}
          id={openId}
          canEdit={canEdit}
          canDelete={canDelete}
          jobs={jobs}
          recruiters={recruiters}
          onClose={() => onOpen(null)}
          onChanged={refresh}
          notify={notify}
        />
      )}
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  any,
  options,
  className = "",
}: {
  label: string;
  value?: string;
  onChange: (value: string | undefined) => void;
  any?: string;
  options: [string, string][];
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      className={`field-input py-2.5 text-sm ${className}`}
    >
      {any && <option value="">{any}</option>}
      {options.map(([v, text]) => (
        <option key={v} value={v}>{text}</option>
      ))}
    </select>
  );
}

function TextFilter({ label, value, onChange }: { label: string; value?: string; onChange: (v: string) => void }) {
  return <input aria-label={label} placeholder={label} value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="field-input py-2.5 text-sm" />;
}

function Toggle({ on, onClick, children }: { on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={Boolean(on)}
      onClick={onClick}
      className={`rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${
        on ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
