import { NextResponse } from "next/server";
import { getSessionContext, supaJson } from "@/lib/cloud-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const orgId = encodeURIComponent(ctx.org.id);

  try {
    const [membersRaw, keys, projects, releases, alerts] = await Promise.all([
      supaJson<Array<{ id: string; user_id: string; role: string; created_at: string }>>(
        `vexline_org_members?org_id=eq.${orgId}&select=id,user_id,role,created_at&order=created_at.asc`
      ),
      supaJson<
        Array<{
          id: string;
          name: string;
          key_prefix: string;
          last_used_at: string | null;
          revoked_at: string | null;
          created_at: string;
        }>
      >(
        `vexline_api_keys?org_id=eq.${orgId}&select=id,name,key_prefix,last_used_at,revoked_at,created_at&order=created_at.desc`
      ),
      supaJson<
        Array<{
          id: string;
          slug: string;
          display_name: string;
          repo_provider: string;
          paths_redacted: boolean;
          created_at: string;
        }>
      >(`vexline_projects?org_id=eq.${orgId}&select=*&order=created_at.desc`),
      supaJson<
        Array<{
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
          pruned_vuln_count: number;
          kev_count: number;
          bsi_score: number;
          sbom_sha256: string;
          vex_sha256: string;
          annex_sha256: string;
          locked_at: string;
          retain_until: string;
        }>
      >(
        `vexline_releases?org_id=eq.${orgId}&select=id,project_id,tag_name,commit_sha,ecosystems,paths_redacted,total_deps,reachable_deps,raw_vuln_count,reachable_vuln_count,pruned_vuln_count,kev_count,bsi_score,sbom_sha256,vex_sha256,annex_sha256,locked_at,retain_until&order=locked_at.desc&limit=100`
      ),
      supaJson<
        Array<{
          id: string;
          project_id: string;
          release_id: string;
          vuln_id: string;
          package_name: string;
          package_version: string;
          purl: string;
          severity: string;
          is_kev: boolean;
          summary: string;
          call_sites: string[];
          enisa_deadline_at: string | null;
          status: string;
          slack_notified_at: string | null;
          email_notified_at: string | null;
          detected_at: string;
        }>
      >(`vexline_kev_alerts?org_id=eq.${orgId}&select=*&order=detected_at.desc&limit=100`),
    ]);

    const userIds = Array.from(new Set(membersRaw.map((m) => m.user_id)));
    const users =
      userIds.length > 0
        ? await supaJson<Array<{ id: string; email: string; name: string }>>(
            `vexline_users?id=in.(${userIds.map(encodeURIComponent).join(",")})&select=id,email,name`
          )
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const members = membersRaw.map((m) => {
      const u = userMap.get(m.user_id);
      return {
        id: m.id,
        role: m.role,
        created_at: m.created_at,
        name: u?.name || "Team member",
        email: u?.email || "",
      };
    });

    return NextResponse.json({
      authenticated: true,
      user: ctx.user,
      org: {
        ...ctx.org,
        hasSlackWebhook: Boolean(ctx.org.slack_webhook_url),
        slack_webhook_url: ctx.org.slack_webhook_url
          ? `${ctx.org.slack_webhook_url.slice(0, 36)}••••`
          : null,
      },
      role: ctx.role,
      orgs: ctx.orgs.map((o) => ({
        id: o.org.id,
        name: o.org.name,
        slug: o.org.slug,
        role: o.role,
      })),
      members,
      apiKeys: keys,
      projects,
      releases,
      alerts,
    });
  } catch (err) {
    console.error("Cloud /me error:", err);
    return NextResponse.json({ error: "Failed to load workspace." }, { status: 500 });
  }
}
