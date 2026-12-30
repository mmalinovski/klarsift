import { NextResponse } from "next/server";
import { generateEnisaArticle14Pack, type ScanReport } from "@klarsift/shared";
import { getSessionContext, supaJson } from "@/lib/cloud-auth";
import { downloadVaultArtifactGzip } from "@/lib/kev-watch";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid release ID." }, { status: 400 });
  }

  const format = new URL(request.url).searchParams.get("format") || "sbom";
  const rows = await supaJson<
    Array<{
      id: string;
      org_id: string;
      tag_name: string;
      storage_prefix: string;
      sbom_sha256: string;
      vex_sha256: string;
      annex_sha256: string;
    }>
  >(
    `vexline_releases?id=eq.${encodeURIComponent(id)}&org_id=eq.${encodeURIComponent(ctx.org.id)}&select=id,org_id,tag_name,storage_prefix,sbom_sha256,vex_sha256,annex_sha256&limit=1`
  );

  const rel = rows[0];
  if (!rel) {
    return NextResponse.json({ error: "Release not found." }, { status: 404 });
  }

  const safeTag = rel.tag_name.replace(/[^a-zA-Z0-9._-]/g, "_");

  if (format === "sbom") {
    const content = await downloadVaultArtifactGzip(`${rel.storage_prefix}/sbom.cdx.json.gz`);
    if (!content) return NextResponse.json({ error: "SBOM artifact missing." }, { status: 404 });
    return new NextResponse(content, {
      headers: {
        "Content-Type": "application/vnd.cyclonedx+json; charset=utf-8",
        "Content-Disposition": `attachment; filename="klarsift-${safeTag}-sbom.cdx.json"`,
        "X-Klarsift-SHA256": rel.sbom_sha256,
      },
    });
  }

  if (format === "vex") {
    const content = await downloadVaultArtifactGzip(`${rel.storage_prefix}/vex.openvex.json.gz`);
    if (!content) return NextResponse.json({ error: "OpenVEX artifact missing." }, { status: 404 });
    return new NextResponse(content, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="klarsift-${safeTag}.openvex.json"`,
        "X-Klarsift-SHA256": rel.vex_sha256,
      },
    });
  }

  if (format === "annex") {
    const content = await downloadVaultArtifactGzip(`${rel.storage_prefix}/annex-vii-draft.md.gz`);
    if (!content) return NextResponse.json({ error: "Annex VII artifact missing." }, { status: 404 });
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="klarsift-${safeTag}-annex-vii.md"`,
        "X-Klarsift-SHA256": rel.annex_sha256,
      },
    });
  }

  if (format === "enisa-pack") {
    const rawReport = await downloadVaultArtifactGzip(`${rel.storage_prefix}/report.json.gz`);
    if (!rawReport) return NextResponse.json({ error: "Report artifact missing." }, { status: 404 });
    const report = JSON.parse(rawReport) as ScanReport;
    const pack = generateEnisaArticle14Pack(report);
    return new NextResponse(pack.fullMarkdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="klarsift-${safeTag}-enisa-article14-pack.md"`,
      },
    });
  }

  return NextResponse.json({ error: "Unsupported format." }, { status: 400 });
}
