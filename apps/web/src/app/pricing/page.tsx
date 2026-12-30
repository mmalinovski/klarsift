import type { Metadata } from "next";
import { PricingCards } from "@/components/PricingCards";

export const metadata: Metadata = {
  title: "Pricing — Klarsift EU CRA Open Source & Cloud Release Vault",
  description:
    "Free forever open-source CLI & GitHub Action. Transparent flat-rate Cloud Beta (€99–€299/mo) for 10-Year EU CRA Release Vaults and daily 24h ENISA KEV Watch across older shipped versions.",
};

export default function PricingPage() {
  return (
    <div className="space-y-8">
      <header className="mx-auto max-w-2xl text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          Simple, Transparent Pricing
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-100 sm:text-4xl">
          Free to scan in CI. Pay only for the 10-year vault &amp; 24h KEV watch.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-400">
          No per-seat pricing cliffs, no mandatory enterprise demos, and{" "}
          <strong className="font-medium text-slate-200">zero source code ever leaves your network</strong>.
          Use the Apache-2.0 CLI &amp; GitHub Action free forever, or reserve Cloud Beta when you
          need 10-year legal archiving and daily 24h ENISA KEV monitoring across every version
          you’ve shipped.
        </p>
      </header>

      <PricingCards />
    </div>
  );
}
