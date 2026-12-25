import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-[#10131b] p-6 text-center sm:p-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400">
        <Compass className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="mt-4 font-mono text-xs uppercase tracking-wider text-sky-400">Page not found</p>
      <h1 className="mt-1.5 text-2xl font-bold text-slate-100">We couldn’t find that page</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        The link may be outdated or mistyped. You can start a fresh repository scan or browse the
        live EU CRA benchmark below.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
        >
          <span>Scan a GitHub repo</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link
          href="/benchmark"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-sky-500/50"
        >
          View Benchmark
        </Link>
      </div>
    </div>
  );
}
