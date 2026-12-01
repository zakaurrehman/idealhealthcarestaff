"use client";

import { useEffect, useState } from "react";
import { adminGetTalentAnalytics } from "@/app/actions/talent";
import type { TalentAnalytics } from "@/lib/talent";
import { statusMeta } from "@/lib/talent-options";
import { PanelHeading, PanelNotice, PanelSkeleton, formatDateTime, isPast, type PanelError } from "./shared";

interface Series {
  key: "registration" | "application" | "referral" | "submitted" | "placed";
  label: string;
  color: string;
}

// Hues follow the entity and were checked for colour-blind separation in both themes.
const SOURCES: Series[] = [
  { key: "registration", label: "Talent network", color: "var(--chart-1)" },
  { key: "application", label: "Job applications", color: "var(--chart-2)" },
  { key: "referral", label: "Referrals", color: "var(--chart-3)" },
];
const OUTCOMES: Series[] = [
  { key: "submitted", label: "Submitted", color: "var(--chart-1)" },
  { key: "placed", label: "Placed", color: "var(--chart-4)" },
];

const monthLabel = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("en-US", { month: "short" });

/** Rounds up to a clean axis maximum that divides into whole-number ticks. */
function axisMax(value: number) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 8, 10].map((m) => m * step).find((n) => n >= value && n % 4 === 0) ?? Math.ceil(value / 4) * 4;
}

export default function AnalyticsPanel({ onOpenCandidate }: { onOpenCandidate?: (id: string) => void }) {
  const [data, setData] = useState<TalentAnalytics | null>(null);
  const [error, setError] = useState<PanelError | null>(null);

  useEffect(() => {
    let live = true;
    adminGetTalentAnalytics()
      .then((res) => {
        if (!live) return;
        if (res.success) setData(res.data);
        else setError({ message: res.error, setupNeeded: res.setupNeeded });
      })
      .catch(() => live && setError({ message: "The server couldn't be reached. Check your connection and try again." }));
    return () => {
      live = false;
    };
  }, []);

  const heading = <PanelHeading title="Analytics" description="Candidate acquisition, submissions, placements and recruiter activity." />;
  if (error) return <div className="space-y-6">{heading}<PanelNotice error={error} /></div>;
  if (!data) return <div className="space-y-6">{heading}<PanelSkeleton /></div>;

  const t = data.totals;
  const maxStatus = Math.max(1, ...data.byStatus.map((s) => s.count));
  const maxSpecialty = Math.max(1, ...data.topSpecialties.map((s) => s.count));

  return (
    <div className="space-y-6">
      {heading}

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Candidates in the pool", t.candidates, `${t.activePipeline} in the active pipeline`],
          ["New this month", t.newThisMonth, `${t.newLastMonth} last month`],
          ["Submitted this month", t.submittedThisMonth, `${t.placedThisMonth} placed this month`],
          ["Follow-ups due today", t.followUpsDue, `${t.overdue} overdue`],
        ].map(([label, value, note]) => (
          <div key={label} className="rounded-[1.5rem] border border-line bg-surface p-6 shadow-soft">
            <dt className="text-sm font-medium text-ink-3">{label}</dt>
            <dd className="mt-3 font-display text-5xl font-medium tracking-tight text-ink">{value}</dd>
            <dd className="mt-2 text-sm text-ink-3">{note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <MonthlyChart title="New candidates by month" series={SOURCES} data={data.monthly} stacked />
        <MonthlyChart title="Submissions and placements by month" series={OUTCOMES} data={data.monthly} />

        <Card title="Pipeline" subtitle="Candidates at each stage">
          <BarList rows={data.byStatus.map((s) => ({ label: statusMeta(s.status).label, value: s.count }))} max={maxStatus} />
        </Card>
        <Card title="Largest specialties" subtitle="Candidates per specialty, top six">
          {data.topSpecialties.length ? (
            <BarList rows={data.topSpecialties.map((s) => ({ label: s.specialty, value: s.count }))} max={maxSpecialty} wide />
          ) : (
            <p className="text-sm text-ink-3">No candidates yet.</p>
          )}
        </Card>
      </div>

      <Card title="Recruiter performance" subtitle="Submitted and placed count status changes made in the last six months; contacts cover the last 30 days.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-3">
                {["Recruiter", "Assigned", "Active", "Contacts", "Submitted", "Placed", "Overdue follow-ups"].map((h, i) => (
                  <th key={h} scope="col" className={`py-3 font-medium ${i ? "px-3 text-right" : "pr-3"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums text-ink-2">
              {data.recruiters.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="py-3 pr-3 font-semibold text-ink">{r.name}</th>
                  {[r.assigned, r.active, r.contacts30d, r.submitted, r.placed, r.overdue].map((v, i) => (
                    <td key={i} className={`px-3 py-3 text-right ${i === 5 && v > 0 ? "font-semibold text-accent-ink" : ""}`}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Follow-ups due" subtitle="Today and overdue">
          {data.followUps.length === 0 ? (
            <p className="text-sm text-ink-3">You&apos;re all caught up.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {data.followUps.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <span>
                    {onOpenCandidate ? (
                      <button type="button" onClick={() => onOpenCandidate(f.id)} className="font-semibold text-brand-ink hover:underline">{f.fullName}</button>
                    ) : (
                      <span className="font-semibold text-ink">{f.fullName}</span>
                    )}
                    <span className="block text-ink-3">{f.assignedName || "Unassigned"}</span>
                  </span>
                  <span className={isPast(f.nextFollowUpAt) ? "font-semibold text-accent-ink" : "text-ink-2"}>
                    {isPast(f.nextFollowUpAt) ? "Overdue, " : ""}
                    {formatDateTime(f.nextFollowUpAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Referrals" subtitle="All time">
          <dl className="grid grid-cols-3 gap-4">
            {[["Received", t.referrals], ["Placed", t.referralsPlaced], ["Rewards to review", t.rewardsDue]].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-ink-3">{label}</dt>
                <dd className="mt-1 font-display text-3xl font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-[1.5rem] border border-line bg-surface p-5 shadow-soft sm:p-6">
      <h3 className="font-display text-lg font-medium text-ink">{title}</h3>
      {subtitle && <p className="text-sm text-ink-3">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function BarList({ rows, max, wide = false }: { rows: { label: string; value: number }[]; max: number; wide?: boolean }) {
  return (
    <ul className="space-y-3 text-sm">
      {rows.map((r) => (
        <li key={r.label} className={wide ? "" : "grid grid-cols-[6rem_1fr] items-center gap-3"}>
          <span className={`text-ink-2 ${wide ? "mb-1 block" : ""}`}>{r.label}</span>
          <span className="flex items-center gap-2">
            <span
              className="h-3.5 rounded-r bg-[var(--chart-1)]"
              style={{ width: `calc((100% - 2.5rem) * ${r.value / max})`, minWidth: r.value ? 2 : 0 }}
            />
            <span className="tabular-nums font-semibold text-ink">{r.value}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function MonthlyChart({ title, series, data, stacked = false }: { title: string; series: Series[]; data: TalentAnalytics["monthly"]; stacked?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const height = (m: TalentAnalytics["monthly"][number]) => (stacked ? series.reduce((sum, s) => sum + m[s.key], 0) : Math.max(...series.map((s) => m[s.key])));
  const max = axisMax(Math.max(0, ...data.map(height)));
  const ticks = [max, max * 0.75, max * 0.5, max * 0.25, 0];
  const empty = data.every((m) => height(m) === 0);

  return (
    <section className="min-w-0 rounded-[1.5rem] border border-line bg-surface p-5 shadow-soft sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-medium text-ink">{title}</h3>
          <p className="text-sm text-ink-3">Last six months</p>
        </div>
        <button type="button" aria-pressed={table} onClick={() => setTable((v) => !v)} className="text-sm font-semibold text-brand-ink hover:underline">
          {table ? "Show chart" : "Show table"}
        </button>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm" style={{ background: s.color }} aria-hidden />
            {s.label}
          </li>
        ))}
      </ul>

      {table ? (
        <table className="mt-5 w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-ink-3">
              <th scope="col" className="py-2 font-medium">Month</th>
              {series.map((s) => <th key={s.key} scope="col" className="py-2 text-right font-medium">{s.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums text-ink-2">
            {data.map((m) => (
              <tr key={m.month}>
                <th scope="row" className="py-2 font-medium text-ink">{monthLabel(m.month)}</th>
                {series.map((s) => <td key={s.key} className="py-2 text-right">{m[s.key]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="mt-5 grid grid-cols-[1.75rem_1fr] gap-x-2">
          <div className="flex h-48 flex-col justify-between text-right text-xs leading-none tabular-nums text-ink-3" aria-hidden>
            {ticks.map((n) => <span key={n} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">{n}</span>)}
          </div>
          <div className="relative h-48">
            <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
              {ticks.map((n) => <span key={n} className="block h-px bg-line" />)}
            </div>
            {empty && <p className="absolute inset-0 flex items-center justify-center text-sm text-ink-3">Nothing recorded yet</p>}
            <div className="absolute inset-0 flex" onPointerLeave={() => setActive(null)}>
              {data.map((m, i) => (
                <button
                  key={m.month}
                  type="button"
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  aria-label={`${monthLabel(m.month)}: ${series.map((s) => `${s.label} ${m[s.key]}`).join(", ")}`}
                  className={`relative flex flex-1 items-end justify-center gap-0.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${active === i ? "bg-surface-2/60" : ""}`}
                >
                  {stacked ? (
                    <span className="flex h-full w-6 flex-col-reverse">
                      {series.filter((s) => m[s.key] > 0).map((s, k, list) => (
                        <span key={s.key} className={`block w-full shrink-0 ${k === list.length - 1 ? "rounded-t" : "border-t-2 border-surface"}`} style={{ height: `${(m[s.key] / max) * 100}%`, background: s.color }} />
                      ))}
                    </span>
                  ) : (
                    series.map((s) => <span key={s.key} className="block w-4 rounded-t" style={{ height: `${(m[s.key] / max) * 100}%`, background: s.color }} />)
                  )}
                  {active === i && (
                    <span
                      role="presentation"
                      className={`pointer-events-none absolute bottom-full z-10 mb-1 w-max rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs text-ink-2 shadow-float ${
                        i === 0 ? "left-0" : i === data.length - 1 ? "right-0" : ""
                      }`}
                    >
                      <span className="block font-semibold text-ink">{monthLabel(m.month)}</span>
                      {series.map((s) => (
                        <span key={s.key} className="mt-1 flex items-center gap-2">
                          <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                          {s.label}
                          <span className="ml-auto pl-3 font-semibold tabular-nums text-ink">{m[s.key]}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <span />
          <div className="mt-2 flex text-xs text-ink-3" aria-hidden>
            {data.map((m) => <span key={m.month} className="flex-1 text-center">{monthLabel(m.month)}</span>)}
          </div>
        </div>
      )}
    </section>
  );
}
