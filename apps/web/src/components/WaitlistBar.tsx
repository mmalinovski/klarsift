"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";

interface WaitlistBarProps {
  repoUrl?: string;
  source: "report" | "scope" | "benchmark" | "home";
  headline?: string;
  subtext?: string;
}

export function WaitlistBar({
  repoUrl,
  source,
  headline = "Need a 10-year Annex VII Release Vault & 24h ENISA KEV Watch?",
  subtext = "Our CLI and GitHub Action are free. Join the Cloud Beta for immutable 10-year release archiving, automated multi-version KEV alerts, and copy-ready ENISA SRP filing packs.",
}: WaitlistBarProps) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setErrorMsg("");

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, repoUrl, source }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatus("error");
        setErrorMsg(data.error || "Could not join waitlist.");
        return;
      }
      setStatus("done");
    } catch {
      setStatus("error");
      setErrorMsg("Network error. Please try again.");
    }
  }

  return (
    <section className="rounded-xl border border-sky-500/30 bg-gradient-to-r from-sky-950/40 via-[#10131b] to-[#10131b] p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <h2 className="text-base font-semibold text-slate-100">{headline}</h2>
          <p className="mt-1 text-sm text-slate-400">{subtext}</p>
        </div>

        {status === "done" ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You’re on the list — we’ll send the GitHub Action invite shortly.</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
            <label htmlFor={`waitlist-email-${source}`} className="sr-only">
              Work email
            </label>
            <input
              id={`waitlist-email-${source}`}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:w-64"
            />
            <button
              type="submit"
              disabled={status === "loading"}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
            >
              <span>{status === "loading" ? "Saving..." : "Get GitHub Action"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
      {errorMsg && <p className="mt-2 text-xs text-rose-400">{errorMsg}</p>}
    </section>
  );
}
