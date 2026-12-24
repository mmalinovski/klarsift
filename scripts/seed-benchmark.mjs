import fs from "node:fs";
import path from "node:path";

const ROOT = "/Users/martinmalinovski/Projects/vexline";
const envText = fs.readFileSync(path.join(ROOT, ".env"), "utf8");
const getVal = (k) => (envText.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim() || "";

const WORKER_URL = getVal("VEXLINE_WORKER_URL") || "http://localhost:4001";
const WORKER_KEY = getVal("VEXLINE_WORKER_API_KEY") || "dev-vexline-local-key";
const SUPA_URL = getVal("SUPABASE_URL").replace(/\/+$/, "");
const SUPA_KEY = getVal("SUPABASE_SERVICE_ROLE_KEY");

const REPOS = [
  "umami-software/umami",
  "directus/directus",
  "langfuse/langfuse",
  "calcom/cal.com",
  "n8n-io/n8n",
  "nocodb/nocodb",
  "louislam/uptime-kuma",
  "formbricks/formbricks",
  "twentyhq/twenty",
  "documenso/documenso",
];

async function scanAndPersist(slug) {
  const [owner, repo] = slug.split("/");
  const t0 = performance.now();
  process.stdout.write(`Scanning ${slug}... `);

  try {
    const res = await fetch(`${WORKER_URL}/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-vexline-key": WORKER_KEY,
      },
      body: JSON.stringify({ repoUrl: `https://github.com/${owner}/${repo}` }),
      signal: AbortSignal.timeout(120_000),
    });

    const data = await res.json();
    if (!res.ok) {
      console.log(`FAILED (${res.status}): ${data.error}`);
      return { slug, ok: false, error: data.error };
    }

    const { report, sbom, vex } = data;

    // Write local cache
    const localDir = path.join(ROOT, ".vexline-data/scans", `${owner.toLowerCase()}__${repo.toLowerCase()}`);
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(path.join(localDir, "report.json"), JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(localDir, "sbom.cdx.json"), JSON.stringify(sbom, null, 2));
    fs.writeFileSync(path.join(localDir, "vex.openvex.json"), JSON.stringify(vex, null, 2));

    // Write to Supabase public.vexline_scans
    if (SUPA_URL && SUPA_KEY) {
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
          sbom_json: sbom,
          vex_json: vex,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!supaRes.ok) {
        console.log(`WARN Supabase HTTP ${supaRes.status}`);
      }
    }

    const sec = ((performance.now() - t0) / 1000).toFixed(1);
    console.log(
      `OK (${sec}s) | deps=${report.metrics.totalComponents} | vulns=${report.metrics.rawVulnCount}->${report.metrics.reachableVulnCount} (${report.metrics.noiseReductionPct}% cut) | KEV=${report.metrics.reachableKevCount} | hygiene=${report.hygiene.score}%`
    );
    return { slug, ok: true, report };
  } catch (err) {
    console.log(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    return { slug, ok: false, error: String(err) };
  }
}

const results = [];
for (const slug of REPOS) {
  results.push(await scanAndPersist(slug));
}
const okCount = results.filter((r) => r.ok).length;
console.log(`\nBatch complete: ${okCount}/${REPOS.length} repos scanned and saved to Supabase.`);
