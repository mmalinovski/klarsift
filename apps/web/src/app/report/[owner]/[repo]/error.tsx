"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, ShieldAlert } from "lucide-react";

export default function ReportError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[klarsift] Report page error:", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-rose-500/30 bg-[#10131b] p-6 text-center sm:p-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-semibold text-slate-100">
        We couldn’t load this repository report
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        The report data may still be syncing or our database connection blinked. Try reloading once,
        or head back to the benchmark.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Reload report</span>
        </button>
        <Link
          href="/benchmark"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-sky-500/50"
        >
          Browse Benchmark
        </Link>
      </div>
    </div>
  );
}
