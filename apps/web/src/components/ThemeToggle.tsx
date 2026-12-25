"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "color-scheme";

function getMeta(): HTMLMetaElement | null {
  return document.querySelector('meta[name="color-scheme"]');
}

function getSystemScheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyScheme(value: string | null) {
  const meta = getMeta();
  if (!meta) return;
  meta.content = value === "light" || value === "dark" ? value : "light dark";
}

export function ThemeToggle() {
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        applyScheme(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function handleToggle() {
    const meta = getMeta();
    const currentContent = meta?.content || "light dark";
    const system = getSystemScheme();
    const rendered: "light" | "dark" =
      currentContent === "light" || currentContent === "dark" ? currentContent : system;

    const target: "light" | "dark" = rendered === "dark" ? "light" : "dark";

    if (target === system) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Storage blocked; still update current page
      }
      applyScheme(null);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // Storage blocked; still update current page
      }
      applyScheme(target);
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="vex-theme-toggle inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/70 text-slate-300 transition hover:border-sky-500/60 hover:text-sky-400 sm:h-8 sm:w-8"
    >
      <span className="vex-icon-to-light flex items-center justify-center">
        <Sun className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Switch to light theme</span>
      </span>
      <span className="vex-icon-to-dark flex items-center justify-center">
        <Moon className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Switch to dark theme</span>
      </span>
    </button>
  );
}
