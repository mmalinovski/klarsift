import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionForUser,
  hashPassword,
  setSessionCookie,
  sha256Hex,
  slugifyOrgName,
  supaJson,
  type CloudOrg,
  type CloudUser,
} from "@/lib/cloud-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const RegisterSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(1).max(100),
  orgName: z.string().trim().min(1).max(100).optional(),
  inviteToken: z.string().trim().max(128).optional(),
});

export async function POST(request: Request) {
  const rl = checkRateLimit("cloud-reg", getClientIp(request), 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-up attempts. Please wait a minute and try again." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid registration details." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await supaJson<Array<{ id: string }>>(
      `vexline_users?email=eq.${encodeURIComponent(email)}&select=id&limit=1`
    );
    if (existing.length > 0) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in instead." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const createdUsers = await supaJson<CloudUser[]>("vexline_users", {
      method: "POST",
      extraHeaders: { Prefer: "return=representation" },
      body: JSON.stringify({
        email,
        name: parsed.data.name,
        password_hash: passwordHash,
      }),
    });
    const user = createdUsers[0];
    if (!user) {
      return NextResponse.json({ error: "Could not create account." }, { status: 500 });
    }

    let joinedViaInvite = false;
    if (parsed.data.inviteToken) {
      const tokenHash = sha256Hex(parsed.data.inviteToken);
      const invites = await supaJson<
        Array<{ id: string; org_id: string; role: "admin" | "member"; accepted_at: string | null; expires_at: string }>
      >(
        `vexline_org_invites?token_hash=eq.${encodeURIComponent(tokenHash)}&select=id,org_id,role,accepted_at,expires_at&limit=1`
      );
      const inv = invites[0];
      if (inv && !inv.accepted_at && new Date(inv.expires_at).getTime() > Date.now()) {
        await supaJson("vexline_org_members", {
          method: "POST",
          extraHeaders: { Prefer: "return=minimal" },
          body: JSON.stringify({
            org_id: inv.org_id,
            user_id: user.id,
            role: inv.role,
          }),
        });
        await supaJson(`vexline_org_invites?id=eq.${encodeURIComponent(inv.id)}`, {
          method: "PATCH",
          extraHeaders: { Prefer: "return=minimal" },
          body: JSON.stringify({ accepted_at: new Date().toISOString() }),
        });
        joinedViaInvite = true;
      }
    }

    if (!joinedViaInvite) {
      const defaultOrgName = parsed.data.orgName || `${parsed.data.name}'s Workspace`;
      const createdOrgs = await supaJson<CloudOrg[]>("vexline_orgs", {
        method: "POST",
        extraHeaders: { Prefer: "return=representation" },
        body: JSON.stringify({
          name: defaultOrgName,
          slug: slugifyOrgName(defaultOrgName),
          plan: "starter_beta",
          max_projects: 5,
          alert_emails: [email],
        }),
      });
      const org = createdOrgs[0];
      if (org) {
        await supaJson("vexline_org_members", {
          method: "POST",
          extraHeaders: { Prefer: "return=minimal" },
          body: JSON.stringify({
            org_id: org.id,
            user_id: user.id,
            role: "owner",
          }),
        });
      }
    }

    const session = await createSessionForUser(user.id);
    await setSessionCookie(session.token, session.expiresAt);

    return NextResponse.json(
      { ok: true, user: { id: user.id, email: user.email, name: user.name } },
      { status: 201 }
    );
  } catch (err) {
    console.error("Cloud register error:", err);
    return NextResponse.json(
      { error: "Could not complete sign-up right now. Please try again." },
      { status: 500 }
    );
  }
}
