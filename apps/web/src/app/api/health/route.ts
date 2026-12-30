import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const workerUrl = process.env.KLARSIFT_WORKER_URL || "http://127.0.0.1:4001";
  let workerOk = false;
  let workerMeta: Record<string, unknown> | undefined;

  try {
    const res = await fetch(`${workerUrl}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2_500),
    });
    workerOk = res.ok;
    if (res.ok) {
      workerMeta = (await res.json()) as Record<string, unknown>;
    }
  } catch {
    workerOk = false;
  }

  const supabaseConfigured = Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );

  // Return 503 when worker is down so Railway healthchecks do not route traffic to a degraded container
  return NextResponse.json(
    {
      ok: workerOk,
      service: "klarsift",
      version: "0.5.0",
      web: true,
      worker: workerOk,
      storage: supabaseConfigured ? "supabase" : "local",
      uptimeSec: Math.round(process.uptime()),
      activeScans: workerMeta?.activeScans ?? null,
      queuedScans: workerMeta?.queuedScans ?? null,
      timestamp: new Date().toISOString(),
    },
    {
      status: workerOk ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
