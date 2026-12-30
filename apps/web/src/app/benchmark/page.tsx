import type { Metadata } from "next";
import { getLiveBenchmarkRows } from "@/lib/store";
import { BenchmarkTable } from "@/components/BenchmarkTable";
import { WaitlistBar } from "@/components/WaitlistBar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "State of Self-Hosted EU CRA Benchmark — Klarsift",
  description:
    "Live EU Cyber Resilience Act readiness benchmark across 115 popular self-hosted JS/TS, Python, Go, Rust & Java repositories: SBOM coverage, reachable vs. false-alarm CVEs, and security hygiene.",
};

export default async function BenchmarkPage() {
  const rows = await getLiveBenchmarkRows();

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Live Public Benchmark
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
          How ready are popular self-hosted apps for the EU CRA?
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          We scanned 115 real open-core and self-hosted JavaScript/TypeScript, Python, Go, Rust, and
          Java projects to see how many security alerts are actually reachable in production — and
          which repos are still missing basic EU Cyber Resilience Act files ahead of December 2027.
          Everything below updates live as scans run.
        </p>
      </div>

      <BenchmarkTable initialRows={rows} />

      <WaitlistBar source="benchmark" />
    </div>
  );
}
