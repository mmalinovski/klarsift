import { CURATED_CVE_SYMBOLS, type VulnerabilityEntry } from "@klarsift/shared";
import type { RawCdxComponent } from "./sbom.js";

let cachedKevSet: Set<string> | null = null;
let cachedKevFetchedAt = 0;
const KEV_TTL_MS = 6 * 60 * 60 * 1000;

interface OsvDetail {
  id: string;
  aliases?: string[];
  summary?: string;
  database_specific?: { severity?: string };
  affected?: Array<{
    ranges?: Array<{ events?: Array<{ fixed?: string }> }>;
    ecosystem_specific?: {
      imports?: Array<{ path?: string; symbols?: string[] }>;
      functions?: string[];
      symbols?: string[];
    };
  }>;
}

function extractVulnerableSymbols(detail: OsvDetail | undefined, cveId: string | null, id: string): string[] {
  const syms = new Set<string>();
  for (const aff of detail?.affected || []) {
    for (const imp of aff.ecosystem_specific?.imports || []) {
      for (const s of imp.symbols || []) {
        if (s && s.trim()) syms.add(s.trim());
      }
    }
    for (const fn of aff.ecosystem_specific?.functions || []) {
      if (fn && fn.trim()) syms.add(fn.trim());
    }
    for (const s of aff.ecosystem_specific?.symbols || []) {
      if (s && s.trim()) syms.add(s.trim());
    }
  }
  const curated = (cveId && CURATED_CVE_SYMBOLS[cveId]) || CURATED_CVE_SYMBOLS[id];
  if (curated) {
    for (const s of curated) syms.add(s);
  }
  return Array.from(syms).slice(0, 20);
}

// 6-hour in-memory cache of OSV vulnerability details (dramatically speeds up scans & avoids caps)
const OSV_DETAIL_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_OSV_CACHE_ENTRIES = 5_000;
const osvDetailCache = new Map<string, { detail: OsvDetail; expiresAt: number }>();

async function getCisaKevSet(): Promise<Set<string>> {
  const now = Date.now();
  if (cachedKevSet && now - cachedKevFetchedAt < KEV_TTL_MS) {
    return cachedKevSet;
  }
  try {
    const res = await fetch(
      "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { vulnerabilities?: Array<{ cveID?: string }> };
    cachedKevSet = new Set(
      (data.vulnerabilities || []).map((v) => v.cveID).filter((id): id is string => Boolean(id))
    );
    cachedKevFetchedAt = now;
    return cachedKevSet;
  } catch {
    return cachedKevSet || new Set();
  }
}

function normalizeSeverity(raw?: string): VulnerabilityEntry["severity"] {
  const upper = (raw || "").toUpperCase();
  if (upper === "CRITICAL") return "CRITICAL";
  if (upper === "HIGH") return "HIGH";
  if (upper === "MODERATE" || upper === "MEDIUM") return "MODERATE";
  if (upper === "LOW") return "LOW";
  return "UNKNOWN";
}

async function fetchOsvDetail(id: string): Promise<OsvDetail | null> {
  const now = Date.now();
  const cached = osvDetailCache.get(id);
  if (cached && now < cached.expiresAt) {
    return cached.detail;
  }

  try {
    const res = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const detail = (await res.json()) as OsvDetail;
    if (osvDetailCache.size >= MAX_OSV_CACHE_ENTRIES) {
      const oldestKey = osvDetailCache.keys().next().value;
      if (oldestKey) osvDetailCache.delete(oldestKey);
    }
    osvDetailCache.set(id, { detail, expiresAt: now + OSV_DETAIL_TTL_MS });
    return detail;
  } catch {
    return null;
  }
}

export interface OsvQueryResult {
  vulnsByPurl: Map<string, VulnerabilityEntry[]>;
  durationMs: number;
}

export async function queryOsvAndKev(
  components: RawCdxComponent[],
  reachablePurls?: Set<string>
): Promise<OsvQueryResult> {
  const t0 = performance.now();
  const purlComps = components.filter((c): c is RawCdxComponent & { purl: string } => Boolean(c.purl));
  const rawMatches = new Map<string, string[]>();
  const reachableIds = new Set<string>();
  const otherIds = new Set<string>();

  const kevPromise = getCisaKevSet();

  // Chunked OSV.dev batch queries (500 per request)
  for (let i = 0; i < purlComps.length; i += 500) {
    const chunk = purlComps.slice(i, i + 500);
    const res = await fetch("https://api.osv.dev/v1/querybatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries: chunk.map((c) => ({ package: { purl: c.purl } })) }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      throw new Error(`OSV.dev querybatch returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as { results?: Array<{ vulns?: Array<{ id: string }> }> };
    const results = data.results || [];

    chunk.forEach((comp, idx) => {
      const ids = (results[idx]?.vulns || []).map((v) => v.id);
      if (ids.length > 0) {
        rawMatches.set(comp.purl, ids);
        const isReach = Boolean(reachablePurls && reachablePurls.has(comp.purl));
        ids.forEach((id) => {
          if (isReach) reachableIds.add(id);
          else otherIds.add(id);
        });
      }
    });
  }

  // Always resolve ALL reachable vulnerability details first (never miss a reachable 24h ENISA KEV),
  // then fill remaining budget up to 250 with non-reachable details.
  const kevSet = await kevPromise;
  const detailMap = new Map<string, OsvDetail>();
  const nonReachableOnly = [...otherIds].filter((id) => !reachableIds.has(id));
  const remainingBudget = Math.max(0, 250 - reachableIds.size);
  const idsToFetch = [...reachableIds, ...nonReachableOnly.slice(0, remainingBudget)];

  for (let i = 0; i < idsToFetch.length; i += 16) {
    const batch = idsToFetch.slice(i, i + 16);
    const details = await Promise.all(batch.map((id) => fetchOsvDetail(id)));
    details.forEach((d) => {
      if (d) detailMap.set(d.id, d);
    });
  }

  const vulnsByPurl = new Map<string, VulnerabilityEntry[]>();

  for (const [purl, ids] of rawMatches.entries()) {
    const entries: VulnerabilityEntry[] = ids.map((id) => {
      const detail = detailMap.get(id);
      const aliases = detail?.aliases || [];
      const cveId = id.startsWith("CVE-")
        ? id
        : aliases.find((a) => a.startsWith("CVE-")) || null;
      const isKev = Boolean((cveId && kevSet.has(cveId)) || kevSet.has(id));

      let fixedVersion: string | null = null;
      for (const aff of detail?.affected || []) {
        for (const r of aff.ranges || []) {
          for (const ev of r.events || []) {
            if (ev.fixed) {
              fixedVersion = ev.fixed;
              break;
            }
          }
          if (fixedVersion) break;
        }
        if (fixedVersion) break;
      }

      const vulnerableSymbols = extractVulnerableSymbols(detail, cveId, id);

      return {
        id,
        aliases,
        cveId,
        summary: detail?.summary || null,
        severity: normalizeSeverity(detail?.database_specific?.severity),
        isKev,
        fixedVersion,
        ...(vulnerableSymbols.length > 0 ? { vulnerableSymbols } : {}),
      };
    });

    vulnsByPurl.set(purl, entries);
  }

  return {
    vulnsByPurl,
    durationMs: Math.round(performance.now() - t0),
  };
}
