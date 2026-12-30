import fs from "node:fs";
import path from "node:path";

/**
 * PEP 503 canonical PyPI package normalization: lowercase + collapse [-_.] to "-"
 */
export function normalizePyPiName(name: string): string {
  return name.trim().toLowerCase().replace(/[-_.]+/g, "-");
}

/**
 * Well-known PyPI distribution name (PEP 503 normalized) -> top-level Python import module(s).
 * Prevents false "unreachable" markings when a package's import name differs from its PyPI name.
 */
const PYPI_TO_MODULES: Record<string, string[]> = {
  pyyaml: ["yaml"],
  pillow: ["pil"],
  "scikit-learn": ["sklearn"],
  beautifulsoup4: ["bs4"],
  "python-dotenv": ["dotenv"],
  "python-jose": ["jose"],
  "python-multipart": ["multipart", "python_multipart"],
  "python-dateutil": ["dateutil"],
  "python-magic": ["magic"],
  "python-slugify": ["slugify"],
  "python-docx": ["docx"],
  "python-pptx": ["pptx"],
  "python-socketio": ["socketio"],
  "python-engineio": ["engineio"],
  "python-ldap": ["ldap"],
  "python-gnupg": ["gnupg"],
  "psycopg2-binary": ["psycopg2"],
  "psycopg-binary": ["psycopg"],
  "opencv-python": ["cv2"],
  "opencv-python-headless": ["cv2"],
  "opencv-contrib-python": ["cv2"],
  pyjwt: ["jwt"],
  pycryptodome: ["crypto"],
  pycryptodomex: ["cryptodome"],
  pyopenssl: ["openssl"],
  attrs: ["attr", "attrs"],
  dnspython: ["dns"],
  mysqlclient: ["mysqldb"],
  grpcio: ["grpc"],
  "grpcio-tools": ["grpc_tools"],
  protobuf: ["google"],
  "google-auth": ["google"],
  "google-genai": ["google"],
  "google-generativeai": ["google"],
  "google-api-python-client": ["googleapiclient"],
  "azure-storage-blob": ["azure"],
  "azure-identity": ["azure"],
  "ruamel-yaml": ["ruamel"],
  "lark-parser": ["lark"],
  "msgpack-python": ["msgpack"],
  pymongo: ["pymongo", "bson", "gridfs"],
  "pdfminer-six": ["pdfminer"],
  pymupdf: ["fitz", "pymupdf"],
  pypdf2: ["pypdf2"],
  pypdf: ["pypdf"],
  "sentence-transformers": ["sentence_transformers"],
  "faiss-cpu": ["faiss"],
  "faiss-gpu": ["faiss"],
  "chroma-hnswlib": ["hnswlib"],
  "playwright-python": ["playwright"],
  "sentry-sdk": ["sentry_sdk"],
  "prometheus-client": ["prometheus_client"],
  "opentelemetry-api": ["opentelemetry"],
  "opentelemetry-sdk": ["opentelemetry"],
  "pydantic-settings": ["pydantic_settings"],
  "email-validator": ["email_validator"],
  "typing-extensions": ["typing_extensions"],
  "async-timeout": ["async_timeout"],
  "charset-normalizer": ["charset_normalizer"],
  "huggingface-hub": ["huggingface_hub"],
  "llama-index": ["llama_index"],
  "langchain-core": ["langchain_core"],
  "langchain-community": ["langchain_community"],
  "langchain-openai": ["langchain_openai"],
  "langchain-anthropic": ["langchain_anthropic"],
  "discord-py": ["discord"],
  "slack-sdk": ["slack_sdk"],
  "stripe": ["stripe"],
  "boto3": ["boto3", "botocore"],
  "botocore": ["botocore"],
  "djangorestframework": ["rest_framework"],
  "django-cors-headers": ["corsheaders"],
  "django-filter": ["django_filters"],
  "django-allauth": ["allauth"],
  "django-celery-beat": ["django_celery_beat"],
  "django-redis": ["django_redis"],
  "django-storages": ["storages"],
  "flask-cors": ["flask_cors"],
  "flask-sqlalchemy": ["flask_sqlalchemy"],
  "flask-login": ["flask_login"],
  "werkzeug": ["werkzeug"],
  "jinja2": ["jinja2"],
  "markupsafe": ["markupsafe"],
};

export const PYTHON_RUNTIME_FRAMEWORKS = new Set([
  "uvicorn",
  "gunicorn",
  "hypercorn",
  "daphne",
  "celery",
  "alembic",
  "django",
  "fastapi",
  "flask",
  "starlette",
  "streamlit",
  "gradio",
  "sanic",
  "tornado",
]);

const PYTHON_KNOWN_DEV_TOOLS = new Set([
  "pytest",
  "pytest-cov",
  "pytest-asyncio",
  "pytest-mock",
  "pytest-xdist",
  "mypy",
  "ruff",
  "flake8",
  "black",
  "isort",
  "pylint",
  "coverage",
  "pre-commit",
  "tox",
  "nox",
  "sphinx",
  "mkdocs",
  "mkdocs-material",
  "bandit",
  "safety",
  "factory-boy",
  "faker",
  "hypothesis",
  "freezegun",
  "respx",
  "responses",
  "ipython",
  "ipdb",
  "debugpy",
  "twine",
  "build",
  "wheel",
  "pip-tools",
]);

const PY_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".venv",
  "venv",
  "env",
  ".env",
  "__pycache__",
  ".mypy_cache",
  ".pytest_cache",
  ".ruff_cache",
  ".tox",
  "site-packages",
  "dist",
  "build",
  "docs",
  "doc",
  "tests",
  "test",
  "testing",
  "e2e",
  "benchmarks",
  "examples",
  "migrations",
  ".github",
  "klarsift-out",
]);

export function mapPyPiPackageToModules(pypiName: string): string[] {
  const norm = normalizePyPiName(pypiName);
  const mods = new Set<string>([norm.replace(/-/g, "_"), norm]);
  const mapped = PYPI_TO_MODULES[norm];
  if (mapped) {
    for (const m of mapped) mods.add(m.toLowerCase());
  }
  // Common prefix conventions: python-foo -> foo, pyfoo -> foo
  if (norm.startsWith("python-")) {
    mods.add(norm.slice("python-".length).replace(/-/g, "_"));
  }
  if (norm.startsWith("google-cloud-")) {
    mods.add("google");
  }
  if (norm.startsWith("opentelemetry-")) {
    mods.add("opentelemetry");
  }
  return [...mods];
}

function walkPyFiles(
  dir: string,
  predicate: (name: string, fullPath: string) => boolean,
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
      if (PY_SKIP_DIRS.has(entry.name)) continue;
      walkPyFiles(full, predicate, out, maxFiles);
    } else if (entry.isFile() && predicate(entry.name, full)) {
      out.push(full);
    }
  }
  return out;
}

function parseRequirementPackageName(line: string): string | null {
  const clean = line.split("#")[0].trim();
  if (!clean || clean.startsWith("-") || clean.startsWith("http://") || clean.startsWith("https://")) {
    return null;
  }
  const match = clean.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)/);
  return match ? normalizePyPiName(match[1]) : null;
}

function parsePyprojectTomlDeps(content: string): { prod: Set<string>; dev: Set<string> } {
  const prod = new Set<string>();
  const dev = new Set<string>();

  const lines = content.split(/\r?\n/);
  let section = "";
  let inProdDepsArray = false;
  let inDevDepsArray = false;

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;

    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim().toLowerCase();
      inProdDepsArray = false;
      inDevDepsArray = false;
      continue;
    }

    // PEP 621 [project] dependencies = [ ... ]
    if (section === "project" && /^dependencies\s*=\s*\[/.test(line)) {
      inProdDepsArray = true;
      for (const m of line.matchAll(/["']([^"']+)["']/g)) {
        const pkg = parseRequirementPackageName(m[1]);
        if (pkg) prod.add(pkg);
      }
      if (line.includes("]")) inProdDepsArray = false;
      continue;
    }

    if (inProdDepsArray) {
      for (const m of line.matchAll(/["']([^"']+)["']/g)) {
        const pkg = parseRequirementPackageName(m[1]);
        if (pkg) prod.add(pkg);
      }
      if (line.includes("]")) inProdDepsArray = false;
      continue;
    }

    // PEP 621 [project.optional-dependencies] or PEP 735 [dependency-groups]
    if (section === "project.optional-dependencies" || section === "dependency-groups") {
      const groupMatch = line.match(/^([A-Za-z0-9_-]+)\s*=\s*\[/);
      if (groupMatch) {
        const grp = groupMatch[1].toLowerCase();
        const isDevGroup = /^(dev|test|tests|lint|docs|doc|typing|ci|check|format|quality)$/.test(grp);
        inDevDepsArray = isDevGroup;
        inProdDepsArray = !isDevGroup;
        const target = isDevGroup ? dev : prod;
        for (const m of line.matchAll(/["']([^"']+)["']/g)) {
          const pkg = parseRequirementPackageName(m[1]);
          if (pkg) target.add(pkg);
        }
        if (line.includes("]")) {
          inDevDepsArray = false;
          inProdDepsArray = false;
        }
        continue;
      }
    }

    if (inDevDepsArray) {
      for (const m of line.matchAll(/["']([^"']+)["']/g)) {
        const pkg = parseRequirementPackageName(m[1]);
        if (pkg) dev.add(pkg);
      }
      if (line.includes("]")) inDevDepsArray = false;
      continue;
    }

    // Poetry [tool.poetry.dependencies] & [tool.poetry.group.dev.dependencies]
    if (section === "tool.poetry.dependencies") {
      const kv = line.match(/^([A-Za-z0-9_.-]+)\s*=/);
      if (kv && kv[1].toLowerCase() !== "python") {
        prod.add(normalizePyPiName(kv[1]));
      }
    } else if (
      section === "tool.poetry.dev-dependencies" ||
      /^tool\.poetry\.group\.(dev|test|tests|lint|docs|typing)\.dependencies$/.test(section)
    ) {
      const kv = line.match(/^([A-Za-z0-9_.-]+)\s*=/);
      if (kv && kv[1].toLowerCase() !== "python") {
        dev.add(normalizePyPiName(kv[1]));
      }
    }
  }

  return { prod, dev };
}

export interface PythonReachabilityScan {
  sourceFilesParsed: number;
  dynamicImportExpressions: number;
  prodDeps: Set<string>;
  devDeps: Set<string>;
  runtimeModules: Map<string, string[]>;
  typeOnlyModules: Map<string, string[]>;
}

export function scanPythonCodebase(repoDir: string): PythonReachabilityScan {
  const prodDeps = new Set<string>();
  const devDeps = new Set<string>(PYTHON_KNOWN_DEV_TOOLS);

  // 1. Inspect pyproject.toml and requirements*.txt files
  const manifestFiles = walkPyFiles(
    repoDir,
    (name) =>
      name === "pyproject.toml" ||
      /^requirements.*\.txt$/i.test(name) ||
      /^dev-requirements.*\.txt$/i.test(name),
    [],
    200
  );

  for (const fp of manifestFiles) {
    let content: string;
    try {
      content = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const base = path.basename(fp).toLowerCase();
    const rel = path.relative(repoDir, fp).toLowerCase();

    if (base === "pyproject.toml") {
      const parsed = parsePyprojectTomlDeps(content);
      parsed.prod.forEach((p) => prodDeps.add(p));
      parsed.dev.forEach((d) => devDeps.add(d));
    } else {
      const isDevReq = /(dev|test|lint|doc|ci|check)/i.test(rel);
      for (const line of content.split(/\r?\n/)) {
        const pkg = parseRequirementPackageName(line);
        if (!pkg) continue;
        if (isDevReq) devDeps.add(pkg);
        else prodDeps.add(pkg);
      }
    }
  }

  // If a package is explicitly declared in prod deps, don't auto-treat it as dev-only
  for (const p of prodDeps) {
    devDeps.delete(p);
  }

  // 2. Parse .py runtime source files without running Python or pip install
  const pyFiles = walkPyFiles(
    repoDir,
    (name) =>
      name.endsWith(".py") &&
      !name.startsWith("test_") &&
      !name.endsWith("_test.py") &&
      name !== "conftest.py" &&
      name !== "setup.py"
  );

  const runtimeModules = new Map<string, string[]>();
  const typeOnlyModules = new Map<string, string[]>();
  let dynamicImportExpressions = 0;

  const pushUnique = (map: Map<string, string[]>, key: string, value: string) => {
    const k = key.toLowerCase();
    const arr = map.get(k) || [];
    if (arr.length < 8 && !arr.includes(value)) {
      arr.push(value);
      map.set(k, arr);
    }
  };

  for (const fp of pyFiles) {
    let code: string;
    try {
      code = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const relFile = path.relative(repoDir, fp);
    const lines = code.split(/\r?\n/);

    let inTripleQuote: string | null = null;
    let typeCheckingIndent: number | null = null;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];

      // Track multiline triple-quoted strings/docstrings
      if (inTripleQuote) {
        if (rawLine.includes(inTripleQuote)) {
          inTripleQuote = null;
        }
        continue;
      }

      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      if (
        (trimmed.startsWith('"""') && trimmed.indexOf('"""', 3) === -1) ||
        (trimmed.startsWith("'''") && trimmed.indexOf("'''", 3) === -1)
      ) {
        inTripleQuote = trimmed.slice(0, 3);
        continue;
      }

      const indent = rawLine.length - rawLine.trimStart().length;
      if (typeCheckingIndent !== null && indent <= typeCheckingIndent) {
        typeCheckingIndent = null;
      }

      if (/^if\s+(?:typing\.)?TYPE_CHECKING\s*:/.test(trimmed)) {
        typeCheckingIndent = indent;
        continue;
      }

      const noComment = trimmed.split("#")[0].trim();
      const loc = `${relFile}:${i + 1}`;
      const targetMap = typeCheckingIndent !== null ? typeOnlyModules : runtimeModules;

      // Match: from pkg.sub import x, y  (ignore relative imports starting with ".")
      const fromMatch = noComment.match(/^from\s+([A-Za-z_][A-Za-z0-9_]*)(?:\.[A-Za-z0-9_.]*)?\s+import\b/);
      if (fromMatch) {
        pushUnique(targetMap, fromMatch[1], loc);
        continue;
      }

      // Match: import pkg1, pkg2.sub as alias
      const importMatch = noComment.match(/^import\s+(.+)$/);
      if (importMatch) {
        const parts = importMatch[1].split(",");
        for (const part of parts) {
          const modMatch = part.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)/);
          if (modMatch) {
            pushUnique(targetMap, modMatch[1], loc);
          }
        }
        continue;
      }

      // Match dynamic imports: importlib.import_module(...) or __import__(...)
      const dynCall = noComment.match(/(?:importlib\.import_module|__import__)\s*\(\s*([^)]*)\)/);
      if (dynCall) {
        const arg = dynCall[1].trim();
        const lit = arg.match(/^["']([A-Za-z_][A-Za-z0-9_]*)(?:\.[A-Za-z0-9_.]*)?["']/);
        if (lit) {
          pushUnique(runtimeModules, lit[1], loc);
        } else {
          dynamicImportExpressions++;
        }
      }
    }
  }

  return {
    sourceFilesParsed: pyFiles.length,
    dynamicImportExpressions,
    prodDeps,
    devDeps,
    runtimeModules,
    typeOnlyModules,
  };
}
