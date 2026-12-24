"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Github, Loader2, ShieldAlert } from "lucide-react";

const DEMO_REPOS = [
  { slug: "umami-software/umami", label: "umami-software/umami" },
  { slug: "directus/directus", label: "directus/directus" },
  { slug: "calcom/cal.com", label: "calcom/cal.com" },
];

const SCAN_STEPS = [
  "Shallow cloning repository (zero npm install)...",
  "Generating BSI TR-03183-2 CycloneDX 1.7 SBOM...",
  "Parsing TypeScript/JS AST & pruning dependency graph...",
  "Querying OSV.dev aliases & CISA KEV active exploits...",
];

export function ScannerForm({ initialRepo = "" }: { initialRepo?: string }) {
  const router = useRouter();
  const [repoInput, setRepoInput] = useState(initialRepo);
  const [loading, setLoading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setStepIndex(0);
      return;
    }
    const timer = setInterval(() => {
      setStepIndex((prev) => (prev < SCAN_STEPS.length - 1 ? prev + 1 : prev));
    }, 3200);
    return () => clearInterval(timer);
  }, [loading]);

  async function triggerScan(target: string) {
    const trimmed = target.trim();
    if (!trimmed) return;
    setRepoInput(trimmed);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: trimmed }),
      });
      const data = (await res.json()) as {
        report?: { owner: string; repo: string };
        error?: string;
      };
      if (!res.ok || !data.report) {
        setError(data.error || "Failed to scan repository.");
        setLoading(false);
        return;
      }
      router.push(`/report/${data.report.owner}/${data.report.repo}`);
    } catch {
      setError("Network error while contacting scanner API.");
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void triggerScan(repoInput);
  }

  return (
    <div className="w-full max-w-2xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Github
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <label htmlFor="github-repo-url" className="sr-only">
            Public GitHub repository URL or owner/repo
          </label>
          <input
            id="github-repo-url"
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="https://github.com/umami-software/umami"
            disabled={loading}
            required
            className="w-full rounded-xl border border-slate-700 bg-[#10131b] py-3 pr-4 pl-10 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Scanning...</span>
            </>
          ) : (
            <>
              <span>Scan in 15s</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-xl border border-slate-800 bg-[#10131b] p-4"
        >
          <div className="space-y-2">
            {SCAN_STEPS.map((label, idx) => {
              const active = idx === stepIndex;
              const done = idx < stepIndex;
              return (
                <div key={label} className="flex items-center gap-2.5 text-xs">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      done
                        ? "bg-emerald-400"
                        : active
                          ? "animate-pulse bg-sky-400"
                          : "bg-slate-700"
                    }`}
                  />
                  <span
                    className={
                      done
                        ? "text-emerald-300"
                        : active
                          ? "font-medium text-slate-100"
                          : "text-slate-500"
                    }
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span>Try live:</span>
        {DEMO_REPOS.map((demo) => (
          <button
            key={demo.slug}
            type="button"
            disabled={loading}
            onClick={() => void triggerScan(demo.slug)}
            className="rounded-md border border-slate-800 bg-[#10131b] px-2.5 py-1 font-mono text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50"
          >
            {demo.label}
          </button>
        ))}
      </div>
    </div>
  );
}
