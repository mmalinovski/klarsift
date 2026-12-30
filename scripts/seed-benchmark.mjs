import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = "/Users/martinmalinovski/Projects/klarsift";
const envText = fs.readFileSync(path.join(ROOT, ".env"), "utf8");
const getVal = (k) => (envText.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim() || "";

const WORKER_URL = getVal("KLARSIFT_WORKER_URL") || "http://localhost:4001";
const WORKER_KEY = getVal("KLARSIFT_WORKER_API_KEY") || "dev-klarsift-local-key";
const SUPA_URL = getVal("SUPABASE_URL").replace(/\/+$/, "");
const SUPA_KEY = getVal("SUPABASE_SERVICE_ROLE_KEY");
const STORAGE_BUCKET = "vexline-artifacts";

const NEW_REPOS = [
  "strapi/strapi",
  "TryGhost/Ghost",
  "medusajs/medusa",
  "payloadcms/payload",
  "activepieces/activepieces",
  "Infisical/infisical",
  "hoppscotch/hoppscotch",
  "logto-io/logto",
  "excalidraw/excalidraw",
  "triggerdotdev/trigger.dev",
  "dubinc/dub",
  "openstatusHQ/openstatus",
  "outline/outline",
  "novuhq/novu",
  "unkeyed/unkey",
  "actualbudget/actual",
  "baptisteArno/typebot.io",
  "immich-app/immich",
  "hey-api/openapi-ts",
  "apitable/apitable",
];

function slugKey(owner, repo) {
  return `${owner.toLowerCase()}__${repo.toLowerCase()}`;
}

async function uploadGzipSbom(owner, repo, sbomStr) {
  const gz = zlib.gzipSync(Buffer.from(sbomStr, "utf8"));
  const objectPath = `${slugKey(owner, repo)}/sbom.cdx.json.gz`;
  const res = await fetch(`${SUPA_URL}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`, {
    method: "POST",
    headers: {
      apikey: SUPA_KEY,
      Authorization: `Bearer ${SUPA_KEY}`,
      "Content-Type": "application/gzip",
      "x-upsert": "true",
    },
    body: gz,
    signal: AbortSignal.timeout(30_000),
  });
  return { ok: res.ok, status: res.status, gzKb: Math.round(gz.length / 1024) };
}

// First upload gzipped SBOMs for already-scanned mega-repos (twentyhq/twenty & n8n-io/n8n)
for (const [owner, repo] of [["twentyhq", "twenty"], ["n8n-io", "n8n"]]) {
  const p = path.join(ROOT, ".klarsift-data/scans", slugKey(owner, repo), "sbom.cdx.json");
  if (fs.existsSync(p)) {
    const sbomStr = fs.readFileSync(p, "utf8");
    const up = await uploadGzipSbom(owner, repo, sbomStr);
    console.log(`Uploaded gzip SBOM for ${owner}/${repo}: HTTP ${up.status} (${up.gzKb} KB gz)`);
  }
}

async function markStatus(owner, repo, status, error) {
  try {
    await fetch(`${SUPA_URL}/rest/v1/vexline_scans`, {
      method: "POST",
      headers: {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${SUPA_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        owner: owner.toLowerCase(),
        repo: repo.toLowerCase(),
        commit_sha: status,
        status,
        report_json: error ? { error } : {},
      }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // best-effort status marker
  }
}

async function scanAndPersist(slug) {
  const [owner, repo] = slug.split("/");
  const t0 = performance.now();
  process.stdout.write(`Scanning ${slug}... `);
  await markStatus(owner, repo, "running");

  try {
    const res = await fetch(`${WORKER_URL}/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-klarsift-key": WORKER_KEY,
      },
      body: JSON.stringify({ repoUrl: `https://github.com/${owner}/${repo}` }),
      signal: AbortSignal.timeout(210_000),
    });

    const data = await res.json();
    if (!res.ok) {
      await markStatus(owner, repo, "failed", data.error);
      console.log(`FAILED (${res.status}): ${data.error}`);
      return { slug, ok: false };
    }

    const { report, sbom, vex } = data;
    const localDir = path.join(ROOT, ".klarsift-data/scans", slugKey(owner, repo));
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(path.join(localDir, "report.json"), JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(localDir, "sbom.cdx.json"), JSON.stringify(sbom, null, 2));
    fs.writeFileSync(path.join(localDir, "vex.openvex.json"), JSON.stringify(vex, null, 2));

    const sbomStr = JSON.stringify(sbom);
    const storeInline = sbomStr.length <= 4 * 1024 * 1024;
    if (!storeInline) {
      await uploadGzipSbom(owner, repo, sbomStr);
    }

    const supaRes = await fetch(`${SUPA_URL}/rest/v1/vexline_scans`, {
      method: "POST",
      headers: {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${SUPA_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        id: report.id,
        owner: report.owner.toLowerCase(),
        repo: report.repo.toLowerCase(),
        commit_sha: report.commitSha,
        status: "done",
        raw_vuln_count: report.metrics.rawVulnCount,
        reachable_vuln_count: report.metrics.reachableVulnCount,
        pruned_vuln_count: report.metrics.prunedVulnCount,
        kev_count: report.metrics.kevCount,
        bsi_score: report.bsiCheck.score,
        report_json: report,
        sbom_json: storeInline ? sbom : null,
        vex_json: vex,
      }),
      signal: AbortSignal.timeout(25_000),
    });

    const sec = ((performance.now() - t0) / 1000).toFixed(1);
    console.log(
      `OK (${sec}s, db=${supaRes.status}) | deps=${report.metrics.totalComponents} | vulns=${report.metrics.rawVulnCount}->${report.metrics.reachableVulnCount} (${report.metrics.noiseReductionPct}% cut) | hygiene=${report.hygiene.score}%`
    );
    return { slug, ok: true };
  } catch (err) {
    console.log(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    return { slug, ok: false };
  }
}

let ok = 0;
for (const slug of NEW_REPOS) {
  const res = await scanAndPersist(slug);
  if (res.ok) ok++;
}
console.log(`\nDone: ${ok}/${NEW_REPOS.length} new repos scanned and saved to Supabase.`);
