import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ChevronRight, Phone, SearchX } from "lucide-react";
import { DatabaseError, getJobs } from "@/lib/db";
import JobCard from "@/components/JobCard";
import JobFilters from "@/components/JobFilters";
import { ImageReveal, Reveal, Stagger, StaggerItem } from "@/components/motion/Reveal";
import { COMPANY_INFO } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Find Healthcare Jobs | Travel Nursing & Allied Positions",
  description:
    "Search verified travel nurse, allied health, and direct-hire clinical jobs across leading US health systems. High pay packages and day-one benefits.",
};

export const revalidate = 30;

interface JobsPageProps {
  searchParams: Promise<{
    search?: string;
    department?: string;
    specialty?: string;
    state?: string;
    employmentType?: string;
    sortBy?: "newest" | "pay";
  }>;
}

export default async function JobsPage(props: JobsPageProps) {
  const searchParams = await props.searchParams;

  const filters = {
    search: searchParams.search || "",
    department: searchParams.department || "all",
    specialty: searchParams.specialty || "all",
    state: searchParams.state || "all",
    employmentType: searchParams.employmentType || "all",
    sortBy: searchParams.sortBy || "newest",
  };

  const { jobs, total, unavailable } = await getJobs(filters)
    .then((r) => ({ ...r, unavailable: false }))
    .catch((e) => {
      if (e instanceof DatabaseError) return { jobs: [], total: 0, unavailable: true };
      throw e;
    });

  return (
    <>
      {/* Page header */}
      <section className="border-b border-line bg-surface">
        <div className="container-page pb-10 pt-8 sm:pb-12 sm:pt-10">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-ink-3">
            <Link href="/" className="hover:text-ink">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span aria-current="page" className="font-medium text-ink">
              Clinical jobs
            </span>
          </nav>

          <div className="mt-6 grid items-center gap-10 lg:grid-cols-12">
            <div className="max-w-2xl lg:col-span-7">
              <p className="eyebrow rise">Verified hospital orders</p>
              <h1
                className="rise mt-4 font-display text-display font-medium text-ink"
                style={{ "--delay": "0.08s" } as React.CSSProperties}
              >
                Healthcare job opportunities
              </h1>
              <p
                className="rise mt-4 text-lead text-ink-2"
                style={{ "--delay": "0.16s" } as React.CSSProperties}
              >
                Explore verified travel nursing, therapy, allied health, and permanent clinical positions. Filter by
                specialty, state, and contract type.
              </p>
            <p className="rise mt-6 flex items-center gap-2.5 text-sm text-ink-3" style={{ "--delay": "0.24s" } as React.CSSProperties}>
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-bright opacity-50 motion-reduce:hidden" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-bright" />
              </span>
              <span>
              {unavailable ? (
                "Openings are temporarily unavailable"
              ) : (
                <>
                  <strong className="font-semibold text-ink">{total}</strong> active{" "}
                  {total === 1 ? "opening" : "openings"}
                </>
              )}
              </span>
            </p>
            </div>

            {/* Clinician photo — beside the copy, never behind it (desktop only) */}
            <div
              className="rise relative hidden lg:col-span-5 lg:block"
              style={{ "--delay": "0.2s", "--rise": "24px" } as React.CSSProperties}
            >
              <div className="absolute -bottom-4 -right-4 left-8 top-8 rounded-[2rem] bg-brand-soft" aria-hidden />
              <div className="relative aspect-[5/4] overflow-hidden rounded-[2rem] shadow-lift">
                <div className="unveil absolute inset-0" style={{ "--delay": "0.3s" } as React.CSSProperties}>
                  <div className="zoom-settle absolute inset-0" style={{ "--delay": "0.3s" } as React.CSSProperties}>
                    <Image
                      src="/images/clinician-desk.jpg"
                      alt="Clinician in a white coat with a stethoscope at her desk"
                      fill
                      priority
                      sizes="480px"
                      className="object-cover object-[50%_25%]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container-page py-10 sm:py-12">
        <Suspense fallback={<div className="mb-8 h-40 animate-pulse rounded-3xl border border-line bg-surface" />}>
          <JobFilters />
        </Suspense>

        {/* Results meta */}
        <div className={`mb-6 items-center justify-between gap-4 ${unavailable ? "hidden" : "flex"}`} aria-live="polite">
          <p className="text-[0.9375rem] text-ink-2">
            Showing <strong className="font-semibold text-ink">{jobs.length}</strong>{" "}
            {jobs.length === 1 ? "position" : "positions"}
            {total > jobs.length && ` of ${total}`}
          </p>
          <p className="hidden text-sm text-ink-3 sm:block">
            Sorted by{" "}
            <span className="font-medium text-ink">{filters.sortBy === "pay" ? "highest pay" : "most recent"}</span>
          </p>
        </div>

        {jobs.length > 0 ? (
          <Stagger className="grid gap-6 md:grid-cols-2" stagger={0.06}>
            {jobs.map((job) => (
              <StaggerItem key={job.id} className="h-full">
                <JobCard job={job} />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <div className="mx-auto my-8 max-w-lg rounded-[1.75rem] border border-line bg-surface p-10 text-center sm:p-12">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-2 text-ink-3">
              <SearchX className="h-7 w-7" aria-hidden />
            </div>
            <h2 className="mt-5 font-display text-xl font-medium text-ink">
              {unavailable ? "We can't load jobs right now" : "No matching clinical jobs found"}
            </h2>
            <p className="mt-2 leading-relaxed text-ink-3">
              {unavailable
                ? "Please try again in a moment, or call us and we'll tell you what's open."
                : "We couldn't find positions matching your criteria. Try adjusting or resetting your specialty and location filters."}
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              {unavailable ? (
                <a href={COMPANY_INFO.phoneHref} className="btn-accent">
                  <Phone className="h-4 w-4" aria-hidden />
                  {COMPANY_INFO.phone}
                </a>
              ) : (
                <Link href="/jobs" className="btn-accent">
                  Clear all filters
                </Link>
              )}
              <Link href="/join" className="btn-secondary">
                Join our talent network
              </Link>
            </div>
          </div>
        )}

        {/* Recruiter banner — image and copy side by side, never overlapping */}
        <Reveal className="mt-20 overflow-hidden rounded-[2.25rem] bg-spruce text-white">
          <div className="grid lg:grid-cols-12">
            <div className="relative aspect-[16/10] overflow-hidden lg:col-span-5 lg:aspect-auto">
              <ImageReveal className="absolute inset-0" delay={0.15}>
                <Image
                  src="/images/care-coordinator.jpg"
                  alt="Smiling professional with glasses in a bright modern office"
                  fill
                  sizes="(min-width: 1024px) 520px, 100vw"
                  className="object-cover object-[62%_30%]"
                />
              </ImageReveal>
            </div>
            <div className="relative p-8 sm:p-12 lg:col-span-7 lg:p-14">
              <div className="absolute inset-0 bg-dots-light" aria-hidden />
              <div className="relative">
              <p className="eyebrow eyebrow-on-dark">Looking for something specific?</p>
              <h2 className="mt-5 font-display text-title font-medium text-white sm:text-[2.5rem] sm:leading-[1.1]">
                Speak directly with an Ideal Healthcare <span className="em em-on-dark">recruitment</span> specialist.
              </h2>
              <p className="mt-5 max-w-xl leading-relaxed text-spruce-50/75">
                Our clinical placement coordinators maintain direct access to unadvertised hospital requests, rapid
                response units, and upcoming contract blocks across leading medical networks.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/join" className="btn-light btn-shine group">
                  Join our talent network
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <a href={COMPANY_INFO.phoneHref} className="btn-on-dark">
                  <Phone className="h-4 w-4 text-coral-300" aria-hidden />
                  Call {COMPANY_INFO.phone}
                </a>
              </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </>
  );
}
