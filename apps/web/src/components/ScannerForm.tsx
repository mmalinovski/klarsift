"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Github, ShieldAlert } from "lucide-react";
import { humanizeError, validateGitHubInput } from "@/lib/errors";
import { Spinner } from "./Spinner";
import { useToast } from "./ToastProvider";

const DEMO_REPOS = [
  { slug: "umami-software/umami", label: "umami-software/umami", note: "TS · 86% cut" },
  { slug: "fastapi/fastapi", label: "fastapi/fastapi", note: "Python" },
  { slug: "pocketbase/pocketbase", label: "pocketbase/pocketbase", note: "Go" },
];

const SCAN_STEPS = [
  {
    title: "Fetching a read-only snapshot from GitHub",
    detail: "Shallow clone only — we never run npm install, pip install, or execute your code",
  },
  {
    title: "Building your EU-ready software inventory (SBOM)",
    detail: "Generating CycloneDX 1.7 with SHA-512 package hashes (JS/TS & Python)",
  },
  {
    title: "Tracing what your code actually imports",
    detail: "Dropping dev-only, type-only, and unused packages automatically",
  },
  {
    title: "Checking live vulnerability & active-exploit databases",
    detail: "Matching OSV.dev advisories against CISA KEV 24h triggers",
  },
];

export function ScannerForm({ initialRepo = "" }: { initialRepo?: string }) {
  const router = useRouter();
  const { notify } = useToast();
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [repoInput, setRepoInput] = useState(initialRepo);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setStepIndex(0);
      setElapsedSec(0);
      return;
    }
    const stepTimer = setInterval(() => {
      setStepIndex((prev) => (prev < SCAN_STEPS.length - 1 ? prev + 1 : prev));
    }, 3200);
    const clockTimer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      clearInterval(stepTimer);
      clearInterval(clockTimer);
    };
  }, [loading]);

  async function triggerScan(target: string) {
    const trimmed = target.trim();
    const validationError = validateGitHubInput(trimmed);
    if (validationError) {
      setError(validationError);
      setTouched(true);
      inputRef.current?.focus();
      return;
    }

    setRepoInput(trimmed);
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: trimmed }),
      });

      let data: {
        report?: {
          owner: string;
          repo: string;
          metrics?: { noiseReductionPct?: number };
        };
        cached?: boolean;
        error?: string;
      } = {};
      try {
        data = (await res.json()) as typeof data;
      } catch {
        // Non-JSON proxy error handled below
      }

      if (!res.ok || !data.report) {
        const friendly = humanizeError(data.error, res.status);
        setError(friendly);
        setLoading(false);
        notify({
          variant: "error",
          title: "Couldn’t finish that scan",
          description: friendly,
        });
        inputRef.current?.focus();
        return;
      }

      const cut = data.report.metrics?.noiseReductionPct;
      notify({
        variant: "success",
        title: `${data.report.owner}/${data.report.repo} is ready`,
        description:
          cut !== undefined
            ? data.cached
              ? `Opened saved report (${cut}% false alarms filtered out).`
              : `Fresh scan finished — ${cut}% of raw alerts filtered out.`
            : "Opening your CRA readiness report...",
      });

      router.push(`/report/${data.report.owner}/${data.report.repo}`);
    } catch (err) {
      const friendly = humanizeError(err);
      setError(friendly);
      setLoading(false);
      notify({
        variant: "error",
        title: "Connection issue",
        description: friendly,
      });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void triggerScan(repoInput);
  }

  function handleBlur() {
    if (!repoInput.trim()) return;
    setTouched(true);
    setError(validateGitHubInput(repoInput));
  }

  function handleChange(val: string) {
    setRepoInput(val);
    if (error) {
      // Clear error immediately once user starts fixing it
      setError(null);
    }
  }

  return (
    <div className="w-full max-w-2xl text-left">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch"
      >
        <div className="relative flex-1">
          <Github
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <label htmlFor={inputId} className="sr-only">
            Public GitHub repository URL or owner/repo
          </label>
          <input
            ref={inputRef}
            id={inputId}
            name="repoUrl"
            type="text"
            value={repoInput}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={handleBlur}
            placeholder="github.com/owner/repo or umami-software/umami"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            disabled={loading}
            required
            aria-invalid={Boolean(error && touched)}
            aria-describedby={error ? `${errorId} ${helpId}` : helpId}
            className={`min-h-[48px] w-full rounded-xl border bg-[#10131b] py-3 pr-4 pl-10 font-mono text-base text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60 sm:text-sm ${
              error ? "border-rose-500/70 focus:border-rose-400" : "border-slate-700 focus:border-sky-400"
            }`}
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-400 px-6 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loading ? (
            <>
              <Spinner size="sm" label="Scanning repository" />
              <span>Scanning ({elapsedSec}s)...</span>
            </>
          ) : (
            <>
              <span>Check My Repo</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p id={helpId} className="mt-2 text-xs text-slate-500">
        Works on public JavaScript, TypeScript, Python, Go, Rust, and hybrid repos (including
        monorepos). No sign-up needed.
      </p>

      {error && (
        <div
          id={errorId}
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs leading-relaxed text-rose-300"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-xl border border-slate-800 bg-[#10131b] p-4"
        >
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5 text-xs">
            <span className="font-medium text-slate-200">
              Analyzing <code className="font-mono text-sky-300">{repoInput}</code>
            </span>
            <span className="font-mono text-slate-400">{elapsedSec}s elapsed</span>
          </div>
          <ol className="space-y-2.5">
            {SCAN_STEPS.map((step, idx) => {
              const active = idx === stepIndex;
              const done = idx < stepIndex;
              return (
                <li key={step.title} className="flex items-start gap-2.5 text-xs">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    ) : active ? (
                      <Spinner size="xs" label={step.title} />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-slate-700" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={
                        done
                          ? "font-medium text-emerald-300"
                          : active
                            ? "font-medium text-slate-100"
                            : "text-slate-500"
                      }
                    >
                      {step.title}
                    </div>
                    {active && <div className="mt-0.5 text-[11px] text-slate-400">{step.detail}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span>Try an example:</span>
        {DEMO_REPOS.map((demo) => (
          <button
            key={demo.slug}
            type="button"
            disabled={loading}
            onClick={() => void triggerScan(demo.slug)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#10131b] px-3 py-1.5 font-mono text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50"
          >
            <span>{demo.label}</span>
            <span className="hidden font-sans text-[11px] text-slate-500 sm:inline">
              · {demo.note}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
