"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";

interface InfoTipProps {
  /** Short accessible topic name, e.g. "What is OpenVEX?" */
  label: string;
  /** Plain-English explanation shown inside the tooltip */
  text: string;
  /** Optional short title displayed bold at the top of the popover */
  title?: string;
}

/**
 * Accessible Toggletip / Tooltip:
 * - Works on hover, keyboard focus, AND click/tap (mobile + screen readers).
 * - Uses native top-layer popover so it is never clipped by cards or tables.
 * - Hoverable (WCAG 1.4.13) and dismissible with Escape or outside click.
 */
export function InfoTip({ label, text, title }: InfoTipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const clearTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const computePosition = () => {
    const btn = triggerRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 24);
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
    // Prefer above trigger; flip below if near top of viewport
    const preferTop = rect.top > 150;
    const top = preferTop ? rect.top - 10 : rect.bottom + 10;
    setPos({ top, left });
    if (popRef.current) {
      popRef.current.dataset.placement = preferTop ? "top" : "bottom";
    }
  };

  const showTip = () => {
    clearTimer();
    computePosition();
    setOpen(true);
    const el = popRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
    if (el?.showPopover) {
      try {
        if (!el.matches(":popover-open")) el.showPopover();
      } catch {
        // Ignore if already open or unsupported
      }
    }
  };

  const hideTipSoon = () => {
    clearTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
      const el = popRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
      if (el?.hidePopover) {
        try {
          if (el.matches(":popover-open")) el.hidePopover();
        } catch {
          // Ignore
        }
      }
    }, 130);
  };

  const hideTipNow = () => {
    clearTimer();
    setOpen(false);
    const el = popRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (el?.hidePopover) {
      try {
        if (el.matches(":popover-open")) el.hidePopover();
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hideTipNow();
    };
    const onScrollOrResize = () => computePosition();
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !popRef.current?.contains(target)
      ) {
        hideTipNow();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    document.addEventListener("mousedown", onOutsideClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
      document.removeEventListener("mousedown", onOutsideClick);
    };
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  return (
    <span className="inline-flex items-center align-middle">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onMouseEnter={showTip}
        onMouseLeave={hideTipSoon}
        onFocus={showTip}
        onBlur={hideTipSoon}
        onClick={(e) => {
          e.stopPropagation();
          if (open) hideTipNow();
          else showTip();
        }}
        className="ml-1 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:text-sky-400 focus-visible:text-sky-400"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <div
        ref={popRef}
        id={id}
        role="tooltip"
        popover="manual"
        onMouseEnter={clearTimer}
        onMouseLeave={hideTipSoon}
        style={
          pos
            ? {
                position: "fixed",
                top: `${pos.top}px`,
                left: `${pos.left}px`,
                margin: 0,
                inset: `${pos.top}px auto auto ${pos.left}px`,
              }
            : undefined
        }
        className={`vex-tooltip-box z-50 w-72 max-w-[calc(100vw-24px)] rounded-xl border border-slate-700 bg-[#10131b] p-3 text-left text-xs leading-relaxed text-slate-200 shadow-2xl shadow-black/50 ${
          open ? "block" : "hidden"
        }`}
      >
        {title && <p className="mb-1 font-semibold text-slate-100">{title}</p>}
        <p className="font-normal text-slate-300">{text}</p>
      </div>
    </span>
  );
}
