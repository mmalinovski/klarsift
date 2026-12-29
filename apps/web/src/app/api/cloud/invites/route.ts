import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  canManageOrg,
  generateInviteToken,
  getSessionContext,
  supaJson,
} from "@/lib/cloud-auth";

const InviteSchema = z.object({
  email: z.string().trim().email().max(200).optional(),
  role: z.enum(["admin", "member"]).default("member"),
});

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!canManageOrg(ctx.role)) {
    return NextResponse.json(
      { error: "Only workspace owners or admins can create team invites." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = InviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid invite request." }, { status: 400 });
  }

  const { raw, hash } = generateInviteToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await supaJson("vexline_org_invites", {
    method: "POST",
    extraHeaders: { Prefer: "return=minimal" },
    body: JSON.stringify({
      org_id: ctx.org.id,
      email: parsed.data.email?.toLowerCase() || null,
      role: parsed.data.role,
      token_hash: hash,
      invited_by: ctx.user.id,
      expires_at: expiresAt,
    }),
  });

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    new URL(request.url).origin;

  return NextResponse.json(
    {
      ok: true,
      inviteUrl: `${origin}/cloud/login?invite=${raw}`,
      expiresAt,
    },
    { status: 201 }
  );
}
