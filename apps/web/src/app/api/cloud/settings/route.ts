import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin,
  canManageOrg,
  getSessionContext,
  isValidSlackWebhookUrl,
  supaJson,
} from "@/lib/cloud-auth";

const SettingsSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  slackWebhookUrl: z.string().trim().max(400).nullable().optional(),
  alertEmails: z.array(z.string().trim().email().max(200)).max(20).optional(),
  trustPortalEnabled: z.boolean().optional(),
  trustPortalHeadline: z.string().trim().max(220).nullable().optional(),
});

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!canManageOrg(ctx.role)) {
    return NextResponse.json(
      { error: "Only workspace owners or admins can update alert & portal settings." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = SettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid settings." },
      { status: 400 }
    );
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.name) patch.name = parsed.data.name;
  if (parsed.data.trustPortalEnabled !== undefined) {
    patch.trust_portal_enabled = parsed.data.trustPortalEnabled;
  }
  if (parsed.data.trustPortalHeadline !== undefined) {
    patch.trust_portal_headline = parsed.data.trustPortalHeadline || null;
  }
  if (parsed.data.alertEmails !== undefined) {
    patch.alert_emails = Array.from(
      new Set(parsed.data.alertEmails.map((e) => e.toLowerCase()))
    );
  }
  if (parsed.data.slackWebhookUrl !== undefined) {
    if (parsed.data.slackWebhookUrl === null || parsed.data.slackWebhookUrl === "") {
      patch.slack_webhook_url = null;
    } else if (!isValidSlackWebhookUrl(parsed.data.slackWebhookUrl)) {
      return NextResponse.json(
        {
          error:
            "Slack Webhook URL must be a valid https://hooks.slack.com/services/... Incoming Webhook URL.",
        },
        { status: 400 }
      );
    } else {
      patch.slack_webhook_url = parsed.data.slackWebhookUrl;
    }
  }

  if (Object.keys(patch).length > 0) {
    await supaJson(`vexline_orgs?id=eq.${encodeURIComponent(ctx.org.id)}`, {
      method: "PATCH",
      extraHeaders: { Prefer: "return=minimal" },
      body: JSON.stringify(patch),
    });
  }

  return NextResponse.json({ ok: true });
}
