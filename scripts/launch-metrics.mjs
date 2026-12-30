#!/usr/bin/env node
/**
 * Klarsift Launch-Day Traction & Health Metrics
 *
 * Usage:
 *   npm run metrics
 *   npm run metrics -- --since 2027-01-06
 *   npm run metrics -- --json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(ROOT, "apps/web/.env.local"));
loadEnvFile(path.join(ROOT, ".env"));

const args = process.argv.slice(2);
let sinceArg = null;
let jsonMode = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--since" && args[i + 1]) {
    sinceArg = args[++i];
  } else if (args[i] === "--json") {
    jsonMode = true;
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in apps/web/.env.local or environment.");
  process.exit(1);
}

// Parse benchmark seed repo keys so we can distinguish real community scans from our 100 pre-seeded repos
function loadBenchmarkSeedSet() {
  const catalogPath = path.join(ROOT, "apps/web/src/lib/benchmark-catalog.ts");
  const text = fs.readFileSync(catalogPath, "utf8");
  const owners = [...text.matchAll(/"owner":\s*"([^"]+)"/g)].map((m) => m[1]);
  const repos = [...text.matchAll(/"repo":\s*"([^"]+)"/g)].map((m) => m[1]);
  const set = new Set();
  for (let i = 0; i < Math.min(owners.length, repos.length); i++) {
    set.add(`${owners[i].toLowerCase()}/${repos[i].toLowerCase()}`);
  }
  return set;
}

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "seznam.cz",
  "email.cz",
  "gmx.com",
  "gmx.de",
  "web.de",
]);

async function fetchSupabase(table, params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${qs}`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Supabase ${table} returned HTTP ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

async function main() {
  const seedSet = loadBenchmarkSeedSet();
  const sinceIso = sinceArg ? new Date(sinceArg).toISOString() : null;

  const scanParams = {
    select: "id,owner,repo,status,created_at,summary_json",
    order: "created_at.desc",
    limit: "1000",
  };
  const waitlistParams = {
    select: "id,email,repo_url,source,created_at",
    order: "created_at.desc",
    limit: "1000",
  };

  if (sinceIso) {
    scanParams.created_at = `gte.${sinceIso}`;
    waitlistParams.created_at = `gte.${sinceIso}`;
  }

  const [scans, leads] = await Promise.all([
    fetchSupabase("vexline_scans", scanParams),
    fetchSupabase("vexline_waitlist_leads", waitlistParams),
  ]);

  const byStatus = { done: 0, running: 0, failed: 0, pending: 0 };
  const uniqueAll = new Set();
  const uniqueCommunity = new Map();
  const recentFailures = [];

  for (const row of scans) {
    const st = row.status || "pending";
    byStatus[st] = (byStatus[st] || 0) + 1;
    const slug = `${row.owner.toLowerCase()}/${row.repo.toLowerCase()}`;
    uniqueAll.add(slug);

    if (st === "failed" && recentFailures.length < 10) {
      recentFailures.push({
        repo: slug,
        at: row.created_at,
        error: row.summary_json?.error || "Unknown error",
      });
    }

    if (!seedSet.has(slug) && st === "done") {
      if (!uniqueCommunity.has(slug)) {
        uniqueCommunity.set(slug, {
          repo: slug,
          scannedAt: row.created_at,
          deps: row.summary_json?.metrics?.totalComponents ?? 0,
          raw: row.summary_json?.metrics?.rawVulnCount ?? 0,
          reachable: row.summary_json?.metrics?.reachableVulnCount ?? 0,
          cutPct: row.summary_json?.metrics?.noiseReductionPct ?? 0,
          kev: row.summary_json?.metrics?.reachableKevCount ?? 0,
        });
      }
    }
  }

  const uniqueEmails = new Set();
  const workEmails = [];
  const leadsBySource = {};

  for (const lead of leads) {
    const email = String(lead.email || "").trim().toLowerCase();
    if (!email || uniqueEmails.has(email)) continue;
    uniqueEmails.add(email);
    const domain = email.split("@")[1] || "";
    const src = lead.source || "unknown";
    leadsBySource[src] = (leadsBySource[src] || 0) + 1;
    if (domain && !FREE_EMAIL_DOMAINS.has(domain)) {
      workEmails.push({ email, domain, source: src, repoUrl: lead.repo_url, at: lead.created_at });
    }
  }

  const communityList = [...uniqueCommunity.values()];
  const communityCount = communityList.length;
  const workLeadCount = workEmails.length;

  let signal = "EARLY / PRE-LAUNCH";
  if (communityCount >= 50 && workLeadCount >= 10) {
    signal = "STRONG SIGNAL — Build Cloud Vault + Apply to YC!";
  } else if (communityCount >= 20 || workLeadCount >= 4) {
    signal = "PROMISING SIGNAL — Follow up with signups & double down";
  } else if (sinceIso) {
    signal = "LOW SIGNAL SO FAR — Review HN/Reddit feedback & iterate";
  }

  const summary = {
    window: sinceIso ? `Since ${sinceIso}` : "All-time",
    benchmarkSeedRepos: seedSet.size,
    totalScanRows: scans.length,
    statusBreakdown: byStatus,
    uniqueReposScanned: uniqueAll.size,
    communityReposScanned: communityCount,
    waitlistUniqueEmails: uniqueEmails.size,
    waitlistWorkEmails: workLeadCount,
    waitlistBySource: leadsBySource,
    validationSignal: signal,
    latestCommunityScans: communityList.slice(0, 12),
    latestWorkLeads: workEmails.slice(0, 10),
    recentFailures: recentFailures.slice(0, 5),
  };

  if (jsonMode) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  console.log("\n========================================================");
  console.log(`  KLARSIFT LAUNCH METRICS (${summary.window})`);
  console.log("========================================================");
  console.log(`  Validation Signal:       ${summary.validationSignal}`);
  console.log("--------------------------------------------------------");
  console.log(`  Total Scan Rows:         ${summary.totalScanRows} (done: ${byStatus.done}, running: ${byStatus.running}, failed: ${byStatus.failed})`);
  console.log(`  Unique Repos (Total):    ${summary.uniqueReposScanned} (${seedSet.size} benchmark seeds)`);
  console.log(`  Community Repos Scanned: ${summary.communityReposScanned}`);
  console.log("--------------------------------------------------------");
  console.log(`  Waitlist Signups:        ${summary.waitlistUniqueEmails} unique (${summary.waitlistWorkEmails} work domains)`);
  if (Object.keys(leadsBySource).length > 0) {
    console.log(`  Leads by Source:         ${Object.entries(leadsBySource).map(([k, v]) => `${k}=${v}`).join(", ")}`);
    const paidIntent =
      (leadsBySource.pricing_starter || 0) +
      (leadsBySource.pricing_growth || 0) +
      (leadsBySource.pricing_enterprise || 0);
    if (paidIntent > 0) {
      console.log(`  Paid-Tier Intent Clicks: ${paidIntent} (starter=${leadsBySource.pricing_starter || 0}, growth=${leadsBySource.pricing_growth || 0}, ent=${leadsBySource.pricing_enterprise || 0})`);
    }
  }

  if (summary.latestCommunityScans.length > 0) {
    console.log("\n  Latest Community Scans:");
    for (const c of summary.latestCommunityScans) {
      console.log(`    - ${c.repo} | deps=${c.deps} | ${c.raw}->${c.reachable} (${c.cutPct}% cut) | kev=${c.kev}`);
    }
  }

  if (summary.latestWorkLeads.length > 0) {
    console.log("\n  Latest Work-Domain Waitlist Leads:");
    for (const l of summary.latestWorkLeads) {
      console.log(`    - ${l.email} (${l.source})${l.repoUrl ? ` [${l.repoUrl}]` : ""}`);
    }
  }

  if (summary.recentFailures.length > 0) {
    console.log("\n  Recent Scan Failures:");
    for (const f of summary.recentFailures) {
      console.log(`    - ${f.repo}: ${String(f.error).slice(0, 90)}`);
    }
  }
  console.log("========================================================\n");
}

main().catch((err) => {
  console.error("Failed to fetch launch metrics:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
