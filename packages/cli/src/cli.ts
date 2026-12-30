#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanLocalDirectory, type LocalScanOutput } from "./index.js";

function readCliVersion(): string {
  try {
    const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string };
    return pkg.version || "0.3.0";
  } catch {
    return "0.3.0";
  }
}

function hashFilePath(loc: string): string {
  const m = loc.match(/^(.+?):(\d+)$/);
  if (m) {
    const digest = crypto.createHash("sha256").update(m[1]).digest("hex").slice(0, 8);
    return `file#${digest}:${m[2]}`;
  }
  const digest = crypto.createHash("sha256").update(loc).digest("hex").slice(0, 8);
  return `file#${digest}`;
}

function redactPathsInReason(reason: string): string {
  return reason.replace(
    /([A-Za-z0-9_./-]+\.(?:[jt]sx?|mjs|cjs|py|go|rs)):(\d+)/g,
    (_full, filePart: string, lineNum: string) => {
      const digest = crypto.createHash("sha256").update(filePart).digest("hex").slice(0, 8);
      return `file#${digest}:${lineNum}`;
    }
  );
}

export function applyPathRedaction(result: LocalScanOutput): LocalScanOutput {
  const redactedReport = {
    ...result.report,
    repoUrl: result.report.repoUrl.startsWith("http")
      ? result.report.repoUrl
      : "redacted://confidential-repo",
    findings: result.report.findings.map((f) => ({
      ...f,
      reason: redactPathsInReason(f.reason),
      evidenceLocations: f.evidenceLocations.map(hashFilePath),
      sampleCalls: f.sampleCalls.map((call) => {
        const atIdx = call.lastIndexOf(" @ ");
        if (atIdx !== -1) {
          return `${call.slice(0, atIdx)} @ ${hashFilePath(call.slice(atIdx + 3))}`;
        }
        return redactPathsInReason(call);
      }),
    })),
  };

  const redactedVex = {
    ...result.vex,
    statements: result.vex.statements.map((s) => ({
      ...s,
      impact_statement: redactPathsInReason(s.impact_statement),
    })),
  };

  const redactedAnnex = redactPathsInReason(result.annexViiMarkdown);

  return {
    ...result,
    report: redactedReport,
    vex: redactedVex,
    annexViiMarkdown: redactedAnnex,
  };
}

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  let command = "scan";
  let targetDir = ".";
  let outDir = "klarsift-out";
  let failOnKev = false;
  let failOnReachable = false;
  let jsonOnly = false;
  let offline = false;
  let redactPaths = false;
  let upload = false;
  let tag = process.env.KLARSIFT_RELEASE_TAG || process.env.VEXLINE_RELEASE_TAG || "";
  let project = process.env.KLARSIFT_PROJECT || process.env.VEXLINE_PROJECT || "";
  let apiKey = process.env.KLARSIFT_API_KEY || process.env.VEXLINE_API_KEY || "";
  let apiUrl =
    process.env.KLARSIFT_API_URL ||
    process.env.VEXLINE_API_URL ||
    "https://klarsift.up.railway.app";
  let githubSummary = Boolean(process.env.GITHUB_STEP_SUMMARY);

  let idx = 0;
  if (args[0] && !args[0].startsWith("-")) {
    if (args[0] === "scan" || args[0] === "help" || args[0] === "version") {
      command = args[0];
      idx = 1;
    }
  }

  for (; idx < args.length; idx++) {
    const a = args[idx];
    if (a === "--help" || a === "-h") {
      command = "help";
    } else if (a === "--version" || a === "-v") {
      command = "version";
    } else if (a === "--out" || a === "-o") {
      outDir = args[++idx] || outDir;
    } else if (a === "--fail-on-kev") {
      failOnKev = true;
    } else if (a === "--fail-on-reachable") {
      failOnReachable = true;
    } else if (a === "--json") {
      jsonOnly = true;
    } else if (a === "--offline") {
      offline = true;
    } else if (a === "--redact-paths") {
      redactPaths = true;
    } else if (a === "--upload") {
      upload = true;
    } else if (a === "--tag") {
      tag = args[++idx] || tag;
    } else if (a === "--project") {
      project = args[++idx] || project;
    } else if (a === "--api-key") {
      apiKey = args[++idx] || apiKey;
    } else if (a === "--api-url") {
      apiUrl = args[++idx] || apiUrl;
    } else if (a === "--github-summary") {
      githubSummary = true;
    } else if (!a.startsWith("-")) {
      targetDir = a;
    }
  }

  return {
    command,
    targetDir,
    outDir,
    failOnKev,
    failOnReachable,
    jsonOnly,
    offline,
    redactPaths,
    upload,
    tag,
    project,
    apiKey,
    apiUrl,
    githubSummary,
  };
}

function printHelp() {
  console.log(`Klarsift CLI v${readCliVersion()} — EU Cyber Resilience Act (CRA) Reachability & OpenVEX Scanner

Usage:
  klarsift scan [dir] [options]

Options:
  -o, --out <dir>        Output directory for artifacts (default: ./klarsift-out)
  --fail-on-kev          Exit 1 if any reachable CISA KEV (24h ENISA trigger) is found
  --fail-on-reachable    Exit 1 if any reachable vulnerability is found
  --redact-paths         Hash internal file paths (file#8a3f1c2d:42) so confidential filenames never leak
  --upload               Lock SBOM/OpenVEX/Annex VII into your 10-Year Klarsift Cloud Vault (0% source uploaded)
  --tag <name>           Release tag for --upload (e.g. v2.4.0; defaults to short commit SHA)
  --project <slug>       Project slug for --upload (e.g. acme/billing-api)
  --api-key <key>        Klarsift Cloud API key (or set KLARSIFT_API_KEY env var)
  --api-url <url>        Custom Klarsift Cloud / self-hosted Vault URL
  --offline              Skip live OSV.dev & CISA KEV network queries (SBOM + AST only)
  --json                 Print raw JSON report to stdout
  --github-summary       Write Markdown summary to $GITHUB_STEP_SUMMARY
  -v, --version          Show CLI version
  -h, --help             Show this help message
`);
}

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.command === "help") {
    printHelp();
    return;
  }
  if (opts.command === "version") {
    console.log(readCliVersion());
    return;
  }

  let result = await scanLocalDirectory(opts.targetDir, { offline: opts.offline });
  if (opts.redactPaths) {
    result = applyPathRedaction(result);
  }
  const { report, sbom, vex, annexViiMarkdown } = result;

  const absOut = path.resolve(opts.outDir);
  fs.mkdirSync(absOut, { recursive: true });
  fs.writeFileSync(path.join(absOut, "sbom.cdx.json"), JSON.stringify(sbom, null, 2));
  fs.writeFileSync(path.join(absOut, "vex.openvex.json"), JSON.stringify(vex, null, 2));
  fs.writeFileSync(path.join(absOut, "annex-vii-draft.md"), annexViiMarkdown);
  fs.writeFileSync(path.join(absOut, "cra-report.json"), JSON.stringify(report, null, 2));

  if (opts.upload) {
    if (!opts.apiKey) {
      throw new Error(
        "Missing Klarsift Cloud API key for --upload. Pass --api-key ks_live_... or set KLARSIFT_API_KEY."
      );
    }
    const projectSlug = opts.project || `${report.owner}/${report.repo}`;
    const tagName = opts.tag || `sha-${report.commitSha.slice(0, 7)}`;
    const endpoint = `${opts.apiUrl.replace(/\/+$/, "")}/api/v1/releases`;
    const provider = process.env.GITHUB_ACTIONS
      ? "github"
      : process.env.GITLAB_CI
        ? "gitlab"
        : process.env.BITBUCKET_BUILD_NUMBER
          ? "bitbucket"
          : "ci-sync";

    const uploadRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        projectSlug,
        displayName: projectSlug,
        repoProvider: provider,
        tagName,
        commitSha: report.commitSha,
        pathsRedacted: opts.redactPaths,
        report,
        sbom,
        vex,
        annexViiMarkdown,
      }),
    });

    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      error?: string;
      releaseId?: string;
      retainUntil?: string;
      vaultUrl?: string;
      checksums?: { sbomSha256?: string };
    };

    if (!uploadRes.ok) {
      throw new Error(
        `Vault upload failed (HTTP ${uploadRes.status}): ${uploadJson.error || "Unknown error"}`
      );
    }

    if (!opts.jsonOnly) {
      console.log(
        `  10-Year Vault: LOCKED ${projectSlug}@${tagName} (0% source code uploaded${opts.redactPaths ? ", paths redacted" : ""})`
      );
      if (uploadJson.checksums?.sbomSha256) {
        console.log(`  SBOM SHA-256:  ${uploadJson.checksums.sbomSha256.slice(0, 24)}...`);
      }
      if (uploadJson.retainUntil) {
        console.log(`  Retained till: ${uploadJson.retainUntil.slice(0, 10)} (EU CRA Art. 13.13)`);
      }
      if (uploadJson.vaultUrl) {
        console.log(`  Dashboard:     ${uploadJson.vaultUrl}`);
      }
    }
  }

  if (opts.githubSummary && process.env.GITHUB_STEP_SUMMARY) {
    const md = [
      `## Klarsift — EU CRA Readiness Summary (\`${report.owner}/${report.repo}\`)`,
      "",
      "| Metric | Result |",
      "|---|---|",
      `| **CVE Noise Eliminated** | **${report.metrics.noiseReductionPct}%** (${report.metrics.rawVulnCount} raw → **${report.metrics.reachableVulnCount} reachable**) |`,
      `| **24h ENISA KEV Triggers** | **${report.metrics.reachableKevCount}** reachable exploited CVEs |`,
      `| **BSI TR-03183-2 SBOM** | **${report.bsiCheck.score}%** (CycloneDX ${report.bsiCheck.specVersion}, ${report.bsiCheck.withHashes}/${report.bsiCheck.totalComponents} hashes) |`,
      `| **CRA Repo Hygiene** | **${report.hygiene.score}%** (SECURITY.md: ${report.hygiene.hasSecurityMd ? "Yes" : "Missing"}, security.txt: ${report.hygiene.hasSecurityTxt ? "Yes" : "Missing"}) |`,
      `| **Analysis Speed** | ${report.metrics.sourceFilesParsed} files parsed in ${report.durationMs.ast}ms${opts.redactPaths ? " (paths redacted)" : ""} |`,
      "",
      `Generated artifacts in \`${opts.outDir}/\`: \`sbom.cdx.json\`, \`vex.openvex.json\`, \`annex-vii-draft.md\`, \`cra-report.json\`.`,
      "",
    ].join("\n");
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  }

  if (opts.jsonOnly) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nKlarsift EU CRA Scan — ${report.owner}/${report.repo} (${report.commitSha.slice(0, 7)})`);
    console.log(`  Files parsed:  ${report.metrics.sourceFilesParsed} source files (${report.durationMs.ast}ms)`);
    console.log(`  SBOM (BSI):    ${report.bsiCheck.score}% — CycloneDX ${report.bsiCheck.specVersion} (${report.metrics.totalComponents} deps, ${report.bsiCheck.withHashes} hashes)`);
    if (opts.offline) {
      console.log(`  Vulns pruned:  skipped (--offline mode)`);
    } else {
      console.log(`  Vulns pruned:  ${report.metrics.rawVulnCount} raw -> ${report.metrics.reachableVulnCount} reachable (${report.metrics.noiseReductionPct}% noise cut)`);
      console.log(`  24h ENISA KEV: ${report.metrics.reachableKevCount} reachable actively exploited CVE(s)`);
    }
    console.log(`  CRA Hygiene:   ${report.hygiene.score}% (SECURITY.md: ${report.hygiene.hasSecurityMd ? "ok" : "MISSING"}, security.txt: ${report.hygiene.hasSecurityTxt ? "ok" : "MISSING"})`);
    console.log(`  Artifacts:     ${absOut}/{sbom.cdx.json, vex.openvex.json, annex-vii-draft.md, cra-report.json}\n`);
  }

  if (opts.failOnKev && report.metrics.reachableKevCount > 0) {
    console.error(`ERROR: ${report.metrics.reachableKevCount} reachable CISA KEV vulnerability(ies) found (EU CRA Article 14 24h ENISA trigger).`);
    process.exit(1);
  }

  if (opts.failOnReachable && report.metrics.reachableVulnCount > 0) {
    console.error(`ERROR: ${report.metrics.reachableVulnCount} reachable vulnerability(ies) found.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Klarsift CLI failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
