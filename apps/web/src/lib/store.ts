import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { OpenVexDocument, ScanPayload, ScanReport } from "@vexline/shared";

const DATA_ROOT = path.resolve(process.cwd(), "../../.vexline-data");
const SCANS_DIR = path.join(DATA_ROOT, "scans");
const WAITLIST_FILE = path.join(DATA_ROOT, "waitlist.json");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const TABLE_SCANS = "vexline_scans";
const TABLE_WAITLIST = "vexline_waitlist_leads";
const STORAGE_BUCKET = "vexline-artifacts";

export type LiveScanStatus = "done" | "running" | "pending" | "failed";

interface InFlightEntry {
  status: "running" | "failed";
  error?: string;
  updatedAt: number;
}

const globalStore = globalThis as unknown as {
  __vexlineInFlight?: Map<string, InFlightEntry>;
};
const inFlightScans = (globalStore.__vexlineInFlight ??= new Map<string, InFlightEntry>());

function ensureDirs() {
  try {
    fs.mkdirSync(SCANS_DIR, { recursive: true });
  } catch {
    // Serverless read-only filesystems fall back to Supabase only
  }
}

function slugKey(owner: string, repo: string): string {
  return `${owner.toLowerCase()}__${repo.toLowerCase()}`;
}

export function markScanInFlight(
  owner: string,
  repo: string,
  status: "running" | "failed",
  error?: string
): void {
  inFlightScans.set(slugKey(owner, repo), { status, error, updatedAt: Date.now() });

  // Also persist running/failed status into Supabase vexline_scans so all tabs & instances see it live
  const supa = getSupabaseConfig();
  if (supa) {
    void fetch(`${supa.url}/rest/v1/${TABLE_SCANS}`, {
      method: "POST",
      headers: supabaseHeaders(supa.key, { Prefer: "return=minimal" }),
      body: JSON.stringify({
        owner: owner.toLowerCase(),
        repo: repo.toLowerCase(),
        commit_sha: status,
        status,
        report_json: error ? { error } : {},
      }),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => {
      // Best-effort status sync
    });
  }
}

export function clearScanInFlight(owner: string, repo: string): void {
  inFlightScans.delete(slugKey(owner, repo));
}

export function getScanInFlight(owner: string, repo: string): InFlightEntry | null {
  const entry = inFlightScans.get(slugKey(owner, repo));
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > 5 * 60 * 1000) {
    inFlightScans.delete(slugKey(owner, repo));
    return null;
  }
  return entry;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

function supabaseHeaders(key: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

export interface BenchmarkSeed {
  owner: string;
  repo: string;
  category: string;
  hq: string;
  stack: string;
}

export interface LiveBenchmarkRow extends BenchmarkSeed {
  status: LiveScanStatus;
  error?: string;
  report: ScanReport | null;
}

export const BENCHMARK_REPOS: BenchmarkSeed[] = [
  { owner: "umami-software", repo: "umami", category: "Analytics", hq: "US / Global", stack: "Next.js / TS" },
  { owner: "directus", repo: "directus", category: "Headless CMS", hq: "US / EU", stack: "Node.js / TS" },
  { owner: "langfuse", repo: "langfuse", category: "LLM Observability", hq: "Germany (EU)", stack: "Next.js / TS" },
  { owner: "calcom", repo: "cal.com", category: "Scheduling", hq: "Global", stack: "Next.js / TS" },
  { owner: "n8n-io", repo: "n8n", category: "Workflow Automation", hq: "Germany (EU)", stack: "Node.js / TS" },
  { owner: "nocodb", repo: "nocodb", category: "No-Code Database", hq: "Global", stack: "Node.js / TS" },
  { owner: "louislam", repo: "uptime-kuma", category: "Monitoring", hq: "Global", stack: "Node.js / Vue" },
  { owner: "formbricks", repo: "formbricks", category: "Surveys & Forms", hq: "Germany (EU)", stack: "Next.js / TS" },
  { owner: "twentyhq", repo: "twenty", category: "Open-Source CRM", hq: "France (EU)", stack: "NestJS / TS" },
  { owner: "documenso", repo: "documenso", category: "Document Signing", hq: "Global", stack: "Next.js / TS" },
  { owner: "strapi", repo: "strapi", category: "Headless CMS", hq: "France (EU)", stack: "Node.js / TS" },
  { owner: "TryGhost", repo: "Ghost", category: "Publishing", hq: "Singapore / EU", stack: "Node.js / JS" },
  { owner: "medusajs", repo: "medusa", category: "Commerce Engine", hq: "Denmark (EU)", stack: "Node.js / TS" },
  { owner: "payloadcms", repo: "payload", category: "Headless CMS", hq: "US / Global", stack: "Next.js / TS" },
  { owner: "activepieces", repo: "activepieces", category: "Workflow Automation", hq: "Global", stack: "Node.js / TS" },
  { owner: "Infisical", repo: "infisical", category: "Secrets Management", hq: "US / Global", stack: "Node.js / TS" },
  { owner: "hoppscotch", repo: "hoppscotch", category: "API Platform", hq: "Global", stack: "NestJS / Vue" },
  { owner: "logto-io", repo: "logto", category: "Auth & IAM", hq: "Global", stack: "Node.js / TS" },
  { owner: "excalidraw", repo: "excalidraw", category: "Whiteboard App", hq: "Global", stack: "React / TS" },
  { owner: "triggerdotdev", repo: "trigger.dev", category: "Background Jobs", hq: "UK / Europe", stack: "Remix / TS" },
  { owner: "dubinc", repo: "dub", category: "Link Attribution", hq: "US / Global", stack: "Next.js / TS" },
  { owner: "openstatusHQ", repo: "openstatus", category: "Monitoring", hq: "Europe", stack: "Next.js / TS" },
  { owner: "outline", repo: "outline", category: "Knowledge Base", hq: "Global", stack: "Node.js / TS" },
  { owner: "novuhq", repo: "novu", category: "Notifications", hq: "Global", stack: "NestJS / TS" },
  { owner: "unkeyed", repo: "unkey", category: "API Auth", hq: "Global", stack: "Next.js / TS" },
  { owner: "actualbudget", repo: "actual", category: "Local-First Finance", hq: "Global", stack: "Node / Electron" },
  { owner: "baptisteArno", repo: "typebot.io", category: "Chatbot Builder", hq: "France (EU)", stack: "Next.js / TS" },
  { owner: "immich-app", repo: "immich", category: "Self-Hosted Media", hq: "Global", stack: "NestJS / Svelte" },
  { owner: "hey-api", repo: "openapi-ts", category: "API Tooling", hq: "Europe", stack: "TypeScript" },
  { owner: "apitable", repo: "apitable", category: "Spreadsheet DB", hq: "Global", stack: "Node.js / TS" },
];

async function uploadGzippedSbomToStorage(
  supa: { url: string; key: string },
  owner: string,
  repo: string,
  sbomJson: string
): Promise<boolean> {
  try {
    const gz = zlib.gzipSync(Buffer.from(sbomJson, "utf8"));
    const objectPath = `${slugKey(owner, repo)}/sbom.cdx.json.gz`;
    const res = await fetch(`${supa.url}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`, {
      method: "POST",
      headers: {
        apikey: supa.key,
        Authorization: `Bearer ${supa.key}`,
        "Content-Type": "application/gzip",
        "x-upsert": "true",
      },
      body: gz,
      signal: AbortSignal.timeout(25_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function downloadGzippedSbomFromStorage(
  supa: { url: string; key: string },
  owner: string,
  repo: string
): Promise<Record<string, unknown> | null> {
  try {
    const objectPath = `${slugKey(owner, repo)}/sbom.cdx.json.gz`;
    const res = await fetch(`${supa.url}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`, {
      headers: {
        apikey: supa.key,
        Authorization: `Bearer ${supa.key}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const inflated = zlib.gunzipSync(buf).toString("utf8");
    return JSON.parse(inflated) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function saveScanPayload(payload: ScanPayload): Promise<void> {
  clearScanInFlight(payload.report.owner, payload.report.repo);

  // 1. Write to local disk cache when writable (fast local dev)
  try {
    ensureDirs();
    const key = slugKey(payload.report.owner, payload.report.repo);
    const base = path.join(SCANS_DIR, key);
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, "report.json"), JSON.stringify(payload.report, null, 2));
    fs.writeFileSync(path.join(base, "sbom.cdx.json"), JSON.stringify(payload.sbom, null, 2));
    fs.writeFileSync(path.join(base, "vex.openvex.json"), JSON.stringify(payload.vex, null, 2));
  } catch {
    // Ignore on read-only serverless filesystems
  }

  // 2. Persist to Supabase (prefixed vexline_scans table + Storage bucket for large SBOMs)
  const supa = getSupabaseConfig();
  if (supa) {
    const sbomSerialized = JSON.stringify(payload.sbom);
    const storeInlineInDb = sbomSerialized.length <= 4 * 1024 * 1024;

    if (!storeInlineInDb) {
      await uploadGzippedSbomToStorage(supa, payload.report.owner, payload.report.repo, sbomSerialized);
    }

    const baseRow = {
      id: payload.report.id,
      owner: payload.report.owner.toLowerCase(),
      repo: payload.report.repo.toLowerCase(),
      commit_sha: payload.report.commitSha,
      status: "done",
      raw_vuln_count: payload.report.metrics.rawVulnCount,
      reachable_vuln_count: payload.report.metrics.reachableVulnCount,
      pruned_vuln_count: payload.report.metrics.prunedVulnCount,
      kev_count: payload.report.metrics.kevCount,
      bsi_score: payload.report.bsiCheck.score,
      report_json: payload.report,
      sbom_json: storeInlineInDb ? payload.sbom : null,
      vex_json: payload.vex,
    };

    try {
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}`, {
        method: "POST",
        headers: supabaseHeaders(supa.key, { Prefer: "return=minimal" }),
        body: JSON.stringify(baseRow),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        console.warn(`[vexline/store] Supabase insert to ${TABLE_SCANS} returned HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn("[vexline/store] Supabase write failed, kept local cache:", err);
    }
  }
}

export async function getCachedReport(
  owner: string,
  repo: string,
  ignoreTtl = false
): Promise<ScanReport | null> {
  const supa = getSupabaseConfig();
  if (supa) {
    try {
      const params = new URLSearchParams({
        select: "report_json,created_at",
        owner: `eq.${owner.toLowerCase()}`,
        repo: `eq.${repo.toLowerCase()}`,
        status: "eq.done",
        order: "created_at.desc",
        limit: "1",
      });
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
        headers: supabaseHeaders(supa.key),
        cache: "no-store",
        signal: AbortSignal.timeout(6_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{ report_json: ScanReport; created_at: string }>;
        if (rows[0]?.report_json) {
          const report = rows[0].report_json;
          if (ignoreTtl || Date.now() - new Date(report.scannedAt).getTime() <= CACHE_TTL_MS) {
            return report;
          }
        }
      }
    } catch {
      // Fall through to local disk cache
    }
  }

  const reportPath = path.join(SCANS_DIR, slugKey(owner, repo), "report.json");
  if (!fs.existsSync(reportPath)) return null;
  try {
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8")) as ScanReport;
    if (!ignoreTtl) {
      const age = Date.now() - new Date(report.scannedAt).getTime();
      if (age > CACHE_TTL_MS) return null;
    }
    return report;
  } catch {
    return null;
  }
}

export async function getCachedArtifact(
  owner: string,
  repo: string,
  kind: "sbom" | "vex"
): Promise<Record<string, unknown> | OpenVexDocument | null> {
  const supa = getSupabaseConfig();
  if (supa) {
    const col = kind === "sbom" ? "sbom_json" : "vex_json";
    try {
      const params = new URLSearchParams({
        select: col,
        owner: `eq.${owner.toLowerCase()}`,
        repo: `eq.${repo.toLowerCase()}`,
        status: "eq.done",
        order: "created_at.desc",
        limit: "1",
      });
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
        headers: supabaseHeaders(supa.key),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, Record<string, unknown> | null>>;
        if (rows[0]?.[col]) {
          return rows[0][col];
        }
      }
    } catch {
      // Fall through to storage / local cache
    }

    // Large SBOM fallback: check gzipped Supabase Storage object
    if (kind === "sbom") {
      const fromStorage = await downloadGzippedSbomFromStorage(supa, owner, repo);
      if (fromStorage) return fromStorage;
    }
  }

  const filename = kind === "sbom" ? "sbom.cdx.json" : "vex.openvex.json";
  const filePath = path.join(SCANS_DIR, slugKey(owner, repo), filename);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function listAllCachedReports(): Promise<ScanReport[]> {
  const byRepo = new Map<string, ScanReport>();

  if (fs.existsSync(SCANS_DIR)) {
    for (const dir of fs.readdirSync(SCANS_DIR)) {
      const p = path.join(SCANS_DIR, dir, "report.json");
      if (!fs.existsSync(p)) continue;
      try {
        const rep = JSON.parse(fs.readFileSync(p, "utf8")) as ScanReport;
        byRepo.set(slugKey(rep.owner, rep.repo), rep);
      } catch {
        // ignore corrupted file
      }
    }
  }

  const supa = getSupabaseConfig();
  if (supa) {
    try {
      const params = new URLSearchParams({
        select: "owner,repo,report_json,created_at",
        status: "eq.done",
        order: "created_at.desc",
        limit: "200",
      });
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
        headers: supabaseHeaders(supa.key),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{ report_json: ScanReport }>;
        for (const row of rows) {
          if (!row.report_json?.metrics) continue;
          const k = slugKey(row.report_json.owner, row.report_json.repo);
          const existing = byRepo.get(k);
          if (
            !existing ||
            new Date(row.report_json.scannedAt).getTime() > new Date(existing.scannedAt).getTime()
          ) {
            byRepo.set(k, row.report_json);
          }
        }
      }
    } catch {
      // Keep local results
    }
  }

  return [...byRepo.values()].sort(
    (a, b) => new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime()
  );
}

async function fetchRecentDbStatuses(): Promise<
  Map<string, { status: LiveScanStatus; error?: string; createdAt: number }>
> {
  const map = new Map<string, { status: LiveScanStatus; error?: string; createdAt: number }>();
  const supa = getSupabaseConfig();
  if (!supa) return map;

  try {
    const params = new URLSearchParams({
      select: "owner,repo,status,report_json,created_at",
      order: "created_at.desc",
      limit: "200",
    });
    const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
      headers: supabaseHeaders(supa.key),
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return map;

    const rows = (await res.json()) as Array<{
      owner: string;
      repo: string;
      status: LiveScanStatus;
      report_json?: { error?: string };
      created_at: string;
    }>;

    for (const row of rows) {
      const k = slugKey(row.owner, row.repo);
      if (map.has(k)) continue; // keep latest row only
      const ts = new Date(row.created_at).getTime();
      // Auto-expire stuck running rows older than 8 minutes
      if (row.status === "running" && Date.now() - ts > 8 * 60 * 1000) continue;
      map.set(k, { status: row.status, error: row.report_json?.error, createdAt: ts });
    }
  } catch {
    // ignore
  }
  return map;
}

export async function getLiveBenchmarkRows(): Promise<LiveBenchmarkRow[]> {
  const [allCached, dbStatuses] = await Promise.all([
    listAllCachedReports(),
    fetchRecentDbStatuses(),
  ]);
  const reportMap = new Map(allCached.map((r) => [slugKey(r.owner, r.repo), r]));
  const seedKeys = new Set(BENCHMARK_REPOS.map((b) => slugKey(b.owner, b.repo)));

  const buildRow = (seed: BenchmarkSeed): LiveBenchmarkRow => {
    const k = slugKey(seed.owner, seed.repo);
    const report = reportMap.get(k) || null;
    const localLive = getScanInFlight(seed.owner, seed.repo);
    const dbLive = dbStatuses.get(k);

    let status: LiveScanStatus = report ? "done" : "pending";
    let error: string | undefined;

    if (localLive) {
      status = localLive.status;
      error = localLive.error;
    } else if (dbLive && (dbLive.status === "running" || (dbLive.status === "failed" && !report))) {
      status = dbLive.status;
      error = dbLive.error;
    }

    return { ...seed, status, error, report };
  };

  const rows: LiveBenchmarkRow[] = BENCHMARK_REPOS.map(buildRow);

  // Include meaningful community-scanned JS/TS repos (hide 0-dep empty test repos from leaderboard)
  for (const rep of allCached) {
    const k = slugKey(rep.owner, rep.repo);
    if (seedKeys.has(k)) continue;
    if (rep.metrics.totalComponents === 0) continue;
    seedKeys.add(k);
    rows.push(
      buildRow({
        owner: rep.owner,
        repo: rep.repo,
        category: "Community Scanned",
        hq: "Public GitHub",
        stack: "JS / TypeScript",
      })
    );
  }

  for (const [k, entry] of inFlightScans.entries()) {
    if (seedKeys.has(k)) continue;
    const [owner, repo] = k.split("__");
    if (!owner || !repo) continue;
    rows.push({
      owner,
      repo,
      category: "Community Scanned",
      hq: "Public GitHub",
      stack: "JS / TypeScript",
      status: entry.status,
      error: entry.error,
      report: null,
    });
  }

  return rows;
}

export async function saveWaitlistLead(entry: {
  email: string;
  repoUrl?: string;
  source: string;
}): Promise<void> {
  try {
    ensureDirs();
    const existing = fs.existsSync(WAITLIST_FILE)
      ? (JSON.parse(fs.readFileSync(WAITLIST_FILE, "utf8")) as Array<Record<string, unknown>>)
      : [];
    existing.push({ ...entry, createdAt: new Date().toISOString() });
    fs.writeFileSync(WAITLIST_FILE, JSON.stringify(existing, null, 2));
  } catch {
    // Ignore on read-only serverless filesystems
  }

  const supa = getSupabaseConfig();
  if (supa) {
    try {
      await fetch(`${supa.url}/rest/v1/${TABLE_WAITLIST}`, {
        method: "POST",
        headers: supabaseHeaders(supa.key, { Prefer: "return=minimal" }),
        body: JSON.stringify({
          email: entry.email,
          repo_url: entry.repoUrl || null,
          source: entry.source,
        }),
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      // Local write succeeded
    }
  }
}
