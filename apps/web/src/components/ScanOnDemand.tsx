"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { humanizeError } from "@/lib/errors";
import { useLiveEvents } from "@/lib/use-live-events";
import { Spinner } from "./Spinner";
import { useToast } from "./ToastProvider";

const STEPS = [
  "Grabbing a read-only snapshot from GitHub",
  "Generating CycloneDX 1.7 SBOM with SHA-512 hashes",
  "Tracing TypeScript & JavaScript imports to filter false alarms",
  "Checking OSV.dev advisories & CISA KEV 24h triggers",
];

export function ScanOnDemand({ owner, repo }: { owner: string; repo: string }) {
  const router = useRouter();
  const { notify } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Listen to real-time SSE: if another session finishes scanning this repo, open immediately!
  useLiveEvents(
    useCallback(
      (event) => {
        if (
          event.type === "scan:completed" &&
          event.owner.toLowerCase() === owner.toLowerCase() &&
          event.repo.toLowerCase() === repo.toLowerCase()
        ) {
          router.refresh();
        }
      },
      [owner, repo, router]
    )
  );

  useEffect(() => {
    if (error) return;
    setStepIdx(0);
    setElapsedSec(0);
    const stepTimer = setInterval(() => {
      setStepIdx((prev) => (prev < STEPS.length - 1 ? prev + 1 : prev));
    }, 3200);
    const clockTimer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      clearInterval(stepTimer);
      clearInterval(clockTimer);
    };
  }, [error, attempt]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setError(null);
      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repoUrl: `https://github.com/${owner}/${repo}` }),
        });
        let data: { error?: string } = {};
        try {
          data = (await res.json()) as { error?: string };
        } catch {
          // Handled below
        }
        if (!res.ok) {
          const friendly = humanizeError(data.error, res.status);
          if (!cancelled) {
            setError(friendly);
            notify({
              variant: "error",
              title: `Scan failed for ${owner}/${repo}`,
              description: friendly,
            });
          }
          return;
        }
        if (!cancelled) {
          notify({
            variant: "success",
            title: `Scan complete for ${owner}/${repo}`,
            description: "Your EU CRA readiness report is ready.",
          });
          router.refresh();
        }
      } catch (err) {
        const friendly = humanizeError(err);
        if (!cancelled) {
          setError(friendly);
          notify({
            variant: "error",
            title: "Connection interrupted",
            description: friendly,
          });
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, router, attempt, notify]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-500/30 bg-rose-950/20 p-6 text-center sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-slate-100">
          Couldn’t scan {owner}/{repo}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-rose-300">{error}</p>
        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Try scanning again</span>
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-sky-500/50"
          >
            Back to Scanner
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-[#10131b] p-6 sm:p-8"
    >
      <div className="flex flex-col items-center text-center">
        <Spinner size="lg" label={`Scanning ${owner}/${repo}`} />
        <h1 className="mt-4 text-lg font-semibold text-slate-100">
          Scanning {owner}/{repo}...
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Hang tight — most repositories finish in 10 to 25 seconds ({elapsedSec}s elapsed).
        </p>
      </div>

      <ol className="mt-6 space-y-2.5 border-t border-slate-800 pt-5 text-left text-xs">
        {STEPS.map((label, idx) => {
          const done = idx < stepIdx;
          const active = idx === stepIdx;
          return (
            <li key={label} className="flex items-center gap-2.5">
              {done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : active ? (
                <Spinner size="xs" label={label} />
              ) : (
                <span className="ml-1 h-2 w-2 shrink-0 rounded-full bg-slate-700" aria-hidden="true" />
              )}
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
            </li>
          );
        })}
      </ol>
    </div>
  );
}
