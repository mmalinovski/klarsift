"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { humanizeError } from "@/lib/errors";
import { Spinner } from "./Spinner";
import { useToast } from "./ToastProvider";

interface WaitlistBarProps {
  repoUrl?: string;
  source: "report" | "scope" | "benchmark" | "home" | "cli";
  headline?: string;
  subtext?: string;
}

export function WaitlistBar({
  repoUrl,
  source,
  headline = "Want automatic 10-year release archiving & 24h ENISA alerts?",
  subtext = "Our web scanner, CLI, and GitHub Action are free forever. Join the Cloud Beta for private repos, 10-year EU compliance archives, and instant alerts when a new exploit hits an older version you shipped.",
}: WaitlistBarProps) {
  const { notify } = useToast();
  const inputId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setStatus("error");
      setErrorMsg("Please enter a valid work email address (for example, alex@company.com).");
      inputRef.current?.focus();
      return;
    }

    setStatus("loading");
    setErrorMsg("");

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed, website, repoUrl, source }),
      });
      let data: { error?: string } = {};
      try {
        data = (await res.json()) as { error?: string };
      } catch {
        // Handled below
      }
      if (!res.ok) {
        const friendly = humanizeError(data.error, res.status);
        setStatus("error");
        setErrorMsg(friendly);
        notify({
          variant: "error",
          title: "Couldn’t save your email",
          description: friendly,
        });
        return;
      }
      setStatus("done");
      notify({
        variant: "success",
        title: "You’re on the early access list",
        description: "We’ll send your Cloud Beta & GitHub Action setup invite soon.",
      });
    } catch (err) {
      const friendly = humanizeError(err);
      setStatus("error");
      setErrorMsg(friendly);
      notify({
        variant: "error",
        title: "Connection issue",
        description: friendly,
      });
    }
  }

  return (
    <section
      aria-label="Early access signup"
      className="rounded-xl border border-sky-500/30 bg-gradient-to-r from-sky-950/40 via-[#10131b] to-[#10131b] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <h2 className="text-base font-semibold text-slate-100">{headline}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-400">{subtext}</p>
        </div>

        {status === "done" ? (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You’re on the list — we’ll email your invite shortly.</span>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto"
          >
            {/* Hidden spam honeypot — invisible to humans and assistive tech */}
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <label htmlFor={inputId} className="sr-only">
              Work email address
            </label>
            <input
              ref={inputRef}
              id={inputId}
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="send"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) {
                  setErrorMsg("");
                  setStatus("idle");
                }
              }}
              aria-invalid={status === "error"}
              aria-describedby={errorMsg ? errorId : undefined}
              placeholder="you@company.com"
              className={`min-h-[44px] w-full rounded-xl border bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:outline-none sm:w-64 sm:text-sm ${
                status === "error"
                  ? "border-rose-500/70 focus:border-rose-400"
                  : "border-slate-700 focus:border-sky-400"
              }`}
            />
            <button
              type="submit"
              disabled={status === "loading"}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
            >
              {status === "loading" ? (
                <>
                  <Spinner size="sm" label="Joining waitlist" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <span>Join Cloud Beta</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        )}
      </div>
      {errorMsg && (
        <p id={errorId} role="alert" className="mt-2.5 flex items-center gap-1.5 text-xs text-rose-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </p>
      )}
      {status !== "done" && (
        <p className="mt-3 text-[11px] text-slate-500">
          Used only for Cloud Beta invites — zero spam, zero tracking cookies, delete anytime.{" "}
          <Link href="/privacy" className="text-sky-400 hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      )}
    </section>
  );
}
