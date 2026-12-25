"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  generateSecurityMd,
  generateSecurityTxt,
  type PackageFinding,
  type ScanReport,
} from "@vexline/shared";
import { WaitlistBar } from "./WaitlistBar";

type TabId = "reachable" | "pruned" | "sbom" | "hygiene";

const SEVERITY_STYLE: Record<string, string> = {
  CRITICAL: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  HIGH: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  MODERATE: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  LOW: "border-slate-600/50 bg-slate-800 text-slate-300",
  UNKNOWN: "border-slate-700 bg-slate-900 text-slate-400",
};

const TIER_LABEL: Record<PackageFinding["tier"], { text: string; badge: string }> = {
  reachable: {
    text: "Reachable in runtime",
    badge: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  },
  proven_absent_dev: {
    text: "Proven Absent (devDependency)",
    badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  proven_absent_type_only: {
    text: "Proven Absent (TS type-only)",
    badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  statically_unreachable: {
    text: "Statically Unreachable",
    badge: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  },
};

export function ReportCockpit({ report }: { report: ScanReport }) {
  const router = useRouter();
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<TabId>("reachable");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [sbomFilter, setSbomFilter] = useState("");
  const [rescanning, setRescanning] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
      const list = activeTab === "reachable" ? reachableFindings : activeTab === "pruned" ? prunedFindings : [];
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
    { id: "reachable", label: "Reachable (Actionable)", count: report.metrics.reachableVulnCount },
    { id: "pruned", label: "Pruned / Draft OpenVEX", count: report.metrics.prunedVulnCount },
    { id: "sbom", label: "BSI SBOM Components", count: report.metrics.totalComponents },
    { id: "hygiene", label: "CRA Hygiene & Fixes" },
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
    try {
      await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: report.repoUrl, forceRefresh: true }),
      });
      router.refresh();
    } finally {
      setRescanning(false);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  const apiBase = `/api/report/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}`;

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col gap-4 border-b border-slate-800 pb-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono">
              commit {report.commitSha.slice(0, 7)}
            </span>
            <span>Scanned in {(report.durationMs.total / 1000).toFixed(1)}s</span>
            <span>•</span>
            <span>{report.metrics.sourceFilesParsed.toLocaleString("en-US")} JS/TS files parsed (AST: {report.durationMs.ast}ms)</span>
          </div>
          <h1 className="mt-2 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
            <span>
              {report.owner}/{report.repo}
            </span>
            <a
              href={report.repoUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${report.owner}/${report.repo} on GitHub`}
              className="text-slate-500 transition hover:text-sky-400"
            >
              <ExternalLink className="h-5 w-5" aria-hidden="true" />
            </a>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`${apiBase}?format=sbom`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#10131b] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>sbom.cdx.json</span>
          </a>
          <a
            href={`${apiBase}?format=vex`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>vex.openvex.json</span>
          </a>
          <a
            href={`${apiBase}?format=annex-vii`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>annex-vii-draft.md</span>
          </a>
          <button
            type="button"
            disabled={rescanning}
            onClick={() => void handleRescan()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#10131b] px-3 py-2 text-xs text-slate-400 transition hover:text-slate-200 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>{rescanning ? "Rescanning..." : "Rescan"}</span>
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
              CRA Article 14 Trigger: {report.metrics.reachableKevCount} actively exploited (CISA KEV) vulnerability reachable in runtime!
            </strong>
            <p className="mt-1 text-xs text-rose-300">
              EU CRA mandates an Early Warning via ENISA’s Single Reporting Platform (portal.cra-srp.enisa.europa.eu) within 24 hours of awareness.
            </p>
          </div>
        </div>
      )}

      {/* Top 4 Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">CVE Noise Eliminated</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-emerald-400">
              {report.metrics.noiseReductionPct}%
            </span>
            <span className="font-mono text-xs text-slate-400">
              {report.metrics.rawVulnCount} raw → {report.metrics.reachableVulnCount} reachable
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {report.metrics.prunedComponents.toLocaleString("en-US")} of {report.metrics.totalComponents.toLocaleString("en-US")} components pruned
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">24h ENISA KEV Triggers</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`font-mono text-3xl font-bold ${
                report.metrics.reachableKevCount > 0 ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {report.metrics.reachableKevCount}
            </span>
            <span className="text-xs text-slate-400">reachable exploited CVEs</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Cross-checked live against OSV aliases & CISA KEV
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">BSI TR-03183-2 SBOM</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-sky-400">
              {report.bsiCheck.score}%
            </span>
            <span className="font-mono text-xs text-slate-400">
              CycloneDX {report.bsiCheck.specVersion}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {report.bsiCheck.withHashes}/{report.bsiCheck.totalComponents} SHA-512 hashes • OpenVEX separated
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <div className="text-xs font-medium text-slate-400">CRA Repo Hygiene</div>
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
            {report.hygiene.hasSecurityMd ? "SECURITY.md ✓" : "Missing SECURITY.md"} •{" "}
            {report.hygiene.hasSecurityTxt ? "security.txt ✓" : "Missing security.txt"}
          </p>
        </div>
      </div>

      {/* Dynamic Import Honesty Notice */}
      {report.metrics.dynamicImportExpressions > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            <strong>Transparency note:</strong> {report.metrics.dynamicImportExpressions} dynamic{" "}
            <code className="font-mono">import()</code> / <code className="font-mono">require()</code>{" "}
            expression(s) were detected in this codebase. Review statically unreachable OpenVEX drafts before signing off for formal CE Annex VII filing.
          </span>
        </div>
      )}

      {/* Accessible Tabbed Workspace */}
      <div>
        <div role="tablist" aria-label="CRA report views" className="vex-tablist">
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
          <div className="pt-5">
            {reachableFindings.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-950/10 py-12 text-center">
                <ShieldCheck className="h-8 w-8 text-emerald-400" aria-hidden="true" />
                <h2 className="mt-3 text-base font-semibold text-slate-100">
                  Zero reachable vulnerabilities detected
                </h2>
                <p className="mt-1 max-w-md text-sm text-slate-400">
                  {report.metrics.prunedVulnCount > 0
                    ? `All ${report.metrics.prunedVulnCount} raw OSV findings were pruned to non-reachable or dev/type-only dependencies.`
                    : "No known vulnerabilities matched in OSV.dev for this commit."}
                </p>
              </div>
            ) : (
              <FindingList
                findings={reachableFindings}
                selectedIndex={selectedIndex}
                onSelect={setSelectedIndex}
              />
            )}
          </div>
        </div>

        {/* Tab 2: Pruned / Draft OpenVEX */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-pruned`}
          hidden={activeTab !== "pruned"}
        >
          <div className="pt-5">
            {prunedFindings.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#10131b] p-8 text-center text-sm text-slate-400">
                No pruned vulnerabilities to draft into OpenVEX for this commit.
              </div>
            ) : (
              <FindingList
                findings={prunedFindings}
                selectedIndex={selectedIndex}
                onSelect={setSelectedIndex}
              />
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
                Filter SBOM components
              </label>
              <input
                id="sbom-filter"
                type="search"
                value={sbomFilter}
                onChange={(e) => setSbomFilter(e.target.value)}
                placeholder="Filter by package name, version, or license..."
                className="w-full rounded-lg border border-slate-700 bg-[#10131b] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:max-w-sm"
              />
              <p className="text-xs text-slate-400">
                Showing {filteredComponents.length} of {report.components.length} components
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
                  CycloneDX SBOM components for {report.owner}/{report.repo}
                </caption>
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Version</th>
                    <th>Reachability</th>
                    <th>License</th>
                    <th>SHA-512</th>
                    <th>OSV Vulns</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredComponents.map((comp) => (
                    <tr key={comp.purl}>
                      <th scope="row" className="font-mono text-xs text-slate-200">
                        {comp.name}
                      </th>
                      <td data-label="Version" className="font-mono text-xs text-slate-400">
                        {comp.version}
                      </td>
                      <td data-label="Reachability">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-xs ${
                            comp.scope === "reachable"
                              ? "bg-sky-500/15 text-sky-300"
                              : comp.scope === "dev_only"
                                ? "bg-slate-800 text-slate-400"
                                : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {comp.scope.replace("_", " ")}
                        </span>
                      </td>
                      <td data-label="License" className="font-mono text-xs text-slate-300">
                        {comp.license || "—"}
                      </td>
                      <td data-label="SHA-512" className="text-xs">
                        {comp.hasSha512 ? (
                          <span className="text-emerald-400">Verified</span>
                        ) : (
                          <span className="text-amber-400">Missing</span>
                        )}
                      </td>
                      <td data-label="OSV Vulns" className="font-mono text-xs">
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
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: "SECURITY.md (Coordinated Disclosure)", ok: report.hygiene.hasSecurityMd },
                { label: "RFC 9116 /.well-known/security.txt", ok: report.hygiene.hasSecurityTxt },
                { label: "Dependabot / Renovate Automation", ok: report.hygiene.hasDependabotOrRenovate },
                { label: "Open-Source License Inventory", ok: report.hygiene.hasLicense },
                {
                  label: `Deterministic Lockfile (${report.hygiene.lockfileType || "missing"})`,
                  ok: report.hygiene.hasLockfile,
                },
                {
                  label: "Container / Self-Hosted Distribution",
                  ok: report.hygiene.hasDockerfile,
                  neutral: true,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#10131b] p-4 text-sm"
                >
                  {item.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : item.neutral ? (
                    <FileCode2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                  )}
                  <span className="text-slate-200">{item.label}</span>
                </div>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-sm font-semibold text-slate-100">SECURITY.md</h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText("sec-md", securityMd)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-500/50"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>{copiedKey === "sec-md" ? "Copied" : "Copy"}</span>
                    </button>
                    <a
                      href={`${apiBase}?format=security-md`}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-500/50"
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

              <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-sm font-semibold text-slate-100">
                    /.well-known/security.txt
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText("sec-txt", securityTxt)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-500/50"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>{copiedKey === "sec-txt" ? "Copied" : "Copy"}</span>
                    </button>
                    <a
                      href={`${apiBase}?format=security-txt`}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-500/50"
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
        <span>{findings.length} affected package(s)</span>
        <span className="hidden sm:inline">
          Tip: Press <kbd className="rounded border border-slate-700 px-1 font-mono">J</kbd> /{" "}
          <kbd className="rounded border border-slate-700 px-1 font-mono">K</kbd> to step through findings
        </span>
      </div>

      {findings.map((finding, idx) => {
        const tierInfo = TIER_LABEL[finding.tier];
        const isSelected = idx === selectedIndex;

        return (
          <article
            key={finding.purl}
            onClick={() => onSelect(idx)}
            className={`rounded-xl border bg-[#10131b] p-4 transition ${
              isSelected ? "border-sky-500/60" : "border-slate-800 hover:border-slate-700"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-mono text-sm font-semibold text-slate-100">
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
                <p className="mt-1.5 text-xs text-slate-300">{finding.reason}</p>
                {finding.sampleCalls.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {finding.sampleCalls.map((call) => (
                      <code
                        key={call}
                        className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] text-rose-200"
                      >
                        {call}
                      </code>
                    ))}
                  </div>
                )}
              </div>
              <span className="rounded-md bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-300">
                {finding.vulnerabilities.length} vuln{finding.vulnerabilities.length === 1 ? "" : "s"}
              </span>
            </div>

            <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
              {finding.vulnerabilities.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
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
                        CISA KEV (24h ENISA)
                      </span>
                    )}
                    {v.summary && <span className="text-slate-400">{v.summary}</span>}
                  </div>
                  {v.fixedVersion && (
                    <span className="font-mono text-[11px] text-emerald-400">
                      Fix: &gt;= {v.fixedVersion}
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
