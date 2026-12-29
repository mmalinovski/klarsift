import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  getSessionContext,
  setActiveOrgCookie,
  sha256Hex,
  supaJson,
} from "@/lib/cloud-auth";

const AcceptSchema = z.object({
  token: z.string().trim().min(10).max(128),
});

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = AcceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid invite token." }, { status: 400 });
  }

  const hash = sha256Hex(parsed.data.token);
  const invites = await supaJson<
    Array<{
      id: string;
      org_id: string;
      email: string | null;
      role: "admin" | "member";
      accepted_at: string | null;
      expires_at: string;
    }>
  >(
    `vexline_org_invites?token_hash=eq.${encodeURIComponent(hash)}&select=id,org_id,email,role,accepted_at,expires_at&limit=1`
  );

  const inv = invites[0];
  if (!inv || inv.accepted_at || new Date(inv.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "This invite link has expired or was already used." }, { status: 410 });
  }

  if (inv.email && inv.email.toLowerCase() !== ctx.user.email.toLowerCase()) {
    return NextResponse.json(
      { error: `This invite was issued for ${inv.email}.` },
      { status: 403 }
    );
  }

  // Upsert membership cleanly
  await supaJson("vexline_org_members?on_conflict=org_id,user_id", {
    method: "POST",
    extraHeaders: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({
      org_id: inv.org_id,
      user_id: ctx.user.id,
      role: inv.role,
    }),
  });

  await supaJson(`vexline_org_invites?id=eq.${encodeURIComponent(inv.id)}`, {
    method: "PATCH",
    extraHeaders: { Prefer: "return=minimal" },
    body: JSON.stringify({ accepted_at: new Date().toISOString() }),
  });

  await setActiveOrgCookie(inv.org_id);
  return NextResponse.json({ ok: true, orgId: inv.org_id });
}
