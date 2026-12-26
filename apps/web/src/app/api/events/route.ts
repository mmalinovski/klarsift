import {
  emitVexlineEvent,
  subscribeVexlineEvents,
  type VexlineEvent,
} from "@/lib/events";
import type { ScanReport } from "@vexline/shared";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_SSE_CLIENTS = 200;

// Track external Supabase writes (e.g. CLI batch scripts or other instances)
// only while at least one SSE client is connected.
const globalWatcher = globalThis as unknown as {
  __vexlineSseClients?: number;
  __vexlineDbWatcher?: ReturnType<typeof setInterval> | null;
  __vexlineLastSeenRowId?: string | null;
  __vexlineLastSeenAt?: string | null;
};

async function pollExternalDbChanges() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return;

  try {
    const params = new URLSearchParams({
      select: "id,owner,repo,commit_sha,status,created_at,summary_json",
      order: "created_at.desc",
      limit: "12",
    });
    if (globalWatcher.__vexlineLastSeenAt) {
      params.set("created_at", `gt.${globalWatcher.__vexlineLastSeenAt}`);
    }

    const res = await fetch(`${url}/rest/v1/vexline_scans?${params.toString()}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return;

    const rows = (await res.json()) as Array<{
      id: string;
      owner: string;
      repo: string;
      commit_sha: string;
      status: "done" | "running" | "failed" | "pending";
      created_at: string;
      summary_json?: {
        metrics?: ScanReport["metrics"];
        hygiene?: ScanReport["hygiene"];
        bsiCheck?: ScanReport["bsiCheck"];
        durationMs?: ScanReport["durationMs"];
        scannedAt?: string;
        repoUrl?: string;
        error?: string;
      } | null;
    }>;

    if (rows.length === 0) return;

    // On first tick, just seed the watermark so we don't replay historical scans
    if (!globalWatcher.__vexlineLastSeenAt) {
      globalWatcher.__vexlineLastSeenAt = rows[0].created_at;
      globalWatcher.__vexlineLastSeenRowId = rows[0].id;
      return;
    }

    // Advance watermark to newest row
    globalWatcher.__vexlineLastSeenAt = rows[0].created_at;

    // Emit oldest-to-newest so UI sees transitions in chronological order
    for (const row of [...rows].reverse()) {
      if (row.id === globalWatcher.__vexlineLastSeenRowId) continue;
      const ts = row.created_at || new Date().toISOString();

      if (row.status === "running") {
        emitVexlineEvent({
          type: "scan:started",
          owner: row.owner,
          repo: row.repo,
          timestamp: ts,
        });
      } else if (row.status === "failed") {
        emitVexlineEvent({
          type: "scan:failed",
          owner: row.owner,
          repo: row.repo,
          error: row.summary_json?.error || "Scan failed",
          timestamp: ts,
        });
      } else if (row.status === "done") {
        const sum = row.summary_json;
        if (!sum?.metrics || !sum.hygiene || !sum.bsiCheck) continue;
        emitVexlineEvent({
          type: "scan:completed",
          owner: row.owner,
          repo: row.repo,
          timestamp: ts,
          report: {
            id: row.id,
            owner: row.owner,
            repo: row.repo,
            repoUrl: sum.repoUrl || `https://github.com/${row.owner}/${row.repo}`,
            commitSha: row.commit_sha,
            scannedAt: sum.scannedAt || ts,
            durationMs: sum.durationMs || { clone: 0, sbom: 0, ast: 0, osv: 0, total: 0 },
            metrics: sum.metrics,
            bsiCheck: sum.bsiCheck,
            hygiene: sum.hygiene,
            findings: [],
            components: [],
          },
        });
      }
    }
    globalWatcher.__vexlineLastSeenRowId = rows[0].id;
  } catch {
    // Ignore transient DB poll errors
  }
}

function retainWatcher() {
  globalWatcher.__vexlineSseClients = (globalWatcher.__vexlineSseClients || 0) + 1;
  if (!globalWatcher.__vexlineDbWatcher) {
    void pollExternalDbChanges();
    globalWatcher.__vexlineDbWatcher = setInterval(() => {
      void pollExternalDbChanges();
    }, 8_000);
  }
}

function releaseWatcher() {
  globalWatcher.__vexlineSseClients = Math.max(0, (globalWatcher.__vexlineSseClients || 1) - 1);
  if (globalWatcher.__vexlineSseClients === 0 && globalWatcher.__vexlineDbWatcher) {
    clearInterval(globalWatcher.__vexlineDbWatcher);
    globalWatcher.__vexlineDbWatcher = null;
  }
}

export async function GET(request: Request) {
  if ((globalWatcher.__vexlineSseClients || 0) >= MAX_SSE_CLIENTS) {
    return new Response("Live stream capacity reached", {
      status: 503,
      headers: { "Retry-After": "10" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const send = (event: VexlineEvent) => {
        if (closed) return;
        try {
          const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          closed = true;
        }
      };

      const sendHeartbeat = () => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: keepalive ${Date.now()}\n\n`));
        } catch {
          closed = true;
        }
      };

      // Confirm live connection immediately
      send({ type: "connected", timestamp: new Date().toISOString() });

      const unsubscribe = subscribeVexlineEvents(send);
      retainWatcher();
      const heartbeat = setInterval(sendHeartbeat, 20_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        releaseWatcher();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      request.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
