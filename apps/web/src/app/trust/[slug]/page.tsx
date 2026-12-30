import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Download, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { InfoTip } from "@/components/InfoTip";
import { VerifyShaButton } from "@/components/VerifyShaButton";
import { supaJson } from "@/lib/cloud-auth";

export const dynamic = "force-dynamic";

const SLUG_RE = /^[a-z0-9-]{2,64}$/;

interface TrustOrg {
  id: string;
  name: string;
  slug: string;
  trust_portal_enabled: boolean;
  trust_portal_headline: string | null;
}

interface TrustProject {
  id: string;
  slug: string;
  display_name: string;
}

interface TrustRelease {
  id: string;
  project_id: string;
  tag_name: string;
  commit_sha: string;
  ecosystems: string[];
  paths_redacted: boolean;
  total_deps: number;
  reachable_deps: number;
  raw_vuln_count: number;
  reachable_vuln_count: number;
  kev_count: number;
  bsi_score: number;
  sbom_sha256: string;
  vex_sha256: string;
  locked_at: string;
  retain_until: string;
}

async function loadTrustPortal(slug: string) {
  if (!SLUG_RE.test(slug)) return null;
  const orgs = await supaJson<TrustOrg[]>(
    `vexline_orgs?slug=eq.${encodeURIComponent(slug)}&select=id,name,slug,trust_portal_enabled,trust_portal_headline&limit=1`
  ).catch(() => []);
  const org = orgs[0];
  if (!org || !org.trust_portal_enabled) return null;

  const orgId = encodeURIComponent(org.id);
  const [projects, releases] = await Promise.all([
    supaJson<TrustProject[]>(
      `vexline_projects?org_id=eq.${orgId}&select=id,slug,display_name&order=created_at.asc`
    ),
    supaJson<TrustRelease[]>(
      `vexline_releases?org_id=eq.${orgId}&select=id,project_id,tag_name,commit_sha,ecosystems,paths_redacted,total_deps,reachable_deps,raw_vuln_count,reachable_vuln_count,kev_count,bsi_score,sbom_sha256,vex_sha256,locked_at,retain_until&order=locked_at.desc&limit=100`
    ),
  ]);

  return { org, projects, releases };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadTrustPortal(slug);
  if (!data) {
    return { title: "Trust Portal Not Found — Klarsift" };
  }
  return {
    title: `${data.org.name} — EU CRA Trust Portal · Klarsift`,
    description:
      data.org.trust_portal_headline ||
      `Verified CycloneDX 1.7 SBOMs, OpenVEX v0.2.0 disclosures, and 10-year EU Cyber Resilience Act (Regulation 2024/2847) release proofs for ${data.org.name}.`,
  };
}

export default async function TrustPortalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await loadTrustPortal(slug);
  if (!data) notFound();

  const { org, projects, releases } = data;
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const totalKevs = releases.reduce((acc, r) => acc + r.kev_count, 0);
  const avgBsi =
    releases.length > 0
      ? Math.round(releases.reduce((acc, r) => acc + r.bsi_score, 0) / releases.length)
      : 0;

  return (
    <div className="space-y-8">
      <header className="rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/20 via-[#10131b] to-[#10131b] p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            EU CRA Compliance Trust Portal
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300">
            <Lock className="h-3 w-3 text-sky-400" aria-hidden="true" />
            10-Year Immutable Vault (Art. 13.13)
          </span>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-100">{org.name}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
          {org.trust_portal_headline ||
            `Public EU Cyber Resilience Act (Regulation 2024/2847) compliance center for ${org.name}. Enterprise customers and auditors can inspect cryptographically hashed CycloneDX 1.7 SBOMs and separated OpenVEX v0.2.0 reachability disclosures for every shipped release.`}
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-[#090b10]/80 p-4">
            <p className="text-xs text-slate-400">Archived Releases</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-100">{releases.length}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Across {projects.length} software product{projects.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#090b10]/80 p-4">
            <p className="text-xs text-slate-400">
              Avg BSI TR-03183-2 SBOM Score
              <InfoTip
                label="What is BSI TR-03183-2 SBOM Score?"
                title="EU-Ready Software Inventory Score"
                text="Measures how complete each release's Software Bill of Materials is against Germany's BSI EU CRA guideline (CycloneDX 1.6+, package URLs, SHA-512 fingerprints, and licenses)."
              />
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-sky-400">{avgBsi}%</p>
            <p className="mt-0.5 text-[11px] text-slate-500">CycloneDX 1.7 + SHA-512 hashes</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#090b10]/80 p-4">
            <p className="text-xs text-slate-400">
              Active 24h ENISA KEVs
              <InfoTip
                label="What are Active 24h ENISA KEVs?"
                title="Actively Exploited Bugs (EU 24-Hour Rule)"
                text="Shows whether any archived release contains a reachable bug from CISA's Known Exploited list — which legally triggers a 24-hour EU CRA Article 14 notice to ENISA."
              />
            </p>
            <p
              className={`mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold ${
                totalKevs === 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {totalKevs === 0 ? (
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              )}
              <span>{totalKevs}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Actively exploited CISA KEV triggers (checked every 6h)
            </p>
          </div>
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-100">
            Verified Software Releases &amp; Artifact Checksums
          </h2>
          <span className="font-mono text-xs text-slate-500">
            SHA-256 verified · Read-only customer access
          </span>
        </div>

        {releases.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#10131b] p-8 text-center text-sm text-slate-400">
            No archived releases published yet.
          </div>
        ) : (
          <div className="space-y-3">
            {releases.map((rel) => {
              const proj = projectMap.get(rel.project_id);
              const noiseCut =
                rel.raw_vuln_count > 0
                  ? Math.round(
                      ((rel.raw_vuln_count - rel.reachable_vuln_count) / rel.raw_vuln_count) * 100
                    )
                  : 0;
              return (
                <div
                  key={rel.id}
                  className="rounded-2xl border border-slate-800 bg-[#10131b] p-5"
                >
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-100">
                          {proj?.display_name || proj?.slug || "Product"}
                        </span>
                        <span className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-sky-300">
                          {rel.tag_name}
                        </span>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
                          Locked until {rel.retain_until.slice(0, 10)}
                        </span>
                        {rel.kev_count === 0 ? (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                            0 Reachable KEVs
                          </span>
                        ) : (
                          <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                            {rel.kev_count} Active KEV(s)
                          </span>
                        )}
                      </div>

                      <p className="font-mono text-xs text-slate-400">
                        Published {rel.locked_at.slice(0, 10)} · Commit {rel.commit_sha.slice(0, 10)}{" "}
                        · {rel.total_deps} SBOM components ({rel.reachable_deps} reachable) ·{" "}
                        {rel.raw_vuln_count} raw →{" "}
                        <strong className="text-slate-200">{rel.reachable_vuln_count}</strong>{" "}
                        reachable CVEs ({noiseCut}% pruned via OpenVEX) · BSI {rel.bsi_score}%
                      </p>

                      <div className="space-y-0.5 pt-1 font-mono text-[11px] text-slate-500">
                        <p className="break-all">
                          <span className="text-slate-400">SBOM SHA-256:</span> {rel.sbom_sha256}
                        </p>
                        <p className="break-all">
                          <span className="text-slate-400">OpenVEX SHA-256:</span> {rel.vex_sha256}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <VerifyShaButton
                        url={`/api/trust/${encodeURIComponent(org.slug)}/releases/${rel.id}/download?format=sbom`}
                        expectedSha256={rel.sbom_sha256}
                      />
                      <a
                        href={`/api/trust/${encodeURIComponent(org.slug)}/releases/${rel.id}/download?format=sbom`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-sky-500/50 hover:text-sky-300"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>CycloneDX 1.7 SBOM</span>
                      </a>
                      <a
                        href={`/api/trust/${encodeURIComponent(org.slug)}/releases/${rel.id}/download?format=vex`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>OpenVEX v0.2.0</span>
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#10131b] px-5 py-4 text-xs text-slate-400">
        <span>
          Verified by <strong className="text-slate-200">Klarsift</strong> Zero-Source-Code EU CRA
          Release Vault.
        </span>
        <Link href="/pricing" className="text-sky-400 hover:underline">
          Publish your own CRA Trust Portal →
        </Link>
      </footer>
    </div>
  );
}
