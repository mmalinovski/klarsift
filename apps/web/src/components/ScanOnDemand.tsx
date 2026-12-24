"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, ShieldAlert } from "lucide-react";

export function ScanOnDemand({ owner, repo }: { owner: string; repo: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repoUrl: `https://github.com/${owner}/${repo}` }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          if (!cancelled) setError(data.error || "Failed to scan repository.");
          return;
        }
        if (!cancelled) {
          router.refresh();
        }
      } catch {
        if (!cancelled) setError("Network error while scanning repository.");
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, router]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 text-center">
        <ShieldAlert className="mx-auto h-7 w-7 text-rose-400" aria-hidden="true" />
        <h1 className="mt-3 text-lg font-semibold text-slate-100">
          Could not scan {owner}/{repo}
        </h1>
        <p className="mt-2 text-sm text-rose-300">{error}</p>
        <Link
          href="/"
          className="mt-5 inline-flex rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-200 hover:bg-slate-700"
        >
          Back to Scanner
        </Link>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-slate-800 bg-[#10131b] p-10 text-center"
    >
      <Loader2 className="h-8 w-8 animate-spin text-sky-400" aria-hidden="true" />
      <h1 className="mt-4 text-lg font-semibold text-slate-100">
        Scanning {owner}/{repo}...
      </h1>
      <p className="mt-1.5 text-sm text-slate-400">
        Cloning shallow snapshot, generating BSI CycloneDX 1.7 SBOM, parsing JS/TS AST, and checking
        OSV.dev + CISA KEV. Usually takes 10–20 seconds.
      </p>
    </div>
  );
}
