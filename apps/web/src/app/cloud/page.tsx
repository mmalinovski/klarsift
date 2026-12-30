import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CloudDashboard } from "@/components/CloudDashboard";
import { getSessionContext } from "@/lib/cloud-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cloud Vault — Klarsift 10-Year EU CRA Archive & 24h KEV Watch",
  description:
    "Manage your Zero-Source-Code 10-Year EU CRA Release Vault, daily 24h ENISA KEV Watch, CI API keys, unlimited team invites, and Slack/email alerts.",
};

export default async function CloudVaultPage() {
  const ctx = await getSessionContext();
  if (!ctx) {
    redirect("/cloud/login");
  }

  return <CloudDashboard />;
}
