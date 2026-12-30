import { NextResponse } from "next/server";
import { parseGitHubRepoInput } from "@klarsift/shared";
import { getCachedReport } from "@/lib/store";

export const dynamic = "force-dynamic";

function escapeXml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function measureWidth(text: string): number {
  // Approximate Verdana 11px width (matches shields.io proportions)
  return Math.round(text.length * 6.4 + 14);
}

function renderBadgeSvg(label: string, message: string, color: string): string {
  const safeLabel = escapeXml(label);
  const safeMsg = escapeXml(message);
  const leftWidth = measureWidth(label);
  const rightWidth = measureWidth(message);
  const totalWidth = leftWidth + rightWidth;
  const leftCenter = Math.round(leftWidth / 2);
  const rightCenter = Math.round(leftWidth + rightWidth / 2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${safeLabel}: ${safeMsg}">
  <title>${safeLabel}: ${safeMsg}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r">
    <rect width="${totalWidth}" height="20" rx="3" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="20" fill="#1e293b"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="20" fill="${color}"/>
    <rect width="${totalWidth}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">
    <text aria-hidden="true" x="${leftCenter}" y="15" fill="#010101" fill-opacity=".3">${safeLabel}</text>
    <text x="${leftCenter}" y="14">${safeLabel}</text>
    <text aria-hidden="true" x="${rightCenter}" y="15" fill="#010101" fill-opacity=".3">${safeMsg}</text>
    <text x="${rightCenter}" y="14">${safeMsg}</text>
  </g>
</svg>`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ owner: string; repo: string }> }
) {
  const rawParams = await context.params;
  const validated = parseGitHubRepoInput(`${rawParams.owner}/${rawParams.repo}`);
  if (!validated) {
    const invalidSvg = renderBadgeSvg("Klarsift EU CRA", "invalid repo", "#64748b");
    return new NextResponse(invalidSvg, {
      status: 400,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const { owner, repo } = validated;
  const url = new URL(request.url);
  const style = url.searchParams.get("metric") || "summary";

  const report = await getCachedReport(owner, repo, true);

  let label = "Klarsift EU CRA";
  let message = "not scanned";
  let color = "#64748b";

  if (report) {
    const { noiseReductionPct, reachableVulnCount, rawVulnCount, reachableKevCount } =
      report.metrics;
    const bsiScore = report.bsiCheck.score;

    if (style === "sbom") {
      label = "BSI SBOM";
      message = `${bsiScore}% · CDX ${report.bsiCheck.specVersion}`;
      color = bsiScore >= 80 ? "#059669" : bsiScore >= 60 ? "#d97706" : "#e11d48";
    } else if (style === "noise") {
      label = "CVE Noise Cut";
      message = `${noiseReductionPct}% (${rawVulnCount}→${reachableVulnCount})`;
      color = noiseReductionPct >= 50 ? "#059669" : "#0284c7";
    } else if (reachableKevCount > 0) {
      message = `${reachableKevCount} KEV (24h ENISA)`;
      color = "#e11d48";
    } else if (reachableVulnCount === 0) {
      message = `0 reachable · ${noiseReductionPct}% noise cut`;
      color = "#059669";
    } else {
      message = `${reachableVulnCount} reachable · ${noiseReductionPct}% noise cut`;
      color = noiseReductionPct >= 50 ? "#0284c7" : "#d97706";
    }
  }

  const svg = renderBadgeSvg(label, message, color);

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}
