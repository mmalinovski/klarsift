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
  const a = generateSecurityTxt("mmalinovski", "klarsift", "2026-12-26T00:00:00.000Z");
  const b = generateSecurityTxt("mmalinovski", "klarsift", "2026-12-26T00:00:00.000Z");
  assert.equal(a, b);
  assert.match(a, /Expires: 2027-12-26T00:00:00\.000Z/);
  assert.match(a, /Policy: https:\/\/github\.com\/mmalinovski\/klarsift\/blob\/main\/SECURITY\.md/);

  const md = generateSecurityMd("mmalinovski", "klarsift");
  assert.match(md, /EU Cyber Resilience Act/);
  assert.match(md, /24 hours/);
});

test("AST reachability separates runtime imports, type-only imports, devDeps, dynamic imports, and skips symlinks", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-test-"));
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

test("Python reachability handles PyPI aliases, TYPE_CHECKING, dev groups, dynamic imports, and docstrings", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-py-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "requirements.txt"),
      "fastapi==0.115.0\nPyYAML==6.0.2\nPillow==11.0.0\nrequests==2.32.3\n"
    );
    fs.writeFileSync(
      path.join(tmpDir, "requirements-dev.txt"),
      "pytest==8.3.3\nruff==0.7.0\n"
    );
    fs.mkdirSync(path.join(tmpDir, "app"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "app", "main.py"),
      [
        `"""`,
        `import requests`,
        `Docstring fake import must be ignored`,
        `"""`,
        `from typing import TYPE_CHECKING`,
        `import importlib`,
        `import yaml`,
        `from fastapi import FastAPI`,
        `if TYPE_CHECKING:`,
        `    from PIL import Image`,
        ``,
        `def load_plugin(name: str):`,
        `    return importlib.import_module(name)`,
      ].join("\n")
    );

    const res = await scanLocalDirectory(tmpDir, { offline: true });
    assert.equal(res.report.metrics.sourceFilesParsed, 1);
    assert.equal(res.report.metrics.dynamicImportExpressions, 1);
    assert.equal(res.report.hygiene.hasLockfile, true);
    assert.equal(res.report.hygiene.lockfileType, "requirements.txt");

    const byName = new Map(res.report.components.map((c) => [c.name.toLowerCase(), c]));
    assert.equal(byName.get("pyyaml")?.scope, "reachable", "PyYAML -> yaml import must be reachable");
    assert.equal(byName.get("fastapi")?.scope, "reachable", "fastapi direct import must be reachable");
    assert.equal(byName.get("pillow")?.scope, "type_only", "PIL under TYPE_CHECKING must be type_only");
    assert.equal(byName.get("pytest")?.scope, "dev_only", "pytest from requirements-dev.txt must be dev_only");
    assert.equal(byName.get("requests")?.scope, "unreachable", "docstring-only requests must stay unreachable");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Go reachability separates direct runtime imports from test files and unused modules", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-go-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "go.mod"),
      [
        "module example.com/demo",
        "",
        "go 1.22",
        "",
        "require (",
        "\tgithub.com/gin-gonic/gin v1.10.0",
        "\tgithub.com/stretchr/testify v1.9.0",
        "\tgolang.org/x/crypto v0.28.0 // indirect",
        ")",
      ].join("\n")
    );
    fs.writeFileSync(path.join(tmpDir, "go.sum"), "");
    fs.writeFileSync(
      path.join(tmpDir, "main.go"),
      [
        "package main",
        `import (`,
        `  "net/http"`,
        `  "github.com/gin-gonic/gin"`,
        `)`,
        "func main() { _ = gin.Default(); _ = http.StatusOK }",
      ].join("\n")
    );
    fs.writeFileSync(
      path.join(tmpDir, "main_test.go"),
      `package main\nimport "github.com/stretchr/testify/assert"\nfunc TestX() { _ = assert.Equal }\n`
    );

    const res = await scanLocalDirectory(tmpDir, { offline: true });
    assert.equal(res.report.metrics.sourceFilesParsed, 1, "Should parse main.go and skip main_test.go");
    assert.equal(res.report.hygiene.lockfileType, "go.sum");

    const byName = new Map(res.report.components.map((c) => [c.name, c]));
    assert.equal(byName.get("github.com/gin-gonic/gin")?.scope, "reachable");
    assert.equal(byName.get("github.com/stretchr/testify")?.scope, "dev_only");
    assert.equal(byName.get("golang.org/x/crypto")?.scope, "unreachable");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Rust reachability handles Cargo.toml dev-deps, hyphen/underscore crate names, and #[cfg(test)] blocks", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-rs-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "Cargo.toml"),
      [
        `[package]`,
        `name = "demo"`,
        `version = "0.1.0"`,
        ``,
        `[dependencies]`,
        `serde_json = "1.0.128"`,
        `reqwest = "0.12.7"`,
        ``,
        `[dev-dependencies]`,
        `criterion = "0.5.1"`,
      ].join("\n")
    );
    fs.writeFileSync(
      path.join(tmpDir, "Cargo.lock"),
      [
        `version = 3`,
        ``,
        `[[package]]`,
        `name = "demo"`,
        `version = "0.1.0"`,
        `dependencies = ["serde_json", "reqwest", "criterion"]`,
        ``,
        `[[package]]`,
        `name = "serde_json"`,
        `version = "1.0.128"`,
        `source = "registry+https://github.com/rust-lang/crates.io-index"`,
        ``,
        `[[package]]`,
        `name = "reqwest"`,
        `version = "0.12.7"`,
        `source = "registry+https://github.com/rust-lang/crates.io-index"`,
        ``,
        `[[package]]`,
        `name = "criterion"`,
        `version = "0.5.1"`,
        `source = "registry+https://github.com/rust-lang/crates.io-index"`,
      ].join("\n")
    );
    fs.mkdirSync(path.join(tmpDir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "src", "main.rs"),
      [
        `use serde_json::json;`,
        `fn main() { let _ = json!({"ok": true}); }`,
        `#[cfg(test)]`,
        `mod tests {`,
        `  use reqwest::Client;`,
        `  fn t() { let _ = Client::new(); }`,
        `}`,
      ].join("\n")
    );

    const res = await scanLocalDirectory(tmpDir, { offline: true });
    assert.equal(res.report.metrics.sourceFilesParsed, 1);
    assert.equal(res.report.hygiene.lockfileType, "Cargo.lock");

    const byName = new Map(res.report.components.map((c) => [c.name, c]));
    assert.equal(byName.get("serde_json")?.scope, "reachable");
    assert.equal(byName.get("criterion")?.scope, "dev_only");
    assert.equal(byName.get("reqwest")?.scope, "unreachable", "Crate used only inside #[cfg(test)] must be unreachable");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


test("CLI --redact-paths hashes confidential filenames in reports and Annex VII output", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-redact-test-"));
  const outDir = path.join(tmpDir, "out");
  try {
    fs.writeFileSync(
      path.join(tmpDir, "package.json"),
      JSON.stringify({ name: "secret-exchange", version: "1.0.0", dependencies: { zod: "^3.24.0" } })
    );
    fs.mkdirSync(path.join(tmpDir, "src", "secret-matching-engine"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "src", "secret-matching-engine", "orderbook.ts"),
      `import { z } from "zod";\nexport const Order = z.object({ id: z.string() });\n`
    );

    const cliBin = path.resolve(process.cwd(), "packages/cli/dist/cli.js");
    execFileSync(process.execPath, [cliBin, "scan", tmpDir, "--offline", "--redact-paths", "--out", outDir], {
      encoding: "utf8",
    });

    const reportText = fs.readFileSync(path.join(outDir, "cra-report.json"), "utf8");
    const annexText = fs.readFileSync(path.join(outDir, "annex-vii-draft.md"), "utf8");
    assert.ok(!reportText.includes("secret-matching-engine"), "Confidential folder name must be redacted");
    assert.ok(!reportText.includes("orderbook.ts"), "Confidential filename must be redacted");
    assert.ok(!annexText.includes("secret-matching-engine"), "Confidential path must not appear in Annex VII");
    assert.ok(reportText.includes("redacted://confidential-repo"), "Local repo path must be redacted");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


test("Symbol-level CVE reachability distinguishes safe named imports from vulnerable function calls", async () => {
  const { evaluateSymbolReachability } = await import("../packages/shared/dist/index.js");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-sym-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "package.json"),
      JSON.stringify({ name: "sym-demo", version: "1.0.0", dependencies: { lodash: "4.17.20" } })
    );
    fs.mkdirSync(path.join(tmpDir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "src", "safe.ts"),
      `import { debounce } from "lodash";\nexport const run = debounce(() => {}, 100);\n`
    );

    const bom = {
      bomFormat: "CycloneDX",
      specVersion: "1.7",
      components: [{ "bom-ref": "pkg:npm/lodash@4.17.20", name: "lodash", version: "4.17.20", purl: "pkg:npm/lodash@4.17.20" }],
      dependencies: [],
    };

    const reach = analyzeTypeScriptReachability(tmpDir, bom);
    const lodashCalls = reach.symbolCalls.get("lodash") || [];
    assert.ok(lodashCalls.some((c) => c.includes("debounce")), "Should capture debounce symbol");

    // CVE-2021-23337 only affects lodash.template(), NOT debounce()
    const safeEval = evaluateSymbolReachability({
      vulnerableSymbols: ["template"],
      isDirectImport: true,
      sampleCalls: lodashCalls,
      hasDynamicImports: reach.dynamicImportExpressions > 0,
    });
    assert.equal(safeEval.symbolMatchStatus, "not_directly_called");

    // Now add a call to template() and verify confirmed_called
    fs.writeFileSync(
      path.join(tmpDir, "src", "vuln.ts"),
      `import _ from "lodash";\nexport const render = (s: string) => _.template(s)({});\n`
    );
    const reach2 = analyzeTypeScriptReachability(tmpDir, bom);
    const lodashCalls2 = reach2.symbolCalls.get("lodash") || [];
    const vulnEval = evaluateSymbolReachability({
      vulnerableSymbols: ["template"],
      isDirectImport: true,
      sampleCalls: lodashCalls2,
      hasDynamicImports: reach2.dynamicImportExpressions > 0,
    });
    assert.equal(vulnEval.symbolMatchStatus, "confirmed_called");
    assert.ok(vulnEval.matchedSymbols.some((s) => s.includes("template")));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


test("Java reachability handles Maven pom.xml test scope, src/main imports, and Class.forName dynamic loading", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-java-test-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "pom.xml"),
      `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.acme</groupId>
  <artifactId>demo</artifactId>
  <version>1.0.0</version>
  <dependencies>
    <dependency>
      <groupId>com.fasterxml.jackson.core</groupId>
      <artifactId>jackson-databind</artifactId>
      <version>2.17.0</version>
    </dependency>
    <dependency>
      <groupId>org.yaml</groupId>
      <artifactId>snakeyaml</artifactId>
      <version>2.0</version>
    </dependency>
    <dependency>
      <groupId>org.junit.jupiter</groupId>
      <artifactId>junit-jupiter</artifactId>
      <version>5.10.2</version>
      <scope>test</scope>
    </dependency>
  </dependencies>
</project>`
    );

    fs.mkdirSync(path.join(tmpDir, "src", "main", "java", "com", "acme"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "src", "test", "java", "com", "acme"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "src", "main", "java", "com", "acme", "App.java"),
      [
        "package com.acme;",
        "import com.fasterxml.jackson.databind.ObjectMapper;",
        "public class App {",
        "  public static void main(String[] args) throws Exception {",
        "    ObjectMapper m = new ObjectMapper();",
        "    Class.forName(args[0]);",
        "  }",
        "}",
      ].join("\n")
    );
    fs.writeFileSync(
      path.join(tmpDir, "src", "test", "java", "com", "acme", "AppTest.java"),
      "package com.acme;\nimport org.yaml.snakeyaml.Yaml;\nimport org.junit.jupiter.api.Test;\npublic class AppTest {}\n"
    );

    const res = await scanLocalDirectory(tmpDir, { offline: true });
    assert.equal(res.report.metrics.sourceFilesParsed, 1, "Should parse App.java and skip src/test/AppTest.java");
    assert.equal(res.report.metrics.dynamicImportExpressions, 1, "Should flag Class.forName dynamic loading");
    assert.equal(res.report.hygiene.lockfileType, "pom.xml");

    const byName = new Map(res.report.components.map((c) => [c.name, c]));
    assert.equal(byName.get("com.fasterxml.jackson.core/jackson-databind")?.scope, "reachable");
    assert.equal(byName.get("org.junit.jupiter/junit-jupiter")?.scope, "dev_only");
    assert.equal(byName.get("org.yaml/snakeyaml")?.scope, "unreachable", "SnakeYAML used only in src/test must be unreachable");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


test("Benchmark catalog contains zero duplicate owner/repo entries", () => {
  const txt = fs.readFileSync(
    path.resolve(process.cwd(), "apps/web/src/lib/benchmark-catalog.ts"),
    "utf8"
  );
  const pairs = [...txt.matchAll(/"owner":\s*"([^"]+)"[\s\S]*?"repo":\s*"([^"]+)"/g)].map((m) =>
    `${m[1]}/${m[2]}`.toLowerCase()
  );
  const unique = new Set(pairs);
  assert.equal(pairs.length, unique.size, "BENCHMARK_REPOS must not contain duplicate repos");
});


test("reapStaleTempDirs removes orphaned scan directories without touching fresh ones", async () => {
  const { reapStaleTempDirs } = await import("../apps/worker/dist/scanner/clone.js");
  const staleDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-scan-stale-test-"));
  const freshDir = fs.mkdtempSync(path.join(os.tmpdir(), "klarsift-scan-fresh-test-"));
  try {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(staleDir, twoHoursAgo, twoHoursAgo);

    const removed = reapStaleTempDirs(30 * 60 * 1000);
    assert.ok(removed >= 1, "Should remove at least the stale test directory");
    assert.equal(fs.existsSync(staleDir), false, "Stale scan dir must be deleted");
    assert.equal(fs.existsSync(freshDir), true, "Fresh active scan dir must be preserved");
  } finally {
    fs.rmSync(staleDir, { recursive: true, force: true });
    fs.rmSync(freshDir, { recursive: true, force: true });
  }
});
