import { ImageResponse } from "next/og";
import { getCachedReport } from "@/lib/store";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const runtime = "nodejs";

export default async function ReportOpenGraphImage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;
  const report = await getCachedReport(owner, repo, true);

  const noiseCut = report ? `${report.metrics.noiseReductionPct}%` : "Live";
  const vulns = report
    ? `${report.metrics.rawVulnCount} raw → ${report.metrics.reachableVulnCount} reachable`
    : "EU CRA Readiness Scan";
  const bsi = report ? `${report.bsiCheck.score}% (CDX ${report.bsiCheck.specVersion})` : "CycloneDX 1.7";
  const hygiene = report ? `${report.hygiene.score}%` : "Instant Audit";

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#090b10",
          color: "#f1f5f9",
          padding: "64px",
          fontFamily: "sans-serif",
          border: "2px solid #1e293b",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "26px", fontWeight: 700, color: "#38bdf8" }}>
            Klarsift • EU CRA Readiness Report
          </span>
          <span
            style={{
              padding: "8px 16px",
              borderRadius: "999px",
              border: "1px solid #334155",
              color: "#94a3b8",
              fontSize: "18px",
            }}
          >
            {report ? `commit ${report.commitSha.slice(0, 7)}` : "OpenVEX v0.2.0"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ fontSize: "58px", fontWeight: 800, letterSpacing: "-0.03em" }}>
            {`${owner}/${repo}`}
          </div>
          <div style={{ fontSize: "28px", color: "#94a3b8" }}>{vulns}</div>
        </div>

        <div style={{ display: "flex", gap: "24px" }}>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#10131b",
              border: "1px solid #232a3b",
              borderRadius: "14px",
              padding: "22px 26px",
            }}
          >
            <span style={{ fontSize: "16px", color: "#94a3b8" }}>CVE Noise Cut</span>
            <span style={{ fontSize: "40px", fontWeight: 800, color: "#34d399", marginTop: "6px" }}>
              {noiseCut}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#10131b",
              border: "1px solid #232a3b",
              borderRadius: "14px",
              padding: "22px 26px",
            }}
          >
            <span style={{ fontSize: "16px", color: "#94a3b8" }}>BSI SBOM Score</span>
            <span style={{ fontSize: "34px", fontWeight: 800, color: "#38bdf8", marginTop: "10px" }}>
              {bsi}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#10131b",
              border: "1px solid #232a3b",
              borderRadius: "14px",
              padding: "22px 26px",
            }}
          >
            <span style={{ fontSize: "16px", color: "#94a3b8" }}>CRA Hygiene</span>
            <span style={{ fontSize: "40px", fontWeight: 800, color: "#fbbf24", marginTop: "6px" }}>
              {hygiene}
            </span>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
