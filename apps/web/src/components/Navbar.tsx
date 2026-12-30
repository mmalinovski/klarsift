"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, ShieldCheck, X } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

const NAV_ITEMS = [
  { href: "/", label: "Repo Scanner", desc: "Scan JS/TS, Python, Go, Rust & Java in 15s" },
  { href: "/benchmark", label: "Benchmark", desc: "Live CRA scores across 100+ repos" },
  { href: "/scope", label: "Scope Checker", desc: "Does EU CRA apply to your app?" },
  { href: "/cli", label: "CLI & Action", desc: "Run locally or in GitHub Actions" },
  { href: "/pricing", label: "Pricing", desc: "Free OSS + Cloud Release Vault" },
  { href: "/cloud", label: "Cloud Vault", desc: "10-year release archive & 24h KEV watch" },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close mobile nav whenever route changes
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Close mobile nav on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090b10]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg text-slate-100"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-400">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-semibold tracking-tight">Klarsift</span>
          <span className="hidden rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-400 sm:inline">
            EU CRA
          </span>
        </Link>

        {/* Single primary nav landmark: inline on md+, collapsible drawer on narrow viewports */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-slate-800/90 font-medium text-slate-100"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-sky-400"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-300 lg:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
            <span>CRA Deadline: Dec 11, 2027</span>
          </div>

          <ThemeToggle />

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-panel"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/70 text-slate-200 transition hover:border-sky-500/60 hover:text-sky-400 md:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileOpen && (
        <nav
          id="mobile-nav-panel"
          aria-label="Mobile navigation"
          className="border-t border-slate-800/80 bg-[#090b10] px-4 pt-3 pb-4 md:hidden"
        >
          <ul className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`flex min-h-[48px] flex-col justify-center rounded-xl border px-3.5 py-2.5 transition ${
                      active
                        ? "border-sky-500/40 bg-sky-500/10 text-slate-100"
                        : "border-transparent bg-slate-900/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <span className="text-sm font-medium">{item.label}</span>
                    <span className="text-xs text-slate-400">{item.desc}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-300">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
            <span>EU CRA Full Compliance Deadline: Dec 11, 2027</span>
          </div>
        </nav>
      )}
    </header>
  );
}
