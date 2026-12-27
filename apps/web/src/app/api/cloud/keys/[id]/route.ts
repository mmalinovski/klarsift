import { NextResponse } from "next/server";
import { getSessionContext, supaJson } from "@/lib/cloud-auth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid key ID." }, { status: 400 });
  }

  await supaJson(
    `vexline_api_keys?id=eq.${encodeURIComponent(id)}&org_id=eq.${encodeURIComponent(ctx.org.id)}`,
    {
      method: "PATCH",
      extraHeaders: { Prefer: "return=minimal" },
      body: JSON.stringify({ revoked_at: new Date().toISOString() }),
    }
  );

  return NextResponse.json({ ok: true });
}
