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
const CONCURRENCY = 3;

const targetSlugs = JSON.parse(fs.readFileSync("/tmp/klarsift-new-72.json", "utf8"));

function slugKey(owner, repo) {
  return `${owner.toLowerCase()}__${repo.toLowerCase()}`;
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
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    // best-effort status
  }
}

async function uploadGzipSbom(owner, repo, sbomStr) {
  const gz = zlib.gzipSync(Buffer.from(sbomStr, "utf8"));
  const objectPath = `${slugKey(owner, repo)}/sbom.cdx.json.gz`;
  await fetch(`${SUPA_URL}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`, {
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
}

let completed = 0;
let succeeded = 0;
let failed = 0;

async function processSlug(slug) {
  const [owner, repo] = slug.split("/");
  const t0 = performance.now();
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
    if (!res.ok || !data.report) {
      failed++;
      completed++;
      await markStatus(owner, repo, "failed", data.error || `HTTP ${res.status}`);
      console.log(`[${completed}/${targetSlugs.length}] FAIL ${slug}: ${data.error || res.status}`);
      return;
    }

    const { report, sbom, vex } = data;
    const sbomStr = JSON.stringify(sbom);
    const storeInline = sbomStr.length <= 4 * 1024 * 1024;
    if (!storeInline) {
      await uploadGzipSbom(owner, repo, sbomStr).catch(() => {});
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

    succeeded++;
    completed++;
    const sec = ((performance.now() - t0) / 1000).toFixed(1);
    console.log(
      `[${completed}/${targetSlugs.length}] OK ${slug} (${sec}s, db=${supaRes.status}) | deps=${report.metrics.totalComponents} | vulns=${report.metrics.rawVulnCount}->${report.metrics.reachableVulnCount} (${report.metrics.noiseReductionPct}% cut)`
    );
  } catch (err) {
    failed++;
    completed++;
    const msg = err instanceof Error ? err.message : String(err);
    await markStatus(owner, repo, "failed", msg);
    console.log(`[${completed}/${targetSlugs.length}] ERR ${slug}: ${msg}`);
  }
}

let cursor = 0;
async function workerLoop() {
  while (cursor < targetSlugs.length) {
    const idx = cursor++;
    await processSlug(targetSlugs[idx]);
  }
}

console.log(`Starting 3-way concurrent scan of ${targetSlugs.length} repos...`);
await Promise.all(Array.from({ length: CONCURRENCY }, () => workerLoop()));
console.log(`\n100-repo expansion complete: ${succeeded} succeeded, ${failed} failed out of ${targetSlugs.length}.`);
