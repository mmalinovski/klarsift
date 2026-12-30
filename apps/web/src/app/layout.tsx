import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { ToastProvider } from "@/components/ToastProvider";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://klarsift.com"
  ),
  alternates: {
    canonical: "/",
  },
  title: {
    default: "Klarsift — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
    template: "%s",
  },
  description:
    "Cut up to 89% of false-alarm vulnerability alerts across JS/TS, Python, Go, Rust & Java, generate EU CRA-ready SBOMs and OpenVEX files, and spot 24-hour ENISA reporting triggers in 15 seconds.",
  openGraph: {
    type: "website",
    siteName: "Klarsift",
    url: "https://klarsift.com",
    title: "Klarsift — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
    description:
      "Docker cleans your base OS. Klarsift handles your app code — cut false-alarm CVE noise across JS/TS, Python, Go, Rust & Java and export EU CRA compliance files in 15s.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Klarsift — EU CRA Reachability & OpenVEX Autopilot",
    description:
      "Paste any public JS/TS, Python, Go, Rust, or Java GitHub repo to cut unreachable CVE noise and generate EU CRA compliance artifacts in 15 seconds.",
  },
};

const SOFTWARE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Klarsift",
  applicationCategory: "SecurityApplication",
  operatingSystem: "Cross-platform",
  url: "https://klarsift.com",
  license: "https://www.apache.org/licenses/LICENSE-2.0",
  description:
    "Zero-install EU Cyber Resilience Act (CRA) reachability scanner, BSI TR-03183-2 CycloneDX 1.7 SBOM generator, OpenVEX v0.2.0 drafter, and 10-year release vault for JS/TS, Python, Go, Rust & Java.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "EUR",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var s=localStorage.getItem("color-scheme");if(s==="light"||s==="dark"){document.querySelector('meta[name="color-scheme"]').content=s;}}catch(e){}`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(SOFTWARE_JSON_LD),
          }}
        />
      </head>
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-sky-400 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950"
        >
          Skip to main content
        </a>
        <ToastProvider>
          <Navbar />
          <main
            id="main-content"
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-10 lg:py-12"
          >
            {children}
          </main>
          <footer className="border-t border-slate-800/70 py-8 text-xs text-slate-500">
            <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 sm:px-6">
              <div className="flex flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
                <p className="max-w-xl leading-relaxed">
                  <strong className="font-medium text-slate-300">Klarsift</strong> — Open-source EU
                  Cyber Resilience Act toolkit for JS/TS, Python, Go, Rust &amp; Java teams (BSI
                  TR-03183-2 SBOM + OpenVEX v0.2.0).
                </p>
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                  <Link href="/benchmark" className="hover:text-sky-400 hover:underline">
                    Benchmark
                  </Link>
                  <Link href="/scope" className="hover:text-sky-400 hover:underline">
                    Scope Checker
                  </Link>
                  <Link href="/cli" className="hover:text-sky-400 hover:underline">
                    CLI &amp; Action
                  </Link>
                  <Link href="/pricing" className="hover:text-sky-400 hover:underline">
                    Pricing
                  </Link>
                  <a
                    href="https://github.com/mmalinovski/klarsift"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-sky-400 hover:underline"
                  >
                    GitHub
                  </a>
                  <a
                    href="/.well-known/security.txt"
                    className="hover:text-sky-400 hover:underline"
                  >
                    security.txt
                  </a>
                </div>
              </div>

              <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-800/60 pt-4 text-[11px] text-slate-500 sm:flex-row">
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                  <Link href="/privacy" className="hover:text-sky-400 hover:underline">
                    Privacy &amp; Cookie Policy
                  </Link>
                  <Link href="/terms" className="hover:text-sky-400 hover:underline">
                    Terms of Use
                  </Link>
                  <span className="text-emerald-400/90">Zero tracking cookies</span>
                </div>
                <p>Copyright © 2026 Klarsift · Apache-2.0 Open Source</p>
              </div>
            </div>
          </footer>
        </ToastProvider>
      </body>
    </html>
  );
}
