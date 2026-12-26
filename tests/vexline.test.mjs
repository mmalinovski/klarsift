import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  parseGitHubRepoInput,
  generateSecurityMd,
  generateSecurityTxt,
} from "../packages/shared/dist/index.js";
import {
  analyzeTypeScriptReachability,
  inspectCraHygiene,
} from "../apps/worker/dist/scanner/reachability.js";
import { buildOpenVexDocument } from "../apps/worker/dist/scanner/openvex.js";
import { scanLocalDirectory } from "../packages/cli/dist/index.js";

test("parseGitHubRepoInput accepts valid GitHub URLs and owner/repo slugs", () => {
  assert.deepEqual(parseGitHubRepoInput("https://github.com/umami-software/umami"), {
    owner: "umami-software",
    repo: "umami",
    normalizedUrl: "https://github.com/umami-software/umami",
  });
  assert.deepEqual(parseGitHubRepoInput("https://github.com/calcom/cal.com.git"), {
    owner: "calcom",
    repo: "cal.com",
    normalizedUrl: "https://github.com/calcom/cal.com",
  });
  assert.deepEqual(parseGitHubRepoInput("directus/directus"), {
    owner: "directus",
    repo: "directus",
    normalizedUrl: "https://github.com/directus/directus",
  });
});

test("parseGitHubRepoInput rejects XSS, path traversal, and non-GitHub inputs", () => {
  const malicious = [
    "<script>/alert",
    "owner/repo\" onclick=alert(1)",
    "../etc/passwd",
    "foo..bar/repo",
    "https://evil.com/owner/repo",
    "javascript:alert(1)",
    "http://github.com/owner/repo",
    "owner/repo;rm -rf /",
    "",
  ];
  for (const input of malicious) {
    assert.equal(parseGitHubRepoInput(input), null, `Expected rejection for: ${input}`);
  }
});

test("generateSecurityTxt is deterministic and RFC 9116 compliant", () => {
  const a = generateSecurityTxt("mmalinovski", "vexline", "2026-12-26T00:00:00.000Z");
  const b = generateSecurityTxt("mmalinovski", "vexline", "2026-12-26T00:00:00.000Z");
  assert.equal(a, b);
  assert.match(a, /Expires: 2027-12-26T00:00:00\.000Z/);
  assert.match(a, /Policy: https:\/\/github\.com\/mmalinovski\/vexline\/blob\/main\/SECURITY\.md/);

  const md = generateSecurityMd("mmalinovski", "vexline");
  assert.match(md, /EU Cyber Resilience Act/);
  assert.match(md, /24 hours/);
});

test("AST reachability separates runtime imports, type-only imports, devDeps, dynamic imports, and skips symlinks", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vexline-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "package.json"),
      JSON.stringify({
        name: "fixture-app",
        version: "1.0.0",
        dependencies: {
          "runtime-lib": "^1.0.0",
          "type-only-lib": "^1.0.0",
          "unused-lib": "^1.0.0",
        },
        devDependencies: {
          "dev-only-lib": "^1.0.0",
        },
      })
    );
    fs.mkdirSync(path.join(tmpDir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "src", "app.ts"),
      [
        `import { run } from "runtime-lib";`,
        `import type { Config } from "type-only-lib";`,
        `export async function loadPlugin(name: string) {`,
        `  run();`,
        `  const mod = await import(name);`,
        `  return mod as Config;`,
        `}`,
      ].join("\n")
    );
    // Monorepo-nested security.txt
    fs.mkdirSync(path.join(tmpDir, "apps", "web", "public", ".well-known"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "apps", "web", "public", ".well-known", "security.txt"),
      "Contact: mailto:sec@example.com\n"
    );
    // Malicious symlink pointing outside the fixture repo
    try {
      fs.symlinkSync("/etc/hosts", path.join(tmpDir, "src", "escape.ts"));
    } catch {
      // Ignore on filesystems without symlink permissions
    }

    const fakeBom = {
      specVersion: "1.7",
      components: [
        { name: "runtime-lib", version: "1.0.0", purl: "pkg:npm/runtime-lib@1.0.0", "bom-ref": "ref-rt" },
        { name: "transitive-lib", version: "1.0.0", purl: "pkg:npm/transitive-lib@1.0.0", "bom-ref": "ref-tr" },
        { name: "type-only-lib", version: "1.0.0", purl: "pkg:npm/type-only-lib@1.0.0", "bom-ref": "ref-type" },
        { name: "unused-lib", version: "1.0.0", purl: "pkg:npm/unused-lib@1.0.0", "bom-ref": "ref-unused" },
        { name: "dev-only-lib", version: "1.0.0", purl: "pkg:npm/dev-only-lib@1.0.0", "bom-ref": "ref-dev" },
      ],
      dependencies: [
        { ref: "ref-rt", dependsOn: ["ref-tr"] },
      ],
    };

    const reach = analyzeTypeScriptReachability(tmpDir, fakeBom);
    assert.equal(reach.sourceFilesParsed, 1, "Should parse app.ts and skip symlink escape.ts");
    assert.equal(reach.dynamicImportExpressions, 1);
    assert.ok(reach.reachableRefs.has("ref-rt"), "Direct runtime import must be reachable");
    assert.ok(reach.reachableRefs.has("ref-tr"), "Transitive dep of runtime import must be reachable");
    assert.ok(!reach.reachableRefs.has("ref-type"), "Type-only import must NOT be reachable");
    assert.ok(!reach.reachableRefs.has("ref-unused"), "Unused dep must NOT be reachable");
    assert.ok(reach.typeOnlyImports.has("type-only-lib"));
    assert.ok(reach.devDeps.has("dev-only-lib"));

    const hygiene = inspectCraHygiene(tmpDir);
    assert.equal(hygiene.hasSecurityTxt, true, "Should detect monorepo-nested security.txt");
    assert.equal(hygiene.hasSecurityMd, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("buildOpenVexDocument outputs valid OpenVEX v0.2.0 schema with real @id", () => {
  const vex = buildOpenVexDocument("owner", "repo", "abcdef1234567890", [
    {
      packageName: "unused-lib",
      version: "1.0.0",
      purl: "pkg:npm/unused-lib@1.0.0",
      tier: "statically_unreachable",
      vexStatus: "not_affected",
      vexJustification: "vulnerable_code_not_in_execute_path",
      reason: "Unreachable in AST",
      evidenceLocations: [],
      sampleCalls: [],
      vulnerabilities: [
        {
          id: "GHSA-test-1234",
          aliases: ["CVE-2026-0001"],
          cveId: "CVE-2026-0001",
          summary: "Test advisory",
          severity: "HIGH",
          isKev: false,
          fixedVersion: "1.0.1",
        },
      ],
    },
  ]);

  assert.equal(vex["@context"], "https://openvex.dev/ns/v0.2.0");
  assert.match(vex["@id"], /^https:\/\//);
  assert.equal(vex.statements.length, 1);
  assert.equal(vex.statements[0].status, "not_affected");
  assert.equal(vex.statements[0].vulnerability.name, "CVE-2026-0001");
});

test("CLI binary supports --version, --help, and --offline local scan", async () => {
  const cliBin = path.resolve("packages/cli/dist/cli.js");
  const versionOut = execFileSync(process.execPath, [cliBin, "--version"], { encoding: "utf8" }).trim();
  assert.match(versionOut, /^\d+\.\d+\.\d+$/);

  const helpOut = execFileSync(process.execPath, [cliBin, "--help"], { encoding: "utf8" });
  assert.match(helpOut, /--offline/);
  assert.match(helpOut, /--fail-on-kev/);

  const res = await scanLocalDirectory(".", { offline: true });
  assert.ok(res.report.metrics.sourceFilesParsed > 20);
  assert.ok(res.report.metrics.totalComponents > 100);
  assert.equal(res.report.hygiene.hasSecurityMd, true);
  assert.equal(res.report.hygiene.hasSecurityTxt, true);
});
