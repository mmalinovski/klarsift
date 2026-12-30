import type { Metadata } from "next";
import Link from "next/link";
import { Cookie, Lock, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy & Cookie Policy (EU GDPR) — Klarsift",
  description:
    "Plain-English GDPR Privacy Notice and Zero-Cookie policy for Klarsift. Zero tracking cookies, zero ad pixels, minimal data processing.",
};

export default function PrivacyPage() {
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;

  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-2 border-b border-slate-800 pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-sky-400">
          EU GDPR &amp; ePrivacy Notice
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
          Privacy &amp; Cookie Policy
        </h1>
        <p className="text-sm text-slate-400">
          Last updated: December 30, 2026 · Plain-English summary of what Klarsift collects (only
          what’s strictly necessary) and your rights under Regulation (EU) 2016/679 (GDPR).
        </p>
      </header>

      {/* Zero Cookies Highlight */}
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-950/10 p-5">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
          <div className="space-y-1.5 text-sm">
            <h2 className="font-semibold text-slate-100">
              Zero tracking cookies — no cookie banner needed
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Klarsift does <strong>not</strong> set tracking cookies, advertising pixels, or
              third-party analytics scripts (no Google Analytics, Meta Pixel, or cross-site
              trackers). On the public scanner, the only value ever stored in your browser is an
              optional <code className="font-mono text-sky-300">localStorage</code> key (
              <code className="font-mono text-sky-300">color-scheme</code>) if you toggle Light/Dark
              mode. If you sign in to <strong>Klarsift Cloud Vault</strong>, we set two strictly
              necessary <code className="font-mono text-sky-300">HttpOnly; SameSite=Lax; Secure</code>{" "}
              session cookies (<code className="font-mono text-sky-300">klarsift_session</code> and{" "}
              <code className="font-mono text-sky-300">klarsift_org</code>) solely to keep you
              authenticated — exempt from consent banners under EU ePrivacy Directive Art. 5(3).
            </p>
          </div>
        </div>
      </section>

      {/* What we collect */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-100">1. What data we process &amp; why</h2>

        <div className="space-y-3 text-sm leading-relaxed text-slate-300">
          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="font-semibold text-slate-100">
              A. Cloud Beta Waitlist (only if you sign up)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              <strong className="text-slate-300">Data:</strong> Your email address and (if submitted
              from a report page) the public GitHub repository URL you were viewing.
              <br />
              <strong className="text-slate-300">Purpose &amp; Legal Basis:</strong> Solely to send
              you Klarsift Cloud Beta early-access invites and setup updates, based on your explicit
              consent (GDPR Art. 6(1)(a)). We never sell or share your email with third parties.
              <br />
              <strong className="text-slate-300">Retention:</strong> Kept until you withdraw consent
              or ask us to delete it, or when the beta program concludes.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="font-semibold text-slate-100">
              B. Abuse &amp; Rate-Limit Protection (temporary in-memory IP)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              <strong className="text-slate-300">Data:</strong> Your IP address is held temporarily
              in server RAM to enforce fair-use scan limits (6 fresh uncached scans per hour) and
              prevent denial-of-service attacks.
              <br />
              <strong className="text-slate-300">Purpose &amp; Legal Basis:</strong> Legitimate
              interest in keeping the free public scanner secure and available (GDPR Art. 6(1)(f)).
              <br />
              <strong className="text-slate-300">Retention:</strong> Automatically discarded from
              memory after 1 hour; never persisted to our database.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="font-semibold text-slate-100">
              C. Public GitHub Repository Scans
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              When you scan a public GitHub repository, Klarsift performs a read-only shallow clone
              into an isolated temporary folder, builds the CycloneDX SBOM, reachability metrics,
              and OpenVEX draft, and immediately deletes the cloned source files. Public scan
              summaries and compliance artifacts are cached to serve shareable reports and the
              public benchmark.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
            <h3 className="font-semibold text-slate-100">
              D. Klarsift Cloud Vault (only if you create an account)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              <strong className="text-slate-300">Data:</strong> Account name, work email, scrypt
              password hash, workspace configuration, SHA-256 hashed CI API keys, and uploaded SBOM /
              OpenVEX / Annex VII compliance artifacts (zero proprietary source code is ever
              uploaded).
              <br />
              <strong className="text-slate-300">Purpose &amp; Legal Basis:</strong> Delivering your
              10-Year Release Vault, 6-hour KEV Watch alerts, and optional Trust Portal (GDPR Art.
              6(1)(b) performance of a contract).
              <br />
              <strong className="text-slate-300">Retention:</strong> Retained while your workspace
              is active (locked release records enforce 10-year append-only immutability per EU CRA
              Art. 13.13 unless you request workspace deletion).
            </p>
          </div>
        </div>
      </section>

      {/* Infrastructure & Sub-processors */}
      <section className="space-y-3 text-sm leading-relaxed text-slate-300">
        <h2 className="text-lg font-semibold text-slate-100">
          2. Hosting &amp; infrastructure providers
        </h2>
        <p className="text-xs leading-relaxed text-slate-400">
          Klarsift runs on a minimal set of infrastructure providers:
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-400">
          <li>
            <strong className="text-slate-200">Cloudflare</strong> — Authoritative DNS for{" "}
            <code className="font-mono text-slate-300">klarsift.com</code> and edge redirect for{" "}
            <code className="font-mono text-slate-300">www.klarsift.com</code>.
          </li>
          <li>
            <strong className="text-slate-200">Railway</strong> — Hosts the web application and
            stateless scanner container (standard HTTPS request handling).
          </li>
          <li>
            <strong className="text-slate-200">Supabase</strong> — Stores cached public scan
            reports, gzipped SBOM artifacts, and opt-in waitlist emails with Row-Level Security
            enabled (server-only access).
          </li>
          <li>
            <strong className="text-slate-200">GitHub, OSV.dev &amp; CISA KEV</strong> — Queried
            server-side using public repository URLs and package identifiers only (never your email
            or IP).
          </li>
        </ul>
      </section>

      {/* GDPR Rights */}
      <section className="space-y-3 text-sm leading-relaxed text-slate-300">
        <h2 className="text-lg font-semibold text-slate-100">3. Your EU GDPR rights</h2>
        <p className="text-xs leading-relaxed text-slate-400">
          Under GDPR, you have the right to request{" "}
          <strong className="text-slate-200">access</strong>,{" "}
          <strong className="text-slate-200">correction</strong>,{" "}
          <strong className="text-slate-200">erasure (“right to be forgotten”)</strong>,{" "}
          <strong className="text-slate-200">restriction</strong>, or{" "}
          <strong className="text-slate-200">portability</strong> of any personal data we hold
          (such as your waitlist email), and to withdraw consent at any time. You also have the
          right to lodge a complaint with your local EU supervisory authority (for example, ÚOOÚ in
          the Czech Republic).
        </p>
      </section>

      {/* Contact */}
      <section className="rounded-xl border border-slate-800 bg-[#10131b] p-5 text-xs leading-relaxed text-slate-400">
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">
              Data controller &amp; deletion requests
            </h2>
            <p>
              Klarsift is maintained as an independent open-source project based in Prague, Czech
              Republic (EU). To request deletion of your waitlist email or ask any privacy question:
            </p>
            <ul className="list-disc space-y-1 pl-4 text-slate-300">
              {contactEmail && (
                <li>
                  Email:{" "}
                  <a href={`mailto:${contactEmail}`} className="text-sky-400 hover:underline">
                    {contactEmail}
                  </a>
                </li>
              )}
              <li>
                GitHub:{" "}
                <a
                  href="https://github.com/mmalinovski/klarsift/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-400 hover:underline"
                >
                  github.com/mmalinovski/klarsift/issues
                </a>{" "}
                (or private report via{" "}
                <a
                  href="https://github.com/mmalinovski/klarsift/security/advisories/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-400 hover:underline"
                >
                  GitHub Security Advisories
                </a>{" "}
                so your email stays private)
              </li>
            </ul>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-6 text-xs text-slate-400">
        <Link href="/terms" className="inline-flex items-center gap-1.5 text-sky-400 hover:underline">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Read our Terms of Use</span>
        </Link>
        <Link href="/" className="hover:text-slate-200 hover:underline">
          ← Back to Repo Scanner
        </Link>
      </div>
    </article>
  );
}
