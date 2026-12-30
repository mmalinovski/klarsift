import { NextResponse } from "next/server";
import { WaitlistRequestSchema } from "@klarsift/shared";
import { saveWaitlistLead } from "@/lib/store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const globalWaitlist = globalThis as unknown as {
  __klarsiftSeenWaitlistEmails?: Set<string>;
};
const seenEmails = (globalWaitlist.__klarsiftSeenWaitlistEmails ??= new Set<string>());

export async function POST(request: Request) {
  const limit = checkRateLimit("waitlist", getClientIp(request), 10, 60 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Silent honeypot check: bots filling hidden "website" field get 200 OK without polluting DB
  if (
    body &&
    typeof body === "object" &&
    "website" in body &&
    typeof (body as { website?: unknown }).website === "string" &&
    (body as { website: string }).website.trim().length > 0
  ) {
    return NextResponse.json({ ok: true });
  }

  const parsed = WaitlistRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid work email address." }, { status: 400 });
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  if (seenEmails.has(normalizedEmail)) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  if (seenEmails.size > 5_000) {
    seenEmails.clear();
  }
  seenEmails.add(normalizedEmail);

  await saveWaitlistLead({ ...parsed.data, email: normalizedEmail });
  return NextResponse.json({ ok: true });
}
