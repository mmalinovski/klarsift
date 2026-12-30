"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Play,
  Radio,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import type { ScanReport } from "@klarsift/shared";
import { humanizeError } from "@/lib/errors";
import type { KlarsiftEvent } from "@/lib/events";
import { useLiveEvents } from "@/lib/use-live-events";
import { Spinner } from "./Spinner";
import { InfoTip } from "./InfoTip";
import { SelectDropdown, type SelectOption } from "./SelectDropdown";
import { useToast } from "./ToastProvider";

const SORT_OPTIONS: SelectOption<"default" | "noise_cut" | "deps" | "reachable" | "status">[] = [
  { value: "default", label: "Featured", description: "Popular self-hosted projects first" },
  { value: "noise_cut", label: "Biggest Noise Cut", description: "Highest % of false alarms removed" },
  { value: "deps", label: "Most Packages", description: "Largest software supply chains" },
  { value: "reachable", label: "Most Real Alerts", description: "Highest reachable vulnerability count" },
  { value: "status", label: "Active / Done First", description: "Running and finished scans at top" },
];

export type RowStatus = "done" | "running" | "pending" | "failed";

export interface BenchmarkRowItem {
  owner: string;
  repo: string;
  category: string;
  hq: string;
  stack: string;
  status: RowStatus;
  error?: string;
  report: ScanReport | null;
}

const STATUS_CHIP: Record<RowStatus, { label: string; dot: string; classes: string }> = {
  done: {
    label: "Done",
    dot: "bg-emerald-400",
    classes: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  },
  running: {
    label: "Running",
    dot: "bg-sky-400",
    classes: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  pending: {
    label: "Pending",
    dot: "bg-amber-400/80",
    classes: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  failed: {
    label: "Failed",
    dot: "bg-rose-400",
    classes: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  },
};

function rowKey(owner: string, repo: string): string {
  return `${owner.toLowerCase()}/${repo.toLowerCase()}`;
}

type LangFilter = "all" | "js" | "python" | "go" | "rust" | "java";

function matchesLanguage(stack: string, lang: LangFilter): boolean {
  if (lang === "all") return true;
  const s = stack.toLowerCase();
  if (lang === "python") return s.includes("python");
  if (lang === "go") return /\bgo\b/.test(s);
  if (lang === "rust") return s.includes("rust");
  if (lang === "java") return s.includes("java") || s.includes("kotlin");
  // JS/TS
  return (
    s.includes("ts") ||
    s.includes("js") ||
    s.includes("node") ||
    s.includes("next") ||
    s.includes("vue") ||
    s.includes("react") ||
    s.includes("nest") ||
    s.includes("svelte") ||
    s.includes("astro")
  );
}

function inferStackLabel(lockfileType?: string | null): string {
  if (!lockfileType) return "Multi-Language";
  const lf = lockfileType.toLowerCase();
  if (lf === "go.sum") return "Go";
  if (lf === "cargo.lock") return "Rust";
  if (lf === "pom.xml" || lf.includes("gradle")) return "Java";
  if (lf === "uv.lock" || lf === "poetry.lock" || lf === "pipfile.lock" || lf === "requirements.txt") {
    return "Python";
  }
  return "JS / TS";
}

function dedupeRows(list: BenchmarkRowItem[]): BenchmarkRowItem[] {
  const seen = new Set<string>();
  const out: BenchmarkRowItem[] = [];
  for (const item of list) {
    const k = rowKey(item.owner, item.repo);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

export function BenchmarkTable({ initialRows }: { initialRows: BenchmarkRowItem[] }) {
  const { notify } = useToast();
  const [rows, setRows] = useState<BenchmarkRowItem[]>(() => dedupeRows(initialRows));
  const [batchRunning, setBatchRunning] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [changedKeys, setChangedKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RowStatus>("all");
  const [langFilter, setLangFilter] = useState<LangFilter>("all");
  const [sortBy, setSortBy] = useState<
    "default" | "noise_cut" | "deps" | "reachable" | "status"
  >("default");

  const localRunningRef = useRef<Set<string>>(new Set());
  const lastLiveToastRef = useRef<number>(0);

  const doneCount = rows.filter((r) => r.status === "done").length;
  const runningCount = rows.filter((r) => r.status === "running").length;
  const pendingCount = rows.filter((r) => r.status === "pending").length;
  const failedCount = rows.filter((r) => r.status === "failed").length;

  const aggregates = useMemo(() => {
    const doneRows = rows.filter((r) => r.report);
    let totalDeps = 0;
    let totalRaw = 0;
    let totalReach = 0;
    let secTxtCount = 0;
    for (const r of doneRows) {
      totalDeps += r.report!.metrics.totalComponents;
      totalRaw += r.report!.metrics.rawVulnCount;
      totalReach += r.report!.metrics.reachableVulnCount;
      if (r.report!.hygiene.hasSecurityTxt) secTxtCount++;
    }
    const overallCut = totalRaw > 0 ? Math.round(((totalRaw - totalReach) / totalRaw) * 100) : 0;
    return {
      scannedCount: doneRows.length,
      totalDeps,
      totalRaw,
      totalReach,
      overallCut,
      secTxtCount,
    };
  }, [rows]);

  const langCounts = useMemo(
    () => ({
      all: rows.length,
      js: rows.filter((r) => matchesLanguage(r.stack, "js")).length,
      python: rows.filter((r) => matchesLanguage(r.stack, "python")).length,
      go: rows.filter((r) => matchesLanguage(r.stack, "go")).length,
      rust: rows.filter((r) => matchesLanguage(r.stack, "rust")).length,
      java: rows.filter((r) => matchesLanguage(r.stack, "java")).length,
    }),
    [rows]
  );

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!matchesLanguage(r.stack, langFilter)) return false;
      if (!q) return true;
      return (
        `${r.owner}/${r.repo}`.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.stack.toLowerCase().includes(q) ||
        r.hq.toLowerCase().includes(q)
      );
    });

    if (sortBy === "default") return filtered;
    const statusOrder: Record<RowStatus, number> = {
      running: 0,
      done: 1,
      pending: 2,
      failed: 3,
    };
    return [...filtered].sort((a, b) => {
      if (sortBy === "status") return statusOrder[a.status] - statusOrder[b.status];
      if (sortBy === "noise_cut") {
        return (
          (b.report?.metrics.noiseReductionPct ?? -1) -
          (a.report?.metrics.noiseReductionPct ?? -1)
        );
      }
      if (sortBy === "deps") {
        return (
          (b.report?.metrics.totalComponents ?? -1) -
          (a.report?.metrics.totalComponents ?? -1)
        );
      }
      if (sortBy === "reachable") {
        return (
          (b.report?.metrics.reachableVulnCount ?? -1) -
          (a.report?.metrics.reachableVulnCount ?? -1)
        );
      }
      return 0;
    });
  }, [rows, searchQuery, statusFilter, langFilter, sortBy]);

  const flashChanged = useCallback((keys: string[]) => {
    if (keys.length === 0) return;
    setChangedKeys((prev) => new Set([...prev, ...keys]));
    setTimeout(() => {
      setChangedKeys((prev) => {
        const next = new Set(prev);
        keys.forEach((k) => next.delete(k));
        return next;
      });
    }, 2400);
  }, []);

  // Event-driven real-time updates via Server-Sent Events (/api/events)
  const handleLiveEvent = useCallback(
    (event: KlarsiftEvent) => {
      if (event.type === "connected") return;
      const k = rowKey(event.owner, event.repo);

      if (event.type === "scan:started") {
        setRows((prev) => {
          const exists = prev.some((r) => rowKey(r.owner, r.repo) === k);
          if (exists) {
            return prev.map((r) =>
              rowKey(r.owner, r.repo) === k ? { ...r, status: "running", error: undefined } : r
            );
          }
          return [
            {
              owner: event.owner,
              repo: event.repo,
              category: "Community Scanned",
              hq: "Public GitHub",
              stack: "Scanning...",
              status: "running",
              report: null,
            },
            ...prev,
          ];
        });
        flashChanged([k]);
      } else if (event.type === "scan:completed") {
        localRunningRef.current.delete(k);
        setRows((prev) => {
          const exists = prev.some((r) => rowKey(r.owner, r.repo) === k);
          if (exists) {
            return prev.map((r) =>
              rowKey(r.owner, r.repo) === k
                ? { ...r, status: "done", report: event.report, error: undefined }
                : r
            );
          }
          return [
            {
              owner: event.owner,
              repo: event.repo,
              category: "Community Scanned",
              hq: "Public GitHub",
              stack: inferStackLabel(event.report.hygiene?.lockfileType),
              status: "done",
              report: event.report,
            },
            ...prev,
          ];
        });
        flashChanged([k]);

        // Throttle live completion toasts so batch scans stay calm
        const now = Date.now();
        if (now - lastLiveToastRef.current > 3500) {
          lastLiveToastRef.current = now;
          notify({
            id: `live-done-${k}`,
            variant: "success",
            title: `${event.owner}/${event.repo} finished scanning`,
            description: `${event.report.metrics.noiseReductionPct}% false alarms cut (${event.report.metrics.rawVulnCount} raw → ${event.report.metrics.reachableVulnCount} reachable).`,
            actionLabel: "View report",
            actionHref: `/report/${encodeURIComponent(event.owner)}/${encodeURIComponent(event.repo)}`,
          });
        }
      } else if (event.type === "scan:failed") {
        localRunningRef.current.delete(k);
        setRows((prev) =>
          prev.map((r) =>
            rowKey(r.owner, r.repo) === k
              ? { ...r, status: r.report ? "done" : "failed", error: humanizeError(event.error) }
              : r
          )
        );
        flashChanged([k]);
      }
    },
    [flashChanged, notify]
  );

  const connectionState = useLiveEvents(handleLiveEvent);

  const syncFromServer = useCallback(
    async (manual = false) => {
      if (manual) setSyncing(true);
      try {
        const res = await fetch("/api/benchmark", { cache: "no-store" });
        if (!res.ok) {
          if (manual) {
            notify({
              variant: "error",
              title: "Couldn’t refresh benchmark",
              description: "The server didn’t respond in time. Try again in a moment.",
            });
          }
          return;
        }
        const data = (await res.json()) as { rows?: BenchmarkRowItem[] };
        if (!data.rows) return;

        const freshlyChanged: string[] = [];
        setRows((prev) => {
          const prevMap = new Map(prev.map((r) => [rowKey(r.owner, r.repo), r]));
          return dedupeRows(data.rows!).map((serverRow) => {
            const k = rowKey(serverRow.owner, serverRow.repo);
            const previous = prevMap.get(k);
            const effectiveStatus: RowStatus =
              localRunningRef.current.has(k) && serverRow.status !== "done"
                ? "running"
                : serverRow.status;

            if (
              previous &&
              (previous.status !== effectiveStatus ||
                previous.report?.scannedAt !== serverRow.report?.scannedAt)
            ) {
              freshlyChanged.push(k);
            }

            return { ...serverRow, status: effectiveStatus };
          });
        });

        if (freshlyChanged.length > 0) {
          flashChanged(freshlyChanged);
        }
        if (manual) {
          notify({
            id: "benchmark-refreshed",
            variant: "info",
            title: "Benchmark is up to date",
            description: `Showing ${data.rows.length} repositories.`,
          });
        }
      } catch {
        if (manual) {
          notify({
            variant: "error",
            title: "Connection issue",
            description: "Check your internet connection and try refreshing again.",
          });
        }
      } finally {
        if (manual) setSyncing(false);
      }
    },
    [flashChanged, notify]
  );

  // Re-sync gently only when tab wakes up from background
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncFromServer(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [syncFromServer]);

  async function scanSingle(owner: string, repo: string, forceRefresh = false) {
    const k = rowKey(owner, repo);
    localRunningRef.current.add(k);
    setRows((prev) =>
      prev.map((r) =>
        rowKey(r.owner, r.repo) === k ? { ...r, status: "running", error: undefined } : r
      )
    );
    flashChanged([k]);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl: `https://github.com/${owner}/${repo}`,
          forceRefresh,
        }),
      });
      let data: { report?: ScanReport; error?: string } = {};
      try {
        data = (await res.json()) as { report?: ScanReport; error?: string };
      } catch {
        // Handled below
      }
      localRunningRef.current.delete(k);

      if (!res.ok || !data.report) {
        const friendly = humanizeError(data.error, res.status);
        setRows((prev) =>
          prev.map((r) =>
            rowKey(r.owner, r.repo) === k
              ? { ...r, status: r.report ? "done" : "failed", error: friendly }
              : r
          )
        );
        flashChanged([k]);
        notify({
          variant: "error",
          title: `Couldn’t scan ${owner}/${repo}`,
          description: friendly,
        });
        return;
      }

      setRows((prev) =>
        prev.map((r) =>
          rowKey(r.owner, r.repo) === k
            ? { ...r, report: data.report!, status: "done", error: undefined }
            : r
        )
      );
      flashChanged([k]);
    } catch (err) {
      localRunningRef.current.delete(k);
      const friendly = humanizeError(err);
      setRows((prev) =>
        prev.map((r) =>
          rowKey(r.owner, r.repo) === k
            ? { ...r, status: r.report ? "done" : "failed", error: friendly }
            : r
        )
      );
      flashChanged([k]);
      notify({
        variant: "error",
        title: `Connection failed for ${owner}/${repo}`,
        description: friendly,
      });
    }
  }

  async function scanAllPending() {
    const targets = rows.filter((r) => r.status === "pending" || r.status === "failed");
    if (targets.length === 0) return;

    setBatchRunning(true);
    notify({
      variant: "info",
      title: `Scanning ${targets.length} remaining repo${targets.length === 1 ? "" : "s"}`,
      description: "Rows will flip to Done live as each scan finishes.",
    });

    try {
      for (const target of targets) {
        await scanSingle(target.owner, target.repo, false);
      }
    } finally {
      setBatchRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Aggregate Stats Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">Repositories Scanned</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-100">
            {aggregates.scannedCount} / {rows.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {aggregates.totalDeps.toLocaleString("en-US")} packages inventoried in SBOMs
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">Raw → Reachable Alerts</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-sky-400">
            {aggregates.totalRaw.toLocaleString("en-US")} →{" "}
            {aggregates.totalReach.toLocaleString("en-US")}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {(aggregates.totalRaw - aggregates.totalReach).toLocaleString("en-US")} false alarms
            filtered out
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">Average False-Alarm Cut</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400">
            {aggregates.overallCut}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Proved unreachable straight from source code
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">Have security.txt</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-400">
            {aggregates.secTxtCount} / {aggregates.scannedCount || 1}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Almost all self-hosted apps still miss this file
          </div>
        </div>
      </div>

      {/* Filter Chips + Live Connection Status + Search / Sort */}
      <search className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`min-h-[34px] rounded-full border px-3 py-1 font-mono transition ${
              statusFilter === "all"
                ? "border-slate-500 bg-slate-800 text-slate-100"
                : "border-slate-800 bg-[#10131b] text-slate-400 hover:text-slate-200"
            }`}
          >
            All ({rows.length})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "done" ? "all" : "done")}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 font-mono transition ${
              statusFilter === "done"
                ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Done ({doneCount})
          </button>

          {runningCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "running" ? "all" : "running")}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 font-mono transition ${
                statusFilter === "running"
                  ? "border-sky-400 bg-sky-500/25 text-sky-200"
                  : "border-sky-500/40 bg-sky-500/15 text-sky-300"
              }`}
            >
              <Spinner size="xs" label="Scans running" />
              Running ({runningCount})
            </button>
          )}

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 font-mono transition ${
                statusFilter === "pending"
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400/80" aria-hidden="true" />
              Pending ({pendingCount})
            </button>
          )}

          {failedCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "failed" ? "all" : "failed")}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 font-mono transition ${
                statusFilter === "failed"
                  ? "border-rose-400 bg-rose-500/20 text-rose-200"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" aria-hidden="true" />
              Failed ({failedCount})
            </button>
          )}

          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#10131b] px-2.5 py-1 text-[11px] text-slate-400"
            title="Live event stream updates rows automatically when scans start or finish"
          >
            {connectionState === "connected" ? (
              <>
                <Radio className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                <span>Live updates on</span>
              </>
            ) : (
              <>
                <Spinner size="xs" label="Connecting to live updates" />
                <span>{connectionState === "connecting" ? "Connecting..." : "Reconnecting..."}</span>
              </>
            )}
          </span>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <label htmlFor="benchmark-search" className="sr-only">
              Search repositories by name, category, or stack
            </label>
            <input
              id="benchmark-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search repo or category..."
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="min-h-[40px] w-full rounded-lg border border-slate-800 bg-[#10131b] py-1.5 pr-3 pl-9 text-base text-slate-200 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-xs"
            />
          </div>

          <div className="flex items-center gap-2">
            <SelectDropdown
              ariaLabel="Sort repositories"
              prefix="Sort:"
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={(v) => setSortBy(v)}
              className="min-w-[200px] flex-1 sm:flex-none"
            />

            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncFromServer(true)}
              aria-label="Refresh benchmark list"
              title="Refresh benchmark list"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-800 bg-[#10131b] text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50"
            >
              {syncing ? (
                <Spinner size="xs" label="Refreshing" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {(pendingCount > 0 || failedCount > 0) && (
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => void scanAllPending()}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
              >
                {batchRunning ? (
                  <>
                    <Spinner size="xs" label="Scanning remaining repositories" />
                    <span>Scanning...</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>Retry Remaining</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </search>

      {/* 5-Language Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label="Filter by programming language">
        {(
          [
            { id: "all", label: "All Languages" },
            { id: "js", label: "JS / TS" },
            { id: "python", label: "Python" },
            { id: "go", label: "Go" },
            { id: "rust", label: "Rust" },
            { id: "java", label: "Java" },
          ] as const
        ).map((lang) => {
          const active = langFilter === lang.id;
          return (
            <button
              key={lang.id}
              type="button"
              onClick={() => setLangFilter(active && lang.id !== "all" ? "all" : lang.id)}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                active
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                  : "border-slate-800 bg-[#10131b] text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <span>{lang.label}</span>
              <span className="font-mono text-[11px] opacity-75">({langCounts[lang.id]})</span>
            </button>
          );
        })}
      </div>

      {/* Empty Search / Filter State */}
      {visibleRows.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-8 text-center">
          <p className="text-sm font-medium text-slate-200">No repositories match those filters</p>
          <p className="mt-1 text-xs text-slate-400">
            Try clearing your search or switching back to all statuses and languages.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
              setLangFilter("all");
            }}
            className="mt-4 inline-flex min-h-[38px] items-center rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-medium text-sky-300 transition hover:border-sky-500/50"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="benchmark-table-caption"
          className="vex-table-wrapper"
        >
          <table className="vex-table">
            <caption id="benchmark-table-caption" className="sr-only">
              EU Cyber Resilience Act readiness benchmark for self-hosted JavaScript and TypeScript
              repositories
            </caption>
            <thead>
              <tr>
                <th>Repository</th>
                <th>Status</th>
                <th>
                  Packages
                  <InfoTip
                    label="What are Packages?"
                    title="Total Open-Source Ingredients (SBOM)"
                    text="Every third-party open-source library found in this repo's lockfile across JS/TS, Python, Go, Rust, and Java."
                  />
                </th>
                <th>
                  Raw → Real Alerts
                  <InfoTip
                    label="What is Raw vs Real Alerts?"
                    title="False Alarms vs. Real Risks"
                    text="Raw = every security alert a standard scanner dumps from the lockfile. Real = only vulnerabilities inside packages actually imported by production code."
                  />
                </th>
                <th>
                  Noise Cut
                  <InfoTip
                    label="What is Noise Cut?"
                    title="False Alarms Eliminated"
                    text="Percentage of dependency CVEs proven to be dev-only, test-only, type-only, or never imported at runtime."
                  />
                </th>
                <th>
                  SECURITY.md
                  <InfoTip
                    label="What is SECURITY.md?"
                    title="Vulnerability Disclosure Policy"
                    text="A public file telling researchers how to safely report security bugs to your team — required under EU CRA vulnerability handling rules."
                  />
                </th>
                <th>
                  security.txt
                  <InfoTip
                    label="What is security.txt?"
                    title="RFC 9116 Standard Contact File"
                    text="A machine-readable file at /.well-known/security.txt listing your security contact email and policy URL so automated tools and researchers can reach you fast."
                  />
                </th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const k = rowKey(row.owner, row.repo);
                const rep = row.report;
                const chip = STATUS_CHIP[row.status];
                const isRecentlyChanged = changedKeys.has(k);
                const href = `/report/${encodeURIComponent(row.owner)}/${encodeURIComponent(row.repo)}`;

                return (
                  <tr
                    key={k}
                    className={
                      isRecentlyChanged ? "bg-sky-500/10 transition-colors duration-700" : ""
                    }
                  >
                    <th scope="row" className="font-mono text-xs text-slate-100">
                      <div>
                        {row.owner}/{row.repo}
                      </div>
                      <div className="mt-0.5 font-sans text-[11px] font-normal text-slate-500">
                        {row.category} · {row.hq}
                      </div>
                    </th>
                    <td data-label="Status">
                      <span
                        title={row.error || chip.label}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all ${chip.classes}`}
                      >
                        {row.status === "running" ? (
                          <Spinner size="xs" label={`Scanning ${row.owner}/${row.repo}`} />
                        ) : (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${chip.dot}`}
                            aria-hidden="true"
                          />
                        )}
                        <span>{chip.label}</span>
                      </span>
                    </td>
                    <td data-label="Packages" className="font-mono text-xs text-slate-300">
                      {rep ? rep.metrics.totalComponents.toLocaleString("en-US") : "—"}
                    </td>
                    <td
                      data-label="Raw → Real Alerts"
                      className="whitespace-nowrap font-mono text-xs"
                    >
                      {rep ? (
                        <span>
                          <span className="text-slate-400">{rep.metrics.rawVulnCount}</span>
                          {" → "}
                          <span
                            className={
                              rep.metrics.reachableVulnCount > 0
                                ? "font-semibold text-rose-400"
                                : "font-semibold text-emerald-400"
                            }
                          >
                            {rep.metrics.reachableVulnCount}
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td data-label="Noise Cut" className="font-mono text-xs">
                      {rep ? (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                          {rep.metrics.noiseReductionPct}%
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td data-label="SECURITY.md">
                      {rep ? (
                        rep.hygiene.hasSecurityMd ? (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-400"
                            aria-label="Present"
                          />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-400" aria-label="Missing" />
                        )
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                    <td data-label="security.txt">
                      {rep ? (
                        rep.hygiene.hasSecurityTxt ? (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-400"
                            aria-label="Present"
                          />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-400" aria-label="Missing" />
                        )
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                    <td data-label="Action">
                      <div className="flex items-center gap-1.5">
                        {rep ? (
                          <>
                            <Link
                              href={href}
                              className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#090b10] px-3 py-1 text-xs font-medium text-sky-300 transition hover:border-sky-500/60"
                            >
                              <span>Open Report</span>
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                            <button
                              type="button"
                              disabled={row.status === "running"}
                              aria-label={`Rescan ${row.owner}/${row.repo}`}
                              title="Run a fresh scan"
                              onClick={() => void scanSingle(row.owner, row.repo, true)}
                              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-800 bg-[#090b10] text-slate-400 transition hover:text-slate-200 disabled:opacity-40"
                            >
                              {row.status === "running" ? (
                                <Spinner size="xs" label="Rescanning" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={row.status === "running"}
                            onClick={() => void scanSingle(row.owner, row.repo, false)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-60"
                          >
                            {row.status === "running" && <Spinner size="xs" label="Scanning" />}
                            <span>
                              {row.status === "running"
                                ? "Scanning..."
                                : row.status === "failed"
                                  ? "Try Again"
                                  : "Scan Now"}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
