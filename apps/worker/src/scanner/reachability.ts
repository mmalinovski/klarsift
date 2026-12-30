import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { CraHygiene } from "@klarsift/shared";
import type { RawCdxBom, RawCdxComponent } from "./sbom.js";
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

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  "dist",
  "build",
  "out",
  "coverage",
  "__tests__",
  "test",
  "tests",
  "e2e",
  "cypress",
  "playwright",
  ".github",
  "storybook-static",
]);

const RUNTIME_FRAMEWORK_PACKAGES = new Set([
  "next",
  "nuxt",
  "react",
  "react-dom",
  "vue",
  "svelte",
  "express",
  "fastify",
  "@prisma/client",
  "prisma",
  "electron",
]);

function walkFiles(dir: string, predicate: (entryName: string) => boolean, out: string[] = [], maxFiles = 6000): string[] {
  if (out.length >= maxFiles) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    // Never follow symlinks from untrusted repositories
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkFiles(path.join(dir, entry.name), predicate, out, maxFiles);
    } else if (entry.isFile() && predicate(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function toPackageName(spec: string): string | null {
  if (
    !spec ||
    spec.startsWith(".") ||
    spec.startsWith("/") ||
    spec.startsWith("node:") ||
    spec.startsWith("@/") ||
    spec.startsWith("~/") ||
    spec.startsWith("#")
  ) {
    return null;
  }
  return spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
}

export function fullComponentName(comp: RawCdxComponent): string {
  return comp.group ? `${comp.group}/${comp.name}` : comp.name;
}

export function inspectCraHygiene(repoDir: string): CraHygiene {
  const existsAny = (relPaths: string[]) => relPaths.some((p) => fs.existsSync(path.join(repoDir, p)));

  const hasSecurityMd = existsAny(["SECURITY.md", "security.md", ".github/SECURITY.md", "docs/SECURITY.md"]);
  const hasRootSecurityTxt = existsAny([
    ".well-known/security.txt",
    "public/.well-known/security.txt",
    "static/.well-known/security.txt",
    "security.txt",
  ]);
  const hasSecurityTxt =
    hasRootSecurityTxt ||
    walkFiles(repoDir, (name) => name === "security.txt", [], 5).length > 0;
  const hasLicense = existsAny(["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING"]);
  const hasDependabotOrRenovate = existsAny([
    ".github/dependabot.yml",
    ".github/dependabot.yaml",
    "renovate.json",
    "renovate.json5",
    ".renovaterc",
    ".renovaterc.json",
  ]);
  const hasDockerfile = existsAny(["Dockerfile", "dockerfile", "docker/Dockerfile", "docker-compose.yml", "compose.yaml"]);

  let lockfileType: string | null = null;
  if (fs.existsSync(path.join(repoDir, "pnpm-lock.yaml"))) lockfileType = "pnpm-lock.yaml";
  else if (fs.existsSync(path.join(repoDir, "package-lock.json"))) lockfileType = "package-lock.json";
  else if (fs.existsSync(path.join(repoDir, "yarn.lock"))) lockfileType = "yarn.lock";
  else if (fs.existsSync(path.join(repoDir, "bun.lock")) || fs.existsSync(path.join(repoDir, "bun.lockb"))) {
    lockfileType = "bun.lock";
  } else if (fs.existsSync(path.join(repoDir, "uv.lock"))) lockfileType = "uv.lock";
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

  const score =
    (hasSecurityMd ? 30 : 0) +
    (hasSecurityTxt ? 20 : 0) +
    (hasDependabotOrRenovate ? 20 : 0) +
    (hasLicense ? 15 : 0) +
    (hasLockfile ? 15 : 0);

  return {
    score,
    hasSecurityMd,
    hasSecurityTxt,
    hasLicense,
    hasDependabotOrRenovate,
    hasDockerfile,
    hasLockfile,
    lockfileType,
  };
}

export interface ReachabilityResult {
  sourceFilesParsed: number;
  dynamicImportExpressions: number;
  prodDeps: Set<string>;
  devDeps: Set<string>;
  runtimeImports: Map<string, string[]>;
  typeOnlyImports: Map<string, string[]>;
  symbolCalls: Map<string, string[]>;
  reachableRefs: Set<string>;
  reachableReason: Map<string, string>;
  durationMs: number;
}

export function analyzeTypeScriptReachability(repoDir: string, bom: RawCdxBom): ReachabilityResult {
  const t0 = performance.now();

  // 1. Collect prod & dev dependencies across root + monorepo workspace package.json files
  const prodDeps = new Set<string>();
  const devDeps = new Set<string>();
  const pkgFiles = walkFiles(repoDir, (name) => name === "package.json", [], 400);

  for (const pkgPath of pkgFiles) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      for (const dep of Object.keys(pkg.dependencies || {})) prodDeps.add(dep);
      for (const dep of Object.keys(pkg.devDependencies || {})) devDeps.add(dep);
    } catch {
      // Ignore malformed fixture package.json
    }
  }

  // 2. Parse all JS/TS source files using TypeScript Compiler API (no npm install!)
  const sourceFiles = walkFiles(
    repoDir,
    (name) =>
      /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name) &&
      !/\.d\.ts$/.test(name) &&
      !/\.(test|spec|stories)\.[jt]sx?$/.test(name)
  );

  const runtimeImports = new Map<string, string[]>();
  const typeOnlyImports = new Map<string, string[]>();
  const symbolCalls = new Map<string, string[]>();
  let dynamicImportExpressions = 0;

  const pushUnique = (map: Map<string, string[]>, key: string, value: string, limit = 8) => {
    const arr = map.get(key) || [];
    if (arr.length < limit && !arr.includes(value)) {
      arr.push(value);
      map.set(key, arr);
    }
  };

  for (const filePath of sourceFiles) {
    let code: string;
    try {
      code = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }

    const relFile = path.relative(repoDir, filePath);
    const scriptKind = filePath.endsWith(".tsx")
      ? ts.ScriptKind.TSX
      : filePath.endsWith(".jsx")
        ? ts.ScriptKind.JSX
        : filePath.endsWith(".ts")
          ? ts.ScriptKind.TS
          : ts.ScriptKind.JS;

    const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, false, scriptKind);
    const localBindingToPkg = new Map<string, string>();

    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const pkg = toPackageName(node.moduleSpecifier.text);
        if (pkg) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          const loc = `${relFile}:${line + 1}`;
          const clause = node.importClause;

          if (!clause) {
            pushUnique(runtimeImports, pkg, loc);
          } else if (clause.isTypeOnly) {
            pushUnique(typeOnlyImports, pkg, loc);
          } else {
            let hasRuntimeBinding = Boolean(clause.name);
            if (clause.name) localBindingToPkg.set(clause.name.text, pkg);
            if (clause.namedBindings) {
              if (ts.isNamespaceImport(clause.namedBindings)) {
                hasRuntimeBinding = true;
                localBindingToPkg.set(clause.namedBindings.name.text, pkg);
              } else if (ts.isNamedImports(clause.namedBindings)) {
                for (const el of clause.namedBindings.elements) {
                  if (!el.isTypeOnly) {
                    hasRuntimeBinding = true;
                    localBindingToPkg.set(el.name.text, pkg);
                    const origName = el.propertyName ? el.propertyName.text : el.name.text;
                    pushUnique(symbolCalls, pkg, `${origName} [import] @ ${relFile}:${line + 1}`, 16);
                  }
                }
              }
            }
            if (hasRuntimeBinding) {
              pushUnique(runtimeImports, pkg, loc);
            } else {
              pushUnique(typeOnlyImports, pkg, loc);
            }
          }
        }
      } else if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        !node.isTypeOnly
      ) {
        const pkg = toPackageName(node.moduleSpecifier.text);
        if (pkg) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          pushUnique(runtimeImports, pkg, `${relFile}:${line + 1}`);
        }
      } else if (ts.isCallExpression(node)) {
        if (
          (ts.isIdentifier(node.expression) && node.expression.text === "require") ||
          node.expression.kind === ts.SyntaxKind.ImportKeyword
        ) {
          const arg = node.arguments[0];
          if (arg && ts.isStringLiteral(arg)) {
            const pkg = toPackageName(arg.text);
            if (pkg) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              pushUnique(runtimeImports, pkg, `${relFile}:${line + 1}`);
            }
          } else {
            dynamicImportExpressions++;
          }
        } else if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)) {
          const pkg = localBindingToPkg.get(node.expression.expression.text);
          if (pkg) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            pushUnique(symbolCalls, pkg, `${pkg}.${node.expression.name.text}() @ ${relFile}:${line + 1}`, 16);
          }
        } else if (ts.isIdentifier(node.expression)) {
          const pkg = localBindingToPkg.get(node.expression.text);
          if (pkg) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            pushUnique(symbolCalls, pkg, `${node.expression.text}() [${pkg}] @ ${relFile}:${line + 1}`, 16);
          }
        }
      } else if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
        const pkg = localBindingToPkg.get(node.expression.text);
        if (pkg) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          pushUnique(symbolCalls, pkg, `${pkg}.${node.name.text} @ ${relFile}:${line + 1}`, 16);
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sf);
  }

  // 2b. Zero-install Python, Go, Rust & Java/Kotlin reachability scans (for single-language & hybrid repos)
  const pyScan = scanPythonCodebase(repoDir);
  const goScan = scanGoCodebase(repoDir);
  const rustScan = scanRustCodebase(repoDir);
  const javaScan = scanJavaCodebase(repoDir);
  dynamicImportExpressions +=
    pyScan.dynamicImportExpressions +
    goScan.dynamicImportExpressions +
    rustScan.dynamicImportExpressions +
    javaScan.dynamicImportExpressions;

  // 3. Propagate reachability forward across CycloneDX dependency graph ONLY from runtime roots
  const components = bom.components || [];
  const nameToRefs = new Map<string, string[]>();
  const pyModuleToRefs = new Map<string, Array<{ ref: string; compName: string }>>();
  const goComponents: Array<{ ref: string; compName: string }> = [];
  const rustCrateToRefs = new Map<string, Array<{ ref: string; compName: string }>>();
  const javaComponents: Array<{ ref: string; compName: string; group?: string; artifact: string }> = [];

  for (const c of components) {
    const ref = c["bom-ref"] || c.purl;
    if (!ref) continue;
    const name = fullComponentName(c);
    const list = nameToRefs.get(name) || [];
    list.push(ref);
    nameToRefs.set(name, list);

    if (c.purl?.startsWith("pkg:pypi/")) {
      const normPy = normalizePyPiName(name);
      if (pyScan.prodDeps.has(normPy)) prodDeps.add(name);
      if (pyScan.devDeps.has(normPy) && !pyScan.prodDeps.has(normPy)) devDeps.add(name);

      for (const mod of mapPyPiPackageToModules(name)) {
        const modList = pyModuleToRefs.get(mod) || [];
        modList.push({ ref, compName: name });
        pyModuleToRefs.set(mod, modList);
      }
    } else if (c.purl?.startsWith("pkg:golang/")) {
      goComponents.push({ ref, compName: name });
      if (goScan.testOnlyModules.has(name)) {
        devDeps.add(name);
      } else if (goScan.directModules.has(name)) {
        prodDeps.add(name);
      }
    } else if (c.purl?.startsWith("pkg:cargo/")) {
      const normCrate = normalizeRustCrate(name);
      if (rustScan.prodCrates.has(normCrate)) prodDeps.add(name);
      if (rustScan.devCrates.has(normCrate) && !rustScan.prodCrates.has(normCrate)) devDeps.add(name);
      const rList = rustCrateToRefs.get(normCrate) || [];
      rList.push({ ref, compName: name });
      rustCrateToRefs.set(normCrate, rList);
    } else if (c.purl?.startsWith("pkg:maven/")) {
      javaComponents.push({ ref, compName: name, group: c.group, artifact: c.name });
      const isOptionalOrTest =
        c.scope === "optional" ||
        javaScan.testCoords.has(name) ||
        javaScan.testCoords.has(c.name) ||
        isJavaKnownTestArtifact(c.name);
      if (isOptionalOrTest && !javaScan.prodCoords.has(name) && !javaScan.prodCoords.has(c.name)) {
        devDeps.add(name);
      } else {
        prodDeps.add(name);
      }
    }
  }

  const depGraph = new Map<string, string[]>();
  for (const d of bom.dependencies || []) {
    depGraph.set(d.ref, d.dependsOn || []);
  }

  const reachableRefs = new Set<string>();
  const reachableReason = new Map<string, string>();
  const queue: Array<{ ref: string; root: string }> = [];

  for (const [pkgName, locs] of runtimeImports.entries()) {
    for (const ref of nameToRefs.get(pkgName) || []) {
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct runtime import at ${locs[0]}`);
        queue.push({ ref, root: pkgName });
      }
    }
  }

  // Seed reachable roots from Python runtime imports & TYPE_CHECKING blocks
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
      if (!runtimeImports.has(compName)) {
        pushUnique(typeOnlyImports, compName, locs[0]);
      }
    }
  }

  for (const fwPkg of RUNTIME_FRAMEWORK_PACKAGES) {
    if (!prodDeps.has(fwPkg)) continue;
    for (const ref of nameToRefs.get(fwPkg) || []) {
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Production framework runtime (${fwPkg})`);
        queue.push({ ref, root: fwPkg });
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

  // Seed reachable roots from Go non-test imports
  for (const { ref, compName } of goComponents) {
    const loc = findGoModuleImportLoc(compName, goScan.runtimeImportPaths);
    if (loc) {
      pushUnique(runtimeImports, compName, loc);
      for (const symCall of findGoModuleSymbolCalls(compName, goScan.symbolCallsByImportPath)) {
        pushUnique(symbolCalls, compName, symCall, 16);
      }
      if (!reachableRefs.has(ref)) {
        reachableRefs.add(ref);
        reachableReason.set(ref, `Direct Go import at ${loc}`);
        queue.push({ ref, root: compName });
      }
    }
  }

  // Seed reachable roots from Rust non-test crate usages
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

  // Seed reachable roots from Java/Kotlin non-test imports & Spring/Quarkus runtime frameworks
  for (const { ref, compName, group, artifact } of javaComponents) {
    const match = findJavaMavenImportMatch(group, artifact, javaScan);
    if (match) {
      pushUnique(runtimeImports, compName, match.loc);
      for (const sym of match.symbolCalls) {
        pushUnique(symbolCalls, compName, sym, 16);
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
    const current = queue.shift()!;
    for (const childRef of depGraph.get(current.ref) || []) {
      if (!reachableRefs.has(childRef)) {
        reachableRefs.add(childRef);
        reachableReason.set(childRef, `Transitive dependency of runtime-imported '${current.root}'`);
        queue.push({ ref: childRef, root: current.root });
      }
    }
  }

  return {
    sourceFilesParsed:
      sourceFiles.length +
      pyScan.sourceFilesParsed +
      goScan.sourceFilesParsed +
      rustScan.sourceFilesParsed +
      javaScan.sourceFilesParsed,
    dynamicImportExpressions,
    prodDeps,
    devDeps,
    runtimeImports,
    typeOnlyImports,
    symbolCalls,
    reachableRefs,
    reachableReason,
    durationMs: Math.round(performance.now() - t0),
  };
}
