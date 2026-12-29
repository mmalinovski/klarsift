"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  dotClass?: string;
}

interface SelectDropdownProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  prefix?: string;
  size?: "sm" | "md";
  align?: "left" | "right";
  className?: string;
}

/**
 * Sleek, brand-matched, keyboard-accessible custom dropdown replacing raw OS <select> menus.
 */
export function SelectDropdown<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
  size = "md",
  align = "left",
  className = "",
}: SelectDropdownProps<T>) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [activeIdx, setActiveIdx] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    if (idx >= 0) setActiveIdx(idx);
  }, [value, options]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((prev) => (prev + 1) % options.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((prev) => (prev - 1 + options.length) % options.length);
      } else if (e.key === "Home") {
        e.preventDefault();
        setActiveIdx(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setActiveIdx(options.length - 1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const opt = options[activeIdx];
        if (opt) {
          onChange(opt.value);
          setOpen(false);
          buttonRef.current?.focus();
        }
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, activeIdx, options, onChange]);

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next && buttonRef.current && typeof window !== "undefined") {
              const rect = buttonRef.current.getBoundingClientRect();
              const spaceBelow = window.innerHeight - rect.bottom;
              setDropUp(spaceBelow < 240 && rect.top > spaceBelow);
            }
            return next;
          });
        }}
        className={`inline-flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-700/90 bg-[#10131b] text-left font-medium text-slate-200 transition hover:border-sky-500/60 hover:text-slate-100 focus-visible:border-sky-400 ${
          size === "sm" ? "min-h-[36px] px-3 py-1.5 text-xs" : "min-h-[40px] px-3.5 py-2 text-xs"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selected?.dotClass && (
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${selected.dotClass}`}
              aria-hidden="true"
            />
          )}
          {prefix && <span className="text-slate-400">{prefix}</span>}
          <span className="truncate">{selected?.label}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180 text-sky-400" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className={`vex-dropdown-menu absolute z-40 max-h-60 min-w-[210px] overflow-y-auto rounded-xl border border-slate-700 bg-[#10131b] p-1.5 shadow-2xl shadow-black/50 ${
            dropUp ? "bottom-full mb-1.5" : "mt-1.5"
          } ${align === "right" ? "right-0" : "left-0"}`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isFocused = idx === activeIdx;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className={`flex cursor-pointer items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-xs transition ${
                  isSelected
                    ? "bg-sky-500/15 font-semibold text-sky-300"
                    : isFocused
                      ? "bg-slate-800/90 text-slate-100"
                      : "text-slate-300 hover:bg-slate-800/70"
                }`}
              >
                <div className="flex min-w-0 items-start gap-2">
                  {opt.dotClass && (
                    <span
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="truncate">{opt.label}</div>
                    {opt.description && (
                      <div className="mt-0.5 text-[11px] font-normal text-slate-400">
                        {opt.description}
                      </div>
                    )}
                  </div>
                </div>
                {isSelected && (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
