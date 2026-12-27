import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionForUser,
  setSessionCookie,
  supaJson,
  verifyPassword,
} from "@/lib/cloud-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const LoginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  const rl = checkRateLimit("cloud-login", getClientIp(request), 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a minute and try again." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please enter a valid email and password." }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase();
    const users = await supaJson<
      Array<{ id: string; email: string; name: string; password_hash: string }>
    >(
      `vexline_users?email=eq.${encodeURIComponent(email)}&select=id,email,name,password_hash&limit=1`
    );
    const user = users[0];
    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const session = await createSessionForUser(user.id);
    await setSessionCookie(session.token, session.expiresAt);

    return NextResponse.json({
      ok: true,
      user: { id: user.id, email: user.email, name: user.name },
    });
  } catch (err) {
    console.error("Cloud login error:", err);
    return NextResponse.json(
      { error: "Could not sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
