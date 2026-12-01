"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarClock, Mail, Phone, Trash2, X } from "lucide-react";
import {
  adminAddCandidateNote,
  adminAssignCandidate,
  adminDeleteCandidate,
  adminGetCandidate,
  adminSetCandidateStatus,
  adminSetFollowUp,
  type AdminResult,
} from "@/app/actions/talent";
import type { CandidateActivityType, CandidateStatus, Job } from "@/types";
import type { CandidateDetail } from "@/lib/talent";
import { CANDIDATE_SOURCES, CANDIDATE_STATUSES, isLicenseActive } from "@/lib/talent-options";
import { PanelNotice, PanelSkeleton, ResumeLink, StatusBadge, experienceLabel, formatDate, formatDateTime, isPast, type PanelError } from "./shared";

const ACTIVITY_LABEL: Record<CandidateActivityType, string> = {
  note: "Note",
  call: "Call",
  email: "Email",
  sms: "Text message",
  meeting: "Meeting",
  status_change: "Status",
  assignment: "Assignment",
  follow_up: "Follow-up",
  profile_update: "Profile",
  application: "Application",
  referral: "Referral",
};

type NoteType = "note" | "call" | "email" | "sms" | "meeting";

/** Stages that usually belong to a specific vacancy. */
const JOB_STAGES: CandidateStatus[] = ["submitted", "interviewed", "placed"];

export default function CandidateDrawer({
  id,
  canEdit,
  canDelete,
  jobs,
  recruiters,
  onClose,
  onChanged,
  notify,
}: {
  id: string;
  canEdit: boolean;
  canDelete: boolean;
  jobs: Job[];
  recruiters: { id: string; name: string }[];
  onClose: () => void;
  onChanged: () => void;
  notify: (message: string) => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [detail, setDetail] = useState<CandidateDetail | null>(null);
  const [error, setError] = useState<PanelError | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<CandidateStatus>("new");
  const [jobId, setJobId] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [noteType, setNoteType] = useState<NoteType>("note");
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (e.key !== "Tab" || !panelRef.current) return;
      // Keep keyboard focus inside the dialog.
      const items = [...panelRef.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input, select, textarea")];
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener?.focus?.();
    };
  }, []);

  const load = async () => {
    const res = await adminGetCandidate(id);
    if (!res.success) return setError({ message: res.error, setupNeeded: res.setupNeeded });
    setDetail(res.data);
    setStatus(res.data.candidate.status);
  };

  useEffect(() => {
    let live = true;
    adminGetCandidate(id)
      .then((res) => {
        if (!live) return;
        if (!res.success) return setError({ message: res.error, setupNeeded: res.setupNeeded });
        setDetail(res.data);
        setStatus(res.data.candidate.status);
      })
      .catch(() => live && setError({ message: "The server couldn't be reached. Check your connection and try again." }));
    return () => {
      live = false;
    };
  }, [id]);

  /** Runs a change, then reloads the profile so the history is always current. */
  const run = async (action: () => Promise<AdminResult<unknown>>, done: string) => {
    setBusy(true);
    try {
      const res = await action();
      if (!res.success) {
        notify(res.error);
        return false;
      }
      await load();
      onChanged();
      notify(done);
      return true;
    } catch {
      notify("The server couldn't be reached. Nothing was changed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const c = detail?.candidate;
  const licensed = c?.licenseExpiration ? isLicenseActive(c.licenseExpiration) : undefined;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end">
      <button type="button" tabIndex={-1} aria-label="Close profile" onClick={onClose} className="absolute inset-0 cursor-default bg-spruce/55 backdrop-blur-sm animate-fade-in" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full max-w-2xl flex-col border-l border-line bg-canvas shadow-2xl animate-fade-in-up"
      >
        <header className="flex items-start gap-4 border-b border-line bg-surface px-5 py-5 sm:px-8">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={titleId} className="font-display text-2xl font-medium leading-tight text-ink">{c?.fullName ?? "Candidate profile"}</h2>
              {c && <StatusBadge status={c.status} />}
            </div>
            {c && (
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <a href={`mailto:${c.email}`} className="inline-flex items-center gap-2 break-all text-ink-2 hover:text-brand-ink">
                  <Mail className="h-4 w-4 shrink-0" aria-hidden />
                  {c.email}
                </a>
                <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-2 text-ink-2 hover:text-brand-ink">
                  <Phone className="h-4 w-4 shrink-0" aria-hidden />
                  {c.phone}
                </a>
              </div>
            )}
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close profile" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-8">
          {error && <PanelNotice error={error} />}
          {!error && !c && <PanelSkeleton />}

          {detail && c && (
            <>
              {!c.consentGiven && (
                <p className="rounded-2xl bg-accent-soft p-4 text-sm text-accent-ink">
                  Added by referral. This person hasn&apos;t agreed to our privacy terms yet, so confirm they are happy to be contacted first.
                </p>
              )}

              {canEdit && (
                <Card title="Manage">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="cd-status" className="field-label">Status</label>
                      <select id="cd-status" value={status} onChange={(e) => setStatus(e.target.value as CandidateStatus)} className="field-input py-2.5 text-sm">
                        {CANDIDATE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cd-recruiter" className="field-label">Recruiter</label>
                      <select
                        id="cd-recruiter"
                        value={c.assignedTo ?? ""}
                        disabled={busy}
                        onChange={(e) => {
                          const value = e.target.value || null;
                          run(() => adminAssignCandidate(c.id, value), value ? "Recruiter assigned." : "Recruiter removed.");
                        }}
                        className="field-input py-2.5 text-sm"
                      >
                        <option value="">Unassigned</option>
                        {c.assignedTo && !recruiters.some((r) => r.id === c.assignedTo) && <option value={c.assignedTo}>{c.assignedName} (inactive)</option>}
                        {recruiters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                    {status !== c.status && (
                      <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4 sm:col-span-2 sm:flex-row sm:items-end">
                        {JOB_STAGES.includes(status) && jobs.length > 0 && (
                          <div className="flex-1">
                            <label htmlFor="cd-job" className="field-label">For which job? (optional)</label>
                            <select id="cd-job" value={jobId} onChange={(e) => setJobId(e.target.value)} className="field-input py-2.5 text-sm">
                              <option value="">Not linked to a job</option>
                              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}, {j.locationCity}, {j.locationState}</option>)}
                            </select>
                          </div>
                        )}
                        <button type="button" disabled={busy} onClick={() => run(() => adminSetCandidateStatus(c.id, status, jobId || undefined), "Status updated.")} className="btn-accent btn-sm">
                          Save status
                        </button>
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <label htmlFor="cd-follow" className="field-label">Next follow-up</label>
                      {c.nextFollowUpAt && (
                        <p className={`mb-2 flex items-center gap-2 text-sm ${isPast(c.nextFollowUpAt) ? "font-semibold text-accent-ink" : "text-ink-2"}`}>
                          <CalendarClock className="h-4 w-4" aria-hidden />
                          {isPast(c.nextFollowUpAt) ? "Overdue since" : "Due"} {formatDateTime(c.nextFollowUpAt)}
                        </p>
                      )}
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <input id="cd-follow" type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="field-input py-2.5 text-sm" />
                        <button
                          type="button"
                          disabled={busy || !followUp}
                          onClick={async () => {
                            if (await run(() => adminSetFollowUp(c.id, new Date(followUp).toISOString()), "Follow-up scheduled.")) setFollowUp("");
                          }}
                          className="btn-secondary btn-sm shrink-0"
                        >
                          Schedule
                        </button>
                        {c.nextFollowUpAt && (
                          <button type="button" disabled={busy} onClick={() => run(() => adminSetFollowUp(c.id, null), "Follow-up completed.")} className="btn-secondary btn-sm shrink-0">
                            Mark done
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              )}

              <Card title="Profile">
                <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                  <Item label="Specialty">{[c.specialty, c.subspecialty].filter(Boolean).join(", ")}</Item>
                  <Item label="Experience">{experienceLabel(c)}</Item>
                  <Item label="Current location">{[c.currentCity, c.currentState].filter(Boolean).join(", ")}</Item>
                  <Item label="Wants to work in">{[c.preferredStates.join(", "), c.preferredCities].filter(Boolean).join(" · ")}</Item>
                  <Item label="License">{[c.licenseType, c.licenseState].filter(Boolean).join(", ")}</Item>
                  <Item label="License number">{c.licenseNumber}</Item>
                  <Item label="License expiration">
                    {c.licenseExpiration && (
                      <>
                        {formatDate(c.licenseExpiration)}{" "}
                        <span className={licensed ? "text-brand-ink" : "font-semibold text-rose-700 dark:text-rose-300"}>({licensed ? "active" : "expired"})</span>
                      </>
                    )}
                  </Item>
                  <Item label="Compact license">{c.licenseState ? (c.compactLicense ? "Yes" : "No") : ""}</Item>
                  <Item label="Certifications">{c.certifications.join(", ")}</Item>
                  <Item label="Preferred shift">{c.preferredShift}</Item>
                  <Item label="Employment preference">{c.employmentPreferences.join(", ")}</Item>
                  <Item label="Availability">{[c.availability, c.availableFrom && `from ${formatDate(c.availableFrom)}`].filter(Boolean).join(", ")}</Item>
                  <Item label="Willing to relocate">{c.profileComplete ? (c.willingToRelocate ? "Yes" : "No") : ""}</Item>
                  <Item label="Source">{CANDIDATE_SOURCES.find((s) => s.value === c.source)?.label}, {formatDate(c.createdAt)}</Item>
                  <Item label="Last contacted">{c.lastContactedAt ? formatDateTime(c.lastContactedAt) : ""}</Item>
                  <div>
                    <dt className="text-ink-3">CV</dt>
                    <dd className="mt-0.5"><ResumeLink path={c.resumePath} filename={c.resumeFilename} /></dd>
                  </div>
                  <div className="sm:col-span-2">
                    <Item label="Skills and expertise"><span className="whitespace-pre-line">{c.skills}</span></Item>
                  </div>
                </dl>
              </Card>

              {(detail.applications.length > 0 || detail.referrals.length > 0) && (
                <Card title="Applications and referrals">
                  <ul className="divide-y divide-line text-sm">
                    {detail.applications.map((a) => (
                      <li key={a.id} className="flex flex-wrap justify-between gap-2 py-3 first:pt-0 last:pb-0">
                        <span className="text-ink">Applied for {a.jobTitle}</span>
                        <span className="text-ink-3">{formatDate(a.createdAt)}, {a.status}</span>
                      </li>
                    ))}
                    {detail.referrals.map((r) => (
                      <li key={r.id} className="flex flex-wrap justify-between gap-2 py-3 first:pt-0 last:pb-0">
                        <span className="text-ink">Referred by {r.referrerName}</span>
                        <span className="text-ink-3">{formatDate(r.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              <Card title="Communication history">
                {canEdit && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await run(() => adminAddCandidateNote(c.id, noteType, note), "Added to history.")) setNote("");
                    }}
                    className="mb-6 space-y-3"
                  >
                    <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                      <select aria-label="Type of contact" value={noteType} onChange={(e) => setNoteType(e.target.value as NoteType)} className="field-input self-start py-2.5 text-sm">
                        {(["note", "call", "email", "sms", "meeting"] as const).map((t) => <option key={t} value={t}>{ACTIVITY_LABEL[t]}</option>)}
                      </select>
                      <textarea aria-label="Details" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={4000} placeholder="What was discussed?" className="field-input resize-y py-2.5 text-sm" />
                    </div>
                    <button type="submit" disabled={busy || !note.trim()} className="btn-accent btn-sm">Add to history</button>
                  </form>
                )}
                {detail.activities.length === 0 ? (
                  <p className="text-sm text-ink-3">Nothing recorded yet.</p>
                ) : (
                  <ol className="space-y-5 border-l border-line pl-5">
                    {detail.activities.map((a) => (
                      <li key={a.id} className="relative text-sm">
                        <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-brand ring-4 ring-surface" aria-hidden />
                        <p className="text-ink-3">
                          <span className="font-semibold text-ink">{ACTIVITY_LABEL[a.type]}</span> by {a.authorName || "Unknown"}, {formatDateTime(a.createdAt)}
                        </p>
                        {a.body && (
                          <p className="mt-1 whitespace-pre-line break-words text-ink-2">
                            {a.body}
                            {a.type === "follow_up" && typeof a.meta.dueAt === "string" && ` (due ${formatDateTime(a.meta.dueAt)})`}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </Card>

              {canDelete && (
                <div className="flex flex-wrap items-center gap-3">
                  {confirmDelete ? (
                    <>
                      <p className="text-sm text-ink-2">Permanently delete this profile and its history?</p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          const res = await adminDeleteCandidate(c.id).catch(() => null);
                          setBusy(false);
                          if (!res?.success) return notify(res?.error ?? "The server couldn't be reached. Nothing was deleted.");
                          notify("Candidate deleted.");
                          onChanged();
                          onClose();
                        }}
                        className="btn btn-sm bg-rose-700 text-white hover:bg-rose-800"
                      >
                        Delete permanently
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary btn-sm">Keep</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-2 text-sm font-semibold text-rose-700 hover:underline dark:text-rose-300">
                      <Trash2 className="h-4 w-4" aria-hidden />
                      Delete profile
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[1.5rem] border border-line bg-surface p-5 shadow-soft sm:p-6">
      <h3 className="mb-4 font-display text-lg font-medium text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Item({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-ink-3">{label}</dt>
      <dd className="mt-0.5 break-words font-medium text-ink">{children || <span className="font-normal text-ink-3">Not given</span>}</dd>
    </div>
  );
}
