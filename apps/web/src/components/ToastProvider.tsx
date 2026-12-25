"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastInput {
  id?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}

interface ToastItem extends Required<Pick<ToastInput, "id" | "title" | "variant" | "durationMs">> {
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  notify: (input: ToastInput) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; icon: typeof Info; iconColor: string }
> = {
  success: {
    border: "border-emerald-500/40",
    icon: CheckCircle2,
    iconColor: "text-emerald-400",
  },
  error: {
    border: "border-rose-500/45",
    icon: XCircle,
    iconColor: "text-rose-400",
  },
  warning: {
    border: "border-amber-500/45",
    icon: AlertTriangle,
    iconColor: "text-amber-400",
  },
  info: {
    border: "border-sky-500/40",
    icon: Info,
    iconColor: "text-sky-400",
  },
};

function announceForAssistiveTech(
  message: string,
  hasAction: boolean,
  setLiveMessage: (msg: string) => void
) {
  const full = hasAction ? `${message} Actions available.` : message;
  const doc = document as Document & { ariaNotify?: (msg: string, opts?: { priority?: string }) => void };
  if (typeof doc.ariaNotify === "function") {
    try {
      doc.ariaNotify(full, { priority: "normal" });
      return;
    } catch {
      // Fall back to live region below
    }
  }
  setLiveMessage("");
  requestAnimationFrame(() => setLiveMessage(full));
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [liveMessage, setLiveMessage] = useState("");
  const stackRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pausedIdsRef = useRef<Set<string>>(new Set());

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      pausedIdsRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer]
  );

  const scheduleDismiss = useCallback(
    (id: string, durationMs: number) => {
      clearTimer(id);
      if (durationMs <= 0) return;
      const timer = setTimeout(() => {
        if (pausedIdsRef.current.has(id)) return;
        dismiss(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [clearTimer, dismiss]
  );

  const notify = useCallback(
    (input: ToastInput): string => {
      const id = input.id || `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const variant: ToastVariant = input.variant || "info";
      const durationMs =
        input.durationMs !== undefined ? input.durationMs : variant === "error" ? 7500 : 4800;

      const item: ToastItem = {
        id,
        title: input.title,
        description: input.description,
        variant,
        durationMs,
        actionLabel: input.actionLabel,
        actionHref: input.actionHref,
        onAction: input.onAction,
      };

      setToasts((prev) => {
        const withoutSame = prev.filter((t) => t.id !== id);
        return [...withoutSame.slice(-3), item];
      });

      scheduleDismiss(id, durationMs);

      const spoken = input.description ? `${input.title}. ${input.description}` : input.title;
      announceForAssistiveTech(
        spoken,
        Boolean(input.actionLabel && (input.actionHref || input.onAction)),
        setLiveMessage
      );

      return id;
    },
    [scheduleDismiss]
  );

  // Sync top-layer manual popover state whenever toasts appear/clear
  useEffect(() => {
    const el = stackRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el || typeof el.showPopover !== "function" || typeof el.hidePopover !== "function") {
      return;
    }
    try {
      if (toasts.length > 0) {
        if (!el.matches(":popover-open")) {
          el.showPopover();
        }
      } else if (el.matches(":popover-open")) {
        el.hidePopover();
      }
    } catch {
      // Safe fallback to fixed positioning when popover API is unavailable
    }
  }, [toasts.length]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}

      {/* Pre-mounted accessible live region fallback for browsers without ariaNotify() */}
      <p className="sr-only">Screen reader notifications</p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </div>

      {/* Top-layer manual popover toast region */}
      <div
        ref={stackRef}
        role="region"
        aria-label="Notifications"
        {...({ popover: "manual" } as Record<string, string>)}
        className={`vex-toast-stack ${toasts.length === 0 ? "pointer-events-none" : ""}`}
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              onMouseEnter={() => {
                pausedIdsRef.current.add(toast.id);
                clearTimer(toast.id);
              }}
              onMouseLeave={() => {
                pausedIdsRef.current.delete(toast.id);
                scheduleDismiss(toast.id, Math.min(toast.durationMs, 3500));
              }}
              onFocusCapture={() => {
                pausedIdsRef.current.add(toast.id);
                clearTimer(toast.id);
              }}
              onBlurCapture={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  pausedIdsRef.current.delete(toast.id);
                  scheduleDismiss(toast.id, Math.min(toast.durationMs, 3500));
                }
              }}
              className={`vex-toast pointer-events-auto flex w-full items-start gap-3 rounded-xl border bg-[#10131b] p-3.5 shadow-xl ${style.border}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-left">
                <p className="text-sm font-medium leading-snug text-slate-100">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                    {toast.description}
                  </p>
                )}
                {toast.actionLabel && toast.actionHref && (
                  <Link
                    href={toast.actionHref}
                    onClick={() => dismiss(toast.id)}
                    className="mt-2 inline-flex items-center text-xs font-medium text-sky-400 hover:underline"
                  >
                    {toast.actionLabel} →
                  </Link>
                )}
                {toast.actionLabel && !toast.actionHref && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismiss(toast.id);
                    }}
                    className="mt-2 inline-flex items-center text-xs font-medium text-sky-400 hover:underline"
                  >
                    {toast.actionLabel}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      notify: () => "",
      dismiss: () => {},
    };
  }
  return ctx;
}
