import type { VulnerabilityEntry } from "@vexline/shared";
import type { RawCdxComponent } from "./sbom.js";

let cachedKevSet: Set<string> | null = null;
let cachedKevFetchedAt = 0;
const KEV_TTL_MS = 6 * 60 * 60 * 1000;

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

interface OsvDetail {
  id: string;
  aliases?: string[];
  summary?: string;
  database_specific?: { severity?: string };
  affected?: Array<{
    ranges?: Array<{ events?: Array<{ fixed?: string }> }>;
  }>;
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
  try {
    const res = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as OsvDetail;
  } catch {
    return null;
  }
}

export interface OsvQueryResult {
  vulnsByPurl: Map<string, VulnerabilityEntry[]>;
  durationMs: number;
}

export async function queryOsvAndKev(components: RawCdxComponent[]): Promise<OsvQueryResult> {
  const t0 = performance.now();
  const purlComps = components.filter((c): c is RawCdxComponent & { purl: string } => Boolean(c.purl));
  const rawMatches = new Map<string, string[]>();
  const uniqueIds = new Set<string>();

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
        ids.forEach((id) => uniqueIds.add(id));
      }
    });
  }

  // Resolve full OSV metadata & CVE aliases (cap concurrent fetches at 12, max 80 unique vulns for speed)
  const kevSet = await kevPromise;
  const detailMap = new Map<string, OsvDetail>();
  const idsToFetch = [...uniqueIds].slice(0, 80);

  for (let i = 0; i < idsToFetch.length; i += 12) {
    const batch = idsToFetch.slice(i, i + 12);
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

      return {
        id,
        aliases,
        cveId,
        summary: detail?.summary || null,
        severity: normalizeSeverity(detail?.database_specific?.severity),
        isKev,
        fixedVersion,
      };
    });

    vulnsByPurl.set(purl, entries);
  }

  return {
    vulnsByPurl,
    durationMs: Math.round(performance.now() - t0),
  };
}
