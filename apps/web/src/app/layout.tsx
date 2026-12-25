import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://vexline-production.up.railway.app"
  ),
  title: "Vexline — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
  description:
    "Cut 85% of unreachable npm CVE noise, generate BSI TR-03183-2 CycloneDX 1.7 SBOMs and OpenVEX drafts, and catch 24-hour ENISA triggers in 15 seconds.",
  openGraph: {
    type: "website",
    siteName: "Vexline",
    title: "Vexline — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot",
    description:
      "Docker cleans your base OS. Vexline handles your app code — cut 50–86% of npm CVE noise and export BSI CycloneDX 1.7 + OpenVEX in 15s.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vexline — EU CRA Reachability & OpenVEX Autopilot",
    description:
      "Paste any public JS/TS GitHub repo to cut 50–86% of unreachable npm CVE noise and generate EU CRA compliance artifacts in 15s.",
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
