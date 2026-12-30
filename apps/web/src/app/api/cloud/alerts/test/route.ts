import { NextResponse } from "next/server";
import { assertSameOrigin, canManageOrg, getSessionContext } from "@/lib/cloud-auth";
import { dispatchAlertNotifications } from "@/lib/kev-watch";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!canManageOrg(ctx.role)) {
    return NextResponse.json(
      { error: "Only workspace owners or admins can send test alerts." },
      { status: 403 }
    );
  }

  if (!ctx.org.slack_webhook_url && ctx.org.alert_emails.length === 0) {
    return NextResponse.json(
      { error: "Save a Slack Incoming Webhook URL or alert email first." },
      { status: 400 }
    );
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") || new URL(request.url).origin;

  const result = await dispatchAlertNotifications({
    org: ctx.org,
    projectSlug: `${ctx.org.slug}/demo-service`,
    tagName: "v1.0.0-test",
    vulnId: "CVE-2026-0000-TEST",
    packageName: "example-runtime-pkg",
    packageVersion: "1.2.3",
    isKev: true,
    summary:
      "Test 24h ENISA Article 14 alert from Klarsift Cloud Beta. Your Slack/email alert channel is connected and ready.",
    callSites: ["file#a1b2c3d4:42 (redacted test call site)"],
    enisaDeadlineAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    dashboardUrl: `${origin}/cloud?tab=alerts`,
  });

  if (!result.slackSent && !result.emailSent) {
    return NextResponse.json(
      {
        error:
          "Could not deliver test alert. Verify your Slack webhook URL (or configure RESEND_API_KEY on the server for email alerts).",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true, ...result });
}
