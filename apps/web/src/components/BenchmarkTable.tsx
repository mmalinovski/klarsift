"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Play, Radio, RefreshCw, Search, XCircle } from "lucide-react";
import type { ScanReport } from "@vexline/shared";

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
    dot: "bg-sky-400 animate-pulse",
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

export function BenchmarkTable({ initialRows }: { initialRows: BenchmarkRowItem[] }) {
  const [rows, setRows] = useState<BenchmarkRowItem[]>(initialRows);
  const [batchRunning, setBatchRunning] = useState(false);
  const [changedKeys, setChangedKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | RowStatus>("all");
  const [sortBy, setSortBy] = useState<"default" | "noise_cut" | "deps" | "reachable" | "status">("default");
  const localRunningRef = useRef<Set<string>>(new Set());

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

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        `${r.owner}/${r.repo}`.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.stack.toLowerCase().includes(q)
      );
    });

    if (sortBy === "default") return filtered;
    const statusOrder: Record<RowStatus, number> = { running: 0, done: 1, pending: 2, failed: 3 };
    return [...filtered].sort((a, b) => {
      if (sortBy === "status") return statusOrder[a.status] - statusOrder[b.status];
      if (sortBy === "noise_cut") {
        return (b.report?.metrics.noiseReductionPct ?? -1) - (a.report?.metrics.noiseReductionPct ?? -1);
      }
      if (sortBy === "deps") {
        return (b.report?.metrics.totalComponents ?? -1) - (a.report?.metrics.totalComponents ?? -1);
      }
      if (sortBy === "reachable") {
        return (b.report?.metrics.reachableVulnCount ?? -1) - (a.report?.metrics.reachableVulnCount ?? -1);
      }
      return 0;
    });
  }, [rows, searchQuery, statusFilter, sortBy]);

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

  const syncFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/benchmark", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { rows?: BenchmarkRowItem[] };
      if (!data.rows) return;

      const freshlyChanged: string[] = [];
      setRows((prev) => {
        const prevMap = new Map(prev.map((r) => [rowKey(r.owner, r.repo), r]));
        return data.rows!.map((serverRow) => {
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
    } catch {
      // Silent retry on next poll
    }
  }, [flashChanged]);

  useEffect(() => {
    const intervalMs = runningCount > 0 || batchRunning ? 3000 : 10000;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void syncFromServer();
    }, intervalMs);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") void syncFromServer();
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [runningCount, batchRunning, syncFromServer]);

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
      const data = (await res.json()) as { report?: ScanReport; error?: string };
      localRunningRef.current.delete(k);

      if (!res.ok || !data.report) {
        setRows((prev) =>
          prev.map((r) =>
            rowKey(r.owner, r.repo) === k
              ? { ...r, status: "failed", error: data.error || `HTTP ${res.status}` }
              : r
          )
        );
        flashChanged([k]);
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
    } catch {
      localRunningRef.current.delete(k);
      setRows((prev) =>
        prev.map((r) =>
          rowKey(r.owner, r.repo) === k
            ? { ...r, status: "failed", error: "Network error" }
            : r
        )
      );
      flashChanged([k]);
    }
  }

  async function scanAllPending() {
    setBatchRunning(true);
    try {
      const targets = rows.filter((r) => r.status === "pending" || r.status === "failed");
      for (const target of targets) {
        await scanSingle(target.owner, target.repo, false);
      }
    } finally {
      setBatchRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Aggregate Industry Stats Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs text-slate-400">Repos Benchmarked</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-100">
            {aggregates.scannedCount} / {rows.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {aggregates.totalDeps.toLocaleString("en-US")} total SBOM components
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs text-slate-400">Total Raw → Reachable CVEs</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-sky-400">
            {aggregates.totalRaw.toLocaleString("en-US")} →{" "}
            {aggregates.totalReach.toLocaleString("en-US")}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {(aggregates.totalRaw - aggregates.totalReach).toLocaleString("en-US")} unreachable CVEs pruned
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs text-slate-400">Aggregate Noise Cut</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400">
            {aggregates.overallCut}%
          </div>
          <div className="mt-1 text-xs text-slate-500">Zero-install TS AST + graph pruning</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs text-slate-400">RFC 9116 security.txt</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-400">
            {aggregates.secTxtCount} / {aggregates.scannedCount || 1}
          </div>
          <div className="mt-1 text-xs text-slate-500">Most self-hosted apps miss security.txt</div>
        </div>
      </div>

      {/* Controls: Status Chips + Search + Queue Button */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`rounded-full border px-2.5 py-1 font-mono transition ${
              statusFilter === "all"
                ? "border-slate-500 bg-slate-800 text-slate-100"
                : "border-slate-800 bg-[#10131b] text-slate-400 hover:text-slate-200"
            }`}
          >
            All: {rows.length}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "done" ? "all" : "done")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono transition ${
              statusFilter === "done"
                ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Done: {doneCount}
          </button>
          {runningCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 font-mono text-sky-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" aria-hidden="true" />
              Running: {runningCount}
            </span>
          )}
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "pending" ? "all" : "pending")}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono transition ${
                statusFilter === "pending"
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400/80" aria-hidden="true" />
              Pending: {pendingCount}
            </button>
          )}
          {failedCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-rose-300">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" aria-hidden="true" />
              Failed: {failedCount}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Radio className="h-3 w-3 text-emerald-500/70" aria-hidden="true" />
            <span>Auto-syncing</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <label htmlFor="benchmark-search" className="sr-only">
              Filter benchmark repositories
            </label>
            <input
              id="benchmark-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter repo or category..."
              className="w-full rounded-lg border border-slate-800 bg-[#10131b] py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <label htmlFor="benchmark-sort" className="sr-only">
            Sort benchmark table
          </label>
          <select
            id="benchmark-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-slate-800 bg-[#10131b] px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value="default">Sort: Featured</option>
            <option value="noise_cut">Sort: Highest Noise Cut</option>
            <option value="deps">Sort: Most SBOM Deps</option>
            <option value="reachable">Sort: Most Reachable CVEs</option>
            <option value="status">Sort: Running / Done First</option>
          </select>

          {(pendingCount > 0 || failedCount > 0) && (
            <button
              type="button"
              disabled={batchRunning}
              onClick={() => void scanAllPending()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>{batchRunning ? "Scanning queue..." : "Scan Pending"}</span>
            </button>
          )}
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="benchmark-table-caption"
        className="vex-table-wrapper"
      >
        <table className="vex-table">
          <caption id="benchmark-table-caption" className="sr-only">
            EU Cyber Resilience Act readiness benchmark for self-hosted JS/TS repositories
          </caption>
          <thead>
            <tr>
              <th>Repository</th>
              <th>Status</th>
              <th>SBOM Deps</th>
              <th>Raw → Reachable CVEs</th>
              <th>Noise Cut</th>
              <th>SECURITY.md</th>
              <th>security.txt</th>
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
                  className={isRecentlyChanged ? "bg-sky-500/10 transition-colors duration-700" : ""}
                >
                  <th scope="row" className="font-mono text-xs text-slate-100">
                    <div>
                      {row.owner}/{row.repo}
                    </div>
                    <div className="mt-0.5 font-sans text-[11px] font-normal text-slate-500">
                      {row.category} • {row.hq}
                    </div>
                  </th>
                  <td data-label="Status">
                    <span
                      title={row.error || chip.label}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all ${chip.classes}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${chip.dot}`} aria-hidden="true" />
                      <span>{chip.label}</span>
                    </span>
                  </td>
                  <td data-label="SBOM Deps" className="font-mono text-xs text-slate-300">
                    {rep ? rep.metrics.totalComponents.toLocaleString("en-US") : "—"}
                  </td>
                  <td data-label="Raw → Reachable CVEs" className="whitespace-nowrap font-mono text-xs">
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
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="Present" />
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
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="Present" />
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
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-[#090b10] px-2.5 py-1 text-xs text-sky-300 transition hover:border-sky-500/60"
                          >
                            <span>View Report</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            disabled={row.status === "running"}
                            aria-label={`Rescan ${row.owner}/${row.repo}`}
                            onClick={() => void scanSingle(row.owner, row.repo, true)}
                            className="rounded-md border border-slate-800 bg-[#090b10] p-1 text-slate-400 transition hover:text-slate-200 disabled:opacity-40"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${row.status === "running" ? "animate-spin" : ""}`}
                              aria-hidden="true"
                            />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={row.status === "running"}
                          onClick={() => void scanSingle(row.owner, row.repo, false)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
                        >
                          <span>
                            {row.status === "running"
                              ? "Scanning..."
                              : row.status === "failed"
                                ? "Retry"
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
    </div>
  );
}
