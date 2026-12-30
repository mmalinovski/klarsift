import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseGitHubRepoInput } from "@klarsift/shared";
import { getCachedReport } from "@/lib/store";
import { ReportCockpit } from "@/components/ReportCockpit";
import { ScanOnDemand } from "@/components/ScanOnDemand";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}): Promise<Metadata> {
  const raw = await params;
  const validated = parseGitHubRepoInput(`${raw.owner}/${raw.repo}`);
  if (!validated) {
    return { title: "Repository Not Found | Klarsift" };
  }
  const { owner, repo } = validated;
  const cached = await getCachedReport(owner, repo, true);
  if (cached) {
    return {
      title: `${owner}/${repo} — ${cached.metrics.noiseReductionPct}% CVE Noise Cut | Klarsift CRA Report`,
      description: `EU CRA Readiness Report for ${owner}/${repo}: ${cached.metrics.rawVulnCount} raw CVEs pruned to ${cached.metrics.reachableVulnCount} reachable, BSI TR-03183-2 SBOM score ${cached.bsiCheck.score}%.`,
    };
  }
  return {
    title: `${owner}/${repo} — EU CRA Readiness Report | Klarsift`,
  };
}

export default async function ReportPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const raw = await params;
  const validated = parseGitHubRepoInput(`${raw.owner}/${raw.repo}`);
  if (!validated) {
    notFound();
  }

  const { owner, repo } = validated;
  const report = await getCachedReport(owner, repo, true);

  if (!report) {
    return <ScanOnDemand owner={owner} repo={repo} />;
  }

  return <ReportCockpit report={report} />;
}
