import type { Metadata } from "next";
import { getLiveBenchmarkRows } from "@/lib/store";
import { BenchmarkTable } from "@/components/BenchmarkTable";
import { WaitlistBar } from "@/components/WaitlistBar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "State of Self-Hosted EU CRA Benchmark — Vexline",
  description:
    "Live EU Cyber Resilience Act readiness benchmark across popular self-hosted JS/TS repositories: SBOM coverage, reachable vs. unreachable CVEs, and CRA repo hygiene.",
};

export default async function BenchmarkPage() {
  const rows = await getLiveBenchmarkRows();

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Public Supply-Chain Benchmark
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-100">
          State of Self-Hosted EU CRA Readiness
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Live audit of major self-hosted Docker &amp; open-core JS/TS repositories ahead of the Dec
          11, 2027 EU Cyber Resilience Act deadline. Status chips update automatically whenever a
          scan starts, finishes, or fails.
        </p>
      </div>

      <BenchmarkTable initialRows={rows} />

      <WaitlistBar source="benchmark" />
    </div>
  );
}
