import { NextResponse } from "next/server";
import { generateAnnexViiDraft, generateSecurityMd, generateSecurityTxt } from "@vexline/shared";
import { getCachedArtifact, getCachedReport } from "@/lib/store";

export async function GET(
  request: Request,
  context: { params: Promise<{ owner: string; repo: string }> }
) {
  const { owner, repo } = await context.params;
  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "report";

  if (format === "security-md") {
    return new NextResponse(generateSecurityMd(owner, repo), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="SECURITY.md"`,
      },
    });
  }

  if (format === "security-txt") {
    return new NextResponse(generateSecurityTxt(owner, repo), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="security.txt"`,
      },
    });
  }

  if (format === "annex-vii") {
    const report = await getCachedReport(owner, repo, true);
    if (!report) {
      return NextResponse.json({ error: "Report not found. Run a scan first." }, { status: 404 });
    }
    return new NextResponse(generateAnnexViiDraft(report), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${owner}-${repo}-annex-vii-draft.md"`,
      },
    });
  }

  if (format === "sbom" || format === "vex") {
    const artifact = await getCachedArtifact(owner, repo, format);
    if (!artifact) {
      return NextResponse.json({ error: "Artifact not found. Run a scan first." }, { status: 404 });
    }
    const filename = format === "sbom" ? `${owner}-${repo}-sbom.cdx.json` : `${owner}-${repo}-vex.openvex.json`;
    return new NextResponse(JSON.stringify(artifact, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  const report = await getCachedReport(owner, repo, true);
  if (!report) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  return NextResponse.json({ report });
}
