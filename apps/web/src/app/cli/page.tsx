import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileCode2, Terminal } from "lucide-react";
import { CopyCodeCard } from "@/components/CopyCodeCard";
import { WaitlistBar } from "@/components/WaitlistBar";

export const metadata: Metadata = {
  title: "CLI & 5-Line GitHub Action — Klarsift EU CRA Automation",
  description:
    "Run Klarsift locally via CLI or add our 5-line GitHub Action to generate BSI CycloneDX 1.7 SBOMs, OpenVEX v0.2.0 files, Annex VII drafts, and 24h ENISA KEV checks automatically.",
};

const GITHUB_ACTION_YAML = `name: EU CRA Readiness & OpenVEX
on:
  pull_request:
  release:
    types: [published]

jobs:
  klarsift-cra:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: mmalinovski/klarsift/action@v1
        with:
          fail-on-kev: "true"
          upload-artifacts: "true"`;

const CLI_USAGE = `# Scan any local JS/TS, Python, Go, Rust, Java, or hybrid repo (zero install needed)
npx klarsift scan .

# Fail CI if a reachable actively exploited bug (24h ENISA trigger) is found
npx klarsift scan . --out ./cra-bundle --fail-on-kev

# Lock a confidential release into your 10-Year Vault (0% source code uploaded)
KLARSIFT_API_KEY="ks_live_..." npx klarsift scan . --upload --redact-paths --tag v1.0.0

# Files generated in ./cra-bundle/:
#   sbom.cdx.json       -> EU-ready CycloneDX 1.7 SBOM with SHA-512 hashes
#   vex.openvex.json    -> OpenVEX v0.2.0 proof for unreachable alerts
#   annex-vii-draft.md  -> Pre-filled EU CRA Annex VII Technical File draft
#   cra-report.json     -> Structured JSON metrics & exact import call sites`;

export default function CliPage() {
  return (
    <div className="space-y-10">
      <div className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Open-Source CLI &amp; CI Gate
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
          Run Klarsift locally or drop it into GitHub Actions in 5 lines
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          No more duct-taping 4 different SBOM and vulnerability scripts together. One command
          builds your EU-ready software inventory, strips out false-alarm alerts into an OpenVEX
          file, drafts your Annex VII doc, and blocks builds when a real 24-hour ENISA exploit pops
          up.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <CopyCodeCard
          icon={<Terminal className="h-4 w-4 text-sky-400" aria-hidden="true" />}
          title="Local CLI (klarsift)"
          subtitle="Runs straight on your source files without executing untrusted install scripts."
          code={CLI_USAGE}
          copyLabel="CLI commands"
        />

        <CopyCodeCard
          icon={<FileCode2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />}
          title="5-Line GitHub Action"
          subtitle="Posts a clean CRA summary table on every PR and attaches compliance files to every release."
          code={GITHUB_ACTION_YAML}
          copyLabel="GitHub Action YAML"
        />
      </div>

      {/* Free Open-Source vs Cloud Vault */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-5 sm:p-6">
          <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">
            Free Forever (Apache 2.0)
          </div>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">
            Web Scanner, CLI &amp; GitHub Action
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
            {[
              "Instant public GitHub repo scanner with no sign-up",
              "BSI TR-03183-2 CycloneDX 1.7 SBOM with SHA-512 hashes",
              "Zero-install JS/TS, Python, Go, Rust & Java reachability + OpenVEX v0.2.0",
              "Pre-filled Annex VII Technical File & SECURITY.md templates",
              "CI/CD exploit gate (--fail-on-kev) + GitHub Step Summary",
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
          <div className="mt-5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-300 hover:underline"
            >
              <span>Try it on any public repo right now</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/30 bg-sky-950/15 p-5 sm:p-6">
          <div className="font-mono text-xs uppercase tracking-wider text-sky-400">
            Klarsift Cloud (Early Access)
          </div>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">
            10-Year Release Vault &amp; 24h ENISA Watch
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
            {[
              "Private GitHub & GitLab repositories and monorepos",
              "Immutable 10-year release archive (meets EU CRA retention rules)",
              "Automatic KEV exploit alerts across every older version you shipped",
              "Copy-ready ENISA 24h / 72h / 14-day incident filing packs",
              "Hosted CRA Trust & Security Disclosure portal for your customers",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Link
              href="/cloud"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-300 hover:underline"
            >
              <span>Open Cloud Vault</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/pricing"
              className="text-sm text-slate-400 hover:text-slate-200 hover:underline"
            >
              View pricing
            </Link>
          </div>
        </div>
      </section>

      <WaitlistBar source="cli" />
    </div>
  );
}
