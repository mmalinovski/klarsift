import Link from "next/link";
import { ArrowRight, CheckCircle2, FileJson2, Radar, ShieldCheck } from "lucide-react";
import { ScannerForm } from "@/components/ScannerForm";
import { WaitlistBar } from "@/components/WaitlistBar";

export default function HomePage() {
  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3.5 py-1 text-xs font-medium text-sky-300">
          <span>EU Cyber Resilience Act • Article 14 Active • Full Enforcement Dec 11, 2027</span>
        </div>

        <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-50 sm:text-5xl">
          Docker cleans your base OS.{" "}
          <span className="text-sky-400">Vexline handles your app code.</span>
        </h1>

        <p className="mt-4 max-w-2xl text-balance text-base leading-relaxed text-slate-400 sm:text-lg">
          Paste any public JS/TS GitHub repository to prune ~85% of unreachable{" "}
          <code className="font-mono text-slate-200">npm</code> CVE noise, export a{" "}
          <strong className="text-slate-200">BSI TR-03183-2 CycloneDX 1.7 SBOM</strong> +{" "}
          <strong className="text-slate-200">OpenVEX v0.2.0</strong> draft, and detect{" "}
          <strong className="text-slate-200">24-hour ENISA KEV</strong> triggers in 15 seconds — no
          login, no <code className="font-mono text-slate-200">npm install</code>.
        </p>

        <div className="mt-8 flex w-full justify-center">
          <ScannerForm />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400">
          <Link href="/scope" className="inline-flex items-center gap-1 text-sky-300 hover:underline">
            <span>Not sure if EU CRA applies to your app? Take the 60s Scope Checker</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <span aria-hidden="true">•</span>
          <Link href="/benchmark" className="text-slate-300 hover:text-sky-300 hover:underline">
            Explore the Self-Hosted CRA Benchmark
          </Link>
        </div>
      </section>

      {/* 3 Core Differentiators */}
      <section aria-labelledby="pillars-heading" className="grid gap-4 md:grid-cols-3">
        <h2 id="pillars-heading" className="sr-only">
          Key capabilities
        </h2>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
          <Radar className="h-5 w-5 text-sky-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-slate-100">
            Zero-Install TypeScript AST Reachability
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
            Parses your full JS/TS source tree in milliseconds without executing untrusted install
            scripts. Separates <code className="font-mono text-xs text-slate-300">devDependencies</code>,
            erased <code className="font-mono text-xs text-slate-300">import type</code>, and
            unreachable transitive chains from real runtime call sites.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
          <FileJson2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-slate-100">
            BSI TR-03183-2 SBOM + Separated OpenVEX
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
            Generates CycloneDX 1.7 SBOMs with SHA-512 hashes, <code className="font-mono text-xs text-slate-300">purl</code>,
            and licenses—and keeps vulnerability exploitability cleanly separated in OpenVEX v0.2.0
            per Germany’s BSI v2.1.0 guideline.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
          <ShieldCheck className="h-5 w-5 text-amber-400" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-slate-100">
            24-Hour ENISA Signal Filtering
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
            Resolves OSV <code className="font-mono text-xs text-slate-300">GHSA</code> aliases to
            CVE IDs and cross-checks live CISA KEV exploits—flagging only reachable actively
            exploited vulnerabilities that trigger CRA Article 14 reporting clocks.
          </p>
        </div>
      </section>

      {/* Honest Comparison Strip */}
      <section className="rounded-xl border border-slate-800 bg-[#10131b] p-6">
        <h2 className="text-base font-semibold text-slate-100">
          Built for the gap between base-image scanners and manual compliance portals
        </h2>
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="font-medium text-slate-200">vs. Docker Hardened / Chainguard</div>
            <p className="text-xs leading-relaxed text-slate-400">
              They harden your OS base layer. Vexline covers your 1,000+ application npm packages,
              OpenVEX proof, and CRA hygiene.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-slate-200">vs. Manual CRA GRC Portals</div>
            <p className="text-xs leading-relaxed text-slate-400">
              Instead of dumping 400 CVEs into blank web forms, Vexline proves which dependencies are
              unreachable directly from your code.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-slate-200">vs. $20k+ Enterprise AppSec</div>
            <p className="text-xs leading-relaxed text-slate-400">
              Zero sales calls, zero per-seat pricing cliffs—instant public repo scans and
              CRA-native legal artifacts from Day 1.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-800 pt-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Zero untrusted code execution
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Works on monorepos (npm, pnpm, yarn)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Transparent dynamic-import warnings
          </span>
        </div>
      </section>

      <WaitlistBar source="home" />
    </div>
  );
}
