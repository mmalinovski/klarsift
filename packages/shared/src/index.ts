import { z } from "zod";

export const GITHUB_REPO_URL_REGEX =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

export const GITHUB_SLUG_REGEX = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

export function parseGitHubRepoInput(input: string): { owner: string; repo: string; normalizedUrl: string } | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(GITHUB_REPO_URL_REGEX);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2];
    if (owner === ".." || repo === ".." || owner.includes("..") || repo.includes("..")) {
      return null;
    }
    return { owner, repo, normalizedUrl: `https://github.com/${owner}/${repo}` };
  }

  const slugMatch = trimmed.match(GITHUB_SLUG_REGEX);
  if (slugMatch) {
    const owner = slugMatch[1];
    const repo = slugMatch[2].replace(/\.git$/, "");
    if (owner === ".." || repo === ".." || owner.includes("..") || repo.includes("..")) {
      return null;
    }
    return { owner, repo, normalizedUrl: `https://github.com/${owner}/${repo}` };
  }

  return null;
}

export const ReachabilityTierSchema = z.enum([
  "reachable",
  "proven_absent_dev",
  "proven_absent_type_only",
  "statically_unreachable",
]);
export type ReachabilityTier = z.infer<typeof ReachabilityTierSchema>;

export const VexJustificationSchema = z.enum([
  "component_not_present",
  "vulnerable_code_not_present",
  "vulnerable_code_not_in_execute_path",
]);
export type VexJustification = z.infer<typeof VexJustificationSchema>;

export const SymbolMatchStatusSchema = z.enum([
  "confirmed_called",
  "not_directly_called",
  "unknown",
]);
export type SymbolMatchStatus = z.infer<typeof SymbolMatchStatusSchema>;

export const VulnerabilityEntrySchema = z.object({
  id: z.string(),
  aliases: z.array(z.string()),
  cveId: z.string().nullable(),
  summary: z.string().nullable(),
  severity: z.enum(["CRITICAL", "HIGH", "MODERATE", "LOW", "UNKNOWN"]),
  isKev: z.boolean(),
  fixedVersion: z.string().nullable(),
  vulnerableSymbols: z.array(z.string()).optional(),
  symbolMatchStatus: SymbolMatchStatusSchema.optional(),
  matchedSymbols: z.array(z.string()).optional(),
});
export type VulnerabilityEntry = z.infer<typeof VulnerabilityEntrySchema>;

/**
 * Curated vulnerable function/symbol table for high-profile JS/TS & Python CVEs
 * where OSV does not always include ecosystem_specific.imports[].symbols.
 */
export const CURATED_CVE_SYMBOLS: Record<string, string[]> = {
  "CVE-2021-23337": ["template"],
  "CVE-2020-8203": ["zipObjectDeep"],
  "CVE-2019-10744": ["defaultsDeep"],
  "CVE-2020-28500": ["trim", "trimEnd", "toNumber"],
  "CVE-2022-23529": ["verify"],
  "CVE-2022-23540": ["verify"],
  "CVE-2022-23541": ["verify"],
  "CVE-2020-7660": ["serialize"],
  "CVE-2024-4067": ["micromatch", "isMatch", "matcher"],
  "CVE-2024-21538": ["argument", "braceExpand"],
  "CVE-2023-26136": ["setCookie", "setCookieSync"],
  "CVE-2020-14343": ["load", "full_load", "unsafe_load"],
  "CVE-2024-22195": ["xmlattr"],
  "CVE-2024-34064": ["xmlattr"],
  "CVE-2023-45857": ["create", "get", "post", "put", "delete", "request"],
  "CVE-2024-39338": ["get", "post", "request", "create"],
  "CVE-2024-45296": ["pathToRegexp", "match", "parse"],
  "CVE-2024-45801": ["sanitize"],
  "CVE-2025-27789": ["transform", "transformSync", "transformAsync"],
  "CVE-2024-47764": ["parse"],
  "CVE-2023-54404": ["array", "string", "set", "map"],
  // Java / Maven high-impact CVEs
  "CVE-2021-44228": ["getLogger", "info", "error", "warn", "debug", "fatal"],
  "CVE-2022-1471": ["load", "loadAll", "loadAs"],
  "CVE-2020-36518": ["readValue", "readTree"],
  "CVE-2022-42889": ["createInterpolatorStringSubstitutor", "replace"],
};

function normalizeSymbolLeaf(sym: string): string {
  // Handle Go receiver notation e.g. "(*Engine).Run" or "Context.Bind" -> "Run" / "Bind"
  const cleaned = sym.trim().replace(/\([^)]*\)\./g, "").replace(/^.*\./, "").replace(/^.*::/, "");
  return cleaned.replace(/[^A-Za-z0-9_$]/g, "");
}

function extractObservedSymbolNames(sampleCalls: string[]): Array<{ leaf: string; raw: string }> {
  const out: Array<{ leaf: string; raw: string }> = [];
  for (const entry of sampleCalls) {
    // Formats: "pkg.fn() @ file:line", "fn() [pkg] @ file:line", "fn [import] @ file:line", "crate::fn @ file:line"
    const head = entry.split(" @ ")[0]?.trim() || "";
    const withoutTag = head.replace(/\s*\[[^\]]+\]\s*$/, "").replace(/\(\)$/, "").trim();
    const leaf = normalizeSymbolLeaf(withoutTag);
    if (leaf) {
      out.push({ leaf, raw: entry });
    }
  }
  return out;
}

export function evaluateSymbolReachability(params: {
  vulnerableSymbols: string[];
  isDirectImport: boolean;
  sampleCalls: string[];
  hasDynamicImports: boolean;
}): { symbolMatchStatus: SymbolMatchStatus; matchedSymbols: string[] } {
  const vulnLeaves = Array.from(
    new Set(params.vulnerableSymbols.map(normalizeSymbolLeaf).filter((s) => s.length >= 2))
  );
  if (vulnLeaves.length === 0) {
    return { symbolMatchStatus: "unknown", matchedSymbols: [] };
  }

  const observed = extractObservedSymbolNames(params.sampleCalls);
  const matched: string[] = [];
  for (const obs of observed) {
    if (vulnLeaves.includes(obs.leaf)) {
      if (!matched.includes(obs.raw)) matched.push(obs.raw);
    }
  }

  if (matched.length > 0) {
    return { symbolMatchStatus: "confirmed_called", matchedSymbols: matched.slice(0, 6) };
  }

  // Only emit "not_directly_called" when package is directly imported with visible symbols
  // and no dynamic imports obscure static resolution.
  if (params.isDirectImport && observed.length > 0 && !params.hasDynamicImports) {
    return { symbolMatchStatus: "not_directly_called", matchedSymbols: [] };
  }

  return { symbolMatchStatus: "unknown", matchedSymbols: [] };
}

export const PackageFindingSchema = z.object({
  packageName: z.string(),
  version: z.string(),
  purl: z.string(),
  tier: ReachabilityTierSchema,
  vexStatus: z.enum(["affected", "not_affected"]),
  vexJustification: VexJustificationSchema.nullable(),
  reason: z.string(),
  evidenceLocations: z.array(z.string()),
  sampleCalls: z.array(z.string()),
  vulnerabilities: z.array(VulnerabilityEntrySchema),
});
export type PackageFinding = z.infer<typeof PackageFindingSchema>;

export const BsiSbomCheckSchema = z.object({
  score: z.number().min(0).max(100),
  specVersion: z.string(),
  cyclonedx16Plus: z.boolean(),
  hasTimestamp: z.boolean(),
  hasCreator: z.boolean(),
  totalComponents: z.number(),
  withPurl: z.number(),
  withHashes: z.number(),
  withLicenses: z.number(),
  withSupplierOrAuthor: z.number(),
});
export type BsiSbomCheck = z.infer<typeof BsiSbomCheckSchema>;

export const CraHygieneSchema = z.object({
  score: z.number().min(0).max(100),
  hasSecurityMd: z.boolean(),
  hasSecurityTxt: z.boolean(),
  hasLicense: z.boolean(),
  hasDependabotOrRenovate: z.boolean(),
  hasDockerfile: z.boolean(),
  hasLockfile: z.boolean(),
  lockfileType: z.string().nullable(),
});
export type CraHygiene = z.infer<typeof CraHygieneSchema>;

export const SbomComponentSummarySchema = z.object({
  name: z.string(),
  version: z.string(),
  purl: z.string(),
  license: z.string().nullable(),
  hasSha512: z.boolean(),
  scope: z.enum(["reachable", "dev_only", "type_only", "unreachable"]),
  vulnCount: z.number(),
});
export type SbomComponentSummary = z.infer<typeof SbomComponentSummarySchema>;

export const ScanReportSchema = z.object({
  id: z.string(),
  owner: z.string(),
  repo: z.string(),
  repoUrl: z.string(),
  commitSha: z.string(),
  scannedAt: z.string(),
  durationMs: z.object({
    clone: z.number(),
    sbom: z.number(),
    ast: z.number(),
    osv: z.number(),
    total: z.number(),
  }),
  metrics: z.object({
    sourceFilesParsed: z.number(),
    totalComponents: z.number(),
    reachableComponents: z.number(),
    prunedComponents: z.number(),
    rawVulnCount: z.number(),
    reachableVulnCount: z.number(),
    prunedVulnCount: z.number(),
    noiseReductionPct: z.number(),
    kevCount: z.number(),
    reachableKevCount: z.number(),
    dynamicImportExpressions: z.number(),
  }),
  bsiCheck: BsiSbomCheckSchema,
  hygiene: CraHygieneSchema,
  findings: z.array(PackageFindingSchema),
  components: z.array(SbomComponentSummarySchema),
});
export type ScanReport = z.infer<typeof ScanReportSchema>;

export const OpenVexStatementSchema = z.object({
  vulnerability: z.object({
    name: z.string(),
    aliases: z.array(z.string()).optional(),
  }),
  products: z.array(z.object({ "@id": z.string() })),
  status: z.enum(["not_affected", "affected", "fixed", "under_investigation"]),
  justification: VexJustificationSchema.optional(),
  impact_statement: z.string(),
});

export const OpenVexDocumentSchema = z.object({
  "@context": z.literal("https://openvex.dev/ns/v0.2.0"),
  "@id": z.string(),
  author: z.string(),
  timestamp: z.string(),
  version: z.number(),
  statements: z.array(OpenVexStatementSchema),
});
export type OpenVexDocument = z.infer<typeof OpenVexDocumentSchema>;

export const ScanRequestSchema = z.object({
  repoUrl: z.string().min(3).max(300),
  forceRefresh: z.boolean().optional().default(false),
});

export const WaitlistRequestSchema = z.object({
  email: z.string().email(),
  repoUrl: z.string().max(300).optional(),
  source: z
    .enum([
      "report",
      "scope",
      "benchmark",
      "home",
      "pricing",
      "pricing_starter",
      "pricing_growth",
      "pricing_enterprise",
    ])
    .default("report"),
});

export interface ScanPayload {
  report: ScanReport;
  sbom: Record<string, unknown>;
  vex: OpenVexDocument;
}

export function generateSecurityMd(owner: string, repo: string): string {
  return `# Security Policy — ${owner}/${repo}

## Supported Versions (EU Cyber Resilience Act)
Security updates are provided for the latest supported release lines during the defined product support period.

| Version | Supported |
| ------- | --------- |
| Latest release | Yes |
| Earlier releases | Security backports on critical/actively exploited vulnerabilities |

## Reporting a Vulnerability (Coordinated Vulnerability Disclosure)
Please **do not** open public GitHub issues for suspected security vulnerabilities.

Instead, report vulnerabilities privately via:
- **GitHub Private Vulnerability Reporting:** https://github.com/${owner}/${repo}/security/advisories/new
- **Email:** security@${owner.toLowerCase()}.example (replace with your security inbox)

## Response & EU CRA Article 14 Timelines
- **Acknowledgement:** Within 24 hours
- **Triage & ENISA Early Warning (actively exploited vulnerabilities):** Within 24 hours of awareness
- **Comprehensive Assessment:** Within 72 hours
- **Coordinated Disclosure & Fix Advisory:** Published with CycloneDX SBOM & OpenVEX status
`;
}

export function generateSecurityTxt(owner: string, repo: string, referenceIso?: string): string {
  const base = referenceIso ? new Date(referenceIso) : new Date();
  const expires = new Date(Date.UTC(base.getUTCFullYear() + 1, base.getUTCMonth(), base.getUTCDate(), 0, 0, 0));
  return `# RFC 9116 security.txt — place at /.well-known/security.txt
Contact: mailto:security@${owner.toLowerCase()}.example
Contact: https://github.com/${owner}/${repo}/security/advisories/new
Expires: ${expires.toISOString()}
Preferred-Languages: en
Policy: https://github.com/${owner}/${repo}/blob/main/SECURITY.md
`;
}

export function generateAnnexViiDraft(report: ScanReport): string {
  const reachable = report.findings.filter((f) => f.tier === "reachable");
  const pruned = report.findings.filter((f) => f.tier !== "reachable");

  const reachableLines =
    reachable.length === 0
      ? "- None detected in static TypeScript/JavaScript runtime dependency graph."
      : reachable
          .slice(0, 25)
          .map(
            (f) =>
              `- \`${f.packageName}@${f.version}\` (${f.vulnerabilities.length} vuln(s): ${f.vulnerabilities
                .slice(0, 3)
                .map((v) => v.cveId || v.id)
                .join(", ")}) — ${f.reason}`
          )
          .join("\n");

  const prunedLines =
    pruned.length === 0
      ? "- None."
      : pruned
          .slice(0, 25)
          .map(
            (f) =>
              `- \`${f.packageName}@${f.version}\` → OpenVEX \`not_affected\` (\`${f.vexJustification}\`): ${f.reason}`
          )
          .join("\n");

  return `# EU Cyber Resilience Act (Regulation (EU) 2024/2847)
## Annex VII Technical Documentation — Automated Draft

> **Product:** \`${report.owner}/${report.repo}\`
> **Source Repository:** ${report.repoUrl}
> **Evaluated Commit:** \`${report.commitSha}\`
> **Generated At:** ${report.scannedAt}
> **Conformity Path (Draft):** Internal Control (Module A — Default Product Category; verify Annex III/IV applicability)

---

### 1. General Product Description (Annex VII, Point 1)
- **Manufacturer Legal Entity:** _[Fill in legal entity name & registered EU address]_
- **Product Name & Version:** \`${report.owner}/${report.repo}\` (commit \`${report.commitSha.slice(0, 7)}\`)
- **Distribution Model:** ${report.hygiene.hasDockerfile ? "Container / Self-Hosted Software (`Dockerfile` detected)" : "Software Package / Application"}
- **Intended Purpose:** _[Fill in concise functional description of the product]_
- **Defined Support Period (Article 13.8):** _[Minimum 5 years unless expected product lifetime is shorter — fill in rationale]_

---

### 2. Vulnerability Handling & Software Bill of Materials (Annex VII, Point 2(b) & Annex I Part II)
- **SBOM Format & BSI TR-03183-2 Readiness:** CycloneDX \`${report.bsiCheck.specVersion}\` (Score: **${report.bsiCheck.score}%**)
  - Total inventoried components: **${report.metrics.totalComponents.toLocaleString("en-US")}**
  - Components with cryptographic hashes (SHA-512/SHA-256): **${report.bsiCheck.withHashes}/${report.bsiCheck.totalComponents}**
  - Components with \`purl\`: **${report.bsiCheck.withPurl}/${report.bsiCheck.totalComponents}**
  - Companion SBOM file: \`sbom.cdx.json\` (strictly separated from live vulnerability state per BSI TR-03183-2)
- **Coordinated Vulnerability Disclosure (CVD):**
  - \`SECURITY.md\`: ${report.hygiene.hasSecurityMd ? "Present" : "**Missing — add before placing on market**"}
  - RFC 9116 \`/.well-known/security.txt\`: ${report.hygiene.hasSecurityTxt ? "Present" : "**Missing — recommended**"}
  - Automated dependency updates (Dependabot/Renovate): ${report.hygiene.hasDependabotOrRenovate ? "Configured" : "Not detected"}

---

### 3. Reachability & OpenVEX Exploitability Summary (Article 13 & Article 14)
- **Static AST Coverage:** ${report.metrics.sourceFilesParsed.toLocaleString("en-US")} JS/TS source files analyzed (${report.durationMs.ast}ms, zero untrusted code execution).
- **Raw OSV.dev Findings:** ${report.metrics.rawVulnCount}
- **Reachable in Runtime Graph:** ${report.metrics.reachableVulnCount}
- **Pruned as Unreachable / Dev / Type-Only (Draft OpenVEX):** ${report.metrics.prunedVulnCount} (**${report.metrics.noiseReductionPct}%** noise reduction)
- **CISA KEV Actively Exploited (Article 14 24h ENISA Trigger):** **${report.metrics.reachableKevCount}** reachable (${report.metrics.kevCount} total)
- **Dynamic \`import()\` / \`require()\` Expressions Detected:** ${report.metrics.dynamicImportExpressions} _(human verification recommended before signing OpenVEX)_
- **Companion VEX File:** \`vex.openvex.json\` (OpenVEX v0.2.0)

#### 3.1 Actionable Reachable Components
${reachableLines}

#### 3.2 Pruned Components (Draft OpenVEX \`not_affected\`)
${prunedLines}

---

### 4. Cybersecurity Risk Assessment & Security Properties (Article 13.2 & Annex I Part I)
- _[Attach product threat model (e.g., STRIDE), authentication/encryption defaults, and secure update delivery mechanics.]_

---

### 5. EU Declaration of Conformity (Annex V — Template Placeholder)
- **Retention Obligation (Article 13.13):** Keep this dossier, \`sbom.cdx.json\`, and signed \`vex.openvex.json\` available for market surveillance authorities for **10 years** (or the length of the support period, whichever is longer).
- **Signed for and on behalf of:** _[Name, Title, Place, Date]_

---
_Generated by Vexline (https://vexline-production.up.railway.app). Automated engineering draft — requires manufacturer review and sign-off prior to CE marking._
`;
}

export interface EnisaArticle14Stages {
  hasActiveKevTrigger: boolean;
  stage24hEarlyWarning: string;
  stage72hNotification: string;
  stage14dFinalReport: string;
  fullMarkdown: string;
}

export function generateEnisaArticle14Pack(report: ScanReport): EnisaArticle14Stages {
  const reachable = report.findings.filter((f) => f.tier === "reachable");
  const kevFindings = reachable.filter((f) => f.vulnerabilities.some((v) => v.isKev));
  const priorityFindings = kevFindings.length > 0 ? kevFindings : reachable.slice(0, 10);
  const hasActiveKevTrigger = report.metrics.reachableKevCount > 0;

  const affectedCves = priorityFindings
    .flatMap((f) =>
      f.vulnerabilities
        .filter((v) => (hasActiveKevTrigger ? v.isKev : true))
        .map(
          (v) =>
            `- ${v.cveId || v.id} (${v.severity}${v.isKev ? ", CISA KEV — Actively Exploited" : ""}) in ${f.packageName}@${f.version}${v.fixedVersion ? ` [Fixed in >= ${v.fixedVersion}]` : ""}`
        )
    )
    .slice(0, 20);

  const evidenceLines = priorityFindings
    .slice(0, 10)
    .map(
      (f) =>
        `- ${f.packageName}@${f.version}: ${f.reason}${f.evidenceLocations.length > 0 ? ` (${f.evidenceLocations.slice(0, 2).join(", ")})` : ""}`
    );

  const cveBlock =
    affectedCves.length > 0
      ? affectedCves.join("\n")
      : "- None currently detected (drill / pre-incident template).";

  const evidenceBlock =
    evidenceLines.length > 0
      ? evidenceLines.join("\n")
      : "- No reachable vulnerable dependencies detected at this commit.";

  const stage24hEarlyWarning = `=== STAGE 1: 24-HOUR EARLY WARNING (EU CRA Article 14(2)(a)) ===
Target Portal: https://portal.cra-srp.enisa.europa.eu (ENISA Single Reporting Platform)
Deadline: Within 24 hours of becoming aware of an actively exploited vulnerability

Product with Digital Elements: ${report.owner}/${report.repo}
Source Repository: ${report.repoUrl}
Evaluated Version / Commit: ${report.commitSha.slice(0, 12)} (scanned ${report.scannedAt})
Active Exploitation Status: ${
    hasActiveKevTrigger
      ? `CONFIRMED — ${report.metrics.reachableKevCount} reachable CISA KEV vulnerability(ies) detected`
      : "DRILL / NO ACTIVE KEV DETECTED — fill in only if active exploitation is confirmed"
  }

Affected Vulnerability ID(s):
${cveBlock}

Static Reachability Evidence:
${evidenceBlock}

EU Member States Where Product Is Available:
[Select / list EU/EEA Member States where customers run this product]

Initial Impact & Containment Status:
[Describe whether a patch/workaround is already available or currently in progress]`;

  const stage72hNotification = `=== STAGE 2: 72-HOUR VULNERABILITY NOTIFICATION (EU CRA Article 14(2)(b)) ===
Deadline: Within 72 hours of awareness (updates the 24h Early Warning)

Product: ${report.owner}/${report.repo} (commit ${report.commitSha.slice(0, 12)})
General Nature & Severity Assessment:
- Raw dependency alerts evaluated: ${report.metrics.rawVulnCount}
- Confirmed reachable in runtime code: ${report.metrics.reachableVulnCount}
- Filtered as unreachable / dev / type-only (documented in OpenVEX): ${report.metrics.prunedVulnCount} (${report.metrics.noiseReductionPct}% false-alarm reduction)
- Dynamic import expressions requiring manual verification: ${report.metrics.dynamicImportExpressions}

Corrective & Mitigating Measures:
${cveBlock}

Companion Machine-Readable Evidence Attached:
- SBOM (BSI TR-03183-2 CycloneDX ${report.bsiCheck.specVersion}, score ${report.bsiCheck.score}%): sbom.cdx.json
- Exploitability Status (OpenVEX v0.2.0): vex.openvex.json
- Technical File Draft: annex-vii-draft.md`;

  const stage14dFinalReport = `=== STAGE 3: 14-DAY FINAL REPORT (EU CRA Article 14(2)(c)) ===
Deadline: Within 14 days after a corrective or mitigating measure is available

Product: ${report.owner}/${report.repo}
Patched Release Version / Commit: [Insert patched release tag / commit SHA]
Root Cause & Vulnerability Description:
[Summarize root cause in affected dependency and why it was reachable in prior version]

User Notification & Coordinated Disclosure:
- Public Security Policy (SECURITY.md): ${report.hygiene.hasSecurityMd ? "Present" : "Action required — add SECURITY.md"}
- RFC 9116 security.txt: ${report.hygiene.hasSecurityTxt ? "Present" : "Action required — publish /.well-known/security.txt"}
- Security Advisory URL: https://github.com/${report.owner}/${report.repo}/security/advisories
- Updated SBOM & OpenVEX Status: status="fixed" published with patched release

Preventive Controls Implemented:
- Automated CI gate enabled (vexline scan . --fail-on-kev) to block future reachable KEV releases.`;

  const fullMarkdown = `# EU CRA Article 14 — ENISA Single Reporting Platform Filing Pack

> **Product:** \`${report.owner}/${report.repo}\` (\`${report.commitSha.slice(0, 12)}\`)  
> **Portal:** https://portal.cra-srp.enisa.europa.eu  
> **Status:** ${hasActiveKevTrigger ? `**URGENT — ${report.metrics.reachableKevCount} reachable CISA KEV detected**` : "Preparedness template (0 reachable KEVs detected)"}

---

\`\`\`text
${stage24hEarlyWarning}
\`\`\`

---

\`\`\`text
${stage72hNotification}
\`\`\`

---

\`\`\`text
${stage14dFinalReport}
\`\`\`

---
_Generated by Vexline (https://vexline-production.up.railway.app). Automated engineering draft — manufacturer review required prior to ENISA submission._
`;

  return {
    hasActiveKevTrigger,
    stage24hEarlyWarning,
    stage72hNotification,
    stage14dFinalReport,
    fullMarkdown,
  };
}
