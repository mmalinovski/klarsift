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
type CriticalityMode = "default" | "important_class_1_2" | "critical";

export function ScopeChecker() {
  const [commercial, setCommercial] = useState<CommercialMode>("open_core_paid");
  const [delivery, setDelivery] = useState<DeliveryMode>("self_hosted_docker");
  const [criticality, setCriticality] = useState<CriticalityMode>("default");
  const [euUsers, setEuUsers] = useState<boolean>(true);

  const inScope = euUsers && commercial !== "pure_foss_noncommercial" && delivery !== "pure_saas";

  let verdictTitle = "In Scope — EU CRA Manufacturer (Default / Module A)";
  let verdictTone: "danger" | "warn" | "ok" = "danger";
  let verdictSummary =
    "Your product is placed on the EU market in a commercial context. You can likely use internal self-assessment (Module A — ~90% of products), without a third-party notified body, provided you maintain an SBOM, VEX triage, vulnerability disclosure channel, 5-year support window, and Annex VII technical file.";

  if (!euUsers) {
    verdictTitle = "Likely Out of Scope (No EU Market Availability)";
    verdictTone = "ok";
    verdictSummary =
      "CRA applies to products with digital elements made available on the EU market. Keep in mind that global app stores, public Docker images sold to EU firms, or EU enterprise trials pull you into scope.";
  } else if (commercial === "pure_foss_noncommercial") {
    verdictTitle = "Exempt — Non-Commercial Open Source";
    verdictTone = "ok";
    verdictSummary =
      "Purely community-maintained open-source software supplied outside a commercial activity is exempt from CRA manufacturer obligations. Adding paid enterprise licenses, paid support tiers, or dual-licensing flips you into scope.";
  } else if (delivery === "pure_saas") {
    verdictTitle = "Out of CRA Scope — Check NIS2 Instead";
    verdictTone = "warn";
    verdictSummary =
      "Pure browser-only cloud SaaS (zero downloaded client, agent, extension, or self-hosted image) is generally exempt from CRA and governed by NIS2 / DORA instead. Note: adding a desktop app, mobile app, Chrome extension, or self-hosted Docker edition puts those components into CRA scope.";
  } else if (criticality !== "default") {
    verdictTitle = "In Scope — Important / Critical Product (Higher Conformity Bar)";
    verdictTone = "danger";
    verdictSummary =
      "Products like IAM/auth tools, browsers, firewalls, VPNs, OSes, or security modules fall under CRA Annex III/IV and require harmonized standards or third-party conformity assessment (Module B+C / H) before Dec 11, 2027.";
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Question 1 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              1. Is the software available to users or enterprises in the EU?
            </legend>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {[
                { val: true, label: "Yes — EU users or customers" },
                { val: false, label: "No — strictly outside EU" },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  aria-pressed={euUsers === opt.val}
                  onClick={() => setEuUsers(opt.val)}
                  className={`rounded-lg border px-3.5 py-2.5 text-left text-sm transition ${
                    euUsers === opt.val
                      ? "border-sky-400 bg-sky-500/10 text-slate-100"
                      : "border-slate-800 bg-[#090b10] text-slate-400 hover:border-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Question 2 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              2. How is the software monetized?
            </legend>
            <div className="mt-3 space-y-2.5">
              {(
                [
                  {
                    id: "open_core_paid",
                    title: "Open-Core / Commercial Open Source",
                    desc: "Free community edition plus paid enterprise license, dual-license, or paid support.",
                  },
                  {
                    id: "yes_commercial",
                    title: "Proprietary Commercial Software / App",
                    desc: "Sold via subscription, license, app store, ads, or bundled with commercial hardware.",
                  },
                  {
                    id: "pure_foss_noncommercial",
                    title: "Pure Non-Commercial Open Source",
                    desc: "Free community project with zero monetization (optional donations only).",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={commercial === opt.id}
                  onClick={() => setCommercial(opt.id)}
                  className={`block w-full rounded-lg border px-4 py-3 text-left transition ${
                    commercial === opt.id
                      ? "border-sky-400 bg-sky-500/10"
                      : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">{opt.title}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Question 3 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              3. How do customers run or install it?
            </legend>
            <div className="mt-3 space-y-2.5">
              {(
                [
                  {
                    id: "self_hosted_docker",
                    title: "Self-Hosted / On-Premises (Docker, Helm, Binaries)",
                    desc: "Customers pull your container image or install packages on their own servers.",
                  },
                  {
                    id: "desktop_or_mobile",
                    title: "Desktop (Electron/Tauri) / Mobile App / Browser Extension",
                    desc: "Downloaded directly or distributed through Apple App Store, Google Play, or Chrome Web Store.",
                  },
                  {
                    id: "hybrid_local_agent",
                    title: "Cloud SaaS + Local CLI / Agent / Connector",
                    desc: "Remote cloud backend paired with a downloaded local agent or gateway.",
                  },
                  {
                    id: "hardware_iot",
                    title: "Connected Hardware / IoT / Embedded Device",
                    desc: "Physical device with firmware or companion software.",
                  },
                  {
                    id: "pure_saas",
                    title: "Pure Cloud SaaS (Browser-only, zero local installs)",
                    desc: "Customers only access a hosted web app in a browser with no downloadable client.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={delivery === opt.id}
                  onClick={() => setDelivery(opt.id)}
                  className={`block w-full rounded-lg border px-4 py-3 text-left transition ${
                    delivery === opt.id
                      ? "border-sky-400 bg-sky-500/10"
                      : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">{opt.title}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Question 4 */}
          <fieldset className="rounded-xl border border-slate-800 bg-[#10131b] p-5">
            <legend className="px-1 text-sm font-semibold text-slate-100">
              4. Product security class (CRA Annex III / IV)
            </legend>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    id: "default",
                    title: "Default (~90% of apps)",
                    desc: "B2B apps, analytics, CMS, CRM, dev tools, standard SaaS containers.",
                  },
                  {
                    id: "important_class_1_2",
                    title: "Important / Critical",
                    desc: "IAM/SSO, password managers, firewalls, VPNs, browsers, hypervisors, HSMs.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={criticality === opt.id}
                  onClick={() => setCriticality(opt.id)}
                  className={`rounded-lg border px-3.5 py-3 text-left transition ${
                    criticality === opt.id
                      ? "border-sky-400 bg-sky-500/10"
                      : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                  }`}
                >
                  <div className="text-sm font-medium text-slate-100">{opt.title}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {/* Sticky Verdict Column */}
        <aside className="lg:col-span-5">
          <div className="sticky top-20 space-y-4 rounded-xl border border-slate-800 bg-[#10131b] p-6">
            <div className="flex items-start gap-3">
              {verdictTone === "danger" ? (
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
              ) : verdictTone === "warn" ? (
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-slate-400">
                  Regulation (EU) 2024/2847 Verdict
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-100">{verdictTitle}</h2>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-300">{verdictSummary}</p>

            {inScope && (
              <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#090b10] p-4 text-xs">
                <div className="font-semibold text-slate-200">Mandatory Legal Deadlines</div>
                <div className="flex items-center justify-between text-rose-300">
                  <span>Article 14 (24h ENISA reporting)</span>
                  <span className="font-mono font-semibold">ACTIVE (Sept 11, 2026)</span>
                </div>
                <div className="flex items-center justify-between text-amber-300">
                  <span>Full CE Mark, SBOM & Annex VII</span>
                  <span className="font-mono font-semibold">Dec 11, 2027</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Technical File Retention</span>
                  <span className="font-mono">10 years / support period</span>
                </div>
              </div>
            )}

            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <span>Scan Your GitHub Repo Now</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <p className="mt-2.5 text-center text-[11px] text-slate-500">
                Informational engineering guide — not formal legal advice.
              </p>
            </div>
          </div>
        </aside>
      </div>

      <WaitlistBar source="scope" />
    </div>
  );
}
