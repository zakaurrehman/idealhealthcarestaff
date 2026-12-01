"use client";

import { DatabaseZap, RotateCw } from "lucide-react";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container-page flex min-h-[70vh] items-center justify-center py-20">
      <div role="alert" className="max-w-lg rounded-[2rem] border border-line bg-surface p-8 text-center shadow-lift sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
          <DatabaseZap className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mt-6 font-display text-2xl font-medium text-ink">The portal can&apos;t reach its database</h1>
        <p className="mt-3 text-ink-2">
          You are still signed in and nothing has been changed. If this continues, check that the Supabase project is running and not
          paused.
        </p>
        <button
          type="button"
          onClick={() => {
            reset();
            window.location.reload();
          }}
          className="btn-accent mt-7"
        >
          <RotateCw className="h-4 w-4" aria-hidden />
          Try again
        </button>
      </div>
    </div>
  );
}
