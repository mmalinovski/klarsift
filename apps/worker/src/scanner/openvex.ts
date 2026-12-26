import type { OpenVexDocument, PackageFinding } from "@vexline/shared";

export function buildOpenVexDocument(
  owner: string,
  repo: string,
  commitSha: string,
  findings: PackageFinding[]
): OpenVexDocument {
  const statements = findings.flatMap((finding) =>
    finding.vulnerabilities.map((vuln) => ({
      vulnerability: {
        name: vuln.cveId || vuln.id,
        ...(vuln.aliases.length > 0 ? { aliases: vuln.aliases } : {}),
      },
      products: [{ "@id": finding.purl }],
      status: finding.vexStatus,
      ...(finding.vexJustification ? { justification: finding.vexJustification } : {}),
      impact_statement: `${finding.reason}${
        finding.sampleCalls.length > 0 ? ` — ${finding.sampleCalls.join("; ")}` : ""
      }`,
    }))
  );

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://vexline-production.up.railway.app"
  ).replace(/\/+$/, "");

  return {
    "@context": "https://openvex.dev/ns/v0.2.0",
    "@id": `${appUrl}/api/report/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}?format=vex&commit=${commitSha.slice(0, 12)}`,
    author: "Vexline Automated Reachability Analyzer (draft — human sign-off recommended)",
    timestamp: new Date().toISOString(),
    version: 1,
    statements,
  };
}
