import { NextResponse } from "next/server";
import { parseGitHubRepoInput, ScanRequestSchema, type ScanPayload } from "@vexline/shared";
import { getCachedReport, markScanInFlight, saveScanPayload } from "@/lib/store";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ScanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid scan request" }, { status: 400 });
  }

  const repoInfo = parseGitHubRepoInput(parsed.data.repoUrl);
  if (!repoInfo) {
    return NextResponse.json(
      { error: "Enter a valid public GitHub repo (e.g. https://github.com/umami-software/umami or owner/repo)." },
      { status: 400 }
    );
  }

  if (!parsed.data.forceRefresh) {
    const cached = await getCachedReport(repoInfo.owner, repoInfo.repo);
    if (cached) {
      return NextResponse.json({ report: cached, cached: true });
    }
  }

  const workerUrl = process.env.VEXLINE_WORKER_URL || "http://localhost:4001";
  const workerKey = process.env.VEXLINE_WORKER_API_KEY || "dev-vexline-local-key";

  markScanInFlight(repoInfo.owner, repoInfo.repo, "running");

  try {
    const res = await fetch(`${workerUrl}/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-vexline-key": workerKey,
      },
      body: JSON.stringify({ repoUrl: repoInfo.normalizedUrl }),
      signal: AbortSignal.timeout(210_000),
    });

    const data = (await res.json()) as ScanPayload & { error?: string };
    if (!res.ok) {
      const errMsg = data.error || `Scanner worker returned HTTP ${res.status}`;
      markScanInFlight(repoInfo.owner, repoInfo.repo, "failed", errMsg);
      return NextResponse.json(
        { error: errMsg },
        { status: res.status >= 400 && res.status < 500 ? res.status : 502 }
      );
    }

    await saveScanPayload(data);
    return NextResponse.json({ report: data.report, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not reach scanner worker";
    markScanInFlight(repoInfo.owner, repoInfo.repo, "failed", message);
    return NextResponse.json(
      {
        error: `Scanner worker error (${message}). Ensure @vexline/worker is running on ${workerUrl}.`,
      },
      { status: 502 }
    );
  }
}
