"use client";

import { useEffect, useState } from "react";
import { Mail, Phone } from "lucide-react";
import { adminListReferrals, adminUpdateReferral } from "@/app/actions/talent";
import type { Referral, ReferralRewardStatus, ReferralStatus } from "@/types";
import { REFERRAL_STATUSES, REWARD_STATUSES } from "@/lib/talent-options";
import { PanelHeading, PanelNotice, PanelSkeleton, ResumeLink, formatDate, type PanelError } from "./shared";

export default function ReferralsPanel({
  canEdit,
  onOpenCandidate,
  notify,
}: {
  canEdit: boolean;
  /** Absent when the account can't view the talent pool. */
  onOpenCandidate?: (id: string) => void;
  notify: (message: string) => void;
}) {
  const [referrals, setReferrals] = useState<Referral[] | null>(null);
  const [error, setError] = useState<PanelError | null>(null);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let live = true;
    adminListReferrals()
      .then((res) => {
        if (!live) return;
        if (res.success) setReferrals(res.data);
        else setError({ message: res.error, setupNeeded: res.setupNeeded });
      })
      .catch(() => live && setError({ message: "The server couldn't be reached. Check your connection and try again." }));
    return () => {
      live = false;
    };
  }, []);

  const update = async (id: string, patch: { status?: ReferralStatus; rewardStatus?: ReferralRewardStatus }) => {
    const res = await adminUpdateReferral(id, patch).catch(() => null);
    if (!res?.success) return notify(res?.error ?? "The server couldn't be reached. Nothing was changed.");
    setReferrals((list) => list?.map((r) => (r.id === id ? res.data : r)) ?? null);
    notify("Referral updated.");
  };

  const shown = referrals?.filter((r) => filter === "all" || r.status === filter || r.rewardStatus === filter);

  return (
    <div className="space-y-6">
      <PanelHeading title="Referrals" description="Professionals introduced through the website. Placing a candidate flags their referral for a reward review.">
        <select aria-label="Filter referrals" value={filter} onChange={(e) => setFilter(e.target.value)} className="field-input w-auto py-2.5 text-sm">
          <option value="all">All referrals</option>
          {REFERRAL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          <option value="eligible">Reward to review</option>
          <option value="paid">Reward paid</option>
        </select>
      </PanelHeading>

      {error ? (
        <PanelNotice error={error} />
      ) : !shown ? (
        <PanelSkeleton />
      ) : shown.length === 0 ? (
        <div className="rounded-[1.5rem] border border-line bg-surface p-10 text-center">
          <p className="font-display text-lg font-medium text-ink">{referrals!.length ? "No referrals match this filter" : "No referrals yet"}</p>
          <p className="mt-1 text-sm text-ink-3">Referrals sent through the public page appear here.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((r) => (
            <li key={r.id} className="grid gap-5 rounded-[1.5rem] border border-line bg-surface p-5 shadow-soft lg:grid-cols-12">
              <div className="min-w-0 space-y-1.5 text-sm lg:col-span-4">
                <p className="text-ink-3">Referred professional</p>
                <p className="text-base font-semibold text-ink">{r.referredName}</p>
                <p className="text-ink-2">{[r.referredSpecialty, r.referredState].filter(Boolean).join(", ")}</p>
                <Contact email={r.referredEmail} phone={r.referredPhone} />
                <ResumeLink path={r.resumePath} filename={r.resumeFilename} />
              </div>
              <div className="min-w-0 space-y-1.5 text-sm lg:col-span-4">
                <p className="text-ink-3">Referred by</p>
                <p className="text-base font-semibold text-ink">{r.referrerName}</p>
                <p className="text-ink-2">{[r.referrerRelationship, formatDate(r.createdAt)].filter(Boolean).join(", ")}</p>
                <Contact email={r.referrerEmail} phone={r.referrerPhone} />
                {r.adminNotes && <p className="font-semibold text-accent-ink">{r.adminNotes}</p>}
                {r.notes && <p className="whitespace-pre-line break-words text-ink-2">{r.notes}</p>}
              </div>
              <div className="space-y-3 lg:col-span-4">
                <select aria-label={`Status of the referral of ${r.referredName}`} value={r.status} disabled={!canEdit} onChange={(e) => update(r.id, { status: e.target.value as ReferralStatus })} className="field-input py-2.5 text-sm">
                  {REFERRAL_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
                <select aria-label={`Reward for the referral of ${r.referredName}`} value={r.rewardStatus} disabled={!canEdit} onChange={(e) => update(r.id, { rewardStatus: e.target.value as ReferralRewardStatus })} className="field-input py-2.5 text-sm">
                  {REWARD_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  {onOpenCandidate && r.candidateId && (
                    <button type="button" onClick={() => onOpenCandidate(r.candidateId!)} className="font-semibold text-brand-ink hover:underline">
                      Open candidate profile
                    </button>
                  )}
                  {r.rewardPaidAt && <span className="text-ink-3">Paid {formatDate(r.rewardPaidAt)}</span>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Contact({ email, phone }: { email: string; phone?: string }) {
  return (
    <>
      <a href={`mailto:${email}`} className="flex items-center gap-2 break-all text-ink-2 hover:text-brand-ink">
        <Mail className="h-4 w-4 shrink-0" aria-hidden />
        {email}
      </a>
      {phone && (
        <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 text-ink-2 hover:text-brand-ink">
          <Phone className="h-4 w-4 shrink-0" aria-hidden />
          {phone}
        </a>
      )}
    </>
  );
}
