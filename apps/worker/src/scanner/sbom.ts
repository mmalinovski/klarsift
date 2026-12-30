import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { BsiSbomCheck } from "@klarsift/shared";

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

export type SupportedEcosystem = "javascript" | "python" | "go" | "rust" | "java";

export interface SbomGenerationResult {
  bom: RawCdxBom;
  bsiCheck: BsiSbomCheck;
  ecosystems: SupportedEcosystem[];
  durationMs: number;
}

const DETECT_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".venv",
  "venv",
  "__pycache__",
  "vendor",
  "target",
  "dist",
  "build",
  ".next",
]);

export function detectRepoEcosystems(repoDir: string): SupportedEcosystem[] {
  let hasJs = false;
  let hasPython = false;
  let hasGo = false;
  let hasRust = false;
  let hasJava = false;

  const scanDir = (dir: string, depth: number) => {
    if (depth > 2 || (hasJs && hasPython && hasGo && hasRust && hasJava)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!DETECT_SKIP_DIRS.has(entry.name)) {
          scanDir(path.join(dir, entry.name), depth + 1);
        }
      } else if (entry.isFile()) {
        const n = entry.name.toLowerCase();
        if (
          n === "package.json" ||
          n === "pnpm-lock.yaml" ||
          n === "package-lock.json" ||
          n === "yarn.lock" ||
          n === "bun.lock"
        ) {
          hasJs = true;
        }
        if (
          n === "pyproject.toml" ||
          n === "poetry.lock" ||
          n === "uv.lock" ||
          n === "pipfile.lock" ||
          n === "setup.py" ||
          n === "setup.cfg" ||
          /^requirements.*\.txt$/.test(n)
        ) {
          hasPython = true;
        }
        if (n === "go.mod" || n === "go.sum") {
          hasGo = true;
        }
        if (n === "cargo.toml" || n === "cargo.lock") {
          hasRust = true;
        }
        if (
          n === "pom.xml" ||
          n === "build.gradle" ||
          n === "build.gradle.kts" ||
          n === "gradle.lockfile"
        ) {
          hasJava = true;
        }
      }
    }
  };

  scanDir(repoDir, 0);

  const ecosystems: SupportedEcosystem[] = [];
  if (hasJs) ecosystems.push("javascript");
  if (hasPython) ecosystems.push("python");
  if (hasGo) ecosystems.push("go");
  if (hasRust) ecosystems.push("rust");
  if (hasJava) ecosystems.push("java");
  if (ecosystems.length === 0) ecosystems.push("javascript");
  return ecosystems;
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

async function runSingleCdxgen(
  cdxgenBin: string,
  ecosystem: SupportedEcosystem,
  repoDir: string,
  workDir: string
): Promise<RawCdxBom | null> {
  const outPath = path.join(workDir, `sbom-${ecosystem}.cdx.json`);
  try {
    // Strip environment variables to avoid leaking worker secrets during SBOM scan
    await execFileAsync(process.execPath, [cdxgenBin, "-t", ecosystem, "-o", outPath, repoDir], {
      timeout: 180_000,
      maxBuffer: 50 * 1024 * 1024,
      env: {
        PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
        HOME: workDir,
        NODE_ENV: "production",
        CDXGEN_NO_BANNER: "true",
      },
    });
    if (!fs.existsSync(outPath)) return null;
    return JSON.parse(fs.readFileSync(outPath, "utf8")) as RawCdxBom;
  } catch {
    return null;
  }
}

function mergeBoms(boms: RawCdxBom[]): RawCdxBom {
  if (boms.length === 1) return boms[0];
  const base: RawCdxBom = {
    ...boms[0],
    components: [],
    dependencies: [],
  };

  const seenComp = new Set<string>();
  const depMap = new Map<string, Set<string>>();

  for (const bom of boms) {
    for (const comp of bom.components || []) {
      const key = comp.purl || comp["bom-ref"] || `${comp.group || ""}/${comp.name}@${comp.version || ""}`;
      if (seenComp.has(key)) continue;
      seenComp.add(key);
      base.components!.push(comp);
    }
    for (const dep of bom.dependencies || []) {
      if (!dep.ref) continue;
      let set = depMap.get(dep.ref);
      if (!set) {
        set = new Set<string>();
        depMap.set(dep.ref, set);
      }
      for (const target of dep.dependsOn || []) {
        set.add(target);
      }
    }
  }

  base.dependencies = [...depMap.entries()].map(([ref, targets]) => ({
    ref,
    dependsOn: [...targets],
  }));

  return base;
}

export async function generateBsiSbom(repoDir: string, workDir: string): Promise<SbomGenerationResult> {
  const t0 = performance.now();
  const cdxgenBin = resolveCdxgenBin();
  const ecosystems = detectRepoEcosystems(repoDir);

  const generated: RawCdxBom[] = [];
  for (const eco of ecosystems) {
    const bom = await runSingleCdxgen(cdxgenBin, eco, repoDir, workDir);
    if (bom) generated.push(bom);
  }

  if (generated.length === 0) {
    throw new Error(
      "Could not generate an SBOM (expected a JS/TS, Python, Go, Rust, or Java manifest like package.json, pyproject.toml, go.mod, Cargo.toml, pom.xml, or build.gradle)."
    );
  }

  const bom = mergeBoms(generated);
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
    ecosystems,
    durationMs: Math.round(performance.now() - t0),
  };
}
