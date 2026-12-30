import fs from "node:fs";
import path from "node:path";

const JAVA_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "target",
  "build",
  ".gradle",
  ".mvn",
  ".idea",
  "out",
  "dist",
  "docs",
  "examples",
  ".github",
  "klarsift-out",
]);

/**
 * Curated Maven artifactId/groupId -> Java import package prefixes where Maven coordinates
 * don't directly match Java package names.
 */
const JAVA_PACKAGE_ALIASES: Record<string, string[]> = {
  guava: ["com.google.common"],
  "commons-io": ["org.apache.commons.io"],
  "commons-lang3": ["org.apache.commons.lang3"],
  "commons-lang": ["org.apache.commons.lang"],
  "commons-text": ["org.apache.commons.text"],
  "commons-codec": ["org.apache.commons.codec"],
  "commons-collections4": ["org.apache.commons.collections4"],
  "commons-collections": ["org.apache.commons.collections"],
  "commons-compress": ["org.apache.commons.compress"],
  "commons-fileupload": ["org.apache.commons.fileupload"],
  "commons-beanutils": ["org.apache.commons.beanutils"],
  "commons-net": ["org.apache.commons.net"],
  "jackson-databind": ["com.fasterxml.jackson.databind"],
  "jackson-core": ["com.fasterxml.jackson.core"],
  "jackson-annotations": ["com.fasterxml.jackson.annotation"],
  "log4j-core": ["org.apache.logging.log4j"],
  "log4j-api": ["org.apache.logging.log4j"],
  "slf4j-api": ["org.slf4j"],
  "logback-classic": ["ch.qos.logback", "org.slf4j"],
  "logback-core": ["ch.qos.logback"],
  snakeyaml: ["org.yaml.snakeyaml"],
  gson: ["com.google.gson"],
  okhttp: ["okhttp3"],
  okio: ["okio"],
  httpclient: ["org.apache.http"],
  httpclient5: ["org.apache.hc.client5"],
  httpcore: ["org.apache.http"],
  postgresql: ["org.postgresql"],
  "mysql-connector-j": ["com.mysql"],
  "mysql-connector-java": ["com.mysql"],
  "mariadb-java-client": ["org.mariadb"],
  "h2": ["org.h2"],
  jedis: ["redis.clients.jedis"],
  "lettuce-core": ["io.lettuce.core"],
  "kafka-clients": ["org.apache.kafka"],
  "bcprov-jdk18on": ["org.bouncycastle"],
  "bcprov-jdk15on": ["org.bouncycastle"],
  "bcpkix-jdk18on": ["org.bouncycastle"],
  "jjwt-api": ["io.jsonwebtoken"],
  "jjwt-impl": ["io.jsonwebtoken"],
  "jjwt-jackson": ["io.jsonwebtoken"],
  "java-jwt": ["com.auth0.jwt"],
  jsoup: ["org.jsoup"],
  "netty-all": ["io.netty"],
  "netty-handler": ["io.netty.handler"],
  "netty-codec-http": ["io.netty.handler.codec.http"],
  "netty-codec-http2": ["io.netty.handler.codec.http2"],
  "hibernate-core": ["org.hibernate"],
  "spring-web": ["org.springframework.web"],
  "spring-webmvc": ["org.springframework.web.servlet"],
  "spring-security-core": ["org.springframework.security"],
  "spring-security-web": ["org.springframework.security.web"],
  "spring-context": ["org.springframework.context"],
  "spring-core": ["org.springframework.core"],
  "spring-boot": ["org.springframework.boot"],
  "spring-boot-autoconfigure": ["org.springframework.boot.autoconfigure"],
  "reactor-core": ["reactor.core"],
  "reactor-netty-http": ["reactor.netty.http"],
  "micrometer-core": ["io.micrometer"],
  "protobuf-java": ["com.google.protobuf"],
  "grpc-core": ["io.grpc"],
  "grpc-netty": ["io.grpc.netty"],
};

/**
 * Known Java/Spring/Quarkus/Micronaut auto-configured runtime artifacts that are loaded
 * via classpath scanning, SPI, or JDBC drivers rather than explicit Java import lines.
 */
const JAVA_RUNTIME_FRAMEWORKS = [
  "spring-boot-starter",
  "spring-boot-autoconfigure",
  "tomcat-embed-",
  "jetty-server",
  "undertow-core",
  "quarkus-",
  "micronaut-",
  "logback-classic",
  "slf4j-simple",
  "postgresql",
  "mysql-connector-",
  "mariadb-java-client",
  "h2",
  "flyway-core",
  "liquibase-core",
  "jjwt-impl",
  "jjwt-jackson",
];

const JAVA_KNOWN_TEST_ARTIFACTS = [
  "junit",
  "mockito",
  "assertj",
  "hamcrest",
  "testcontainers",
  "wiremock",
  "spring-boot-starter-test",
  "spring-test",
  "spring-security-test",
  "archunit",
  "rest-assured",
  "jqwik",
  "kotest",
  "mockk",
];

function walkJavaFiles(
  dir: string,
  predicate: (fullPath: string, name: string) => boolean,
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
      if (JAVA_SKIP_DIRS.has(entry.name)) continue;
      walkJavaFiles(full, predicate, out, maxFiles);
    } else if (entry.isFile() && predicate(full, entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function isTestJavaPath(relPath: string, fileName: string): boolean {
  const norm = relPath.replace(/\\/g, "/").toLowerCase();
  if (
    norm.includes("/src/test/") ||
    norm.startsWith("src/test/") ||
    norm.includes("/src/androidtest/") ||
    norm.includes("/src/testfixtures/") ||
    norm.includes("/test/") ||
    norm.startsWith("test/") ||
    norm.includes("/tests/") ||
    norm.startsWith("tests/") ||
    norm.includes("/it/") ||
    norm.includes("/jmh/")
  ) {
    return true;
  }
  return /(?:Test|Tests|IT|Spec)\.(?:java|kt)$/i.test(fileName);
}

function stripJavaComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "");
}

export interface JavaReachabilityScan {
  sourceFilesParsed: number;
  dynamicImportExpressions: number;
  prodCoords: Set<string>;
  testCoords: Set<string>;
  /** Full imported Java/Kotlin class/package paths -> locations */
  runtimeImports: Map<string, string[]>;
  /** Imported simple class name / static symbol -> { fullImport, locs } */
  symbolCallsByImport: Map<string, string[]>;
}

export function isJavaRuntimeFrameworkArtifact(artifactName: string): boolean {
  const lower = artifactName.toLowerCase();
  if (lower.endsWith("-test") || lower.includes("-test-")) return false;
  return JAVA_RUNTIME_FRAMEWORKS.some((fw) => lower === fw || lower.startsWith(fw));
}

export function isJavaKnownTestArtifact(groupOrArtifact: string): boolean {
  const lower = groupOrArtifact.toLowerCase();
  return JAVA_KNOWN_TEST_ARTIFACTS.some((t) => lower.includes(t));
}

export function mapMavenToJavaPrefixes(group: string | undefined, artifact: string): string[] {
  const prefixes = new Set<string>();
  const artLower = artifact.toLowerCase();

  const alias = JAVA_PACKAGE_ALIASES[artLower];
  if (alias) {
    for (const p of alias) prefixes.add(p);
  }

  if (group) {
    const g = group.trim();
    if (g.includes(".")) {
      prefixes.add(g);
      // e.g. group "org.apache.commons", artifact "commons-io" -> "org.apache.commons.io"
      const artTail = artLower.replace(/^commons-/, "").replace(/-/g, ".");
      if (artTail && !g.endsWith(`.${artTail}`)) {
        prefixes.add(`${g}.${artTail}`);
      }
    }
  }

  return Array.from(prefixes);
}

export function scanJavaCodebase(repoDir: string): JavaReachabilityScan {
  const prodCoords = new Set<string>();
  const testCoords = new Set<string>();
  const runtimeImports = new Map<string, string[]>();
  const symbolCallsByImport = new Map<string, string[]>();
  let dynamicImportExpressions = 0;

  // 1. Parse pom.xml files (Maven)
  const pomFiles = walkJavaFiles(repoDir, (_f, n) => n === "pom.xml", [], 150);
  for (const fp of pomFiles) {
    let xml: string;
    try {
      xml = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const cleanXml = xml.replace(/<!--[\s\S]*?-->/g, "");
    const depBlocks = cleanXml.matchAll(/<dependency>([\s\S]*?)<\/dependency>/gi);
    for (const match of depBlocks) {
      const block = match[1];
      const g = block.match(/<groupId>\s*([^<\s]+)\s*<\/groupId>/i)?.[1];
      const a = block.match(/<artifactId>\s*([^<\s]+)\s*<\/artifactId>/i)?.[1];
      const scope = (block.match(/<scope>\s*([^<\s]+)\s*<\/scope>/i)?.[1] || "compile").toLowerCase();
      if (!a) continue;
      const coord = g ? `${g}/${a}` : a;
      if (scope === "test" || scope === "provided" || isJavaKnownTestArtifact(a)) {
        testCoords.add(coord);
        testCoords.add(a);
      } else {
        prodCoords.add(coord);
        prodCoords.add(a);
      }
    }
  }

  // 2. Parse Gradle build.gradle / build.gradle.kts files
  const gradleFiles = walkJavaFiles(
    repoDir,
    (_f, n) => n === "build.gradle" || n === "build.gradle.kts",
    [],
    150
  );
  for (const fp of gradleFiles) {
    let content: string;
    try {
      content = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("//")) continue;
      const m = line.match(
        /^(testImplementation|testRuntimeOnly|testCompileOnly|androidTestImplementation|implementation|api|runtimeOnly|compileOnly|annotationProcessor)\s*\(?\s*["']([^"':]+):([^"':]+)(?::[^"']*)?["']/
      );
      if (!m) continue;
      const cfg = m[1].toLowerCase();
      const g = m[2].trim();
      const a = m[3].trim();
      const coord = `${g}/${a}`;
      if (
        cfg.startsWith("test") ||
        cfg.startsWith("androidtest") ||
        cfg === "compileonly" ||
        cfg === "annotationprocessor" ||
        isJavaKnownTestArtifact(a)
      ) {
        testCoords.add(coord);
        testCoords.add(a);
      } else {
        prodCoords.add(coord);
        prodCoords.add(a);
      }
    }
  }

  for (const p of prodCoords) {
    testCoords.delete(p);
  }

  // 3. Scan non-test .java and .kt source files
  const sourceFiles = walkJavaFiles(repoDir, (full, name) => {
    if (!name.endsWith(".java") && !name.endsWith(".kt")) return false;
    const rel = path.relative(repoDir, full);
    return !isTestJavaPath(rel, name);
  });

  const pushUnique = (map: Map<string, string[]>, key: string, val: string, limit = 12) => {
    const arr = map.get(key) || [];
    if (arr.length < limit && !arr.includes(val)) {
      arr.push(val);
      map.set(key, arr);
    }
  };

  for (const fp of sourceFiles) {
    let raw: string;
    try {
      raw = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const rel = path.relative(repoDir, fp);
    const cleaned = stripJavaComments(raw);
    const lines = cleaned.split(/\r?\n/);

    // Map simple imported class name -> full import path (e.g. ObjectMapper -> com.fasterxml.jackson.databind.ObjectMapper)
    const importedClasses = new Map<string, string>();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (/\bClass\.forName\s*\(|\bURLClassLoader\b|\bServiceLoader\.load\s*\(/.test(line)) {
        dynamicImportExpressions++;
      }

      // Java/Kotlin import line
      const impMatch = line.match(/^import\s+(?:static\s+)?([A-Za-z0-9_.*]+)\s*;?/);
      if (impMatch) {
        const imp = impMatch[1];
        if (
          imp.startsWith("java.") ||
          imp.startsWith("javax.") ||
          imp.startsWith("kotlin.") ||
          imp.startsWith("kotlinx.coroutines.")
        ) {
          continue;
        }
        pushUnique(runtimeImports, imp, `${rel}:${i + 1}`);
        if (!imp.endsWith(".*")) {
          const parts = imp.split(".");
          const leaf = parts[parts.length - 1];
          if (leaf) {
            importedClasses.set(leaf, imp);
            pushUnique(symbolCallsByImport, imp, `${leaf} [import] @ ${rel}:${i + 1}`);
          }
        }
        continue;
      }

      // Capture static/method calls on imported Java classes (e.g. LogManager.getLogger(), ObjectMapper.readValue())
      if (importedClasses.size > 0) {
        for (const callMatch of line.matchAll(/\b([A-Z][A-Za-z0-9_]*)\.([a-zA-Z_][A-Za-z0-9_]*)\s*\(/g)) {
          const fullImp = importedClasses.get(callMatch[1]);
          if (fullImp) {
            pushUnique(
              symbolCallsByImport,
              fullImp,
              `${callMatch[1]}.${callMatch[2]}() @ ${rel}:${i + 1}`
            );
          }
        }
      }
    }
  }

  return {
    sourceFilesParsed: sourceFiles.length,
    dynamicImportExpressions,
    prodCoords,
    testCoords,
    runtimeImports,
    symbolCallsByImport,
  };
}

export function findJavaMavenImportMatch(
  group: string | undefined,
  artifact: string,
  scan: JavaReachabilityScan
): { loc: string; symbolCalls: string[] } | null {
  const prefixes = mapMavenToJavaPrefixes(group, artifact);
  if (prefixes.length === 0) return null;

  let firstLoc: string | null = null;
  const calls: string[] = [];

  for (const [impPath, locs] of scan.runtimeImports.entries()) {
    const matched = prefixes.some((p) => impPath === p || impPath.startsWith(`${p}.`));
    if (!matched) continue;
    if (!firstLoc && locs.length > 0) firstLoc = locs[0];
    const symCalls = scan.symbolCallsByImport.get(impPath) || [];
    for (const c of symCalls) {
      if (calls.length < 16 && !calls.includes(c)) calls.push(c);
    }
  }

  return firstLoc ? { loc: firstLoc, symbolCalls: calls } : null;
}
