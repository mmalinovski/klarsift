import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { OpenVexDocument, ScanPayload, ScanReport } from "@klarsift/shared";
import { BENCHMARK_REPOS, type BenchmarkSeed } from "./benchmark-catalog";
import { emitKlarsiftEvent, stripReportForBroadcast } from "./events";

export { BENCHMARK_REPOS, type BenchmarkSeed };

const DATA_ROOT = path.resolve(process.cwd(), "../../.klarsift-data");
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
  __klarsiftInFlight?: Map<string, InFlightEntry>;
  __klarsiftBenchmarkCache?: { rows: LiveBenchmarkRow[]; expiresAt: number } | null;
  __klarsiftBenchmarkInFlight?: Promise<LiveBenchmarkRow[]> | null;
};
const inFlightScans = (globalStore.__klarsiftInFlight ??= new Map<string, InFlightEntry>());

const BENCHMARK_CACHE_TTL_MS = 10_000;

export function invalidateBenchmarkCache(): void {
  globalStore.__klarsiftBenchmarkCache = null;
}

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
  invalidateBenchmarkCache();

  // Push real-time event immediately to all connected SSE clients
  const nowIso = new Date().toISOString();
  if (status === "running") {
    emitKlarsiftEvent({
      type: "scan:started",
      owner: owner.toLowerCase(),
      repo: repo.toLowerCase(),
      timestamp: nowIso,
    });
  } else {
    emitKlarsiftEvent({
      type: "scan:failed",
      owner: owner.toLowerCase(),
      repo: repo.toLowerCase(),
      error: error || "Scan failed",
      timestamp: nowIso,
    });
  }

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

export interface LiveBenchmarkRow extends BenchmarkSeed {
  status: LiveScanStatus;
  error?: string;
  report: ScanReport | null;
}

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
  invalidateBenchmarkCache();

  // Notify all connected SSE clients immediately with lightweight summary report
  emitKlarsiftEvent({
    type: "scan:completed",
    owner: payload.report.owner.toLowerCase(),
    repo: payload.report.repo.toLowerCase(),
    report: stripReportForBroadcast(payload.report),
    timestamp: new Date().toISOString(),
  });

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

  // 2. Persist to Supabase (always gzip-offload SBOM to Storage to keep Postgres lean & free-tier friendly)
  const supa = getSupabaseConfig();
  if (supa) {
    const sbomSerialized = JSON.stringify(payload.sbom);
    const uploadedToStorage = await uploadGzippedSbomToStorage(
      supa,
      payload.report.owner,
      payload.report.repo,
      sbomSerialized
    );
    const storeInlineInDb = !uploadedToStorage && sbomSerialized.length <= 4 * 1024 * 1024;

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
        console.warn(`[klarsift/store] Supabase insert to ${TABLE_SCANS} returned HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn("[klarsift/store] Supabase write failed, kept local cache:", err);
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
      // Query inline summary_json (~400 bytes/row, zero Postgres TOAST detoasting!)
      const params = new URLSearchParams({
        select: "id,owner,repo,commit_sha,status,created_at,summary_json",
        status: "eq.done",
        order: "created_at.desc",
        limit: "500",
      });
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
        headers: supabaseHeaders(supa.key),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          id: string;
          owner: string;
          repo: string;
          commit_sha: string;
          created_at: string;
          summary_json?: {
            metrics?: ScanReport["metrics"];
            hygiene?: ScanReport["hygiene"];
            bsiCheck?: ScanReport["bsiCheck"];
            durationMs?: ScanReport["durationMs"];
            scannedAt?: string;
            repoUrl?: string;
          } | null;
        }>;
        for (const row of rows) {
          const sum = row.summary_json;
          if (!sum?.metrics || !sum?.hygiene || !sum?.bsiCheck) continue;
          const k = slugKey(row.owner, row.repo);
          const scannedAt = sum.scannedAt || row.created_at;
          const existing = byRepo.get(k);
          if (!existing || new Date(scannedAt).getTime() > new Date(existing.scannedAt).getTime()) {
            byRepo.set(k, {
              id: row.id,
              owner: row.owner,
              repo: row.repo,
              repoUrl: sum.repoUrl || `https://github.com/${row.owner}/${row.repo}`,
              commitSha: row.commit_sha,
              scannedAt,
              durationMs: sum.durationMs || { clone: 0, sbom: 0, ast: 0, osv: 0, total: 0 },
              metrics: sum.metrics,
              bsiCheck: sum.bsiCheck,
              hygiene: sum.hygiene,
              findings: [],
              components: [],
            });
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
      select: "owner,repo,status,summary_json,created_at",
      order: "created_at.desc",
      limit: "500",
    });
    const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
      headers: supabaseHeaders(supa.key),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return map;

    const rows = (await res.json()) as Array<{
      owner: string;
      repo: string;
      status: LiveScanStatus;
      summary_json?: { error?: string } | null;
      created_at: string;
    }>;

    for (const row of rows) {
      const k = slugKey(row.owner, row.repo);
      if (map.has(k)) continue;
      const ts = new Date(row.created_at).getTime();
      if (row.status === "running" && Date.now() - ts > 8 * 60 * 1000) continue;
      map.set(k, { status: row.status, error: row.summary_json?.error || undefined, createdAt: ts });
    }
  } catch {
    // ignore
  }
  return map;
}

export async function getLiveBenchmarkRows(): Promise<LiveBenchmarkRow[]> {
  const now = Date.now();
  if (globalStore.__klarsiftBenchmarkCache && now < globalStore.__klarsiftBenchmarkCache.expiresAt) {
    return globalStore.__klarsiftBenchmarkCache.rows;
  }
  if (globalStore.__klarsiftBenchmarkInFlight) {
    return globalStore.__klarsiftBenchmarkInFlight;
  }

  const loader = fetchLiveBenchmarkRowsUncached()
    .then((rows) => {
      globalStore.__klarsiftBenchmarkCache = {
        rows,
        expiresAt: Date.now() + BENCHMARK_CACHE_TTL_MS,
      };
      return rows;
    })
    .finally(() => {
      globalStore.__klarsiftBenchmarkInFlight = null;
    });

  globalStore.__klarsiftBenchmarkInFlight = loader;
  return loader;
}

async function fetchLiveBenchmarkRowsUncached(): Promise<LiveBenchmarkRow[]> {
  const reportMap = new Map<string, ScanReport>();
  const dbStatuses = new Map<string, { status: LiveScanStatus; error?: string; createdAt: number }>();

  // Local fallback reports
  if (fs.existsSync(SCANS_DIR)) {
    for (const dir of fs.readdirSync(SCANS_DIR)) {
      const p = path.join(SCANS_DIR, dir, "report.json");
      if (!fs.existsSync(p)) continue;
      try {
        const rep = JSON.parse(fs.readFileSync(p, "utf8")) as ScanReport;
        reportMap.set(slugKey(rep.owner, rep.repo), rep);
      } catch {
        // ignore
      }
    }
  }

  // Single lightweight Supabase query reading only inline summary_json (no TOASTed report_json/sbom_json!)
  const supa = getSupabaseConfig();
  if (supa) {
    try {
      const params = new URLSearchParams({
        select: "id,owner,repo,commit_sha,status,created_at,summary_json",
        order: "created_at.desc",
        limit: "500",
      });
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
        headers: supabaseHeaders(supa.key),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          id: string;
          owner: string;
          repo: string;
          commit_sha: string;
          status: LiveScanStatus;
          created_at: string;
          summary_json?: {
            metrics?: ScanReport["metrics"];
            hygiene?: ScanReport["hygiene"];
            bsiCheck?: ScanReport["bsiCheck"];
            durationMs?: ScanReport["durationMs"];
            scannedAt?: string;
            repoUrl?: string;
            error?: string;
          } | null;
        }>;

        for (const row of rows) {
          const k = slugKey(row.owner, row.repo);
          const ts = new Date(row.created_at).getTime();

          // Latest status per repo
          if (!dbStatuses.has(k)) {
            if (!(row.status === "running" && Date.now() - ts > 8 * 60 * 1000)) {
              dbStatuses.set(k, {
                status: row.status,
                error: row.summary_json?.error || undefined,
                createdAt: ts,
              });
            }
          }

          // Latest completed report summary per repo
          const sum = row.summary_json;
          if (row.status === "done" && sum?.metrics && sum?.hygiene && sum?.bsiCheck) {
            const scannedAt = sum.scannedAt || row.created_at;
            const existing = reportMap.get(k);
            if (!existing || new Date(scannedAt).getTime() > new Date(existing.scannedAt).getTime()) {
              reportMap.set(k, {
                id: row.id,
                owner: row.owner,
                repo: row.repo,
                repoUrl: sum.repoUrl || `https://github.com/${row.owner}/${row.repo}`,
                commitSha: row.commit_sha,
                scannedAt,
                durationMs: sum.durationMs || { clone: 0, sbom: 0, ast: 0, osv: 0, total: 0 },
                metrics: sum.metrics,
                bsiCheck: sum.bsiCheck,
                hygiene: sum.hygiene,
                findings: [],
                components: [],
              });
            }
          }
        }
      }
    } catch {
      // Keep local fallback
    }
  }

  const allCached = [...reportMap.values()];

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

  const inferStack = (lockfile?: string | null): string => {
    if (!lockfile) return "Multi-Language";
    const lf = lockfile.toLowerCase();
    if (lf === "go.sum") return "Go";
    if (lf === "cargo.lock") return "Rust";
    if (lf === "pom.xml" || lf.includes("gradle")) return "Java";
    if (lf === "uv.lock" || lf === "poetry.lock" || lf === "pipfile.lock" || lf === "requirements.txt") {
      return "Python";
    }
    return "JS / TS";
  };

  const rows: LiveBenchmarkRow[] = [];
  const emittedKeys = new Set<string>();
  for (const seed of BENCHMARK_REPOS) {
    const k = slugKey(seed.owner, seed.repo);
    if (emittedKeys.has(k)) continue;
    emittedKeys.add(k);
    rows.push(buildRow(seed));
  }

  // Include meaningful community-scanned repos (hide 0-dep empty test repos from leaderboard)
  for (const rep of allCached) {
    const k = slugKey(rep.owner, rep.repo);
    if (emittedKeys.has(k)) continue;
    if (rep.metrics.totalComponents === 0) continue;
    emittedKeys.add(k);
    rows.push(
      buildRow({
        owner: rep.owner,
        repo: rep.repo,
        category: "Community Scanned",
        hq: "Public GitHub",
        stack: inferStack(rep.hygiene?.lockfileType),
      })
    );
  }

  for (const [k, entry] of inFlightScans.entries()) {
    if (emittedKeys.has(k)) continue;
    emittedKeys.add(k);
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
