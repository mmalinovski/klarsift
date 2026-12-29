"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Info,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  generateEnisaArticle14Pack,
  generateSecurityMd,
  generateSecurityTxt,
  type PackageFinding,
  type ScanReport,
} from "@vexline/shared";
import { humanizeError } from "@/lib/errors";
import { useLiveEvents } from "@/lib/use-live-events";
import { Spinner } from "./Spinner";
import { InfoTip } from "./InfoTip";
import { useToast } from "./ToastProvider";
import { WaitlistBar } from "./WaitlistBar";

type TabId = "reachable" | "pruned" | "sbom" | "hygiene" | "enisa";

const SEVERITY_STYLE: Record<string, string> = {
  CRITICAL: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  HIGH: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  MODERATE: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  LOW: "border-slate-600/50 bg-slate-800 text-slate-300",
  UNKNOWN: "border-slate-700 bg-slate-900 text-slate-400",
};

const TIER_LABEL: Record<PackageFinding["tier"], { text: string; badge: string }> = {
  reachable: {
    text: "Used in production code",
    badge: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  },
  proven_absent_dev: {
    text: "Not shipped (dev-only tool)",
    badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  proven_absent_type_only: {
    text: "Not shipped (TypeScript types only)",
    badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  statically_unreachable: {
    text: "Not imported by app code",
    badge: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  },
};

export function ReportCockpit({ report }: { report: ScanReport }) {
  const router = useRouter();
  const { notify } = useToast();
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<TabId>("reachable");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [sbomFilter, setSbomFilter] = useState("");
  const [rescanning, setRescanning] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastScannedAtRef = useRef(report.scannedAt);

  useEffect(() => {
    lastScannedAtRef.current = report.scannedAt;
  }, [report.scannedAt]);

  // Real-time SSE sync: if this repo is rescanned in another tab or worker, refresh automatically!
  useLiveEvents(
    useCallback(
      (event) => {
        if (
          event.type === "scan:completed" &&
          event.owner.toLowerCase() === report.owner.toLowerCase() &&
          event.repo.toLowerCase() === report.repo.toLowerCase() &&
          event.report.scannedAt !== lastScannedAtRef.current
        ) {
          lastScannedAtRef.current = event.report.scannedAt;
          notify({
            id: `report-updated-${report.owner}-${report.repo}`,
            variant: "info",
            title: "Fresh scan received",
            description: "Updating this report with the latest commit results.",
          });
          router.refresh();
        }
      },
      [notify, report.owner, report.repo, router]
    )
  );

  const reachableFindings = useMemo(
    () => report.findings.filter((f) => f.tier === "reachable"),
    [report.findings]
  );
  const prunedFindings = useMemo(
    () => report.findings.filter((f) => f.tier !== "reachable"),
    [report.findings]
  );

  const filteredComponents = useMemo(() => {
    const q = sbomFilter.trim().toLowerCase();
    const list = q
      ? report.components.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.version.toLowerCase().includes(q) ||
            (c.license || "").toLowerCase().includes(q)
        )
      : report.components;
    return list.slice(0, 250);
  }, [report.components, sbomFilter]);

  const securityMd = useMemo(
    () => generateSecurityMd(report.owner, report.repo),
    [report.owner, report.repo]
  );
  const securityTxt = useMemo(
    () => generateSecurityTxt(report.owner, report.repo, report.scannedAt),
    [report.owner, report.repo, report.scannedAt]
  );
  const enisaPack = useMemo(() => generateEnisaArticle14Pack(report), [report]);

  // Keyboard triage shortcuts (J / K to navigate findings)
  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey
      ) {
        return;
      }
      const list =
        activeTab === "reachable"
          ? reachableFindings
          : activeTab === "pruned"
            ? prunedFindings
            : [];
      if (list.length === 0) return;
      if (e.key === "j") {
        setSelectedIndex((prev) => Math.min(list.length - 1, prev + 1));
      } else if (e.key === "k") {
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, reachableFindings, prunedFindings]);

  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "reachable", label: "Real Alerts to Fix", count: report.metrics.reachableVulnCount },
    { id: "pruned", label: "Filtered False Alarms", count: report.metrics.prunedVulnCount },
    { id: "sbom", label: "Software Inventory (SBOM)", count: report.metrics.totalComponents },
    { id: "hygiene", label: "Quick CRA Fixes" },
    { id: "enisa", label: "24h ENISA Pack", count: report.metrics.reachableKevCount || undefined },
  ];

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    else return;

    e.preventDefault();
    setActiveTab(tabs[nextIdx].id);
    setSelectedIndex(0);
    tabRefs.current[nextIdx]?.focus();
  }

  async function handleRescan() {
    setRescanning(true);
    notify({
      id: "rescan-start",
      variant: "info",
      title: `Rescanning ${report.owner}/${report.repo}...`,
      description: "Pulling the latest commit from GitHub. Usually takes 10–20 seconds.",
    });

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: report.repoUrl, forceRefresh: true }),
      });
      let data: { error?: string } = {};
      try {
        data = (await res.json()) as { error?: string };
      } catch {
        // Handled below
      }
      if (!res.ok) {
        notify({
          variant: "error",
          title: "Rescan couldn’t complete",
          description: humanizeError(data.error, res.status),
        });
        return;
      }
      notify({
        variant: "success",
        title: "Report refreshed",
        description: `Updated with the latest scan for ${report.owner}/${report.repo}.`,
      });
      router.refresh();
    } catch (err) {
      notify({
        variant: "error",
        title: "Connection issue",
        description: humanizeError(err),
      });
    } finally {
      setRescanning(false);
    }
  }

  async function copyText(key: string, label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify({
        id: `copied-${key}`,
        variant: "success",
        title: `Copied ${label}`,
        description: "Ready to paste right into your repository.",
        durationMs: 3000,
      });
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      notify({
        variant: "error",
        title: "Clipboard blocked",
        description: "Your browser blocked clipboard access — use the Download button instead.",
      });
    }
  }

  function announceDownload(filename: string) {
    notify({
      id: `dl-${filename}`,
      variant: "info",
      title: `Downloading ${filename}`,
      description: "Your EU CRA compliance file will save in a moment.",
      durationMs: 3200,
    });
  }

  const apiBase = `/api/report/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}`;
  const safeGitHubUrl = `https://github.com/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}`;
  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL || "https://vexline-production.up.railway.app";
  const badgePath = `/api/badge/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}`;
  const reportFullUrl = `${appOrigin}/report/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}`;
  const badgeMarkdown = `[![Vexline EU CRA Readiness](${appOrigin}${badgePath})](${reportFullUrl})`;

  async function handleShareReport() {
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : reportFullUrl;
    const shareTitle = `${report.owner}/${report.repo} — ${report.metrics.noiseReductionPct}% npm CVE noise cut | Vexline`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: shareTitle, url: shareUrl });
        return;
      } catch {
        // User canceled native share or unsupported; fall back to clipboard
      }
    }
    await copyText("share-url", "report link", shareUrl);
  }

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col gap-4 border-b border-slate-800 pb-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono">
              commit {report.commitSha.slice(0, 7)}
            </span>
            <span>Finished in {(report.durationMs.total / 1000).toFixed(1)}s</span>
            <span aria-hidden="true">·</span>
            <span>
              {report.metrics.sourceFilesParsed.toLocaleString("en-US")} source files checked (
              {report.durationMs.ast}ms)
            </span>
          </div>
          <h1 className="mt-2 flex items-center gap-2.5 break-all text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
            <span>
              {report.owner}/{report.repo}
            </span>
            <a
              href={safeGitHubUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${report.owner}/${report.repo} on GitHub`}
              className="shrink-0 text-slate-500 transition hover:text-sky-400"
            >
              <ExternalLink className="h-5 w-5" aria-hidden="true" />
            </a>
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <a
            href={`${apiBase}?format=sbom`}
            onClick={() => announceDownload("sbom.cdx.json")}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#10131b] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">sbom.cdx.json</span>
          </a>
          <a
            href={`${apiBase}?format=vex`}
            onClick={() => announceDownload("vex.openvex.json")}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">vex.openvex.json</span>
          </a>
          <a
            href={`${apiBase}?format=annex-vii`}
            onClick={() => announceDownload("annex-vii-draft.md")}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">annex-vii-draft.md</span>
          </a>
          <button
            type="button"
            onClick={() => void handleShareReport()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-[#10131b] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{copiedKey === "share-url" ? "Link Copied!" : "Share"}</span>
          </button>
          <button
            type="button"
            disabled={rescanning}
            onClick={() => void handleRescan()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-[#10131b] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-sky-500/50 hover:text-slate-100 disabled:opacity-60"
          >
            {rescanning ? (
              <Spinner size="xs" label="Rescanning repository" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{rescanning ? "Scanning..." : "Rescan"}</span>
          </button>
        </div>
      </div>

      {/* ENISA KEV Alert Banner if triggered */}
      {report.metrics.reachableKevCount > 0 && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-500/50 bg-rose-950/40 p-4 text-sm text-rose-200"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
          <div>
            <strong className="font-semibold text-rose-100">
              Action needed within 24 hours: {report.metrics.reachableKevCount} actively exploited
              vulnerability is reachable in your code
            </strong>
            <p className="mt-1 text-xs leading-relaxed text-rose-300">
              Because this bug is on CISA’s Known Exploited list and your app imports it, EU CRA
              Article 14 requires an early warning on ENISA’s portal (
              <code className="font-mono">portal.cra-srp.enisa.europa.eu</code>) within 24 hours of
              awareness.
            </p>
          </div>
        </div>
      )}

      {/* Top 4 Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">
            False Alarms Filtered Out
            <InfoTip
              label="How are false alarms filtered out?"
              title="Zero-Install Reachability Analysis"
              text="Standard scanners flag every vulnerable library in your lockfile even if it's only used for tests or never imported. Vexline reads your real source imports to isolate only packages your app actually runs."
            />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-emerald-400">
              {report.metrics.noiseReductionPct}%
            </span>
            <span className="font-mono text-xs text-slate-400">
              {report.metrics.rawVulnCount} raw → {report.metrics.reachableVulnCount} real
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {report.metrics.prunedComponents.toLocaleString("en-US")} of{" "}
            {report.metrics.totalComponents.toLocaleString("en-US")} packages aren’t called at
            runtime
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">
            Urgent 24h ENISA Triggers
            <InfoTip
              label="What are Urgent 24h ENISA Triggers?"
              title="EU CRA Article 14 Emergency Clock"
              text="Bugs on CISA's Known Exploited Vulnerabilities (KEV) list are actively attacked by hackers in the wild. Under EU law, if one is reachable in your shipped app, you have 24 hours to submit an early warning to ENISA."
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`font-mono text-3xl font-bold ${
                report.metrics.reachableKevCount > 0 ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {report.metrics.reachableKevCount}
            </span>
            <span className="text-xs text-slate-400">actively exploited bugs</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {report.metrics.reachableKevCount === 0
              ? "All clear — no reachable CISA KEV exploits found"
              : "Patch immediately & prepare ENISA Article 14 notice"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">
            EU SBOM Completeness
            <InfoTip
              label="What is EU SBOM Completeness?"
              title="Software Bill of Materials (BSI TR-03183-2)"
              text="An SBOM is a complete ingredient list of every library inside your app. This score checks Germany's BSI EU CRA checklist: CycloneDX 1.6+, package URLs, SHA-512 checksums, licenses, and separated OpenVEX."
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-sky-400">
              {report.bsiCheck.score}%
            </span>
            <span className="font-mono text-xs text-slate-400">
              CycloneDX {report.bsiCheck.specVersion}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {report.bsiCheck.withHashes}/{report.bsiCheck.totalComponents} SHA-512 hashes · OpenVEX
            separated
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">
            Security Basics Checklist
            <InfoTip
              label="What is the Security Basics Checklist?"
              title="EU CRA Repository Hygiene"
              text="Checks whether your repo has basic EU compliance essentials: a SECURITY.md disclosure policy, RFC 9116 security.txt contact file, pinned lockfile, license, and automated dependency updates."
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`font-mono text-3xl font-bold ${
                report.hygiene.score >= 80
                  ? "text-emerald-400"
                  : report.hygiene.score >= 50
                    ? "text-amber-400"
                    : "text-rose-400"
              }`}
            >
              {report.hygiene.score}%
            </span>
            <span className="text-xs text-slate-400">
              {report.hygiene.hasDockerfile ? "Docker detected" : "No Dockerfile"}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {report.hygiene.hasSecurityMd ? "SECURITY.md ready" : "Missing SECURITY.md"} ·{" "}
            {report.hygiene.hasSecurityTxt ? "security.txt ready" : "Missing security.txt"}
          </p>
        </div>
      </div>

      {/* Dynamic Import Honesty Notice */}
      {report.metrics.dynamicImportExpressions > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            <strong>Heads-up on dynamic imports:</strong> We spotted{" "}
            {report.metrics.dynamicImportExpressions} dynamic{" "}
            <code className="font-mono">import()</code> or{" "}
            <code className="font-mono">require()</code> call(s) where package names are decided at
            runtime. Give the Filtered False Alarms tab a quick sanity check before signing off for
            formal EU CE filing.
          </span>
        </div>
      )}

      {/* Accessible Tabbed Workspace */}
      <div>
        <div role="tablist" aria-label="CRA report sections" className="vex-tablist">
          {tabs.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSelectedIndex(0);
                }}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="vex-tab inline-flex items-center gap-2"
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Reachable */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-reachable`}
          hidden={activeTab !== "reachable"}
        >
          <div className="space-y-4 pt-5">
            {reachableFindings.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-950/10 px-4 py-12 text-center">
                <ShieldCheck className="h-8 w-8 text-emerald-400" aria-hidden="true" />
                <h2 className="mt-3 text-base font-semibold text-slate-100">
                  No reachable vulnerabilities found in your app code
                </h2>
                <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-400">
                  {report.metrics.prunedVulnCount > 0
                    ? `All ${report.metrics.prunedVulnCount} raw npm advisories were in dev tools, TypeScript types, or packages your code never calls. Download vex.openvex.json above to document that.`
                    : "No known vulnerabilities matched in OSV.dev for this commit."}
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-[#10131b] px-4 py-3 text-xs leading-relaxed text-slate-300">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                  <span>
                    <strong>Start here:</strong> These packages are actually imported by your
                    application code at runtime. Upgrading them gives you the biggest real security
                    win.
                  </span>
                </div>
                <FindingList
                  findings={reachableFindings}
                  selectedIndex={selectedIndex}
                  onSelect={setSelectedIndex}
                />
              </>
            )}
          </div>
        </div>

        {/* Tab 2: Pruned / Draft OpenVEX */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-pruned`}
          hidden={activeTab !== "pruned"}
        >
          <div className="space-y-4 pt-5">
            {prunedFindings.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#10131b] p-8 text-center text-sm text-slate-400">
                No filtered false alarms for this commit — everything scanned was clean or
                reachable.
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-950/10 px-4 py-3 text-xs leading-relaxed text-slate-300">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>Why these were filtered out:</strong> Standard scanners flag these
                    because they sit in your lockfile, but your code never calls them in production.
                    We’ve already written these justifications into your{" "}
                    <code className="font-mono text-sky-300">vex.openvex.json</code> download.
                  </span>
                </div>
                <FindingList
                  findings={prunedFindings}
                  selectedIndex={selectedIndex}
                  onSelect={setSelectedIndex}
                />
              </>
            )}
          </div>
        </div>

        {/* Tab 3: BSI SBOM Components */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-sbom`}
          hidden={activeTab !== "sbom"}
        >
          <div className="space-y-4 pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label htmlFor="sbom-filter" className="sr-only">
                Search packages by name, version, or license
              </label>
              <input
                id="sbom-filter"
                type="search"
                value={sbomFilter}
                onChange={(e) => setSbomFilter(e.target.value)}
                placeholder="Search package name, version, or license..."
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="min-h-[42px] w-full rounded-lg border border-slate-700 bg-[#10131b] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:max-w-sm sm:text-sm"
              />
              <p className="text-xs text-slate-400">
                Showing {filteredComponents.length} of{" "}
                {report.components.length.toLocaleString("en-US")} packages
                {report.components.length > 250 && !sbomFilter.trim()
                  ? " (first 250 shown — search above or download sbom.cdx.json for the full list)"
                  : ""}
              </p>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby={`${baseId}-sbom-caption`}
              className="vex-table-wrapper"
            >
              <table className="vex-table">
                <caption id={`${baseId}-sbom-caption`} className="sr-only">
                  Software Bill of Materials components for {report.owner}/{report.repo}
                </caption>
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Version</th>
                    <th>Used in App?</th>
                    <th>License</th>
                    <th>SHA-512 Hash</th>
                    <th>Known Alerts</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredComponents.map((comp, compIdx) => (
                    <tr key={`${comp.purl}-${compIdx}`}>
                      <th scope="row" className="font-mono text-xs text-slate-200">
                        {comp.name}
                      </th>
                      <td data-label="Version" className="font-mono text-xs text-slate-400">
                        {comp.version}
                      </td>
                      <td data-label="Used in App?">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-xs ${
                            comp.scope === "reachable"
                              ? "bg-sky-500/15 text-sky-300"
                              : comp.scope === "dev_only"
                                ? "bg-slate-800 text-slate-400"
                                : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {comp.scope === "reachable"
                            ? "Yes (runtime)"
                            : comp.scope === "dev_only"
                              ? "Dev only"
                              : "Unreachable"}
                        </span>
                      </td>
                      <td data-label="License" className="font-mono text-xs text-slate-300">
                        {comp.license || "—"}
                      </td>
                      <td data-label="SHA-512 Hash" className="text-xs">
                        {comp.hasSha512 ? (
                          <span className="text-emerald-400">Verified</span>
                        ) : (
                          <span className="text-amber-400">Missing</span>
                        )}
                      </td>
                      <td data-label="Known Alerts" className="font-mono text-xs">
                        {comp.vulnCount > 0 ? (
                          <span className="text-rose-400">{comp.vulnCount}</span>
                        ) : (
                          <span className="text-slate-500">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Tab 4: CRA Hygiene & 1-Click Fixes */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-hygiene`}
          hidden={activeTab !== "hygiene"}
        >
          <div className="space-y-6 pt-5">
            <p className="text-sm leading-relaxed text-slate-400">
              EU CRA requires a clear way for security researchers and customers to report bugs.
              Below is what we found in this repository — plus ready-to-commit files you can copy or
              download in one click.
            </p>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: "SECURITY.md disclosure policy", ok: report.hygiene.hasSecurityMd },
                { label: "/.well-known/security.txt file", ok: report.hygiene.hasSecurityTxt },
                {
                  label: "Automated dependency updates (Dependabot/Renovate)",
                  ok: report.hygiene.hasDependabotOrRenovate,
                },
                { label: "Open-source LICENSE file", ok: report.hygiene.hasLicense },
                {
                  label: `Pinned lockfile (${report.hygiene.lockfileType || "missing"})`,
                  ok: report.hygiene.hasLockfile,
                },
                {
                  label: report.hygiene.hasDockerfile
                    ? "Dockerfile found (self-hosted distribution)"
                    : "No Dockerfile detected",
                  ok: report.hygiene.hasDockerfile,
                  neutral: true,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#10131b] p-4 text-sm"
                >
                  {item.ok ? (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : item.neutral ? (
                    <FileCode2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  )}
                  <span className="text-slate-200">{item.label}</span>
                </div>
              ))}
            </div>

            {/* Embeddable README Badge */}
            <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Embed live EU CRA badge in your README
                  </h3>
                  <p className="text-xs text-slate-400">
                    Shows your live reachable alerts and false-alarm cut — links straight back to
                    this report.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={badgePath}
                    alt={`Vexline EU CRA Readiness badge for ${report.owner}/${report.repo}`}
                    height={20}
                    className="h-5 w-auto"
                  />
                  <button
                    type="button"
                    onClick={() => void copyText("readme-badge", "README badge Markdown", badgeMarkdown)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>{copiedKey === "readme-badge" ? "Copied!" : "Copy Markdown"}</span>
                  </button>
                </div>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-[#090b10] p-3 font-mono text-xs text-slate-300">
                {badgeMarkdown}
              </pre>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-slate-800 bg-[#10131b] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-slate-100">SECURITY.md</h3>
                    <p className="text-xs text-slate-500">Save in the root of your repository</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText("sec-md", "SECURITY.md", securityMd)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>{copiedKey === "sec-md" ? "Copied!" : "Copy"}</span>
                    </button>
                    <a
                      href={`${apiBase}?format=security-md`}
                      onClick={() => announceDownload("SECURITY.md")}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
                <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-[#090b10] p-3 font-mono text-xs text-slate-300">
                  {securityMd}
                </pre>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-800 bg-[#10131b] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-slate-100">
                      /.well-known/security.txt
                    </h3>
                    <p className="text-xs text-slate-500">
                      Save under <code className="font-mono">public/.well-known/</code>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText("sec-txt", "security.txt", securityTxt)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>{copiedKey === "sec-txt" ? "Copied!" : "Copy"}</span>
                    </button>
                    <a
                      href={`${apiBase}?format=security-txt`}
                      onClick={() => announceDownload("security.txt")}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
                <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-[#090b10] p-3 font-mono text-xs text-slate-300">
                  {securityTxt}
                </pre>
              </div>
            </div>
          </div>
        </div>

        {/* Tab 5: 24h ENISA Article 14 Filing Pack */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-enisa`}
          hidden={activeTab !== "enisa"}
        >
          <div className="space-y-5 pt-5">
            <div
              className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                enisaPack.hasActiveKevTrigger
                  ? "border-rose-500/45 bg-rose-950/30"
                  : "border-emerald-500/30 bg-emerald-950/10"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {enisaPack.hasActiveKevTrigger ? (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
                )}
                <div className="text-xs leading-relaxed">
                  <p className="text-sm font-semibold text-slate-100">
                    {enisaPack.hasActiveKevTrigger
                      ? `Urgent: ${report.metrics.reachableKevCount} reachable CISA KEV trigger(s) — 24h ENISA clock applies`
                      : "All clear right now — copy-ready ENISA Article 14 pack pre-filled for drills & audits"}
                  </p>
                  <p className="mt-0.5 text-slate-400">
                    ENISA’s Single Reporting Platform (
                    <code className="font-mono text-slate-300">portal.cra-srp.enisa.europa.eu</code>
                    ) currently requires manual web form entry. Copy each stage directly from below
                    or download the full Markdown dossier.
                  </p>
                </div>
              </div>

              <a
                href={`${apiBase}?format=enisa-pack`}
                onClick={() => announceDownload("enisa-article14-pack.md")}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Full Pack</span>
              </a>
            </div>

            <div className="space-y-4">
              {[
                {
                  key: "enisa-24h",
                  badge: "24 Hours",
                  badgeClass: "border-rose-500/40 bg-rose-500/10 text-rose-300",
                  title: "Stage 1: Early Warning (Article 14(2)(a))",
                  desc: "Submit within 24 hours of awareness when an actively exploited bug affects your product.",
                  content: enisaPack.stage24hEarlyWarning,
                },
                {
                  key: "enisa-72h",
                  badge: "72 Hours",
                  badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-300",
                  title: "Stage 2: Vulnerability Notification (Article 14(2)(b))",
                  desc: "Follow-up with severity, OpenVEX reachability summary, and attached SBOM.",
                  content: enisaPack.stage72hNotification,
                },
                {
                  key: "enisa-14d",
                  badge: "14 Days",
                  badgeClass: "border-sky-500/40 bg-sky-500/10 text-sky-300",
                  title: "Stage 3: Final Report (Article 14(2)(c))",
                  desc: "Submit within 14 days after a patch or mitigation is published to users.",
                  content: enisaPack.stage14dFinalReport,
                },
              ].map((stage) => (
                <div
                  key={stage.key}
                  className="min-w-0 rounded-xl border border-slate-800 bg-[#10131b] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${stage.badgeClass}`}
                        >
                          {stage.badge}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-100">{stage.title}</h3>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{stage.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(stage.key, stage.title, stage.content)}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-500/50 hover:text-sky-300"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>{copiedKey === stage.key ? "Copied!" : "Copy Stage"}</span>
                    </button>
                  </div>
                  <pre className="mt-3 max-h-60 overflow-auto rounded-lg bg-[#090b10] p-3 font-mono text-xs leading-relaxed text-slate-300">
                    {stage.content}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <WaitlistBar repoUrl={report.repoUrl} source="report" />
    </div>
  );
}

function FindingList({
  findings,
  selectedIndex,
  onSelect,
}: {
  findings: PackageFinding[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          {findings.length} affected package{findings.length === 1 ? "" : "s"}
        </span>
        <span className="hidden sm:inline">
          Shortcut: press <kbd className="rounded border border-slate-700 px-1 font-mono">J</kbd> /{" "}
          <kbd className="rounded border border-slate-700 px-1 font-mono">K</kbd> to step through
        </span>
      </div>

      {findings.map((finding, idx) => {
        const tierInfo = TIER_LABEL[finding.tier];
        const isSelected = idx === selectedIndex;

        return (
          <article
            key={`${finding.purl}-${idx}`}
            onClick={() => onSelect(idx)}
            className={`rounded-xl border bg-[#10131b] p-4 transition ${
              isSelected ? "border-sky-500/60" : "border-slate-800 hover:border-slate-700"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-all font-mono text-sm font-semibold text-slate-100">
                    {finding.packageName}@{finding.version}
                  </h3>
                  <span className={`rounded border px-2 py-0.5 text-xs ${tierInfo.badge}`}>
                    {tierInfo.text}
                  </span>
                  {finding.vexJustification && (
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                      OpenVEX: {finding.vexJustification}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{finding.reason}</p>
                {finding.sampleCalls.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {finding.sampleCalls.map((call, cIdx) => (
                      <code
                        key={`${call}-${cIdx}`}
                        className="break-all rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] text-rose-200"
                      >
                        {call}
                      </code>
                    ))}
                  </div>
                )}
              </div>
              <span className="shrink-0 rounded-md bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-300">
                {finding.vulnerabilities.length} alert
                {finding.vulnerabilities.length === 1 ? "" : "s"}
              </span>
            </div>

            <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
              {finding.vulnerabilities.map((v, vIdx) => (
                <div
                  key={`${v.id}-${vIdx}`}
                  className="flex flex-col gap-1.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        SEVERITY_STYLE[v.severity] || SEVERITY_STYLE.UNKNOWN
                      }`}
                    >
                      {v.severity}
                    </span>
                    <a
                      href={`https://osv.dev/vulnerability/${encodeURIComponent(v.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-sky-300 hover:underline"
                    >
                      {v.cveId || v.id}
                    </a>
                    {v.isKev && (
                      <span className="rounded border border-rose-500/60 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                        CISA KEV · 24h ENISA
                      </span>
                    )}
                    {v.symbolMatchStatus === "confirmed_called" && (
                      <span className="inline-flex items-center rounded border border-rose-500/50 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
                        Fn Called:{" "}
                        {(v.matchedSymbols?.[0] || v.vulnerableSymbols?.[0] || "").slice(0, 48)}
                        <InfoTip
                          label="What does Fn Called mean?"
                          title="Vulnerable Function Confirmed Called"
                          text="Your source code directly calls the exact vulnerable function reported in this CVE. Prioritize upgrading this package."
                        />
                      </span>
                    )}
                    {v.symbolMatchStatus === "not_directly_called" && (
                      <span className="inline-flex items-center rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                        Fn Not Directly Called ({(v.vulnerableSymbols || []).slice(0, 2).join(", ")})
                        <InfoTip
                          label="What does Fn Not Directly Called mean?"
                          title="Lower Priority — Specific Buggy Function Not Called"
                          text="You import this library, but we did not see your code directly calling the specific vulnerable function(s) listed in this CVE. Keep an eye on transitive callers, then review and sign off."
                        />
                      </span>
                    )}
                    {v.summary && <span className="text-slate-400">{v.summary}</span>}
                  </div>
                  {v.fixedVersion && (
                    <span className="shrink-0 font-mono text-[11px] text-emerald-400">
                      Fixed in &gt;= {v.fixedVersion}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </article>
        );
      })}
    </div>
  );
}
