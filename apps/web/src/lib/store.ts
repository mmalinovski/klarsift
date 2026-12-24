import fs from "node:fs";
import path from "node:path";
import type { OpenVexDocument, ScanPayload, ScanReport } from "@vexline/shared";

const DATA_ROOT = path.resolve(process.cwd(), "../../.vexline-data");
const SCANS_DIR = path.join(DATA_ROOT, "scans");
const WAITLIST_FILE = path.join(DATA_ROOT, "waitlist.json");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const TABLE_SCANS = "vexline_scans";
const TABLE_WAITLIST = "vexline_waitlist_leads";

export type LiveScanStatus = "done" | "running" | "pending" | "failed";

interface InFlightEntry {
  status: "running" | "failed";
  error?: string;
  updatedAt: number;
}

// Persist across Next.js route module reloads in the same Node process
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

export function markScanInFlight(owner: string, repo: string, status: "running" | "failed", error?: string): void {
  inFlightScans.set(slugKey(owner, repo), { status, error, updatedAt: Date.now() });
}

export function clearScanInFlight(owner: string, repo: string): void {
  inFlightScans.delete(slugKey(owner, repo));
}

export function getScanInFlight(owner: string, repo: string): InFlightEntry | null {
  const entry = inFlightScans.get(slugKey(owner, repo));
  if (!entry) return null;
  // Expire stale running/failed badges after 5 minutes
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
  { owner: "umami-software", repo: "umami", category: "Self-Hosted Analytics", hq: "US / Global", stack: "Next.js / TypeScript" },
  { owner: "directus", repo: "directus", category: "Headless CMS & Data", hq: "US / EU Enterprise", stack: "Node.js / TypeScript" },
  { owner: "langfuse", repo: "langfuse", category: "LLM Observability", hq: "Germany (EU)", stack: "Next.js / TypeScript" },
  { owner: "calcom", repo: "cal.com", category: "Scheduling Infrastructure", hq: "Global", stack: "Next.js / TypeScript" },
  { owner: "n8n-io", repo: "n8n", category: "Workflow Automation", hq: "Germany (EU)", stack: "Node.js / TypeScript" },
  { owner: "nocodb", repo: "nocodb", category: "No-Code Database", hq: "Global", stack: "Node.js / TypeScript" },
  { owner: "louislam", repo: "uptime-kuma", category: "Uptime Monitoring", hq: "Global", stack: "Node.js / Vue" },
  { owner: "formbricks", repo: "formbricks", category: "Experience Management", hq: "Germany (EU)", stack: "Next.js / TypeScript" },
  { owner: "twentyhq", repo: "twenty", category: "Open-Source CRM", hq: "France (EU)", stack: "NestJS / TypeScript" },
  { owner: "documenso", repo: "documenso", category: "Document Signing", hq: "Global", stack: "Next.js / TypeScript" },
];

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

  // 2. Persist to Supabase (prefixed vexline_scans table)
  const supa = getSupabaseConfig();
  if (supa) {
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
      vex_json: payload.vex,
    };

    const sbomSerialized = JSON.stringify(payload.sbom);
    const includeFullSbom = sbomSerialized.length <= 5 * 1024 * 1024;

    try {
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}`, {
        method: "POST",
        headers: supabaseHeaders(supa.key, { Prefer: "return=minimal" }),
        body: JSON.stringify({
          ...baseRow,
          sbom_json: includeFullSbom ? payload.sbom : null,
        }),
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
  // 1. Try Supabase first
  const supa = getSupabaseConfig();
  if (supa) {
    try {
      const params = new URLSearchParams({
        select: "report_json,created_at",
        owner: `eq.${owner.toLowerCase()}`,
        repo: `eq.${repo.toLowerCase()}`,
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

  // 2. Fallback to local disk cache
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
      // Fall through to local disk cache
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
        order: "created_at.desc",
        limit: "100",
      });
      const res = await fetch(`${supa.url}/rest/v1/${TABLE_SCANS}?${params.toString()}`, {
        headers: supabaseHeaders(supa.key),
        cache: "no-store",
        signal: AbortSignal.timeout(6_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{ report_json: ScanReport }>;
        for (const row of rows) {
          if (!row.report_json) continue;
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

export async function getLiveBenchmarkRows(): Promise<LiveBenchmarkRow[]> {
  const allCached = await listAllCachedReports();
  const reportMap = new Map(
    allCached.map((r) => [slugKey(r.owner, r.repo), r])
  );

  const seedKeys = new Set(BENCHMARK_REPOS.map((b) => slugKey(b.owner, b.repo)));

  const buildRow = (seed: BenchmarkSeed): LiveBenchmarkRow => {
    const report = reportMap.get(slugKey(seed.owner, seed.repo)) || null;
    const live = getScanInFlight(seed.owner, seed.repo);
    const status: LiveScanStatus = live
      ? live.status
      : report
        ? "done"
        : "pending";
    return {
      ...seed,
      status,
      error: live?.error,
      report,
    };
  };

  const rows: LiveBenchmarkRow[] = BENCHMARK_REPOS.map(buildRow);

  // Include any extra community-scanned repos (completed or currently running!)
  for (const rep of allCached) {
    const k = slugKey(rep.owner, rep.repo);
    if (seedKeys.has(k)) continue;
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
