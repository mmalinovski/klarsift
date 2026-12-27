import zlib from "node:zlib";
import { getCloudSupabase, isValidSlackWebhookUrl, supaJson, type CloudOrg } from "./cloud-auth";

const STORAGE_BUCKET = "vexline-artifacts";
const CISA_KEV_URL =
  "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

export interface ReachablePurlEntry {
  purl: string;
  name: string;
  version: string;
  callSites: string[];
}

interface CisaKevCatalog {
  vulnerabilities?: Array<{
    cveID: string;
    shortDescription?: string;
    dateAdded?: string;
  }>;
}

let cachedKevSet: { set: Set<string>; expiresAt: number } | null = null;

export async function fetchLiveCisaKevSet(): Promise<Set<string>> {
  if (cachedKevSet && cachedKevSet.expiresAt > Date.now()) {
    return cachedKevSet.set;
  }
  try {
    const res = await fetch(CISA_KEV_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return cachedKevSet?.set || new Set();
    const json = (await res.json()) as CisaKevCatalog;
    const set = new Set<string>();
    for (const v of json.vulnerabilities || []) {
      if (v.cveID) set.add(v.cveID.toUpperCase());
    }
    cachedKevSet = { set, expiresAt: Date.now() + 15 * 60 * 1000 };
    return set;
  } catch {
    return cachedKevSet?.set || new Set();
  }
}

export async function uploadVaultArtifactGzip(
  objectPath: string,
  content: string | Buffer
): Promise<void> {
  const supa = getCloudSupabase();
  const gz = zlib.gzipSync(typeof content === "string" ? Buffer.from(content, "utf8") : content);
  const res = await fetch(`${supa.url}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`, {
    method: "POST",
    headers: {
      apikey: supa.key,
      Authorization: `Bearer ${supa.key}`,
      "Content-Type": "application/gzip",
      "x-upsert": "false",
    },
    body: gz,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok && res.status !== 409) {
    const text = await res.text().catch(() => "");
    throw new Error(`Vault storage upload failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function downloadVaultArtifactGzip(objectPath: string): Promise<string | null> {
  const supa = getCloudSupabase();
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
  return zlib.gunzipSync(buf).toString("utf8");
}

export interface AlertDispatchPayload {
  org: CloudOrg;
  projectSlug: string;
  tagName: string;
  vulnId: string;
  packageName: string;
  packageVersion: string;
  isKev: boolean;
  summary: string;
  callSites: string[];
  enisaDeadlineAt: string | null;
  dashboardUrl: string;
}

export async function dispatchAlertNotifications(
  payload: AlertDispatchPayload
): Promise<{ slackSent: boolean; emailSent: boolean }> {
  let slackSent = false;
  let emailSent = false;

  const badge = payload.isKev
    ? "🚨 24h ENISA Article 14 KEV Trigger"
    : "⚠️ New Reachable Vulnerability on Shipped Release";
  const deadlineText = payload.enisaDeadlineAt
    ? `\n• *24h ENISA Early Warning Deadline:* \`${payload.enisaDeadlineAt}\``
    : "";
  const sites =
    payload.callSites.length > 0
      ? payload.callSites.slice(0, 3).map((s) => `\`${s}\``).join(", ")
      : "Transitive runtime dependency";

  if (payload.org.slack_webhook_url && isValidSlackWebhookUrl(payload.org.slack_webhook_url)) {
    try {
      const slackRes = await fetch(payload.org.slack_webhook_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `${badge}: ${payload.vulnId} on ${payload.projectSlug}@${payload.tagName}`,
          blocks: [
            {
              type: "header",
              text: { type: "plain_text", text: badge, emoji: true },
            },
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text:
                  `*Project:* \`${payload.projectSlug}\` · *Shipped Tag:* \`${payload.tagName}\`\n` +
                  `*Vulnerability:* \`${payload.vulnId}\` in \`${payload.packageName}@${payload.packageVersion}\`\n` +
                  `*Reachability Proof:* ${sites}${deadlineText}\n` +
                  `*Summary:* ${payload.summary.slice(0, 260)}`,
              },
            },
            {
              type: "actions",
              elements: [
                {
                  type: "button",
                  text: { type: "plain_text", text: "Open 24h ENISA Filing Pack →" },
                  url: payload.dashboardUrl,
                  style: payload.isKev ? "danger" : "primary",
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(8_000),
      });
      slackSent = slackRes.ok;
    } catch {
      slackSent = false;
    }
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromAddr = process.env.VEXLINE_ALERT_FROM?.trim() || "Vexline KEV Watch <alerts@vexline.dev>";
  if (resendKey && payload.org.alert_emails.length > 0) {
    try {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddr,
          to: payload.org.alert_emails.slice(0, 10),
          subject: `[Vexline] ${payload.isKev ? "24h ENISA KEV" : "Reachable CVE"}: ${payload.vulnId} on ${payload.projectSlug}@${payload.tagName}`,
          html: `
            <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#0b0e14;color:#e2e8f0;border-radius:12px;">
              <h2 style="color:${payload.isKev ? "#fb7185" : "#38bdf8"};margin-top:0;">${badge}</h2>
              <p><strong>Project:</strong> <code>${payload.projectSlug}</code> &middot; <strong>Shipped Release:</strong> <code>${payload.tagName}</code></p>
              <p><strong>Vulnerability:</strong> <code>${payload.vulnId}</code> in <code>${payload.packageName}@${payload.packageVersion}</code></p>
              <p><strong>Runtime Proof:</strong> ${sites}</p>
              ${payload.enisaDeadlineAt ? `<p style="color:#fb7185;"><strong>24h ENISA Deadline:</strong> ${payload.enisaDeadlineAt}</p>` : ""}
              <p style="color:#94a3b8;">${payload.summary.slice(0, 320)}</p>
              <p style="margin-top:20px;"><a href="${payload.dashboardUrl}" style="background:#38bdf8;color:#020617;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;">Open 24h ENISA Filing Pack &rarr;</a></p>
            </div>
          `,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      emailSent = emailRes.ok;
    } catch {
      emailSent = false;
    }
  }

  return { slackSent, emailSent };
}

interface OsvBatchResponse {
  results?: Array<{
    vulns?: Array<{ id: string }>;
  }>;
}

interface OsvDetailResponse {
  id: string;
  aliases?: string[];
  summary?: string;
  database_specific?: { severity?: string };
}

/**
 * Zero-clone KEV Watch: checks saved reachable PURLs across ALL archived releases
 * against live OSV.dev + CISA KEV without ever touching customer source code.
 */
export async function runKevWatchSweep(options?: {
  orgId?: string;
  appOrigin?: string;
}): Promise<{
  releasesChecked: number;
  purlsChecked: number;
  newAlertsCreated: number;
  newKevsDetected: number;
  slackSent: number;
  emailSent: number;
}> {
  const origin =
    options?.appOrigin?.replace(/\/+$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "https://vexline-production.up.railway.app";

  const orgFilter = options?.orgId
    ? `&org_id=eq.${encodeURIComponent(options.orgId)}`
    : "";

  const releases = await supaJson<
    Array<{
      id: string;
      org_id: string;
      project_id: string;
      tag_name: string;
      reachable_purls: ReachablePurlEntry[];
    }>
  >(
    `vexline_releases?select=id,org_id,project_id,tag_name,reachable_purls${orgFilter}&order=locked_at.desc&limit=500`
  );

  if (releases.length === 0) {
    return {
      releasesChecked: 0,
      purlsChecked: 0,
      newAlertsCreated: 0,
      newKevsDetected: 0,
      slackSent: 0,
      emailSent: 0,
    };
  }

  // Gather unique PURLs across all archived releases
  const uniquePurls = new Set<string>();
  for (const rel of releases) {
    for (const item of rel.reachable_purls || []) {
      if (item?.purl) uniquePurls.add(item.purl);
    }
  }
  const purlList = Array.from(uniquePurls);
  if (purlList.length === 0) {
    return {
      releasesChecked: releases.length,
      purlsChecked: 0,
      newAlertsCreated: 0,
      newKevsDetected: 0,
      slackSent: 0,
      emailSent: 0,
    };
  }

  const [kevSet] = await Promise.all([fetchLiveCisaKevSet()]);

  // Query OSV.dev batch endpoint (1000 PURLs per batch)
  const purlToVulnIds = new Map<string, string[]>();
  const allVulnIds = new Set<string>();

  for (let i = 0; i < purlList.length; i += 500) {
    const chunk = purlList.slice(i, i + 500);
    try {
      const res = await fetch("https://api.osv.dev/v1/querybatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queries: chunk.map((purl) => ({ package: { purl } })),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as OsvBatchResponse;
      (data.results || []).forEach((r, idx) => {
        const ids = (r.vulns || []).map((v) => v.id).filter(Boolean);
        if (ids.length > 0) {
          purlToVulnIds.set(chunk[idx], ids);
          for (const id of ids) allVulnIds.add(id);
        }
      });
    } catch {
      // Continue best-effort
    }
  }

  // Resolve OSV details (aliases → CVE ID + severity) for up to 150 unique IDs
  const detailMap = new Map<
    string,
    { cveId: string; isKev: boolean; severity: string; summary: string }
  >();
  const idsToFetch = Array.from(allVulnIds).slice(0, 150);
  const CONCURRENCY = 10;
  for (let i = 0; i < idsToFetch.length; i += CONCURRENCY) {
    const slice = idsToFetch.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map(async (id) => {
        try {
          const res = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`, {
            signal: AbortSignal.timeout(8_000),
          });
          if (!res.ok) return;
          const d = (await res.json()) as OsvDetailResponse;
          const aliases = [d.id, ...(d.aliases || [])].map((x) => x.toUpperCase());
          const cve = aliases.find((a) => a.startsWith("CVE-")) || d.id;
          const isKev = aliases.some((a) => kevSet.has(a));
          const sev = (d.database_specific?.severity || (isKev ? "CRITICAL" : "HIGH")).toUpperCase();
          detailMap.set(id, {
            cveId: cve,
            isKev,
            severity: sev,
            summary: d.summary || `Reachable vulnerability ${cve} detected in archived release`,
          });
        } catch {
          // Ignore single OSV lookup failure
        }
      })
    );
  }

  // Load orgs & projects involved
  const orgIds = Array.from(new Set(releases.map((r) => r.org_id)));
  const projectIds = Array.from(new Set(releases.map((r) => r.project_id)));
  const [orgs, projects, existingAlerts] = await Promise.all([
    supaJson<CloudOrg[]>(
      `vexline_orgs?id=in.(${orgIds.map(encodeURIComponent).join(",")})&select=*`
    ),
    supaJson<Array<{ id: string; slug: string }>>(
      `vexline_projects?id=in.(${projectIds.map(encodeURIComponent).join(",")})&select=id,slug`
    ),
    supaJson<Array<{ release_id: string; vuln_id: string }>>(
      `vexline_kev_alerts?org_id=in.(${orgIds.map(encodeURIComponent).join(",")})&select=release_id,vuln_id`
    ),
  ]);

  const orgMap = new Map(orgs.map((o) => [o.id, o]));
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const existingKeys = new Set(existingAlerts.map((a) => `${a.release_id}::${a.vuln_id}`));

  let newAlertsCreated = 0;
  let newKevsDetected = 0;
  let slackSentCount = 0;
  let emailSentCount = 0;

  for (const rel of releases) {
    const org = orgMap.get(rel.org_id);
    const project = projectMap.get(rel.project_id);
    if (!org || !project) continue;

    for (const item of rel.reachable_purls || []) {
      const osvIds = purlToVulnIds.get(item.purl) || [];
      for (const osvId of osvIds) {
        const info = detailMap.get(osvId);
        if (!info) continue;
        // Record all KEVs + CRITICAL/HIGH reachable vulns on archived releases
        if (!info.isKev && info.severity !== "CRITICAL" && info.severity !== "HIGH") continue;

        const dedupKey = `${rel.id}::${info.cveId}`;
        if (existingKeys.has(dedupKey)) continue;
        existingKeys.add(dedupKey);

        const now = Date.now();
        const enisaDeadlineAt = info.isKev
          ? new Date(now + 24 * 60 * 60 * 1000).toISOString()
          : null;

        const inserted = await supaJson<Array<{ id: string }>>("vexline_kev_alerts", {
          method: "POST",
          extraHeaders: { Prefer: "return=representation,resolution=ignore-duplicates" },
          body: JSON.stringify({
            org_id: rel.org_id,
            project_id: rel.project_id,
            release_id: rel.id,
            vuln_id: info.cveId,
            package_name: item.name,
            package_version: item.version,
            purl: item.purl,
            severity: info.severity,
            is_kev: info.isKev,
            summary: info.summary,
            call_sites: (item.callSites || []).slice(0, 6),
            enisa_deadline_at: enisaDeadlineAt,
            status: "open",
          }),
        }).catch(() => []);

        if (inserted.length > 0) {
          newAlertsCreated += 1;
          if (info.isKev) newKevsDetected += 1;

          // Dispatch Slack + email immediately for KEVs and CRITICALs
          if (info.isKev || info.severity === "CRITICAL") {
            const dispatched = await dispatchAlertNotifications({
              org,
              projectSlug: project.slug,
              tagName: rel.tag_name,
              vulnId: info.cveId,
              packageName: item.name,
              packageVersion: item.version,
              isKev: info.isKev,
              summary: info.summary,
              callSites: item.callSites || [],
              enisaDeadlineAt,
              dashboardUrl: `${origin}/cloud?tab=alerts`,
            });
            const stamp: Record<string, string> = {};
            if (dispatched.slackSent) {
              slackSentCount += 1;
              stamp.slack_notified_at = new Date().toISOString();
            }
            if (dispatched.emailSent) {
              emailSentCount += 1;
              stamp.email_notified_at = new Date().toISOString();
            }
            if (Object.keys(stamp).length > 0) {
              void supaJson(
                `vexline_kev_alerts?id=eq.${encodeURIComponent(inserted[0].id)}`,
                {
                  method: "PATCH",
                  extraHeaders: { Prefer: "return=minimal" },
                  body: JSON.stringify(stamp),
                }
              ).catch(() => {});
            }
          }
        }
      }
    }
  }

  return {
    releasesChecked: releases.length,
    purlsChecked: purlList.length,
    newAlertsCreated,
    newKevsDetected,
    slackSent: slackSentCount,
    emailSent: emailSentCount,
  };
}
