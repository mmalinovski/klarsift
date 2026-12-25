import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileCode2, Terminal } from "lucide-react";
import { WaitlistBar } from "@/components/WaitlistBar";

export const metadata: Metadata = {
  title: "CLI & 5-Line GitHub Action — Vexline EU CRA Automation",
  description:
    "Run Vexline locally via CLI or drop the 5-line composite GitHub Action into CI to generate BSI CycloneDX 1.7 SBOMs, OpenVEX v0.2.0, Annex VII drafts, and 24h ENISA KEV gates.",
};

const GITHUB_ACTION_YAML = `name: EU CRA Readiness & OpenVEX
on:
  pull_request:
  release:
    types: [published]

jobs:
  vexline-cra:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: vexline/vexline-action@v1
        with:
          fail-on-kev: "true"
          upload-artifacts: "true"`;

const CLI_USAGE = `# Scan any local JS/TS repository (zero npm install required)
npx @vexline/cli scan .

# Fail CI if a reachable CISA KEV (24h ENISA Article 14 trigger) is found
npx @vexline/cli scan . --out ./cra-bundle --fail-on-kev

# Output files generated in ./cra-bundle/:
#   sbom.cdx.json       -> BSI TR-03183-2 CycloneDX 1.7 SBOM (SHA-512 hashes)
#   vex.openvex.json    -> Separated OpenVEX v0.2.0 exploitability draft
#   annex-vii-draft.md  -> Pre-filled EU CRA Annex VII Technical File draft
#   cra-report.json     -> Structured JSON metrics & call sites`;

export default function CliPage() {
  return (
    <div className="space-y-10">
      <div className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Open-Source CLI &amp; CI Gate
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-100">
          Run Vexline Locally or in 5 Lines of GitHub Actions
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Replace gluing together 4–5 fragmented SBOM/SCA YAML workflows. One command generates a
          BSI TR-03183-2 CycloneDX 1.7 SBOM, prunes unreachable JS/TS CVEs into a separated OpenVEX
          v0.2.0 file, drafts your Annex VII dossier, and gates builds on 24-hour ENISA KEV
          triggers.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Terminal className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h2>Local CLI (`@vexline/cli`)</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Runs offline AST slicing against your source files without executing untrusted install
            scripts.
          </p>
          <pre className="mt-4 overflow-auto rounded-lg border border-slate-800 bg-[#090b10] p-4 font-mono text-xs leading-relaxed text-slate-200">
            {CLI_USAGE}
          </pre>
        </section>

        <section className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <FileCode2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2>5-Line GitHub Action (`action/action.yml`)</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Writes a CRA Markdown table to your GitHub Step Summary and uploads the compliance
            bundle on every release.
          </p>
          <pre className="mt-4 overflow-auto rounded-lg border border-slate-800 bg-[#090b10] p-4 font-mono text-xs leading-relaxed text-slate-200">
            {GITHUB_ACTION_YAML}
          </pre>
        </section>
      </div>

      {/* Free Open-Source vs Cloud Vault */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-6">
          <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">
            Free &amp; Open Source (Apache 2.0)
          </div>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">CLI, Web Scanner &amp; Action</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
            {[
              "Instant public GitHub repo scanner (no login)",
              "BSI TR-03183-2 CycloneDX 1.7 SBOM generation",
              "Zero-install JS/TS AST reachability & OpenVEX v0.2.0 draft",
              "Annex VII Technical File Markdown draft & SECURITY.md generator",
              "CI/CD KEV gate (--fail-on-kev) + GitHub Step Summary",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-300 hover:underline"
            >
              <span>Test on any public repo right now</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/30 bg-sky-950/15 p-6">
          <div className="font-mono text-xs uppercase tracking-wider text-sky-400">
            Vexline Cloud (Early Access)
          </div>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">
            10-Year Release Vault &amp; 24h ENISA Autopilot
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
            {[
              "Private GitHub/GitLab repositories & monorepos",
              "Immutable 10-year release archive (CRA Article 13.13 legal retention)",
              "Continuous CISA KEV / ENISA EUVD watch across all old shipped versions",
              "Copy-ready ENISA Single Reporting Platform (SRP) 24h / 72h / 14d packs",
              "Hosted security.company.com CRA Trust & Disclosure Portal",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <WaitlistBar source="home" />
    </div>
  );
}
