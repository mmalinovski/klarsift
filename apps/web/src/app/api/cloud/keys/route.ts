import { NextResponse } from "next/server";
import { z } from "zod";
import { generateApiKeyToken, getSessionContext, supaJson } from "@/lib/cloud-auth";

const CreateKeySchema = z.object({
  name: z.string().trim().min(1).max(80).default("GitHub Actions CI"),
});

export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const parsed = CreateKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please provide a valid key label." }, { status: 400 });
  }

  const { raw, prefix, hash } = generateApiKeyToken();
  const created = await supaJson<Array<{ id: string; name: string; key_prefix: string; created_at: string }>>(
    "vexline_api_keys",
    {
      method: "POST",
      extraHeaders: { Prefer: "return=representation" },
      body: JSON.stringify({
        org_id: ctx.org.id,
        name: parsed.data.name,
        key_prefix: prefix,
        key_hash: hash,
        created_by: ctx.user.id,
      }),
    }
  );

  return NextResponse.json(
    {
      ok: true,
      apiKey: created[0],
      secretKey: raw,
    },
    { status: 201 }
  );
}
