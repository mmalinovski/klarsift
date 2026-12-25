import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { ToastProvider } from "@/components/ToastProvider";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://vexline-production.up.railway.app"
  ),
  title: "Vexline — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
  description:
    "Cut ~85% of false-alarm npm vulnerability alerts, generate EU CRA-ready SBOMs and OpenVEX files, and spot 24-hour ENISA reporting triggers in 15 seconds.",
  openGraph: {
    type: "website",
    siteName: "Vexline",
    title: "Vexline — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
    description:
      "Docker cleans your base OS. Vexline handles your app code — cut 50–86% of npm CVE noise and export EU CRA compliance files in 15s.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vexline — EU CRA Reachability & OpenVEX Autopilot",
    description:
      "Paste any public JS/TS GitHub repo to cut unreachable npm CVE noise and generate EU CRA compliance artifacts in 15 seconds.",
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
            <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-center sm:flex-row sm:px-6 sm:text-left">
              <p className="max-w-xl leading-relaxed">
                <strong className="font-medium text-slate-300">Vexline</strong> — Open-source EU
                Cyber Resilience Act toolkit for JavaScript &amp; TypeScript teams (BSI TR-03183-2
                SBOM + OpenVEX v0.2.0).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <Link href="/benchmark" className="hover:text-sky-400 hover:underline">
                  Benchmark
                </Link>
                <Link href="/scope" className="hover:text-sky-400 hover:underline">
                  Scope Checker
                </Link>
                <Link href="/cli" className="hover:text-sky-400 hover:underline">
                  CLI &amp; Action
                </Link>
                <a
                  href="https://github.com/mmalinovski/vexline"
                  target="_blank"
                  rel="noreferrer"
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
          </footer>
        </ToastProvider>
      </body>
    </html>
  );
}
