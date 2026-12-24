import { NextResponse } from "next/server";
import { WaitlistRequestSchema } from "@vexline/shared";
import { saveWaitlistLead } from "@/lib/store";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = WaitlistRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid work email address." }, { status: 400 });
  }

  await saveWaitlistLead(parsed.data);
  return NextResponse.json({ ok: true });
}
