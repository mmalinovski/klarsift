import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const workerUrl = process.env.VEXLINE_WORKER_URL || "http://127.0.0.1:4001";
  let workerOk = false;
  try {
    const res = await fetch(`${workerUrl}/health`, { signal: AbortSignal.timeout(2_000) });
    workerOk = res.ok;
  } catch {
    workerOk = false;
  }

  return NextResponse.json(
    { ok: true, web: true, worker: workerOk, timestamp: new Date().toISOString() },
    { status: 200 }
  );
}
