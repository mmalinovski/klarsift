import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CloudAuthForm } from "@/components/CloudAuthForm";
import { getSessionContext } from "@/lib/cloud-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cloud Beta Sign In — Klarsift 10-Year EU CRA Release Vault",
  description:
    "Sign in or create a free Klarsift Cloud Beta workspace for zero-source-code 10-Year EU CRA release archiving and daily 24h ENISA KEV Watch.",
};

export default async function CloudLoginPage() {
  const ctx = await getSessionContext();
  if (ctx) {
    redirect("/cloud");
  }

  return (
    <div className="py-6 sm:py-10">
      <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading...</div>}>
        <CloudAuthForm />
      </Suspense>
    </div>
  );
}
