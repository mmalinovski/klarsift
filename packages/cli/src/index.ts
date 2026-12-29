import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import ts from "typescript";
import {
  mapPyPiPackageToModules,
  normalizePyPiName,
  PYTHON_RUNTIME_FRAMEWORKS,
  scanPythonCodebase,
} from "./python-reachability.js";
import {
  findGoModuleImportLoc,
  findGoModuleSymbolCalls,
  normalizeRustCrate,
  scanGoCodebase,
  scanRustCodebase,
} from "./go-rust-reachability.js";
import {
  findJavaMavenImportMatch,
  isJavaKnownTestArtifact,
  isJavaRuntimeFrameworkArtifact,
  scanJavaCodebase,
} from "./java-reachability.js";
import {
  generateAnnexViiDraft,
  type BsiSbomCheck,
  type CraHygiene,
  type OpenVexDocument,
  type PackageFinding,
  type ReachabilityTier,
  type SbomComponentSummary,
  type ScanReport,
  type VexJustification,
  type VulnerabilityEntry,
} from "./shared-types.js";

const execFileAsync = promisify(execFile);

interface RawCdxComponent {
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

interface RawCdxBom {
  specVersion?: string;
  metadata?: { timestamp?: string; authors?: unknown[]; tools?: unknown; supplier?: unknown };
  components?: RawCdxComponent[];
  dependencies?: Array<{ ref: string; dependsOn?: string[] }>;
  [key: string]: unknown;
}

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".next", ".nuxt", "dist", "build", "out", "coverage",
  "__tests__", "test", "tests", "e2e", "cypress", "playwright", ".github", "vexline-out",
]);

const RUNTIME_FRAMEWORKS = new Set([
  "next", "nuxt", "react", "react-dom", "vue", "svelte", "express", "fastify",
  "@prisma/client", "prisma", "electron",
]);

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
  throw new Error("Could not locate @cyclonedx/cdxgen binary.");
}

function walkFiles(dir: string, predicate: (name: string) => boolean, out: string[] = [], max = 6000): string[] {
  if (out.length >= max) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (out.length >= max) break;
    // Never follow symlinks from untrusted repositories
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walkFiles(path.join(dir, e.name), predicate, out, max);
    } else if (e.isFile() && predicate(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

function toPackageName(spec: string): string | null {
  if (!spec || spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:") || spec.startsWith("@/") || spec.startsWith("~/") || spec.startsWith("#")) {
    return null;
  }
  return spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
}

function fullName(c: RawCdxComponent): string {
  return c.group ? `${c.group}/${c.name}` : c.name;
}

async function detectGitMeta(repoDir: string): Promise<{ owner: string; repo: string; commitSha: string }> {
  const folder = path.basename(path.resolve(repoDir));
  let owner = "local";
  let repo = folder;
  let commitSha = "working-tree";

  try {
    const { stdout: sha } = await execFileAsync("git", ["-C", repoDir, "rev-parse", "HEAD"], { timeout: 3000 });
    commitSha = sha.trim();
  } catch {
    // not a git repo
  }

  try {
    const { stdout: remote } = await execFileAsync("git", ["-C", repoDir, "config", "--get", "remote.origin.url"], { timeout: 3000 });
    const m = remote.trim().match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/);
    if (m) {
      owner = m[1];
      repo = m[2];
    }
  } catch {
    // ignore
  }

  return { owner, repo, commitSha };
}

function inspectHygiene(repoDir: string): CraHygiene {
  const existsAny = (rel: string[]) => rel.some((p) => fs.existsSync(path.join(repoDir, p)));
  const hasSecurityMd = existsAny(["SECURITY.md", "security.md", ".github/SECURITY.md", "docs/SECURITY.md"]);
  const hasRootSecurityTxt = existsAny([".well-known/security.txt", "public/.well-known/security.txt", "static/.well-known/security.txt", "security.txt"]);
  const hasSecurityTxt =
    hasRootSecurityTxt ||
    walkFiles(repoDir, (name) => name === "security.txt", [], 5).length > 0;
  const hasLicense = existsAny(["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"]);
  const hasDependabotOrRenovate = existsAny([".github/dependabot.yml", ".github/dependabot.yaml", "renovate.json", ".renovaterc.json"]);
  const hasDockerfile = existsAny(["Dockerfile", "dockerfile", "docker/Dockerfile", "docker-compose.yml", "compose.yaml"]);
  let lockfileType: string | null = null;
  if (fs.existsSync(path.join(repoDir, "pnpm-lock.yaml"))) lockfileType = "pnpm-lock.yaml";
  else if (fs.existsSync(path.join(repoDir, "package-lock.json"))) lockfileType = "package-lock.json";
  else if (fs.existsSync(path.join(repoDir, "yarn.lock"))) lockfileType = "yarn.lock";
  else if (fs.existsSync(path.join(repoDir, "bun.lock"))) lockfileType = "bun.lock";
  else if (fs.existsSync(path.join(repoDir, "uv.lock"))) lockfileType = "uv.lock";
  else if (fs.existsSync(path.join(repoDir, "poetry.lock"))) lockfileType = "poetry.lock";
  else if (fs.existsSync(path.join(repoDir, "Pipfile.lock"))) lockfileType = "Pipfile.lock";
  else if (fs.existsSync(path.join(repoDir, "requirements.txt"))) lockfileType = "requirements.txt";
  else if (fs.existsSync(path.join(repoDir, "go.sum"))) lockfileType = "go.sum";
  else if (fs.existsSync(path.join(repoDir, "Cargo.lock"))) lockfileType = "Cargo.lock";
  else if (fs.existsSync(path.join(repoDir, "gradle.lockfile"))) lockfileType = "gradle.lockfile";
  else if (fs.existsSync(path.join(repoDir, "pom.xml"))) lockfileType = "pom.xml";
  else if (fs.existsSync(path.join(repoDir, "build.gradle.kts"))) lockfileType = "build.gradle.kts";
  else if (fs.existsSync(path.join(repoDir, "build.gradle"))) lockfileType = "build.gradle";

  const hasLockfile = Boolean(lockfileType);
  const score = (hasSecurityMd ? 30 : 0) + (hasSecurityTxt ? 20 : 0) + (hasDependabotOrRenovate ? 20 : 0) + (hasLicense ? 15 : 0) + (hasLockfile ? 15 : 0);
  return { score, hasSecurityMd, hasSecurityTxt, hasLicense, hasDependabotOrRenovate, hasDockerfile, hasLockfile, lockfileType };
}

export interface LocalScanOutput {
  report: ScanReport;
  sbom: RawCdxBom;
  vex: OpenVexDocument;
  annexViiMarkdown: string;
}

export interface LocalScanOptions {
  offline?: boolean;
}

export async function scanLocalDirectory(
  targetDir: string,
  options: LocalScanOptions = {}
): Promise<LocalScanOutput> {
  const repoDir = path.resolve(targetDir);
  if (!fs.existsSync(repoDir)) {
    throw new Error(`Directory not found: ${repoDir}`);
  }

  const tTotal0 = performance.now();
  const gitMeta = await detectGitMeta(repoDir);
  const hygiene = inspectHygiene(repoDir);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vexline-cli-"));

  // Auto-detect JS/TS, Python, Go, Rust, and/or Java ecosystems (supports hybrid repos in one pass)
  let hasJs = false;
  let hasPython = false;
  let hasGo = false;
  let hasRust = false;
  let hasJava = false;
  const detectEco = (dir: string, depth: number) => {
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
        if (!SKIP_DIRS.has(entry.name) && entry.name !== ".venv" && entry.name !== "venv" && entry.name !== "__pycache__" && entry.name !== "vendor" && entry.name !== "target" && entry.name !== ".gradle") {
          detectEco(path.join(dir, entry.name), depth + 1);
        }
      } else if (entry.isFile()) {
        const n = entry.name.toLowerCase();
        if (n === "package.json" || n === "pnpm-lock.yaml" || n === "package-lock.json" || n === "yarn.lock" || n === "bun.lock") hasJs = true;
        if (n === "pyproject.toml" || n === "poetry.lock" || n === "uv.lock" || n === "pipfile.lock" || n === "setup.py" || /^requirements.*\.txt$/.test(n)) hasPython = true;
        if (n === "go.mod" || n === "go.sum") hasGo = true;
        if (n === "cargo.toml" || n === "cargo.lock") hasRust = true;
        if (n === "pom.xml" || n === "build.gradle" || n === "build.gradle.kts" || n === "gradle.lockfile") hasJava = true;
      }
    }
  };
  detectEco(repoDir, 0);
  const ecosystems: Array<"javascript" | "python" | "go" | "rust" | "java"> = [];
  if (hasJs) ecosystems.push("javascript");
  if (hasPython) ecosystems.push("python");
  if (hasGo) ecosystems.push("go");
  if (hasRust) ecosystems.push("rust");
  if (hasJava) ecosystems.push("java");
  if (ecosystems.length === 0) ecosystems.push("javascript");

  let bom: RawCdxBom;
  let sbomMs = 0;

  try {
    const tSbom0 = performance.now();
    const generated: RawCdxBom[] = [];
    for (const eco of ecosystems) {
      const sbomPath = path.join(tmpDir, `sbom-${eco}.cdx.json`);
      try {
        await execFileAsync(process.execPath, [resolveCdxgenBin(), "-t", eco, "-o", sbomPath, repoDir], {
          timeout: 180_000,
          maxBuffer: 50 * 1024 * 1024,
          env: { PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin", HOME: tmpDir, NODE_ENV: "production", CDXGEN_NO_BANNER: "true" },
        });
        if (fs.existsSync(sbomPath)) {
          generated.push(JSON.parse(fs.readFileSync(sbomPath, "utf8")) as RawCdxBom);
        }
      } catch {
        // Continue to next ecosystem if present
      }
    }
    sbomMs = Math.round(performance.now() - tSbom0);
    if (generated.length === 0) {
      throw new Error("Could not generate SBOM (expected JS/TS, Python, Go, or Rust dependency manifest).");
    }
    if (generated.length === 1) {
      bom = generated[0];
    } else {
      const seen = new Set<string>();
      const depMap = new Map<string, Set<string>>();
      const mergedComps: RawCdxComponent[] = [];
      for (const b of generated) {
        for (const c of b.components || []) {
          const k = c.purl || c["bom-ref"] || `${c.group || ""}/${c.name}@${c.version || ""}`;
          if (seen.has(k)) continue;
          seen.add(k);
          mergedComps.push(c);
        }
        for (const d of b.dependencies || []) {
          if (!d.ref) continue;
          const set = depMap.get(d.ref) || new Set<string>();
          (d.dependsOn || []).forEach((t) => set.add(t));
          depMap.set(d.ref, set);
        }
      }
      bom = {
        ...generated[0],
        components: mergedComps,
        dependencies: [...depMap.entries()].map(([ref, s]) => ({ ref, dependsOn: [...s] })),
      };
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const components = bom.components || [];
  const total = components.length;
  const specVersion = String(bom.specVersion || "0.0");
  const cyclonedx16Plus = parseFloat(specVersion) >= 1.6;
  const hasTimestamp = Boolean(bom.metadata?.timestamp);
  const hasCreator = Boolean((Array.isArray(bom.metadata?.authors) && bom.metadata.authors.length > 0) || bom.metadata?.tools || bom.metadata?.supplier);
  const withPurl = components.filter((c) => Boolean(c.purl)).length;
  const withHashes = components.filter((c) => Array.isArray(c.hashes) && c.hashes.some((h) => h.alg === "SHA-512" || h.alg === "SHA-256")).length;
  const withLicenses = components.filter((c) => Array.isArray(c.licenses) && c.licenses.length > 0).length;
  const withSupplierOrAuthor = components.filter((c) => Boolean(c.supplier?.name || c.publisher || (Array.isArray(c.authors) && c.authors.length > 0))).length;
  const ratio = (n: number) => (total === 0 ? 1 : n / total);
  const bsiCheck: BsiSbomCheck = {
    score: Math.round((cyclonedx16Plus ? 20 : 0) + (hasTimestamp ? 10 : 0) + (hasCreator ? 10 : 0) + ratio(withPurl) * 20 + ratio(withHashes) * 20 + ratio(withLicenses) * 10 + ratio(withSupplierOrAuthor) * 10),
    specVersion,
    cyclonedx16Plus,
    hasTimestamp,
    hasCreator,
    totalComponents: total,
    withPurl,
    withHashes,
    withLicenses,
    withSupplierOrAuthor,
  };

  // TypeScript AST reachability
  const tAst0 = performance.now();
  const prodDeps = new Set<string>();
  const devDeps = new Set<string>();
  for (const p of walkFiles(repoDir, (n) => n === "package.json", [], 400)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(p, "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      Object.keys(pkg.dependencies || {}).forEach((d) => prodDeps.add(d));
      Object.keys(pkg.devDependencies || {}).forEach((d) => devDeps.add(d));
    } catch {
      // ignore
    }
  }

  const sourceFiles = walkFiles(repoDir, (n) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(n) && !/\.d\.ts$/.test(n) && !/\.(test|spec|stories)\.[jt]sx?$/.test(n));
  const runtimeImports = new Map<string, string[]>();
  const typeOnlyImports = new Map<string, string[]>();
  const symbolCalls = new Map<string, string[]>();
  let dynamicImportExpressions = 0;

  const pushUnique = (map: Map<string, string[]>, key: string, val: string) => {
    const arr = map.get(key) || [];
    if (arr.length < 8 && !arr.includes(val)) {
      arr.push(val);
      map.set(key, arr);
    }
  };

  for (const fp of sourceFiles) {
    let code: string;
    try {
      code = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const rel = path.relative(repoDir, fp);
    const kind = fp.endsWith(".tsx") ? ts.ScriptKind.TSX : fp.endsWith(".jsx") ? ts.ScriptKind.JSX : fp.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(fp, code, ts.ScriptTarget.Latest, false, kind);
    const localMap = new Map<string, string>();

    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const pkg = toPackageName(node.moduleSpecifier.text);
        if (pkg) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          const loc = `${rel}:${line + 1}`;
          const clause = node.importClause;
          if (!clause) pushUnique(runtimeImports, pkg, loc);
          else if (clause.isTypeOnly) pushUnique(typeOnlyImports, pkg, loc);
          else {
            let hasRt = Boolean(clause.name);
            if (clause.name) localMap.set(clause.name.text, pkg);
            if (clause.namedBindings) {
              if (ts.isNamespaceImport(clause.namedBindings)) {
                hasRt = true;
                localMap.set(clause.namedBindings.name.text, pkg);
              } else if (ts.isNamedImports(clause.namedBindings)) {
                for (const el of clause.namedBindings.elements) {
                  if (!el.isTypeOnly) {
                    hasRt = true;
                    localMap.set(el.name.text, pkg);
                    const origName = el.propertyName ? el.propertyName.text : el.name.text;
                    pushUnique(symbolCalls, pkg, `${origName} [import] @ ${rel}:${line + 1}`);
                  }
                }
              }
            }
            pushUnique(hasRt ? runtimeImports : typeOnlyImports, pkg, loc);
          }
        }
      } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && !node.isTypeOnly) {
        const pkg = toPackageName(node.moduleSpecifier.text);
        if (pkg) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          pushUnique(runtimeImports, pkg, `${rel}:${line + 1}`);
        }
      } else if (ts.isCallExpression(node)) {
        if ((ts.isIdentifier(node.expression) && node.expression.text === "require") || node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          const arg = node.arguments[0];
          if (arg && ts.isStringLiteral(arg)) {
            const pkg = toPackageName(arg.text);
            if (pkg) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              pushUnique(runtimeImports, pkg, `${rel}:${line + 1}`);
            }
          } else {
            dynamicImportExpressions++;
          }
        } else if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)) {
          const pkg = localMap.get(node.expression.expression.text);
          if (pkg) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            pushUnique(symbolCalls, pkg, `${pkg}.${node.expression.name.text}() @ ${rel}:${line + 1}`);
          }
        } else if (ts.isIdentifier(node.expression)) {
          const pkg = localMap.get(node.expression.text);
          if (pkg) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            pushUnique(symbolCalls, pkg, `${node.expression.text}() [${pkg}] @ ${rel}:${line + 1}`);
          }
        }
      } else if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
        const pkg = localMap.get(node.expression.text);
        if (pkg) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          pushUnique(symbolCalls, pkg, `${pkg}.${node.name.text} @ ${rel}:${line + 1}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  // Python, Go, Rust & Java/Kotlin zero-install reachability scans (single-language & hybrid repos)
  const pyScan = scanPythonCodebase(repoDir);
  const goScan = scanGoCodebase(repoDir);
  const rustScan = scanRustCodebase(repoDir);
  const javaScan = scanJavaCodebase(repoDir);
  dynamicImportExpressions +=
    pyScan.dynamicImportExpressions +
    goScan.dynamicImportExpressions +
    rustScan.dynamicImportExpressions +
    javaScan.dynamicImportExpressions;

  const nameToRefs = new Map<string, string[]>();
  const pyModuleToRefs = new Map<string, Array<{ ref: string; compName: string }>>();
  const goComponents: Array<{ ref: string; compName: string }> = [];
  const rustCrateToRefs = new Map<string, Array<{ ref: string; compName: string }>>();
  const javaComponents: Array<{ ref: string; compName: string; group?: string; artifact: string }> = [];
  for (const c of components) {
    const ref = c["bom-ref"] || c.purl;
    if (!ref) continue;
    const n = fullName(c);
    const list = nameToRefs.get(n) || [];
    list.push(ref);
    nameToRefs.set(n, list);

    if (c.purl?.startsWith("pkg:pypi/")) {
      const normPy = normalizePyPiName(n);
      if (pyScan.prodDeps.has(normPy)) prodDeps.add(n);
      if (pyScan.devDeps.has(normPy) && !pyScan.prodDeps.has(normPy)) devDeps.add(n);
      for (const mod of mapPyPiPackageToModules(n)) {
        const modList = pyModuleToRefs.get(mod) || [];
        modList.push({ ref, compName: n });
        pyModuleToRefs.set(mod, modList);
      }
    } else if (c.purl?.startsWith("pkg:golang/")) {
      goComponents.push({ ref, compName: n });
      if (goScan.testOnlyModules.has(n)) {
        devDeps.add(n);
      } else if (goScan.directModules.has(n)) {
        prodDeps.add(n);
      }
    } else if (c.purl?.startsWith("pkg:cargo/")) {
      const normCrate = normalizeRustCrate(n);
      if (rustScan.prodCrates.has(normCrate)) prodDeps.add(n);
      if (rustScan.devCrates.has(normCrate) && !rustScan.prodCrates.has(normCrate)) devDeps.add(n);
      const rList = rustCrateToRefs.get(normCrate) || [];
      rList.push({ ref, compName: n });
      rustCrateToRefs.set(normCrate, rList);
    } else if (c.purl?.startsWith("pkg:maven/")) {
      javaComponents.push({ ref, compName: n, group: c.group, artifact: c.name });
      const isOptionalOrTest =
        c.scope === "optional" ||
        javaScan.testCoords.has(n) ||
        javaScan.testCoords.has(c.name) ||
        isJavaKnownTestArtifact(c.name);
      if (isOptionalOrTest && !javaScan.prodCoords.has(n) && !javaScan.prodCoords.has(c.name)) {
        devDeps.add(n);
      } else {
        prodDeps.add(n);
      }
    }
  }

  const depGraph = new Map<string, string[]>();
  for (const d of bom.dependencies || []) depGraph.set(d.ref, d.dependsOn || []);

  const reachableRefs = new Set<string>();
  const reachableReason = new Map<string, string>();
  const queue: Array<{ ref: string; root: string }> = [];

  for (const [pkg, locs] of runtimeImports.entries()) {
    for (const ref of nameToRefs.get(pkg) || []) {
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct runtime import at ${locs[0]}`);
        queue.push({ ref, root: pkg });
      }
    }
  }
  for (const [modName, locs] of pyScan.runtimeModules.entries()) {
    for (const { ref, compName } of pyModuleToRefs.get(modName) || []) {
      pushUnique(runtimeImports, compName, locs[0]);
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct Python import ('${modName}') at ${locs[0]}`);
        queue.push({ ref, root: compName });
      }
    }
  }
  for (const [modName, locs] of pyScan.typeOnlyModules.entries()) {
    for (const { compName } of pyModuleToRefs.get(modName) || []) {
      if (!runtimeImports.has(compName)) pushUnique(typeOnlyImports, compName, locs[0]);
    }
  }
  for (const fw of RUNTIME_FRAMEWORKS) {
    if (!prodDeps.has(fw)) continue;
    for (const ref of nameToRefs.get(fw) || []) {
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Production framework runtime (${fw})`);
        queue.push({ ref, root: fw });
      }
    }
  }
  for (const pyFw of PYTHON_RUNTIME_FRAMEWORKS) {
    if (!pyScan.prodDeps.has(pyFw)) continue;
    for (const { ref, compName } of pyModuleToRefs.get(pyFw) || []) {
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Production Python runtime framework (${compName})`);
        queue.push({ ref, root: compName });
      }
    }
  }
  for (const { ref, compName } of goComponents) {
    const loc = findGoModuleImportLoc(compName, goScan.runtimeImportPaths);
    if (loc) {
      pushUnique(runtimeImports, compName, loc);
      for (const symCall of findGoModuleSymbolCalls(compName, goScan.symbolCallsByImportPath)) {
        pushUnique(symbolCalls, compName, symCall);
      }
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct Go import at ${loc}`);
        queue.push({ ref, root: compName });
      }
    }
  }
  for (const [normCrate, locs] of rustScan.runtimeCrates.entries()) {
    for (const { ref, compName } of rustCrateToRefs.get(normCrate) || []) {
      pushUnique(runtimeImports, compName, locs[0]);
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct Rust crate usage at ${locs[0]}`);
        queue.push({ ref, root: compName });
      }
    }
  }
  for (const { ref, compName, group, artifact } of javaComponents) {
    const match = findJavaMavenImportMatch(group, artifact, javaScan);
    if (match) {
      pushUnique(runtimeImports, compName, match.loc);
      for (const sym of match.symbolCalls) {
        pushUnique(symbolCalls, compName, sym);
      }
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct Java/Kotlin import at ${match.loc}`);
        queue.push({ ref, root: compName });
      }
    } else if (prodDeps.has(compName) && isJavaRuntimeFrameworkArtifact(artifact)) {
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Production Java runtime framework/driver (${artifact})`);
        queue.push({ ref, root: compName });
      }
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const child of depGraph.get(cur.ref) || []) {
      if (!reachableRefs.has(child)) {
        reachableRefs.add(child);
        reachableReason.set(child, `Transitive dependency of runtime-imported '${cur.root}'`);
        queue.push({ ref: child, root: cur.root });
      }
    }
  }
  const astMs = Math.round(performance.now() - tAst0);

  // OSV.dev + CISA KEV (prioritize reachable PURLs first so a 24h ENISA KEV is never truncated)
  const tOsv0 = performance.now();
  const purlComps = components.filter((c): c is RawCdxComponent & { purl: string } => Boolean(c.purl));
  const rawMatches = new Map<string, string[]>();
  const reachableIds = new Set<string>();
  const otherIds = new Set<string>();
  const reachablePurls = new Set<string>();

  for (const comp of components) {
    if (!comp.purl) continue;
    const ref = comp["bom-ref"] || comp.purl;
    const name = fullName(comp);
    const props = comp.properties || [];
    const isDev = props.some((p) => p.name === "cdx:npm:package:development" && p.value === "true") || (devDeps.has(name) && !prodDeps.has(name));
    const isTypeOnly = props.some((p) => p.name === "cdx:npm:package:type-only" && p.value === "true") || (typeOnlyImports.has(name) && !runtimeImports.has(name));
    if (reachableRefs.has(ref) && !isDev && !isTypeOnly) {
      reachablePurls.add(comp.purl);
    }
  }

  let kevSet = new Set<string>();
  const detailMap = new Map<
    string,
    {
      aliases?: string[];
      summary?: string;
      severity?: string;
      fixedVersion?: string | null;
      vulnerableSymbols?: string[];
    }
  >();

  if (!options.offline) {
    const kevSetPromise = fetch("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", { signal: AbortSignal.timeout(10_000) })
      .then((r) => (r.ok ? r.json() : { vulnerabilities: [] }))
      .then((d: unknown) => new Set(((d as { vulnerabilities?: Array<{ cveID?: string }> }).vulnerabilities || []).map((v) => v.cveID).filter((x): x is string => Boolean(x))))
      .catch(() => new Set<string>());

    for (let i = 0; i < purlComps.length; i += 500) {
      const chunk = purlComps.slice(i, i + 500);
      const res = await fetch("https://api.osv.dev/v1/querybatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queries: chunk.map((c) => ({ package: { purl: c.purl } })) }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`OSV.dev querybatch HTTP ${res.status}`);
      const data = (await res.json()) as { results?: Array<{ vulns?: Array<{ id: string }> }> };
      chunk.forEach((comp, idx) => {
        const ids = (data.results?.[idx]?.vulns || []).map((v) => v.id);
        if (ids.length > 0) {
          rawMatches.set(comp.purl, ids);
          const isReach = reachablePurls.has(comp.purl);
          ids.forEach((id) => {
            if (isReach) reachableIds.add(id);
            else otherIds.add(id);
          });
        }
      });
    }

    kevSet = await kevSetPromise;
    const nonReachableOnly = [...otherIds].filter((id) => !reachableIds.has(id));
    const remainingBudget = Math.max(0, 250 - reachableIds.size);
    const idsList = [...reachableIds, ...nonReachableOnly.slice(0, remainingBudget)];
    for (let i = 0; i < idsList.length; i += 16) {
      const batch = idsList.slice(i, i + 16);
      await Promise.all(
        batch.map(async (id) => {
          try {
            const r = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(8_000) });
            if (!r.ok) return;
            const d = (await r.json()) as {
              aliases?: string[];
              summary?: string;
              database_specific?: { severity?: string };
              affected?: Array<{
                ranges?: Array<{ events?: Array<{ fixed?: string }> }>;
                ecosystem_specific?: {
                  imports?: Array<{ symbols?: string[] }>;
                  functions?: string[];
                  symbols?: string[];
                };
              }>;
            };
            let fixedVersion: string | null = null;
            const vulnSyms = new Set<string>();
            for (const a of d.affected || []) {
              for (const imp of a.ecosystem_specific?.imports || []) {
                for (const s of imp.symbols || []) if (s) vulnSyms.add(s);
              }
              for (const fn of a.ecosystem_specific?.functions || []) if (fn) vulnSyms.add(fn);
              for (const s of a.ecosystem_specific?.symbols || []) if (s) vulnSyms.add(s);
              for (const rng of a.ranges || []) {
                for (const ev of rng.events || []) {
                  if (ev.fixed && !fixedVersion) {
                    fixedVersion = ev.fixed;
                  }
                }
              }
            }
            detailMap.set(id, {
              aliases: d.aliases,
              summary: d.summary,
              severity: d.database_specific?.severity,
              fixedVersion,
              vulnerableSymbols: Array.from(vulnSyms).slice(0, 20),
            });
          } catch {
            // ignore
          }
        })
      );
    }
  }
  const osvMs = Math.round(performance.now() - tOsv0);

  const findings: PackageFinding[] = [];
  const componentSummaries: SbomComponentSummary[] = [];
  let rawVulnCount = 0;
  let reachableVulnCount = 0;
  let prunedVulnCount = 0;
  let kevCount = 0;
  let reachableKevCount = 0;
  let reachableComponents = 0;

  for (const comp of components) {
    const ref = comp["bom-ref"] || comp.purl || `${comp.name}@${comp.version || "0.0.0"}`;
    const name = fullName(comp);
    const version = comp.version || "unknown";
    const purl = comp.purl || `pkg:npm/${name}@${version}`;
    const props = comp.properties || [];
    const isDev = props.some((p) => p.name === "cdx:npm:package:development" && p.value === "true") || (devDeps.has(name) && !prodDeps.has(name));
    const isTypeOnly = props.some((p) => p.name === "cdx:npm:package:type-only" && p.value === "true") || (typeOnlyImports.has(name) && !runtimeImports.has(name));
    const isReach = reachableRefs.has(ref) && !isDev && !isTypeOnly;
    if (isReach) reachableComponents++;

    const rawIds = rawMatches.get(purl) || [];
    const pkgSampleCalls = symbolCalls.get(name) || [];
    const isDirectImp = (runtimeImports.get(name)?.length || 0) > 0;
    const observedLeaves = pkgSampleCalls
      .map((entry) => {
        const head = entry.split(" @ ")[0]?.trim() || "";
        const noTag = head.replace(/\s*\[[^\]]+\]\s*$/, "").replace(/\(\)$/, "").trim();
        return {
          leaf: noTag.replace(/\([^)]*\)\./g, "").replace(/^.*\./, "").replace(/^.*::/, "").replace(/[^A-Za-z0-9_$]/g, ""),
          raw: entry,
        };
      })
      .filter((x) => x.leaf.length >= 2);

    const vulns: VulnerabilityEntry[] = rawIds.map((id) => {
      const det = detailMap.get(id);
      const aliases = det?.aliases || [];
      const cveId = id.startsWith("CVE-") ? id : aliases.find((a) => a.startsWith("CVE-")) || null;
      const sevRaw = (det?.severity || "").toUpperCase();
      const severity: VulnerabilityEntry["severity"] =
        sevRaw === "CRITICAL" ? "CRITICAL" : sevRaw === "HIGH" ? "HIGH" : sevRaw === "MODERATE" || sevRaw === "MEDIUM" ? "MODERATE" : sevRaw === "LOW" ? "LOW" : "UNKNOWN";
      const vulnerableSymbols = det?.vulnerableSymbols || [];
      let symbolMatchStatus: VulnerabilityEntry["symbolMatchStatus"];
      let matchedSymbols: string[] | undefined;

      if (isReach && vulnerableSymbols.length > 0) {
        const vulnLeaves = vulnerableSymbols
          .map((s) => s.trim().replace(/\([^)]*\)\./g, "").replace(/^.*\./, "").replace(/^.*::/, "").replace(/[^A-Za-z0-9_$]/g, ""))
          .filter((s) => s.length >= 2);
        const hits = observedLeaves.filter((o) => vulnLeaves.includes(o.leaf)).map((o) => o.raw);
        if (hits.length > 0) {
          symbolMatchStatus = "confirmed_called";
          matchedSymbols = Array.from(new Set(hits)).slice(0, 6);
        } else if (isDirectImp && observedLeaves.length > 0 && dynamicImportExpressions === 0) {
          symbolMatchStatus = "not_directly_called";
        } else {
          symbolMatchStatus = "unknown";
        }
      }

      return {
        id,
        aliases,
        cveId,
        summary: det?.summary || null,
        severity,
        isKev: Boolean((cveId && kevSet.has(cveId)) || kevSet.has(id)),
        fixedVersion: det?.fixedVersion || null,
        ...(vulnerableSymbols.length > 0 ? { vulnerableSymbols } : {}),
        ...(symbolMatchStatus ? { symbolMatchStatus } : {}),
        ...(matchedSymbols ? { matchedSymbols } : {}),
      };
    });

    componentSummaries.push({
      name,
      version,
      purl,
      license: comp.licenses?.[0]?.license?.id || comp.licenses?.[0]?.license?.name || comp.licenses?.[0]?.expression || null,
      hasSha512: Boolean(comp.hashes?.some((h) => h.alg === "SHA-512" || h.alg === "SHA-256")),
      scope: isReach ? "reachable" : isDev ? "dev_only" : isTypeOnly ? "type_only" : "unreachable",
      vulnCount: vulns.length,
    });

    if (vulns.length === 0) continue;
    rawVulnCount += vulns.length;
    const pkgKev = vulns.filter((v) => v.isKev).length;
    kevCount += pkgKev;

    let tier: ReachabilityTier;
    let vexStatus: "affected" | "not_affected";
    let vexJustification: VexJustification | null;
    let reason: string;

    if (isReach) {
      tier = "reachable";
      vexStatus = "affected";
      vexJustification = null;
      reason = reachableReason.get(ref) || "Imported in runtime code path";
      reachableVulnCount += vulns.length;
      reachableKevCount += pkgKev;
    } else if (isDev) {
      tier = "proven_absent_dev";
      vexStatus = "not_affected";
      vexJustification = "component_not_present";
      reason = "devDependency / build-only tool (excluded from production runtime)";
      prunedVulnCount += vulns.length;
    } else if (isTypeOnly) {
      tier = "proven_absent_type_only";
      vexStatus = "not_affected";
      vexJustification = "vulnerable_code_not_present";
      reason = `TypeScript type-only import (${(typeOnlyImports.get(name) || []).join(", ")}) — erased at compile time`;
      prunedVulnCount += vulns.length;
    } else {
      tier = "statically_unreachable";
      vexStatus = "not_affected";
      vexJustification = "vulnerable_code_not_in_execute_path";
      reason = "Unreachable from any runtime entrypoint in the TypeScript/JavaScript dependency graph";
      prunedVulnCount += vulns.length;
    }

    findings.push({
      packageName: name,
      version,
      purl,
      tier,
      vexStatus,
      vexJustification,
      reason,
      evidenceLocations: runtimeImports.get(name) || typeOnlyImports.get(name) || [],
      sampleCalls: symbolCalls.get(name) || [],
      vulnerabilities: vulns,
    });
  }

  // Sort: reachable + KEV first, then highest vuln count (matches web/worker)
  findings.sort((a, b) => {
    const aReach = a.tier === "reachable" ? 0 : 1;
    const bReach = b.tier === "reachable" ? 0 : 1;
    if (aReach !== bReach) return aReach - bReach;
    const aKev = a.vulnerabilities.some((v) => v.isKev) ? 0 : 1;
    const bKev = b.vulnerabilities.some((v) => v.isKev) ? 0 : 1;
    if (aKev !== bKev) return aKev - bKev;
    return b.vulnerabilities.length - a.vulnerabilities.length;
  });

  const noiseReductionPct = rawVulnCount > 0 ? Math.round((prunedVulnCount / rawVulnCount) * 100) : 0;

  const report: ScanReport = {
    id: crypto.randomUUID(),
    owner: gitMeta.owner,
    repo: gitMeta.repo,
    repoUrl: gitMeta.owner === "local" ? repoDir : `https://github.com/${gitMeta.owner}/${gitMeta.repo}`,
    commitSha: gitMeta.commitSha,
    scannedAt: new Date().toISOString(),
    durationMs: { clone: 0, sbom: sbomMs, ast: astMs, osv: osvMs, total: Math.round(performance.now() - tTotal0) },
    metrics: {
      sourceFilesParsed:
        sourceFiles.length +
        pyScan.sourceFilesParsed +
        goScan.sourceFilesParsed +
        rustScan.sourceFilesParsed +
        javaScan.sourceFilesParsed,
      totalComponents: components.length,
      reachableComponents,
      prunedComponents: Math.max(0, components.length - reachableComponents),
      rawVulnCount,
      reachableVulnCount,
      prunedVulnCount,
      noiseReductionPct,
      kevCount,
      reachableKevCount,
      dynamicImportExpressions,
    },
    bsiCheck,
    hygiene,
    findings,
    components: componentSummaries,
  };

  const vex: OpenVexDocument = {
    "@context": "https://openvex.dev/ns/v0.2.0",
    "@id": `https://vexline-production.up.railway.app/api/report/${encodeURIComponent(gitMeta.owner)}/${encodeURIComponent(gitMeta.repo)}?format=vex&commit=${gitMeta.commitSha.slice(0, 12)}`,
    author: "Vexline CLI (draft — human sign-off recommended)",
    timestamp: new Date().toISOString(),
    version: 1,
    statements: findings.flatMap((f) =>
      f.vulnerabilities.map((v) => ({
        vulnerability: { name: v.cveId || v.id, ...(v.aliases.length > 0 ? { aliases: v.aliases } : {}) },
        products: [{ "@id": f.purl }],
        status: f.vexStatus,
        ...(f.vexJustification ? { justification: f.vexJustification } : {}),
        impact_statement: f.reason,
      }))
    ),
  };

  return {
    report,
    sbom: bom,
    vex,
    annexViiMarkdown: generateAnnexViiDraft(report),
  };
}
