import { AlertCircle, Database, FileText } from "lucide-react";
import type { Candidate, CandidateStatus } from "@/types";
import { TONE_CLASSES, statusMeta } from "@/lib/talent-options";

export interface PanelError {
  message: string;
  setupNeeded?: boolean;
}

/** Date-only values are parsed at noon so they never shift a day across time zones. */
export function formatDate(value?: string) {
  if (!value) return "";
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Zero only means "new graduate" when the person said so; from a referral it means unknown. */
export function experienceLabel(c: Candidate) {
  if (!c.yearsExperience && !c.profileComplete) return "";
  return `${c.yearsExperience} ${c.yearsExperience === 1 ? "year" : "years"}`;
}

export function isPast(value?: string) {
  return Boolean(value && new Date(value).getTime() < Date.now());
}

export function StatusBadge({ status }: { status: CandidateStatus }) {
  const meta = statusMeta(status);
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${TONE_CLASSES[meta.tone]}`}>
      {meta.label}
    </span>
  );
}

export function ResumeLink({ path, filename }: { path?: string; filename?: string }) {
  if (!path) return <span className="text-sm text-ink-3">No CV on file</span>;
  return (
    <a
      href={`/admin/resume?path=${encodeURIComponent(path)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-2 text-sm font-semibold text-brand-ink hover:underline"
    >
      <FileText className="h-4 w-4 shrink-0" aria-hidden />
      <span className="truncate">{filename || "Open CV"}</span>
    </a>
  );
}

export function PanelNotice({ error }: { error: PanelError }) {
  const Icon = error.setupNeeded ? Database : AlertCircle;
  return (
    <div role="alert" className="flex items-start gap-4 rounded-[1.5rem] border border-line bg-surface p-6 shadow-soft">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <p className="font-display text-lg font-medium text-ink">{error.setupNeeded ? "One setup step left" : "Couldn't load this"}</p>
        <p className="mt-1 break-words text-sm text-ink-2">{error.message}</p>
      </div>
    </div>
  );
}

export function PanelSkeleton() {
  return (
    <div className="space-y-3" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 animate-pulse rounded-[1.5rem] border border-line bg-surface" />
      ))}
    </div>
  );
}

export function PanelHeading({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h2 className="font-display text-2xl font-medium text-ink">{title}</h2>
        <p className="mt-1 text-sm text-ink-3">{description}</p>
      </div>
      {children}
    </div>
  );
}
