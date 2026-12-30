"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, ShieldAlert, Sparkles } from "lucide-react";
import { humanizeError } from "@/lib/errors";
import { Spinner } from "./Spinner";
import { InfoTip } from "./InfoTip";
import { useToast } from "./ToastProvider";

type PaidTier = "pricing_starter" | "pricing_growth" | "pricing_enterprise";

const TIER_META: Record<PaidTier, { name: string; price: string }> = {
  pricing_starter: { name: "Starter Beta", price: "€99/mo" },
  pricing_growth: { name: "Growth Beta", price: "€299/mo" },
  pricing_enterprise: { name: "Enterprise", price: "Custom (€999+/mo)" },
};

export function PricingCards() {
  const { notify } = useToast();
  const emailId = useId();
  const repoId = useId();
  const emailRef = useRef<HTMLInputElement | null>(null);

  const [selectedTier, setSelectedTier] = useState<PaidTier | null>(null);
  const [email, setEmail] = useState("");
  const [repoHint, setRepoHint] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [doneTier, setDoneTier] = useState<PaidTier | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function selectPlan(tier: PaidTier) {
    setSelectedTier(tier);
    setDoneTier(null);
    setErrorMsg(null);
    setTimeout(() => emailRef.current?.focus(), 60);
  }

  async function handleReserve(e: FormEvent) {
    e.preventDefault();
    if (!selectedTier) return;
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg("Please enter a valid work email address (e.g. alex@company.com).");
      emailRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmed,
          repoUrl: repoHint.trim() || undefined,
          source: selectedTier,
          website,
        }),
      });
      let data: { error?: string } = {};
      try {
        data = (await res.json()) as { error?: string };
      } catch {
        // Handled below
      }
      if (!res.ok) {
        const friendly = humanizeError(data.error, res.status);
        setErrorMsg(friendly);
        notify({ variant: "error", title: "Couldn’t reserve spot", description: friendly });
        return;
      }

      const meta = TIER_META[selectedTier];
      setDoneTier(selectedTier);
      notify({
        variant: "success",
        title: `Reserved ${meta.name} (${meta.price})`,
        description: "No card charged today — we’ll email your private Cloud Beta invite soon.",
      });
    } catch (err) {
      const friendly = humanizeError(err);
      setErrorMsg(friendly);
      notify({ variant: "error", title: "Connection issue", description: friendly });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Zero-Source-Code Security Guarantee Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-100">
              Built for confidential repos — your source code never leaves your network
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
              Run our open-source CLI inside your own CI runner (GitHub Actions, GitLab CI,
              Bitbucket, or on-prem Jenkins). No GitHub repo access tokens needed — only SBOM &amp;
              reachability metadata syncs to your vault, with optional{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-emerald-300">
                --redact-paths
              </code>{" "}
              to hash internal filenames.
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center self-start rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-300 sm:self-center">
          0% Source Code Uploaded
          <InfoTip
            label="How does 0% Source Code Uploaded work?"
            title="Zero-Source-Code Architecture"
            text="The CLI scans inside your own CI runner and throws away your source code before syncing. Only your open-source dependency list (SBOM) and vulnerability status are archived in Klarsift Cloud."
          />
        </span>
      </div>

      {/* 3 Core Pricing Tiers */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Free Tier */}
        <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#10131b] p-6">
          <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">
            Apache-2.0 Open Source
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-100">Free Forever</h2>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-mono text-4xl font-bold text-slate-50">€0</span>
            <span className="text-xs text-slate-400">/ forever · no credit card</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            Everything you need to cut false-alarm alerts and generate EU CRA files for public repos
            or local CI builds.
          </p>

          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-slate-300">
            {[
              "Instant public GitHub repo scanner (no login)",
              "JS/TS, Python, Go, Rust & Java zero-install reachability",
              "BSI TR-03183-2 CycloneDX 1.7 SBOM + OpenVEX v0.2.0",
              "Annex VII Technical File & 24h ENISA Filing Pack drafts",
              "Local CLI (npx klarsift) & 5-line GitHub Action (--fail-on-kev)",
              "Live embeddable README CRA SVG badge",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <Link
            href="/"
            className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#090b10] px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-sky-500/60 hover:text-sky-300"
          >
            <span>Start Scanning Free</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Starter Tier */}
        <div className="relative flex flex-col rounded-2xl border-2 border-sky-500/60 bg-gradient-to-b from-sky-950/30 via-[#10131b] to-[#10131b] p-6 shadow-lg shadow-sky-950/20">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase tracking-wider text-sky-400">
              Cloud Beta
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Most Popular
            </span>
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-100">Starter</h2>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-mono text-4xl font-bold text-slate-50">€99</span>
            <span className="text-xs text-slate-400">/ month · flat team price</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            For indie teams &amp; seed startups shipping commercial self-hosted Docker, Electron, or
            Python/Go software in the EU.
          </p>

          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-slate-300">
            {[
              "Zero-source-code CI sync for up to 5 private/confidential repos (GitHub, GitLab, Bitbucket, on-prem)",
              "No repo read-access tokens required — optional --redact-paths hashes internal file paths",
              "10-Year Immutable Release Vault (CRA Art. 13.13 archive with SHA-256 proofs)",
              "Daily 24h ENISA KEV Watch across ALL older shipped versions (zero repo cloning)",
              "Instant Slack & email alerts + pre-filled 24h / 72h / 14-day ENISA incident packs",
              "Zero per-seat pricing cliffs — invite your whole team",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => selectPlan("pricing_starter")}
            className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            <span>Reserve Starter Beta (€99/mo)</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Growth Tier */}
        <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#10131b] p-6">
          <div className="font-mono text-xs uppercase tracking-wider text-amber-400">
            Open-Core &amp; Scaleups
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-100">Growth</h2>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-mono text-4xl font-bold text-slate-50">€299</span>
            <span className="text-xs text-slate-400">/ month · flat team price</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            For growing B2B &amp; open-core teams answering EU enterprise security questionnaires and
            preparing for CE self-assessment.
          </p>

          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-slate-300">
            {[
              "Everything in Starter, plus up to 25 private/confidential repositories",
              "Hosted CRA Trust Portal (security.yourcompany.com)",
              "Enterprise customer downloads for signed SBOM + OpenVEX per release",
              "Human OpenVEX sign-off & dynamic-import review audit trail",
              "Continuous CISA KEV + ENISA EUVD monitoring across release lines",
              "Priority email & EU CRA onboarding support",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => selectPlan("pricing_growth")}
            className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm font-semibold text-sky-300 transition hover:bg-sky-500/20"
          >
            <span>Reserve Growth Beta (€299/mo)</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Inline Reservation Box (shown when a paid tier is clicked) */}
      {selectedTier && (
        <section
          aria-live="polite"
          className="rounded-2xl border border-sky-500/50 bg-[#10131b] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
                Early Access Reservation · No Payment Today
              </p>
              <h3 className="mt-1 text-lg font-semibold text-slate-100">
                Reserve {TIER_META[selectedTier].name} ({TIER_META[selectedTier].price})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTier(null)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Close
            </button>
          </div>

          {doneTier === selectedTier ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                You’re reserved for <strong>{TIER_META[selectedTier].name}</strong>! We’ll reach out
                shortly with early access onboarding — no credit card required until you’re live.
              </span>
            </div>
          ) : (
            <form onSubmit={handleReserve} noValidate className="mt-4 space-y-3">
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
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={emailId} className="block text-xs font-medium text-slate-300">
                    Work email <span className="text-rose-400">*</span>
                  </label>
                  <input
                    ref={emailRef}
                    id={emailId}
                    type="email"
                    required
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="you@company.com"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor={repoId} className="block text-xs font-medium text-slate-300">
                    Company or main stack (optional)
                  </label>
                  <input
                    id={repoId}
                    type="text"
                    value={repoHint}
                    onChange={(e) => setRepoHint(e.target.value)}
                    placeholder="e.g. Self-hosted Next.js + Python Docker app"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-rose-400">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] text-slate-500">
                  No billing today · Early beta teams lock in 30% founder discount ·{" "}
                  <Link href="/privacy" className="text-sky-400 hover:underline">
                    Privacy Policy
                  </Link>
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Spinner size="sm" label="Saving reservation" />
                      <span>Reserving...</span>
                    </>
                  ) : (
                    <>
                      <span>Confirm Beta Spot</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Enterprise Strip */}
      <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-800 bg-[#10131b] p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="max-w-xl">
          <h2 className="text-base font-semibold text-slate-100">
            Need air-gapped self-hosting, EU-only VPC deployment, or SSO/SAML?
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Enterprise plans start at €999/month for banks, exchanges, and regulated manufacturers
            who run Klarsift Vault inside their own private VPC/Docker network (zero outbound data),
            plus Annex III/IV notified-body packs and custom SLA.
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectPlan("pricing_enterprise")}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#090b10] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
        >
          <span>Request Enterprise Beta</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </section>

      {/* Honest Plain-English FAQ */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-100">Common questions</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Why pay if the CLI &amp; GitHub Action are free?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              The free CLI checks your build today — but GitHub deletes CI artifacts after 90 days
              and stops scanning old releases. EU CRA requires 10-year retention and 24-hour alerts
              when a new exploit hits an older version customers still run.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Do you ever access or store our confidential source code?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Never. Our Apache-2.0 CLI scans inside your own CI runner (GitHub, GitLab, Bitbucket,
              or Jenkins) and only syncs open-source SBOM/VEX metadata — zero source code, zero repo
              OAuth tokens, and optional <code className="font-mono">--redact-paths</code> hides
              internal filenames too.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="text-sm font-semibold text-slate-100">
              How do EU VAT invoices work?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Cloud subscriptions will use a Merchant of Record (Paddle) with automatic EU B2B
              reverse-charge VAT invoicing — zero procurement headaches.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
