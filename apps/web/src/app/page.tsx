import Link from "next/link";
import { ArrowRight, CheckCircle2, FileJson2, Lock, Radar, ShieldCheck } from "lucide-react";
import { ScannerForm } from "@/components/ScannerForm";
import { InfoTip } from "@/components/InfoTip";
import { WaitlistBar } from "@/components/WaitlistBar";

export default function HomePage() {
  return (
    <div className="space-y-14 sm:space-y-16">
      {/* Hero */}
      <section className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3.5 py-1 text-xs font-medium text-sky-300">
          <span>EU Cyber Resilience Act · 24h incident reporting is live · Full rules Dec 11, 2027</span>
        </div>

        <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-50 sm:text-5xl">
          Docker cleans your base OS.{" "}
          <span className="text-sky-400">Klarsift handles your app code.</span>
        </h1>

        <p className="mt-4 max-w-2xl text-balance text-base leading-relaxed text-slate-400 sm:text-lg">
          Paste any public <strong className="text-slate-200">JS/TS, Python, Go, Rust, or Java</strong>{" "}
          GitHub repo. In ~15 seconds, Klarsift traces your real imports and function calls to cut
          false-alarm alerts, builds your EU-ready software inventory (
          <strong className="text-slate-200">BSI SBOM</strong>
          <InfoTip
            label="What is a BSI SBOM?"
            title="Software Bill of Materials (BSI TR-03183-2)"
            text="A complete list of every open-source library inside your app, formatted with SHA-512 fingerprints and licenses to match Germany's EU Cyber Resilience Act checklist."
          />{" "}
          + <strong className="text-slate-200">OpenVEX</strong>
          <InfoTip
            label="What is OpenVEX?"
            title="Proof That False Alarms Don't Affect You"
            text="A standard compliance file explaining which security alerts aren't reachable in your app so auditors and enterprise buyers don't block your release."
          />
          ), drafts your <strong className="text-slate-200">24h ENISA pack</strong>
          <InfoTip
            label="What is the 24h ENISA pack?"
            title="EU Emergency Incident Report Template"
            text="If hackers actively exploit a bug in your software, EU CRA Article 14 gives you 24 hours to warn Europe's cyber agency (ENISA). Klarsift pre-fills all 3 required report stages."
          />
          , and flags active exploits — with zero install and zero login.
        </p>

        <div className="mt-8 flex w-full justify-center">
          <ScannerForm />
        </div>

        <div className="mt-6 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-400 sm:flex-row sm:flex-wrap sm:gap-4">
          <Link
            href="/scope"
            className="inline-flex items-center gap-1 font-medium text-sky-300 hover:underline"
          >
            <span>Not sure if EU CRA applies to you? Take the 60-second check</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <Link href="/benchmark" className="text-slate-300 hover:text-sky-300 hover:underline">
            See 115 real self-hosted repos benchmarked
          </Link>
        </div>
      </section>

      {/* Live Proof from 115 Benchmarked Repos */}
      <section aria-labelledby="live-proof-heading" className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-emerald-400">
              Verified Live Proof · 115 Self-Hosted Repos · 5 Languages
            </p>
            <h2 id="live-proof-heading" className="mt-1 text-lg font-semibold text-slate-100">
              89% of raw 24h CISA KEV alarms proved unreachable — inspect real reports
            </h2>
          </div>
          <Link
            href="/benchmark"
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-sky-300 hover:underline"
          >
            <span>Explore all 115 repos</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* 3 Real Verified One-Click Showcase Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Link
            href="/report/pocketbase/pocketbase"
            className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-[#10131b] p-5 transition hover:border-sky-500/60"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-100 group-hover:text-sky-300">
                  pocketbase/pocketbase
                </span>
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-300">
                  Go · Symbol Proof
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                Isolates exact vulnerable call{" "}
                <code className="rounded bg-rose-500/15 px-1 py-0.5 font-mono text-[11px] text-rose-300">
                  html.Parse()
                </code>{" "}
                in <code className="font-mono text-slate-300">golang.org/x/net</code> while proving
                3 sibling CVEs aren’t directly called.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
              <span className="font-mono text-emerald-400">14 raw → 6 real alerts</span>
              <span className="inline-flex items-center gap-1 font-medium text-sky-300 group-hover:translate-x-0.5 transition-transform">
                <span>Open report</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </Link>

          <Link
            href="/report/kestra-io/kestra"
            className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-[#10131b] p-5 transition hover:border-sky-500/60"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-100 group-hover:text-sky-300">
                  kestra-io/kestra
                </span>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-300">
                  Java · 96% Noise Cut
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                Parsed <strong className="text-slate-200">2,818 source files</strong> and{" "}
                <strong className="text-slate-200">1,622 Gradle/Maven deps</strong> with zero build
                step, separating production imports from test-only scopes.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
              <span className="font-mono text-emerald-400">48 raw → 2 real alerts</span>
              <span className="inline-flex items-center gap-1 font-medium text-sky-300 group-hover:translate-x-0.5 transition-transform">
                <span>Open report</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </Link>

          <Link
            href="/report/umami-software/umami"
            className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-[#10131b] p-5 transition hover:border-sky-500/60"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-100 group-hover:text-sky-300">
                  umami-software/umami
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                  TS · 86% Noise Cut
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                Zero-install TypeScript AST pruning drops dev, type-only, and unused transitive
                chains — exporting CycloneDX 1.7 SBOM + OpenVEX v0.2.0 in seconds.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
              <span className="font-mono text-emerald-400">14 raw → 2 real alerts</span>
              <span className="inline-flex items-center gap-1 font-medium text-sky-300 group-hover:translate-x-0.5 transition-transform">
                <span>Open report</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* 3 Core Differentiators */}
      <section aria-labelledby="pillars-heading" className="space-y-4">
        <div className="text-center sm:text-left">
          <h2 id="pillars-heading" className="text-lg font-semibold text-slate-100">
            What happens when you scan a repo
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Built to save engineering teams hours of manual CVE triage and compliance paperwork.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <Radar className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-slate-100">
              Separates real bugs from false alarms
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
              Normal scanners shout about every vulnerable package sitting in your lockfile. Klarsift
              reads your JS/TS, Python, Go, Rust, and Java/Kotlin imports &amp; function calls
              directly (zero package installs) and drops dev-only, type-only, and unused packages
              automatically.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <FileJson2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-slate-100">
              EU-ready SBOM &amp; OpenVEX in one click
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
              Exports a CycloneDX 1.7 software inventory with SHA-512 hashes and licenses (following
              Germany’s BSI TR-03183-2 spec), paired with a clean OpenVEX v0.2.0 file documenting why
              unreachable bugs don’t affect your product.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <ShieldCheck className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-slate-100">
              Catches urgent 24-hour ENISA triggers
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
              Since September 2026, actively exploited vulnerabilities in shipping software must be
              reported to ENISA within 24 hours. Klarsift cross-checks OSV advisories against CISA’s
              Known Exploited list so you only wake up for real emergencies.
            </p>
          </div>
        </div>
      </section>

      {/* Honest Comparison Strip */}
      <section className="rounded-xl border border-slate-800 bg-[#10131b] p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-100">
          Where Klarsift fits in your stack
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Clear boundaries — no inflated claims, no replacing tools that already do their job well.
        </p>
        <div className="mt-4 grid gap-5 text-sm sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="font-medium text-slate-200">With Docker Hardened / Chainguard</div>
            <p className="text-xs leading-relaxed text-slate-400">
              They keep your Linux base container clean. Klarsift covers the hundreds of npm, PyPI,
              Go, Cargo, and Maven/Gradle packages inside your app, proves which bugs are
              unreachable, and prepares your CRA files.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-slate-200">Instead of blank compliance portals</div>
            <p className="text-xs leading-relaxed text-slate-400">
              Rather than manually triaging hundreds of alerts in spreadsheets or GRC forms, you
              export evidence straight from your actual imports and commit history.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-slate-200">Without $20k/yr enterprise sales calls</div>
            <p className="text-xs leading-relaxed text-slate-400">
              Run instant scans on the web, drop our Apache-2.0 CLI into GitHub Actions in 5 lines,
              and get EU CRA artifacts working on Day 1.
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-800 pt-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Never runs untrusted install scripts
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Supports JS/TS, Python, Go, Rust &amp; Java (including hybrid monorepos)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Honest warnings whenever dynamic imports exist
          </span>
        </div>
      </section>

      {/* How we keep scans safe */}
      <section className="rounded-xl border border-slate-800 bg-[#10131b] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100">
              How we keep repository scans safe
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Scanning untrusted repositories safely matters. Every scan runs as a read-only
              shallow clone with symlinks, git hooks, and submodules disabled — we never run{" "}
              <code className="font-mono text-slate-300">npm install</code>, never execute lifecycle
              scripts, strip all worker environment secrets, and wipe temporary files immediately
              after finishing.
            </p>
          </div>
        </div>
      </section>

      <WaitlistBar source="home" />
    </div>
  );
}
