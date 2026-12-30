import { NextResponse } from "next/server";
import { parseGitHubRepoInput, ScanRequestSchema, type ScanPayload } from "@klarsift/shared";
import { getCachedReport, markScanInFlight, saveScanPayload } from "@/lib/store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { humanizeError } from "@/lib/errors";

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

  // Rate limit fresh uncached scans (6 per hour per IP); cached reports stay unlimited
  const clientIp = getClientIp(request);
  const limit = checkRateLimit("scan", clientIp, 6, 60 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit reached (6 fresh scans/hour). Cached reports remain unlimited — retry in ${Math.ceil(limit.retryAfterSec / 60)} min.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSec) },
      }
    );
  }

  const workerUrl =
    process.env.KLARSIFT_WORKER_URL || process.env.VEXLINE_WORKER_URL || "http://localhost:4001";
  const workerKey =
    process.env.KLARSIFT_WORKER_API_KEY ||
    process.env.VEXLINE_WORKER_API_KEY ||
    "dev-klarsift-local-key";

  markScanInFlight(repoInfo.owner, repoInfo.repo, "running");

  try {
    const res = await fetch(`${workerUrl}/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-klarsift-key": workerKey,
      },
      body: JSON.stringify({ repoUrl: repoInfo.normalizedUrl }),
      signal: AbortSignal.timeout(210_000),
    });

    const data = (await res.json()) as ScanPayload & { error?: string };
    if (!res.ok) {
      const errMsg = humanizeError(data.error || `Scanner returned HTTP ${res.status}`, res.status);
      markScanInFlight(repoInfo.owner, repoInfo.repo, "failed", errMsg);
      return NextResponse.json(
        { error: errMsg },
        { status: res.status === 503 || (res.status >= 400 && res.status < 500) ? res.status : 502 }
      );
    }

    await saveScanPayload(data);
    return NextResponse.json({ report: data.report, cached: false });
  } catch (err) {
    const friendly = humanizeError(err, 502);
    markScanInFlight(repoInfo.owner, repoInfo.repo, "failed", friendly);
    return NextResponse.json(
      {
        error: friendly,
      },
      { status: 502 }
    );
  }
}
