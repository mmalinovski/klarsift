import { NextResponse } from "next/server";
import {
  generateAnnexViiDraft,
  generateEnisaArticle14Pack,
  generateSecurityMd,
  generateSecurityTxt,
  parseGitHubRepoInput,
} from "@klarsift/shared";
import { getCachedArtifact, getCachedReport } from "@/lib/store";

function sanitizeFilenameSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 80);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ owner: string; repo: string }> }
) {
  const rawParams = await context.params;
  const validated = parseGitHubRepoInput(`${rawParams.owner}/${rawParams.repo}`);
  if (!validated) {
    return NextResponse.json({ error: "Invalid repository identifier." }, { status: 400 });
  }

  const { owner, repo } = validated;
  const safeOwner = sanitizeFilenameSegment(owner);
  const safeRepo = sanitizeFilenameSegment(repo);

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "report";

  if (format === "security-md") {
    return new NextResponse(generateSecurityMd(owner, repo), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="SECURITY.md"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (format === "security-txt") {
    return new NextResponse(generateSecurityTxt(owner, repo), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="security.txt"`,
        "X-Content-Type-Options": "nosniff",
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
        "Content-Disposition": `attachment; filename="${safeOwner}-${safeRepo}-annex-vii-draft.md"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (format === "enisa-pack") {
    const report = await getCachedReport(owner, repo, true);
    if (!report) {
      return NextResponse.json({ error: "Report not found. Run a scan first." }, { status: 404 });
    }
    const pack = generateEnisaArticle14Pack(report);
    return new NextResponse(pack.fullMarkdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeOwner}-${safeRepo}-enisa-article14-pack.md"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (format === "sbom" || format === "vex") {
    const artifact = await getCachedArtifact(owner, repo, format);
    if (!artifact) {
      return NextResponse.json({ error: "Artifact not found. Run a scan first." }, { status: 404 });
    }
    const filename =
      format === "sbom"
        ? `${safeOwner}-${safeRepo}-sbom.cdx.json`
        : `${safeOwner}-${safeRepo}-vex.openvex.json`;
    return new NextResponse(JSON.stringify(artifact, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const report = await getCachedReport(owner, repo, true);
  if (!report) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  return NextResponse.json({ report });
}
