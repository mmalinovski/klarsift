import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, getSessionContext, setActiveOrgCookie } from "@/lib/cloud-auth";

const SwitchSchema = z.object({
  orgId: z.string().uuid(),
});

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = SwitchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid workspace ID." }, { status: 400 });
  }

  const membership = ctx.orgs.find((o) => o.org.id === parsed.data.orgId);
  if (!membership) {
    return NextResponse.json({ error: "You do not belong to that workspace." }, { status: 403 });
  }

  await setActiveOrgCookie(membership.org.id);
  return NextResponse.json({ ok: true, orgId: membership.org.id });
}
