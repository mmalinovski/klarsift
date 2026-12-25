"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { useToast } from "./ToastProvider";

interface CopyCodeCardProps {
  icon: ReactNode;
  title: string;
  subtitle: string;
  code: string;
  copyLabel: string;
}

export function CopyCodeCard({
  icon,
  title,
  subtitle,
  code,
  copyLabel,
}: CopyCodeCardProps) {
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      notify({
        id: `copy-${copyLabel}`,
        variant: "success",
        title: `Copied ${copyLabel}`,
        description: "Paste it right into your terminal or GitHub workflow.",
        durationMs: 3000,
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify({
        variant: "error",
        title: "Couldn’t access clipboard",
        description: "Select the text manually and press Copy.",
      });
    }
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-800 bg-[#10131b] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            {icon}
            <h2>{title}</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090b10] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      <pre className="mt-4 overflow-x-auto rounded-lg border border-slate-800 bg-[#090b10] p-4 font-mono text-xs leading-relaxed text-slate-200">
        {code}
      </pre>
    </section>
  );
}
