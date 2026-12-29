export type ReachabilityTier =
  | "reachable"
  | "proven_absent_dev"
  | "proven_absent_type_only"
  | "statically_unreachable";

export type VexJustification =
  | "component_not_present"
  | "vulnerable_code_not_present"
  | "vulnerable_code_not_in_execute_path";

export type SymbolMatchStatus = "confirmed_called" | "not_directly_called" | "unknown";

export interface VulnerabilityEntry {
  id: string;
  aliases: string[];
  cveId: string | null;
  summary: string | null;
  severity: "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "UNKNOWN";
  isKev: boolean;
  fixedVersion: string | null;
  vulnerableSymbols?: string[];
  symbolMatchStatus?: SymbolMatchStatus;
  matchedSymbols?: string[];
}

export interface PackageFinding {
  packageName: string;
  version: string;
  purl: string;
  tier: ReachabilityTier;
  vexStatus: "affected" | "not_affected";
  vexJustification: VexJustification | null;
  reason: string;
  evidenceLocations: string[];
  sampleCalls: string[];
  vulnerabilities: VulnerabilityEntry[];
}

export interface BsiSbomCheck {
  score: number;
  specVersion: string;
  cyclonedx16Plus: boolean;
  hasTimestamp: boolean;
  hasCreator: boolean;
  totalComponents: number;
  withPurl: number;
  withHashes: number;
  withLicenses: number;
  withSupplierOrAuthor: number;
}

export interface CraHygiene {
  score: number;
  hasSecurityMd: boolean;
  hasSecurityTxt: boolean;
  hasLicense: boolean;
  hasDependabotOrRenovate: boolean;
  hasDockerfile: boolean;
  hasLockfile: boolean;
  lockfileType: string | null;
}

export interface SbomComponentSummary {
  name: string;
  version: string;
  purl: string;
  license: string | null;
  hasSha512: boolean;
  scope: "reachable" | "dev_only" | "type_only" | "unreachable";
  vulnCount: number;
}

export interface ScanReport {
  id: string;
  owner: string;
  repo: string;
  repoUrl: string;
  commitSha: string;
  scannedAt: string;
  durationMs: {
    clone: number;
    sbom: number;
    ast: number;
    osv: number;
    total: number;
  };
  metrics: {
    sourceFilesParsed: number;
    totalComponents: number;
    reachableComponents: number;
    prunedComponents: number;
    rawVulnCount: number;
    reachableVulnCount: number;
    prunedVulnCount: number;
    noiseReductionPct: number;
    kevCount: number;
    reachableKevCount: number;
    dynamicImportExpressions: number;
  };
  bsiCheck: BsiSbomCheck;
  hygiene: CraHygiene;
  findings: PackageFinding[];
  components: SbomComponentSummary[];
}

export interface OpenVexDocument {
  "@context": "https://openvex.dev/ns/v0.2.0";
  "@id": string;
  author: string;
  timestamp: string;
  version: number;
  statements: Array<{
    vulnerability: {
      name: string;
      aliases?: string[];
    };
    products: Array<{ "@id": string }>;
    status: "not_affected" | "affected" | "fixed" | "under_investigation";
    justification?: VexJustification;
    impact_statement: string;
  }>;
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
