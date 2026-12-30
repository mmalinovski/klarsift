import fs from "node:fs";
import path from "node:path";

const GO_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "vendor",
  "testdata",
  "dist",
  "build",
  "docs",
  "examples",
  ".github",
  "klarsift-out",
]);

const RUST_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "target",
  "tests",
  "benches",
  "examples",
  "docs",
  ".github",
  "klarsift-out",
]);

const RUST_BUILTINS = new Set([
  "std",
  "core",
  "alloc",
  "proc_macro",
  "test",
  "crate",
  "self",
  "super",
  "Self",
  "Option",
  "Result",
  "String",
  "Vec",
  "Box",
  "Arc",
  "Rc",
  "Path",
  "PathBuf",
  "HashMap",
  "HashSet",
  "BTreeMap",
  "BTreeSet",
  "fmt",
  "io",
  "fs",
  "env",
  "mem",
  "ptr",
  "sync",
  "time",
  "thread",
]);

const GO_KNOWN_TEST_MODULES = [
  "github.com/stretchr/testify",
  "github.com/onsi/ginkgo",
  "github.com/onsi/gomega",
  "github.com/golang/mock",
  "go.uber.org/mock",
  "gotest.tools",
];

function walkFilteredFiles(
  dir: string,
  skipDirs: Set<string>,
  predicate: (name: string) => boolean,
  out: string[] = [],
  maxFiles = 5000
): string[] {
  if (out.length >= maxFiles) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      walkFilteredFiles(full, skipDirs, predicate, out, maxFiles);
    } else if (entry.isFile() && predicate(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripCStyleComments(code: string): string {
  // Replace block and line comments with spaces/newlines to preserve line numbers
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "");
}

export function normalizeRustCrate(name: string): string {
  return name.trim().toLowerCase().replace(/-/g, "_");
}

export interface GoReachabilityScan {
  sourceFilesParsed: number;
  dynamicImportExpressions: number;
  directModules: Set<string>;
  indirectModules: Set<string>;
  testOnlyModules: Set<string>;
  runtimeImportPaths: Map<string, string[]>;
  symbolCallsByImportPath: Map<string, string[]>;
}

export function scanGoCodebase(repoDir: string): GoReachabilityScan {
  const directModules = new Set<string>();
  const indirectModules = new Set<string>();
  const testOnlyModules = new Set<string>();
  const runtimeImportPaths = new Map<string, string[]>();
  const symbolCallsByImportPath = new Map<string, string[]>();
  let dynamicImportExpressions = 0;

  // 1. Parse go.mod files (root + sub-modules)
  const goModFiles = walkFilteredFiles(repoDir, GO_SKIP_DIRS, (n) => n === "go.mod", [], 100);
  for (const fp of goModFiles) {
    let content: string;
    try {
      content = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }

    let inRequireBlock = false;
    for (const rawLine of content.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("//")) continue;
      if (/^require\s*\($/.test(trimmed)) {
        inRequireBlock = true;
        continue;
      }
      if (inRequireBlock && trimmed === ")") {
        inRequireBlock = false;
        continue;
      }

      let reqLine = "";
      if (inRequireBlock) {
        reqLine = trimmed;
      } else if (trimmed.startsWith("require ")) {
        reqLine = trimmed.slice("require ".length).trim();
      }
      if (!reqLine) continue;

      const isIndirect = reqLine.includes("// indirect");
      const modMatch = reqLine.match(/^([A-Za-z0-9._~/-]+)\s+v?\S+/);
      if (modMatch) {
        const mod = modMatch[1];
        if (isIndirect) indirectModules.add(mod);
        else directModules.add(mod);
        if (GO_KNOWN_TEST_MODULES.some((t) => mod === t || mod.startsWith(`${t}/`))) {
          testOnlyModules.add(mod);
        }
      }
    }
  }

  // 2. Parse non-test .go source files
  const goFiles = walkFilteredFiles(
    repoDir,
    GO_SKIP_DIRS,
    (n) => n.endsWith(".go") && !n.endsWith("_test.go")
  );

  const pushUnique = (map: Map<string, string[]>, key: string, loc: string) => {
    const arr = map.get(key) || [];
    if (arr.length < 12 && !arr.includes(loc)) {
      arr.push(loc);
      map.set(key, arr);
    }
  };

  const defaultGoAlias = (impPath: string): string => {
    const segs = impPath.split("/").filter(Boolean);
    let last = segs[segs.length - 1] || "";
    if (/^v\d+$/.test(last) && segs.length >= 2) {
      last = segs[segs.length - 2];
    }
    return last.replace(/^go-/, "").replace(/[^A-Za-z0-9_]/g, "");
  };

  for (const fp of goFiles) {
    let raw: string;
    try {
      raw = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const rel = path.relative(repoDir, fp);
    const cleaned = stripCStyleComments(raw);
    const lines = cleaned.split(/\r?\n/);
    const fileAliases = new Map<string, string>();

    let inImportBlock = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (/\bplugin\.Open\s*\(/.test(line)) {
        dynamicImportExpressions++;
      }

      if (/^import\s*\($/.test(line)) {
        inImportBlock = true;
        continue;
      }
      if (inImportBlock) {
        if (line === ")") {
          inImportBlock = false;
          continue;
        }
        const m = line.match(/^(?:([A-Za-z0-9_.]+)\s+)?"([^"]+)"/);
        if (m && m[2].includes(".")) {
          const alias = m[1] && m[1] !== "_" && m[1] !== "." ? m[1] : defaultGoAlias(m[2]);
          if (alias) fileAliases.set(alias, m[2]);
          pushUnique(runtimeImportPaths, m[2], `${rel}:${i + 1}`);
        }
        continue;
      }

      const single = line.match(/^import\s+(?:([A-Za-z0-9_.]+)\s+)?"([^"]+)"/);
      if (single && single[2].includes(".")) {
        const alias = single[1] && single[1] !== "_" && single[1] !== "." ? single[1] : defaultGoAlias(single[2]);
        if (alias) fileAliases.set(alias, single[2]);
        pushUnique(runtimeImportPaths, single[2], `${rel}:${i + 1}`);
        continue;
      }

      // Capture qualified Go symbol calls like gin.Default(), jwt.Parse(), etc.
      if (fileAliases.size > 0) {
        for (const callMatch of line.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\.([A-Z][A-Za-z0-9_]*)\b/g)) {
          const impPath = fileAliases.get(callMatch[1]);
          if (impPath) {
            pushUnique(
              symbolCallsByImportPath,
              impPath,
              `${callMatch[1]}.${callMatch[2]}() @ ${rel}:${i + 1}`
            );
          }
        }
      }
    }
  }

  return {
    sourceFilesParsed: goFiles.length,
    dynamicImportExpressions,
    directModules,
    indirectModules,
    testOnlyModules,
    runtimeImportPaths,
    symbolCallsByImportPath,
  };
}

export function findGoModuleSymbolCalls(
  moduleName: string,
  symbolCallsByImportPath: Map<string, string[]>
): string[] {
  const out: string[] = [];
  const exact = symbolCallsByImportPath.get(moduleName);
  if (exact) out.push(...exact);
  const prefix = `${moduleName}/`;
  for (const [impPath, calls] of symbolCallsByImportPath.entries()) {
    if (impPath.startsWith(prefix)) {
      for (const c of calls) {
        if (out.length < 12 && !out.includes(c)) out.push(c);
      }
    }
  }
  return out;
}

/**
 * Matches a Go component name (e.g. "github.com/gin-gonic/gin") against observed Go import paths.
 */
export function findGoModuleImportLoc(
  moduleName: string,
  runtimeImportPaths: Map<string, string[]>
): string | null {
  const exact = runtimeImportPaths.get(moduleName);
  if (exact && exact.length > 0) return exact[0];
  const prefix = `${moduleName}/`;
  for (const [impPath, locs] of runtimeImportPaths.entries()) {
    if (impPath.startsWith(prefix) && locs.length > 0) {
      return locs[0];
    }
  }
  return null;
}

export interface RustReachabilityScan {
  sourceFilesParsed: number;
  dynamicImportExpressions: number;
  prodCrates: Set<string>;
  devCrates: Set<string>;
  runtimeCrates: Map<string, string[]>;
}

export function scanRustCodebase(repoDir: string): RustReachabilityScan {
  const prodCrates = new Set<string>();
  const devCrates = new Set<string>();
  const runtimeCrates = new Map<string, string[]>();
  let dynamicImportExpressions = 0;

  // 1. Parse Cargo.toml files across root + Cargo workspace members
  const cargoFiles = walkFilteredFiles(repoDir, RUST_SKIP_DIRS, (n) => n === "Cargo.toml", [], 200);
  for (const fp of cargoFiles) {
    let content: string;
    try {
      content = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }

    let section = "";
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.split("#")[0].trim();
      if (!line) continue;

      const sec = line.match(/^\[([^\]]+)\]$/);
      if (sec) {
        section = sec[1].trim().toLowerCase();
        continue;
      }

      const isProdSection =
        section === "dependencies" ||
        section === "workspace.dependencies" ||
        section.endsWith(".dependencies");
      const isDevSection =
        section === "dev-dependencies" ||
        section === "build-dependencies" ||
        section.endsWith(".dev-dependencies") ||
        section.endsWith(".build-dependencies");

      if (!isProdSection && !isDevSection) continue;

      // Support sub-table format [dependencies.serde]
      const subTable = section.match(/^(?:workspace\.)?(dev-|build-)?dependencies\.([A-Za-z0-9_-]+)$/);
      if (subTable) {
        const crate = normalizeRustCrate(subTable[2]);
        if (subTable[1]) devCrates.add(crate);
        else prodCrates.add(crate);
        continue;
      }

      const kv = line.match(/^([A-Za-z0-9_-]+)\s*=/);
      if (kv) {
        const crate = normalizeRustCrate(kv[1]);
        if (isDevSection) devCrates.add(crate);
        else prodCrates.add(crate);
      }
    }
  }

  for (const p of prodCrates) {
    devCrates.delete(p);
  }

  // 2. Parse non-test .rs files
  const rsFiles = walkFilteredFiles(
    repoDir,
    RUST_SKIP_DIRS,
    (n) => n.endsWith(".rs") && n !== "build.rs"
  );

  const pushUnique = (crate: string, loc: string) => {
    const norm = normalizeRustCrate(crate);
    if (!norm || RUST_BUILTINS.has(crate) || RUST_BUILTINS.has(norm)) return;
    const arr = runtimeCrates.get(norm) || [];
    if (arr.length < 8 && !arr.includes(loc)) {
      arr.push(loc);
      runtimeCrates.set(norm, arr);
    }
  };

  for (const fp of rsFiles) {
    let raw: string;
    try {
      raw = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const rel = path.relative(repoDir, fp);
    const cleaned = stripCStyleComments(raw);
    const lines = cleaned.split(/\r?\n/);

    let skipTestDepth = 0;
    let pendingCfgTest = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (/^#\[cfg\(test\)\]/.test(line)) {
        pendingCfgTest = true;
        continue;
      }

      if (pendingCfgTest) {
        const opens = (line.match(/\{/g) || []).length;
        const closes = (line.match(/\}/g) || []).length;
        if (opens > 0) {
          skipTestDepth = opens - closes;
          pendingCfgTest = false;
        } else if (line.endsWith(";")) {
          pendingCfgTest = false;
        }
        continue;
      }

      if (skipTestDepth > 0) {
        const opens = (line.match(/\{/g) || []).length;
        const closes = (line.match(/\}/g) || []).length;
        skipTestDepth = Math.max(0, skipTestDepth + opens - closes);
        continue;
      }

      const loc = `${rel}:${i + 1}`;

      if (/\blibloading::Library::new\b/.test(line)) {
        dynamicImportExpressions++;
      }

      // Match: use crate_name::... or pub use ::crate_name::...
      const useMatch = line.match(/^(?:pub(?:\([^)]*\))?\s+)?use\s+(?:::)?([a-z][a-z0-9_]*)(?:::|;|\s+as\b)/);
      if (useMatch) {
        pushUnique(useMatch[1], loc);
      }

      // Match: extern crate foo;
      const externMatch = line.match(/^extern\s+crate\s+([a-z][a-z0-9_]*)/);
      if (externMatch) {
        pushUnique(externMatch[1], loc);
      }

      // Match qualified crate paths like tokio::spawn, serde_json::from_str, #[tokio::main], tracing::info!
      for (const pathMatch of line.matchAll(/(?:^|[^A-Za-z0-9_:])([a-z][a-z0-9_]*)::[A-Za-z_]/g)) {
        const candidate = pathMatch[1];
        if (prodCrates.has(candidate)) {
          pushUnique(candidate, loc);
        }
      }
    }
  }

  return {
    sourceFilesParsed: rsFiles.length,
    dynamicImportExpressions,
    prodCrates,
    devCrates,
    runtimeCrates,
  };
}
