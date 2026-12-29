import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, getSessionContext, supaJson } from "@/lib/cloud-auth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const StatusSchema = z.object({
  status: z.enum(["open", "acknowledged", "filed_enisa", "resolved"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid alert ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = StatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid alert status." }, { status: 400 });
  }

  await supaJson(
    `vexline_kev_alerts?id=eq.${encodeURIComponent(id)}&org_id=eq.${encodeURIComponent(ctx.org.id)}`,
    {
      method: "PATCH",
      extraHeaders: { Prefer: "return=minimal" },
      body: JSON.stringify({ status: parsed.data.status }),
    }
  );

  return NextResponse.json({ ok: true });
}
