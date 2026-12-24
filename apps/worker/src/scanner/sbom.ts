import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { BsiSbomCheck } from "@vexline/shared";

const execFileAsync = promisify(execFile);

export interface RawCdxComponent {
  name: string;
  group?: string;
  version?: string;
  purl?: string;
  scope?: string;
  "bom-ref"?: string;
  hashes?: Array<{ alg: string; content: string }>;
  licenses?: Array<{ license?: { id?: string; name?: string }; expression?: string }>;
  authors?: Array<{ name?: string }>;
  supplier?: { name?: string };
  publisher?: string;
  properties?: Array<{ name: string; value: string }>;
}

export interface RawCdxBom {
  bomFormat?: string;
  specVersion?: string;
  metadata?: {
    timestamp?: string;
    authors?: unknown[];
    tools?: unknown;
    supplier?: unknown;
  };
  components?: RawCdxComponent[];
  dependencies?: Array<{ ref: string; dependsOn?: string[] }>;
  [key: string]: unknown;
}

export interface SbomGenerationResult {
  bom: RawCdxBom;
  bsiCheck: BsiSbomCheck;
  durationMs: number;
}

function resolveCdxgenBin(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, "node_modules", "@cyclonedx", "cdxgen", "bin", "cdxgen.js");
    if (fs.existsSync(candidate)) return candidate;
    const binCandidate = path.join(dir, "node_modules", ".bin", "cdxgen");
    if (fs.existsSync(binCandidate)) return binCandidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("Could not locate @cyclonedx/cdxgen binary in node_modules");
}

export async function generateBsiSbom(repoDir: string, workDir: string): Promise<SbomGenerationResult> {
  const t0 = performance.now();
  const outPath = path.join(workDir, "sbom.cdx.json");
  const cdxgenBin = resolveCdxgenBin();

  // Strip environment variables to avoid leaking worker secrets during SBOM scan
  await execFileAsync(
    process.execPath,
    [cdxgenBin, "-t", "javascript", "-o", outPath, repoDir],
    {
      timeout: 180_000,
      maxBuffer: 50 * 1024 * 1024,
      env: {
        PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
        HOME: workDir,
        NODE_ENV: "production",
        CDXGEN_NO_BANNER: "true",
      },
    }
  );

  if (!fs.existsSync(outPath)) {
    throw new Error("cdxgen did not produce an SBOM (is this a JS/TS repository with a package manifest?)");
  }

  const bom = JSON.parse(fs.readFileSync(outPath, "utf8")) as RawCdxBom;
  const components = bom.components || [];
  const total = components.length;

  const specVersion = String(bom.specVersion || "0.0");
  const cyclonedx16Plus = parseFloat(specVersion) >= 1.6;
  const hasTimestamp = Boolean(bom.metadata?.timestamp);
  const hasCreator = Boolean(
    (Array.isArray(bom.metadata?.authors) && bom.metadata.authors.length > 0) ||
      bom.metadata?.tools ||
      bom.metadata?.supplier
  );

  const withPurl = components.filter((c) => Boolean(c.purl)).length;
  const withHashes = components.filter(
    (c) => Array.isArray(c.hashes) && c.hashes.some((h) => h.alg === "SHA-512" || h.alg === "SHA-256")
  ).length;
  const withLicenses = components.filter(
    (c) => Array.isArray(c.licenses) && c.licenses.length > 0
  ).length;
  const withSupplierOrAuthor = components.filter(
    (c) => Boolean(c.supplier?.name || c.publisher || (Array.isArray(c.authors) && c.authors.length > 0))
  ).length;

  // Compute weighted BSI TR-03183-2 v2.1.0 readiness score (0..100)
  const ratio = (n: number) => (total === 0 ? 1 : n / total);
  const score = Math.round(
    (cyclonedx16Plus ? 20 : 0) +
      (hasTimestamp ? 10 : 0) +
      (hasCreator ? 10 : 0) +
      ratio(withPurl) * 20 +
      ratio(withHashes) * 20 +
      ratio(withLicenses) * 10 +
      ratio(withSupplierOrAuthor) * 10
  );

  return {
    bom,
    bsiCheck: {
      score,
      specVersion,
      cyclonedx16Plus,
      hasTimestamp,
      hasCreator,
      totalComponents: total,
      withPurl,
      withHashes,
      withLicenses,
      withSupplierOrAuthor,
    },
    durationMs: Math.round(performance.now() - t0),
  };
}
