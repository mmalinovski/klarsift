import type { Metadata } from "next";
import { ScopeChecker } from "@/components/ScopeChecker";

export const metadata: Metadata = {
  title: "60-Second EU CRA Scope Checker — Vexline",
  description:
    "Find out whether Regulation (EU) 2024/2847 (Cyber Resilience Act) applies to your self-hosted Docker software, Electron app, mobile app, browser extension, or open-source project.",
};

export default function ScopePage() {
  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Regulation (EU) 2024/2847
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-100">
          60-Second EU CRA Scope Checker
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Pure browser-only SaaS is generally exempt—but self-hosted Docker containers, open-core
          enterprise editions, desktop/mobile apps, browser extensions, and local agents are in
          scope. Check where your product lands.
        </p>
      </div>

      <ScopeChecker />
    </div>
  );
}
