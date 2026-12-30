import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateApiKey,
  getSessionContext,
  sha256Hex,
  supaJson,
  type CloudOrg,
} from "@/lib/cloud-auth";
import {
  dispatchAlertNotifications,
  uploadVaultArtifactGzip,
  type ReachablePurlEntry,
} from "@/lib/kev-watch";

const IngestReleaseSchema = z.object({
  projectSlug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-zA-Z0-9._/-]+$/, "Project slug may only contain letters, numbers, /, ., _, and -"),
  displayName: z.string().trim().min(1).max(120).optional(),
  repoProvider: z.enum(["github", "gitlab", "bitbucket", "on-prem", "ci-sync"]).default("ci-sync"),
  tagName: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9._/@+-]+$/, "Invalid release tag format"),
  commitSha: z.string().trim().min(4).max(64).default("unknown"),
  ecosystems: z.array(z.string().trim().max(32)).max(8).default([]),
  pathsRedacted: z.boolean().default(false),
  report: z
    .object({
      owner: z.string(),
      repo: z.string(),
      commitSha: z.string(),
      scannedAt: z.string(),
      metrics: z.object({
        totalComponents: z.number(),
        reachableComponents: z.number(),
        rawVulnCount: z.number(),
        reachableVulnCount: z.number(),
        prunedVulnCount: z.number(),
        reachableKevCount: z.number(),
      }),
      bsiCheck: z.object({
        score: z.number(),
      }),
      components: z
        .array(
          z.object({
            name: z.string(),
            version: z.string(),
            purl: z.string(),
            scope: z.string(),
            reason: z.string().optional(),
          })
        )
        .default([]),
      findings: z
        .array(
          z.object({
            packageName: z.string(),
            version: z.string(),
            purl: z.string(),
            tier: z.string(),
            evidenceLocations: z.array(z.string()).default([]),
            vulnerabilities: z
              .array(
                z.object({
                  id: z.string(),
                  cveId: z.string().nullable().optional(),
                  severity: z.string(),
                  summary: z.string(),
                  isKev: z.boolean(),
                })
              )
              .default([]),
          })
        )
        .default([]),
    })
    .passthrough(),
  sbom: z.record(z.unknown()),
  vex: z.record(z.unknown()),
  annexViiMarkdown: z.string().min(10).max(500_000),
});

export async function POST(request: Request) {
  try {
    let org: CloudOrg | null = null;
    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      const apiAuth = await authenticateApiKey(authHeader);
      if (!apiAuth) {
        return NextResponse.json(
          { error: "Invalid or revoked Klarsift API key." },
          { status: 401 }
        );
      }
      org = apiAuth.org;
    } else {
      const ctx = await getSessionContext();
      if (!ctx) {
        return NextResponse.json(
          { error: "Authorization header (Bearer ks_live_...) required." },
          { status: 401 }
        );
      }
      org = ctx.org;
    }

    const body = await request.json().catch(() => null);
    const parsed = IngestReleaseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid release upload payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const slug = data.projectSlug.toLowerCase();

    // Find or create project (enforcing Starter max_projects limit)
    const existingProjects = await supaJson<
      Array<{ id: string; slug: string; display_name: string }>
    >(
      `vexline_projects?org_id=eq.${encodeURIComponent(org.id)}&slug=eq.${encodeURIComponent(slug)}&select=id,slug,display_name&limit=1`
    );

    let projectId = existingProjects[0]?.id;
    if (!projectId) {
      const allProjects = await supaJson<Array<{ id: string }>>(
        `vexline_projects?org_id=eq.${encodeURIComponent(org.id)}&select=id`
      );
      if (allProjects.length >= org.max_projects) {
        return NextResponse.json(
          {
            error: `Plan limit reached (${allProjects.length}/${org.max_projects} projects on ${org.plan}). Upgrade to Growth for up to 25 confidential projects.`,
          },
          { status: 403 }
        );
      }

      const created = await supaJson<Array<{ id: string }>>("vexline_projects", {
        method: "POST",
        extraHeaders: { Prefer: "return=representation" },
        body: JSON.stringify({
          org_id: org.id,
          slug,
          display_name: data.displayName || data.projectSlug,
          repo_provider: data.repoProvider,
          paths_redacted: data.pathsRedacted,
        }),
      });
      projectId = created[0]?.id;
      if (!projectId) {
        return NextResponse.json({ error: "Failed to register project." }, { status: 500 });
      }
    }

    // Immutability check: reject duplicate tag_name on same project
    const dup = await supaJson<Array<{ id: string; locked_at: string }>>(
      `vexline_releases?project_id=eq.${encodeURIComponent(projectId)}&tag_name=eq.${encodeURIComponent(data.tagName)}&select=id,locked_at&limit=1`
    );
    if (dup.length > 0) {
      return NextResponse.json(
        {
          error: `Release tag '${data.tagName}' is already immutably locked in the 10-Year Vault (since ${dup[0].locked_at}). Publish a new tag instead.`,
          releaseId: dup[0].id,
        },
        { status: 409 }
      );
    }

    const sbomStr = JSON.stringify(data.sbom);
    const vexStr = JSON.stringify(data.vex);
    const reportStr = JSON.stringify(data.report);
    const sbomSha256 = sha256Hex(sbomStr);
    const vexSha256 = sha256Hex(vexStr);
    const annexSha256 = sha256Hex(data.annexViiMarkdown);

    const safeTag = data.tagName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
    const storagePrefix = `vault/${org.id}/${projectId}/${safeTag}-${Date.now()}`;

    await Promise.all([
      uploadVaultArtifactGzip(`${storagePrefix}/sbom.cdx.json.gz`, sbomStr),
      uploadVaultArtifactGzip(`${storagePrefix}/vex.openvex.json.gz`, vexStr),
      uploadVaultArtifactGzip(`${storagePrefix}/annex-vii-draft.md.gz`, data.annexViiMarkdown),
      uploadVaultArtifactGzip(`${storagePrefix}/report.json.gz`, reportStr),
    ]);

    const evidenceByPurl = new Map<string, string[]>();
    for (const f of data.report.findings) {
      if (f.purl && f.evidenceLocations.length > 0) {
        evidenceByPurl.set(f.purl, f.evidenceLocations.slice(0, 4));
      }
    }

    const detectedEcosystems = new Set<string>(data.ecosystems);
    const reachablePurls: ReachablePurlEntry[] = data.report.components
      .filter((c) => c.scope === "reachable" && Boolean(c.purl))
      .slice(0, 2000)
      .map((c) => {
        if (c.purl.startsWith("pkg:npm/")) detectedEcosystems.add("javascript");
        else if (c.purl.startsWith("pkg:pypi/")) detectedEcosystems.add("python");
        else if (c.purl.startsWith("pkg:golang/")) detectedEcosystems.add("go");
        else if (c.purl.startsWith("pkg:cargo/")) detectedEcosystems.add("rust");
        else if (c.purl.startsWith("pkg:maven/")) detectedEcosystems.add("java");
        return {
          purl: c.purl,
          name: c.name,
          version: c.version,
          callSites: evidenceByPurl.get(c.purl) || (c.reason ? [c.reason] : []),
        };
      });

    const inserted = await supaJson<
      Array<{ id: string; locked_at: string; retain_until: string }>
    >("vexline_releases", {
      method: "POST",
      extraHeaders: { Prefer: "return=representation" },
      body: JSON.stringify({
        org_id: org.id,
        project_id: projectId,
        tag_name: data.tagName,
        commit_sha: data.commitSha,
        ecosystems: Array.from(detectedEcosystems),
        paths_redacted: data.pathsRedacted,
        total_deps: data.report.metrics.totalComponents,
        reachable_deps: data.report.metrics.reachableComponents,
        raw_vuln_count: data.report.metrics.rawVulnCount,
        reachable_vuln_count: data.report.metrics.reachableVulnCount,
        pruned_vuln_count: data.report.metrics.prunedVulnCount,
        kev_count: data.report.metrics.reachableKevCount,
        bsi_score: data.report.bsiCheck.score,
        sbom_sha256: sbomSha256,
        vex_sha256: vexSha256,
        annex_sha256: annexSha256,
        storage_prefix: storagePrefix,
        reachable_purls: reachablePurls,
        summary_json: {
          metrics: data.report.metrics,
          owner: data.report.owner,
          repo: data.report.repo,
        },
      }),
    });

    const release = inserted[0];
    if (!release) {
      return NextResponse.json({ error: "Failed to lock release in vault." }, { status: 500 });
    }

    // Record reachable KEVs or CRITICAL vulns immediately & notify Slack/email
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || new URL(request.url).origin;

    for (const f of data.report.findings) {
      if (f.tier !== "reachable") continue;
      for (const v of f.vulnerabilities) {
        const sev = v.severity.toUpperCase();
        if (!v.isKev && sev !== "CRITICAL") continue;

        const vulnId = v.cveId || v.id;
        const enisaDeadlineAt = v.isKev
          ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
          : null;

        const alertRows = await supaJson<Array<{ id: string }>>("vexline_kev_alerts", {
          method: "POST",
          extraHeaders: { Prefer: "return=representation,resolution=ignore-duplicates" },
          body: JSON.stringify({
            org_id: org.id,
            project_id: projectId,
            release_id: release.id,
            vuln_id: vulnId,
            package_name: f.packageName,
            package_version: f.version,
            purl: f.purl,
            severity: sev,
            is_kev: v.isKev,
            summary: v.summary,
            call_sites: f.evidenceLocations.slice(0, 6),
            enisa_deadline_at: enisaDeadlineAt,
            status: "open",
          }),
        }).catch(() => []);

        if (alertRows[0] && v.isKev) {
          const sent = await dispatchAlertNotifications({
            org,
            projectSlug: slug,
            tagName: data.tagName,
            vulnId,
            packageName: f.packageName,
            packageVersion: f.version,
            isKev: true,
            summary: v.summary,
            callSites: f.evidenceLocations,
            enisaDeadlineAt,
            dashboardUrl: `${origin}/cloud?tab=alerts`,
          });
          const patch: Record<string, string> = {};
          if (sent.slackSent) patch.slack_notified_at = new Date().toISOString();
          if (sent.emailSent) patch.email_notified_at = new Date().toISOString();
          if (Object.keys(patch).length > 0) {
            void supaJson(`vexline_kev_alerts?id=eq.${encodeURIComponent(alertRows[0].id)}`, {
              method: "PATCH",
              extraHeaders: { Prefer: "return=minimal" },
              body: JSON.stringify(patch),
            }).catch(() => {});
          }
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        releaseId: release.id,
        projectSlug: slug,
        tagName: data.tagName,
        pathsRedacted: data.pathsRedacted,
        lockedAt: release.locked_at,
        retainUntil: release.retain_until,
        checksums: {
          sbomSha256,
          vexSha256,
          annexSha256,
        },
        vaultUrl: `${origin}/cloud`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Release ingest error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to archive release." },
      { status: 500 }
    );
  }
}
