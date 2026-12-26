#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanLocalDirectory } from "./index.js";

function readCliVersion(): string {
  try {
    const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string };
    return pkg.version || "0.1.2";
  } catch {
    return "0.1.2";
  }
}

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  let command = "scan";
  let targetDir = ".";
  let outDir = "vexline-out";
  let failOnKev = false;
  let failOnReachable = false;
  let jsonOnly = false;
  let offline = false;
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
    } else if (a === "--github-summary") {
      githubSummary = true;
    } else if (!a.startsWith("-")) {
      targetDir = a;
    }
  }

  return { command, targetDir, outDir, failOnKev, failOnReachable, jsonOnly, offline, githubSummary };
}

function printHelp() {
  console.log(`Vexline CLI v${readCliVersion()} — EU Cyber Resilience Act (CRA) Reachability & OpenVEX Scanner

Usage:
  vexline scan [dir] [options]

Options:
  -o, --out <dir>        Output directory for artifacts (default: ./vexline-out)
  --fail-on-kev          Exit 1 if any reachable CISA KEV (24h ENISA trigger) is found
  --fail-on-reachable    Exit 1 if any reachable vulnerability is found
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

  const result = await scanLocalDirectory(opts.targetDir, { offline: opts.offline });
  const { report, sbom, vex, annexViiMarkdown } = result;

  const absOut = path.resolve(opts.outDir);
  fs.mkdirSync(absOut, { recursive: true });
  fs.writeFileSync(path.join(absOut, "sbom.cdx.json"), JSON.stringify(sbom, null, 2));
  fs.writeFileSync(path.join(absOut, "vex.openvex.json"), JSON.stringify(vex, null, 2));
  fs.writeFileSync(path.join(absOut, "annex-vii-draft.md"), annexViiMarkdown);
  fs.writeFileSync(path.join(absOut, "cra-report.json"), JSON.stringify(report, null, 2));

  if (opts.githubSummary && process.env.GITHUB_STEP_SUMMARY) {
    const md = [
      `## Vexline — EU CRA Readiness Summary (\`${report.owner}/${report.repo}\`)`,
      "",
      "| Metric | Result |",
      "|---|---|",
      `| **CVE Noise Eliminated** | **${report.metrics.noiseReductionPct}%** (${report.metrics.rawVulnCount} raw → **${report.metrics.reachableVulnCount} reachable**) |`,
      `| **24h ENISA KEV Triggers** | **${report.metrics.reachableKevCount}** reachable exploited CVEs |`,
      `| **BSI TR-03183-2 SBOM** | **${report.bsiCheck.score}%** (CycloneDX ${report.bsiCheck.specVersion}, ${report.bsiCheck.withHashes}/${report.bsiCheck.totalComponents} hashes) |`,
      `| **CRA Repo Hygiene** | **${report.hygiene.score}%** (SECURITY.md: ${report.hygiene.hasSecurityMd ? "Yes" : "Missing"}, security.txt: ${report.hygiene.hasSecurityTxt ? "Yes" : "Missing"}) |`,
      `| **AST Speed** | ${report.metrics.sourceFilesParsed} files parsed in ${report.durationMs.ast}ms |`,
      "",
      `Generated artifacts in \`${opts.outDir}/\`: \`sbom.cdx.json\`, \`vex.openvex.json\`, \`annex-vii-draft.md\`, \`cra-report.json\`.`,
      "",
    ].join("\n");
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  }

  if (opts.jsonOnly) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nVexline EU CRA Scan — ${report.owner}/${report.repo} (${report.commitSha.slice(0, 7)})`);
    console.log(`  Files parsed:  ${report.metrics.sourceFilesParsed} JS/TS files (${report.durationMs.ast}ms)`);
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
  console.error("Vexline CLI failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
