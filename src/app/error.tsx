"use client";

import { Phone, RotateCw } from "lucide-react";
import { COMPANY_INFO } from "@/lib/constants";

/** Shown when a page can't load its data, instead of stale or placeholder content. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container-page flex min-h-[70vh] items-center justify-center py-20">
      <div className="max-w-lg text-center">
        <p className="eyebrow justify-center">Temporarily unavailable</p>
        <h1 className="mt-5 font-display text-display font-medium text-ink">We couldn&apos;t load this page.</h1>
        <p className="mt-5 text-lead text-ink-2">Please try again in a moment. If it&apos;s urgent, our team can help by phone.</p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          {/* A full reload also re-fetches the server data, which reset() alone does not. */}
          <button
            type="button"
            onClick={() => {
              reset();
              window.location.reload();
            }}
            className="btn-accent"
          >
            <RotateCw className="h-4 w-4" aria-hidden />
            Try again
          </button>
          <a href={COMPANY_INFO.phoneHref} className="btn-secondary">
            <Phone className="h-4 w-4" aria-hidden />
            {COMPANY_INFO.phone}
          </a>
        </div>
      </div>
    </div>
  );
}
