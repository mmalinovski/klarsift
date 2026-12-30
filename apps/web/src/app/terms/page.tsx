import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Use — Klarsift",
  description:
    "Plain-English Terms of Use for Klarsift EU Cyber Resilience Act scanner, CLI, and compliance draft exports.",
};

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-2 border-b border-slate-800 pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">Legal &amp; Usage</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
          Terms of Use
        </h1>
        <p className="text-sm text-slate-400">
          Last updated: December 30, 2026 · Plain-English terms for using the Klarsift web scanner,
          Cloud Vault, CLI, and GitHub Action.
        </p>
      </header>

      {/* Important Legal Disclaimer */}
      <section className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-amber-200">
              Engineering tool — not formal legal advice or CE certification
            </h2>
            <p className="text-xs leading-relaxed text-amber-200/90">
              Klarsift generates automated engineering drafts (CycloneDX SBOMs, OpenVEX v0.2.0
              statements, Annex VII Markdown templates, and EU CRA Scope Checker results) to help
              teams prepare for Regulation (EU) 2024/2847. These outputs do <strong>not</strong>{" "}
              constitute legal advice, regulatory sign-off, or a Notified Body conformity
              assessment. You remain responsible for reviewing, verifying, and signing off on any
              technical documentation, VEX statements, or ENISA Article 14 reports submitted for your
              products.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4 text-xs leading-relaxed text-slate-400">
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-100">
            1. Static analysis transparency &amp; limitations
          </h2>
          <p>
            Klarsift analyzes JavaScript/TypeScript, Python, Go, Rust, and Java/Kotlin imports and
            symbol calls statically without running untrusted install scripts. Dynamic runtime
            loading (such as computed <code className="font-mono text-slate-300">import()</code>,{" "}
            <code className="font-mono text-slate-300">require()</code>,{" "}
            <code className="font-mono text-slate-300">importlib</code>,{" "}
            <code className="font-mono text-slate-300">Class.forName()</code>, plugins, or custom
            bundler aliases) may load dependencies that static analysis cannot prove reachable or
            unreachable. Klarsift explicitly surfaces dynamic-import counts so your team can review
            drafts before signing off.
          </p>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-100">2. Acceptable use</h2>
          <p>When using the hosted web scanner and public API, you agree to:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Submit only public GitHub repositories you are authorized to inspect.</li>
            <li>
              Respect fair-use rate limits (6 fresh uncached scans/hour per IP) and avoid automated
              scraping, denial-of-service attempts, or submitting intentionally malicious repositories
              designed to exploit the scanner.
            </li>
            <li>
              Run unlimited local scans using the free open-source CLI (
              <code className="font-mono text-slate-300">npx klarsift scan .</code>) or GitHub Action
              whenever you need high-volume or private-repo scanning.
            </li>
          </ul>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-100">
            3. Open-source license &amp; ownership
          </h2>
          <p>
            Klarsift’s CLI, GitHub Action, and core source code are released under the{" "}
            <a
              href="https://github.com/mmalinovski/klarsift/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:underline"
            >
              Apache-2.0 License
            </a>
            . You own all SBOM, OpenVEX, Annex VII, and hygiene files generated for your
            repositories and may use, modify, and distribute them freely.
          </p>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-100">
            4. Service availability &amp; warranty disclaimer
          </h2>
          <p>
            The free hosted web service, public benchmark, and SVG badge endpoints are provided on
            an <strong>“AS IS”</strong> and <strong>“AS AVAILABLE”</strong> basis without warranties
            of uninterrupted uptime or fitness for a particular regulatory filing. To the maximum
            extent permitted by applicable EU law, Klarsift and its maintainers are not liable for
            indirect damages, missed regulatory deadlines, or third-party vulnerability database
            inaccuracies (OSV.dev / CISA KEV).
          </p>
        </div>

        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-slate-100">5. Changes to these terms</h2>
          <p>
            We may update these Terms as Klarsift evolves (for example, if paid Cloud features launch
            in the future). Material changes will be reflected by updating the date at the top of
            this page.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-6 text-xs text-slate-400">
        <Link
          href="/privacy"
          className="inline-flex items-center gap-1.5 text-sky-400 hover:underline"
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Read our Privacy &amp; Cookie Policy</span>
        </Link>
        <Link href="/" className="hover:text-slate-200 hover:underline">
          ← Back to Repo Scanner
        </Link>
      </div>
    </article>
  );
}
