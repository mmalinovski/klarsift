"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { WaitlistBar } from "./WaitlistBar";

type CommercialMode = "yes_commercial" | "pure_foss_noncommercial" | "open_core_paid";
type DeliveryMode =
  | "pure_saas"
  | "self_hosted_docker"
  | "desktop_or_mobile"
  | "hybrid_local_agent"
  | "hardware_iot";
type CriticalityMode = "default" | "important_class_1_2";

export function ScopeChecker() {
  const [commercial, setCommercial] = useState<CommercialMode>("open_core_paid");
  const [delivery, setDelivery] = useState<DeliveryMode>("self_hosted_docker");
  const [criticality, setCriticality] = useState<CriticalityMode>("default");
  const [euUsers, setEuUsers] = useState<boolean>(true);

  const inScope = euUsers && commercial !== "pure_foss_noncommercial" && delivery !== "pure_saas";

  let verdictTitle = "Yes — EU CRA applies (Standard Self-Assessment)";
  let verdictTone: "danger" | "warn" | "ok" = "danger";
  let verdictSummary =
    "Because your software is offered commercially to EU users and runs outside a hosted browser tab, you count as a CRA manufacturer. The good news: ~90% of products qualify for internal self-assessment (no paid external auditor required) as long as you keep an SBOM, triage real vulnerabilities, publish a security contact, and maintain an Annex VII technical file.";
  let nextSteps = [
    "Scan your repo to generate your CycloneDX 1.7 SBOM and OpenVEX draft",
    "Add SECURITY.md and /.well-known/security.txt for researcher reports",
    "Watch for actively exploited (KEV) bugs to meet the 24h ENISA deadline",
  ];

  if (!euUsers) {
    verdictTitle = "Likely Exempt — Not Offered in the EU";
    verdictTone = "ok";
    verdictSummary =
      "The EU Cyber Resilience Act only covers digital products made available on the EU market. Just watch out for global app stores, public Docker images sold to EU companies, or EU enterprise trials — those bring a product into scope.";
    nextSteps = [
      "Still good practice to keep an SBOM if you plan to sell into Europe later",
      "You can run a free scan anytime to cut false-alarm npm alerts",
    ];
  } else if (commercial === "pure_foss_noncommercial") {
    verdictTitle = "Exempt — Non-Commercial Open Source";
    verdictTone = "ok";
    verdictSummary =
      "Purely community-maintained open-source software shared outside commercial activity is exempt from CRA manufacturer rules. If you later add paid enterprise plans, dual licensing, or commercial support contracts, the rules kick in.";
    nextSteps = [
      "No legal filing required today for purely non-commercial FOSS",
      "Adding a SECURITY.md still helps EU companies adopt your project safely",
    ];
  } else if (delivery === "pure_saas") {
    verdictTitle = "Exempt from CRA — Check NIS2 / DORA Instead";
    verdictTone = "warn";
    verdictSummary =
      "Pure cloud SaaS accessed only in a web browser (with no downloaded client, CLI, extension, or self-hosted container) is generally outside the CRA and falls under NIS2 or DORA instead. Note: shipping a companion Electron app, mobile app, Chrome extension, or self-hosted Docker image brings those downloadable parts into CRA scope.";
    nextSteps = [
      "Double-check whether you ship any local CLI, agent, or browser extension",
      "Review NIS2 / DORA security obligations if you serve regulated EU industries",
    ];
  } else if (criticality !== "default") {
    verdictTitle = "Yes — Higher-Scrutiny Product (Annex III / IV)";
    verdictTone = "danger";
    verdictSummary =
      "Security-critical software like IAM/SSO tools, password managers, firewalls, VPNs, browsers, or operating systems falls into CRA Important/Critical classes. You’ll need harmonized EU standards or a third-party conformity assessment before December 11, 2027.";
    nextSteps = [
      "Start building your SBOM, OpenVEX, and Annex VII evidence pack early",
      "Plan for harmonized standard alignment or a Notified Body review before late 2027",
      "Enable 24h ENISA KEV monitoring right now (Article 14 is already live)",
    ];
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {/* Question 1 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-4 sm:p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              1. Can people or companies in the EU use or buy your software?
            </legend>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {[
                { val: true, label: "Yes — we have (or allow) EU users" },
                { val: false, label: "No — strictly blocked/unavailable in EU" },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  aria-pressed={euUsers === opt.val}
                  onClick={() => setEuUsers(opt.val)}
                  className={`min-h-[48px] rounded-lg border px-3.5 py-2.5 text-left text-sm transition ${
                    euUsers === opt.val
                      ? "border-sky-400 bg-sky-500/10 font-medium text-slate-100"
                      : "border-slate-800 bg-[#090b10] text-slate-400 hover:border-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Question 2 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-4 sm:p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              2. How do you make money from it?
            </legend>
            <div className="mt-3 space-y-2.5">
              {(
                [
                  {
                    id: "open_core_paid",
                    title: "Open-core / Commercial open source",
                    desc: "Free community repo, plus paid enterprise features, dual-licensing, or paid support.",
                  },
                  {
                    id: "yes_commercial",
                    title: "Paid commercial software or app",
                    desc: "Sold by subscription, license, app store, ads, or bundled with commercial hardware.",
                  },
                  {
                    id: "pure_foss_noncommercial",
                    title: "Purely free, non-commercial open source",
                    desc: "Community project with no commercial sales (occasional voluntary donations only).",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={commercial === opt.id}
                  onClick={() => setCommercial(opt.id)}
                  className={`block min-h-[56px] w-full rounded-lg border px-4 py-3 text-left transition ${
                    commercial === opt.id
                      ? "border-sky-400 bg-sky-500/10"
                      : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">{opt.title}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Question 3 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-4 sm:p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              3. How do customers install or run it?
            </legend>
            <div className="mt-3 space-y-2.5">
              {(
                [
                  {
                    id: "self_hosted_docker",
                    title: "Self-hosted / On-premises (Docker, Helm, binaries)",
                    desc: "Customers run your container image or install your app on their own servers.",
                  },
                  {
                    id: "desktop_or_mobile",
                    title: "Desktop (Electron/Tauri), Mobile App, or Browser Extension",
                    desc: "Downloaded directly or shipped via Apple App Store, Google Play, or Chrome Web Store.",
                  },
                  {
                    id: "hybrid_local_agent",
                    title: "Cloud SaaS + downloadable CLI, agent, or connector",
                    desc: "Hosted cloud app paired with software customers install locally.",
                  },
                  {
                    id: "hardware_iot",
                    title: "Connected hardware / IoT device",
                    desc: "Physical device with embedded firmware or companion app.",
                  },
                  {
                    id: "pure_saas",
                    title: "Browser-only Cloud SaaS (nothing to download)",
                    desc: "Customers only log into your hosted website with zero local installs.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={delivery === opt.id}
                  onClick={() => setDelivery(opt.id)}
                  className={`block min-h-[56px] w-full rounded-lg border px-4 py-3 text-left transition ${
                    delivery === opt.id
                      ? "border-sky-400 bg-sky-500/10"
                      : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">{opt.title}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Question 4 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-4 sm:p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              4. Is your product a core security or networking tool?
            </legend>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    id: "default",
                    title: "Standard software (~90% of apps)",
                    desc: "B2B apps, analytics, CMS, CRM, dev tools, normal self-hosted apps.",
                  },
                  {
                    id: "important_class_1_2",
                    title: "Security / Infrastructure critical",
                    desc: "IAM/SSO, password managers, firewalls, VPNs, browsers, OSes, HSMs.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={criticality === opt.id}
                  onClick={() => setCriticality(opt.id)}
                  className={`min-h-[64px] rounded-lg border px-3.5 py-3 text-left transition ${
                    criticality === opt.id
                      ? "border-sky-400 bg-sky-500/10"
                      : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">{opt.title}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {/* Sticky Verdict Column */}
        <aside className="lg:col-span-5" aria-live="polite">
          <div className="sticky top-20 space-y-4 rounded-xl border border-slate-800 bg-[#10131b] p-5 sm:p-6">
            <div className="flex items-start gap-3">
              {verdictTone === "danger" ? (
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
              ) : verdictTone === "warn" ? (
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              ) : (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              )}
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-slate-400">
                  Your Result
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-100">{verdictTitle}</h2>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-300">{verdictSummary}</p>

            {inScope && (
              <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#090b10] p-4 text-xs">
                <div className="font-semibold text-slate-200">Key EU CRA Deadlines</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-rose-300">
                  <span>24h ENISA exploit reporting</span>
                  <span className="font-mono font-semibold">LIVE NOW (Sept 2026)</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-amber-300">
                  <span>Full CE Mark, SBOM &amp; Annex VII</span>
                  <span className="font-mono font-semibold">Dec 11, 2027</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                  <span>Keep technical docs on file</span>
                  <span className="font-mono">10 years / support window</span>
                </div>
              </div>
            )}

            <div className="space-y-2 border-t border-slate-800 pt-3">
              <div className="text-xs font-semibold text-slate-200">Suggested next steps</div>
              <ul className="space-y-1.5 text-xs text-slate-400">
                {nextSteps.map((step) => (
                  <li key={step} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400"
                      aria-hidden="true"
                    />
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <span>Scan Your GitHub Repo Free</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <p className="mt-2.5 text-center text-[11px] text-slate-500">
                Practical engineering guide — always confirm edge cases with legal counsel.
              </p>
            </div>
          </div>
        </aside>
      </div>

      <WaitlistBar source="scope" />
    </div>
  );
}
