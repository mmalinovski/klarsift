import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Vexline — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
  description:
    "Cut 85% of unreachable npm CVE noise, generate BSI TR-03183-2 CycloneDX 1.7 SBOMs and OpenVEX drafts, and catch 24-hour ENISA triggers in 15 seconds.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="color-scheme" content="dark" />
      </head>
      <body className="min-h-screen antialiased">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">{children}</main>
        <footer className="border-t border-slate-800/70 py-8 text-center text-xs text-slate-500">
          <p>
            Vexline — Automated JS/TS Reachability, BSI TR-03183-2 SBOM & OpenVEX v0.2.0 for Regulation (EU) 2024/2847 (CRA).
          </p>
        </footer>
      </body>
    </html>
  );
}
