import { NextResponse } from "next/server";
import { supaJson } from "@/lib/cloud-auth";
import { downloadVaultArtifactGzip } from "@/lib/kev-watch";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9-]{2,64}$/;

/**
 * Public read-only enterprise customer download endpoint for enabled CRA Trust Portals.
 * Only exposes CycloneDX 1.7 SBOM and OpenVEX v0.2.0 — never internal Annex VII or ENISA incident drafts.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  const { slug, id } = await context.params;
  if (!SLUG_RE.test(slug) || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const format = new URL(request.url).searchParams.get("format") || "sbom";
  if (format !== "sbom" && format !== "vex") {
    return NextResponse.json(
      { error: "Public Trust Portals only expose 'sbom' and 'vex' artifacts." },
      { status: 400 }
    );
  }

  const orgs = await supaJson<Array<{ id: string; trust_portal_enabled: boolean }>>(
    `vexline_orgs?slug=eq.${encodeURIComponent(slug)}&select=id,trust_portal_enabled&limit=1`
  );
  const org = orgs[0];
  if (!org || !org.trust_portal_enabled) {
    return NextResponse.json({ error: "Trust portal not found." }, { status: 404 });
  }

  const rows = await supaJson<
    Array<{
      id: string;
      tag_name: string;
      storage_prefix: string;
      sbom_sha256: string;
      vex_sha256: string;
    }>
  >(
    `vexline_releases?id=eq.${encodeURIComponent(id)}&org_id=eq.${encodeURIComponent(org.id)}&select=id,tag_name,storage_prefix,sbom_sha256,vex_sha256&limit=1`
  );
  const rel = rows[0];
  if (!rel) {
    return NextResponse.json({ error: "Release not found." }, { status: 404 });
  }

  const safeTag = rel.tag_name.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (format === "sbom") {
    const content = await downloadVaultArtifactGzip(`${rel.storage_prefix}/sbom.cdx.json.gz`);
    if (!content) return NextResponse.json({ error: "SBOM missing." }, { status: 404 });
    return new NextResponse(content, {
      headers: {
        "Content-Type": "application/vnd.cyclonedx+json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-${safeTag}-sbom.cdx.json"`,
        "X-Klarsift-SHA256": rel.sbom_sha256,
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  const content = await downloadVaultArtifactGzip(`${rel.storage_prefix}/vex.openvex.json.gz`);
  if (!content) return NextResponse.json({ error: "OpenVEX missing." }, { status: 404 });
  return new NextResponse(content, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-${safeTag}.openvex.json"`,
      "X-Klarsift-SHA256": rel.vex_sha256,
      "Cache-Control": "public, max-age=300",
    },
  });
}
