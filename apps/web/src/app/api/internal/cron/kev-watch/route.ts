import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { supaJson } from "@/lib/cloud-auth";
import { runKevWatchSweep } from "@/lib/kev-watch";

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export async function POST(request: Request) {
  const expected =
    process.env.CRON_SECRET?.trim() || process.env.WORKER_API_KEY?.trim() || "";
  const provided =
    request.headers.get("x-klarsift-cron-secret")?.trim() ||
    request.headers.get("x-vexline-cron-secret")?.trim() ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    "";

  if (!expected || !provided || !timingSafeEqualStr(provided, expected)) {
    return NextResponse.json({ error: "Unauthorized cron trigger." }, { status: 401 });
  }

  try {
    const summary = await runKevWatchSweep();

    // Best-effort DB hygiene: prune expired sessions & stale 'running' scan markers (> 15 min old)
    const nowIso = new Date().toISOString();
    const staleCutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    await Promise.all([
      supaJson(`vexline_sessions?expires_at=lt.${encodeURIComponent(nowIso)}`, {
        method: "DELETE",
      }).catch(() => {}),
      supaJson(
        `vexline_scans?status=eq.running&created_at=lt.${encodeURIComponent(staleCutoff)}`,
        { method: "DELETE" }
      ).catch(() => {}),
    ]);

    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    console.error("Global KEV watch cron error:", err);
    return NextResponse.json({ error: "Global KEV watch sweep failed." }, { status: 500 });
  }
}
