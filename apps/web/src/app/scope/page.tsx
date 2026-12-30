import type { Metadata } from "next";
import { ScopeChecker } from "@/components/ScopeChecker";

export const metadata: Metadata = {
  title: "60-Second EU CRA Scope Checker — Klarsift",
  description:
    "Find out in 4 quick questions whether the EU Cyber Resilience Act applies to your self-hosted Docker software, Electron app, mobile app, browser extension, or open-source project.",
};

export default function ScopePage() {
  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          EU Cyber Resilience Act (Regulation 2024/2847)
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
          Does the EU Cyber Resilience Act apply to your software?
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Answer 4 quick questions in plain English. Pure browser-only SaaS is usually exempt — but
          self-hosted Docker images, open-core enterprise editions, desktop/mobile apps, and browser
          extensions are almost always covered.
        </p>
      </div>

      <ScopeChecker />
    </div>
  );
}
