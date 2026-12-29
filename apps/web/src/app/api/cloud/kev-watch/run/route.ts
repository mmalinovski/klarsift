import { NextResponse } from "next/server";
import { assertSameOrigin, getSessionContext } from "@/lib/cloud-auth";
import { runKevWatchSweep } from "@/lib/kev-watch";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  try {
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || new URL(request.url).origin;
    const summary = await runKevWatchSweep({ orgId: ctx.org.id, appOrigin: origin });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    console.error("KEV watch run error:", err);
    return NextResponse.json({ error: "KEV Watch scan failed." }, { status: 500 });
  }
}
