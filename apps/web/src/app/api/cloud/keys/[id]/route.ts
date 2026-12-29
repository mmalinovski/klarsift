import { NextResponse } from "next/server";
import { assertSameOrigin, canManageOrg, getSessionContext, supaJson } from "@/lib/cloud-auth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!canManageOrg(ctx.role)) {
    return NextResponse.json(
      { error: "Only workspace owners or admins can revoke API keys." },
      { status: 403 }
    );
  }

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
