"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Bell,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Spinner } from "./Spinner";
import { InfoTip } from "./InfoTip";
import { SelectDropdown, type SelectOption } from "./SelectDropdown";
import { VerifyShaButton } from "./VerifyShaButton";
import { useToast } from "./ToastProvider";

interface WorkspaceData {
  user: { id: string; email: string; name: string };
  org: {
    id: string;
    name: string;
    slug: string;
    plan: string;
    max_projects: number;
    hasSlackWebhook: boolean;
    slack_webhook_url: string | null;
    alert_emails: string[];
    trust_portal_enabled: boolean;
    trust_portal_headline: string | null;
  };
  role: string;
  orgs?: Array<{ id: string; name: string; slug: string; role: string }>;
  members: Array<{ id: string; name: string; email: string; role: string; created_at: string }>;
  apiKeys: Array<{
    id: string;
    name: string;
    key_prefix: string;
    last_used_at: string | null;
    revoked_at: string | null;
    created_at: string;
  }>;
  projects: Array<{
    id: string;
    slug: string;
    display_name: string;
    repo_provider: string;
    paths_redacted: boolean;
    created_at: string;
  }>;
  releases: Array<{
    id: string;
    project_id: string;
    tag_name: string;
    commit_sha: string;
    ecosystems: string[];
    paths_redacted: boolean;
    total_deps: number;
    reachable_deps: number;
    raw_vuln_count: number;
    reachable_vuln_count: number;
    pruned_vuln_count: number;
    kev_count: number;
    bsi_score: number;
    sbom_sha256: string;
    vex_sha256: string;
    annex_sha256: string;
    locked_at: string;
    retain_until: string;
  }>;
  alerts: Array<{
    id: string;
    project_id: string;
    release_id: string;
    vuln_id: string;
    package_name: string;
    package_version: string;
    severity: string;
    is_kev: boolean;
    summary: string;
    call_sites: string[];
    enisa_deadline_at: string | null;
    status: string;
    slack_notified_at: string | null;
    email_notified_at: string | null;
    detected_at: string;
  }>;
}

type TabKey = "vault" | "alerts" | "keys" | "team";

const ALERT_STATUS_OPTIONS: SelectOption<string>[] = [
  { value: "open", label: "Open", description: "Needs review by your team", dotClass: "bg-rose-400" },
  { value: "acknowledged", label: "Acknowledged", description: "Team is investigating", dotClass: "bg-sky-400" },
  { value: "filed_enisa", label: "Filed ENISA", description: "Reported to EU ENISA portal", dotClass: "bg-amber-400" },
  { value: "resolved", label: "Resolved", description: "Patched or mitigated", dotClass: "bg-emerald-400" },
];

export function CloudDashboard() {
  const router = useRouter();
  const { notify } = useToast();

  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>("vault");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // API keys state
  const [keyLabel, setKeyLabel] = useState("GitHub Actions Release CI");
  const [creatingKey, setCreatingKey] = useState(false);
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<string | null>(null);

  // KEV Watch state
  const [runningKevWatch, setRunningKevWatch] = useState(false);

  // Team & Alert Settings state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [slackUrl, setSlackUrl] = useState("");
  const [emailsInput, setEmailsInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [trustEnabled, setTrustEnabled] = useState(false);
  const [trustHeadline, setTrustHeadline] = useState("");
  const [savingTrust, setSavingTrust] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/cloud/me", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/cloud/login");
        return;
      }
      const json = (await res.json()) as WorkspaceData;
      setData(json);
      setEmailsInput((json.org.alert_emails || []).join(", "));
      setTrustEnabled(Boolean(json.org.trust_portal_enabled));
      setTrustHeadline(json.org.trust_portal_headline || "");
    } catch {
      notify({ variant: "error", title: "Could not load workspace" });
    } finally {
      setLoading(false);
    }
  }, [notify, router]);

  useEffect(() => {
    void loadWorkspace();
    if (typeof window !== "undefined") {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (urlTab === "alerts" || urlTab === "keys" || urlTab === "team" || urlTab === "vault") {
        setTab(urlTab);
      }
    }
  }, [loadWorkspace]);

  async function copyText(id: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify({ variant: "success", title: `${label} copied` });
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      notify({ variant: "error", title: "Clipboard blocked by browser" });
    }
  }

  async function handleSwitchOrg(orgId: string) {
    const res = await fetch("/api/cloud/orgs/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orgId }),
    });
    if (res.ok) {
      notify({ variant: "success", title: "Switched workspace" });
      await loadWorkspace();
    } else {
      notify({ variant: "error", title: "Could not switch workspace" });
    }
  }

  async function handleLogout() {
    await fetch("/api/cloud/auth/logout", { method: "POST" });
    router.push("/cloud/login");
    router.refresh();
  }

  async function handleCreateKey(e: FormEvent) {
    e.preventDefault();
    setCreatingKey(true);
    try {
      const res = await fetch("/api/cloud/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: keyLabel.trim() || "CI Sync Key" }),
      });
      const json = (await res.json()) as { secretKey?: string; error?: string };
      if (!res.ok || !json.secretKey) {
        notify({ variant: "error", title: "Failed to create API key", description: json.error });
        return;
      }
      setNewlyCreatedSecret(json.secretKey);
      notify({
        variant: "success",
        title: "CI API key created",
        description: "Copy it now — it will only be shown once.",
      });
      await loadWorkspace();
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRevokeKey(id: string) {
    const res = await fetch(`/api/cloud/keys/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      notify({ variant: "info", title: "API key revoked" });
      await loadWorkspace();
    }
  }

  async function handleRunKevWatch() {
    setRunningKevWatch(true);
    try {
      const res = await fetch("/api/cloud/kev-watch/run", { method: "POST" });
      const json = (await res.json()) as {
        releasesChecked?: number;
        purlsChecked?: number;
        newAlertsCreated?: number;
        newKevsDetected?: number;
        error?: string;
      };
      if (!res.ok) {
        notify({ variant: "error", title: "KEV Watch failed", description: json.error });
        return;
      }
      notify({
        variant: "success",
        title: "24h ENISA KEV Watch complete",
        description: `Checked ${json.releasesChecked ?? 0} archived release(s) (${json.purlsChecked ?? 0} reachable packages). ${json.newAlertsCreated ?? 0} new alert(s), ${json.newKevsDetected ?? 0} KEV trigger(s).`,
      });
      await loadWorkspace();
    } finally {
      setRunningKevWatch(false);
    }
  }

  async function handleAlertStatus(alertId: string, status: string) {
    const res = await fetch(`/api/cloud/alerts/${encodeURIComponent(alertId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      notify({ variant: "success", title: `Alert marked ${status.replace("_", " ")}` });
      await loadWorkspace();
    }
  }

  async function handleCreateInvite(e: FormEvent) {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await fetch("/api/cloud/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim() || undefined,
          role: "member",
        }),
      });
      const json = (await res.json()) as { inviteUrl?: string; error?: string };
      if (!res.ok || !json.inviteUrl) {
        notify({ variant: "error", title: "Invite failed", description: json.error });
        return;
      }
      setInviteLink(json.inviteUrl);
      setInviteEmail("");
      notify({ variant: "success", title: "7-day invite link ready" });
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const emails = emailsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const body: Record<string, unknown> = { alertEmails: emails };
      if (slackUrl.trim()) {
        body.slackWebhookUrl = slackUrl.trim();
      }
      const res = await fetch("/api/cloud/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify({ variant: "error", title: "Could not save settings", description: json.error });
        return;
      }
      setSlackUrl("");
      notify({ variant: "success", title: "Alert settings saved" });
      await loadWorkspace();
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveTrustPortal(e: FormEvent) {
    e.preventDefault();
    setSavingTrust(true);
    try {
      const res = await fetch("/api/cloud/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trustPortalEnabled: trustEnabled,
          trustPortalHeadline: trustHeadline.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify({ variant: "error", title: "Could not update Trust Portal", description: json.error });
        return;
      }
      notify({
        variant: "success",
        title: trustEnabled ? "Public CRA Trust Portal published" : "Trust Portal set to private",
        description: trustEnabled
          ? `Enterprise customers can now download SBOM & OpenVEX at /trust/${data?.org.slug}.`
          : "Public access is disabled.",
      });
      await loadWorkspace();
    } finally {
      setSavingTrust(false);
    }
  }

  async function handleTestAlert() {
    setSendingTest(true);
    try {
      const res = await fetch("/api/cloud/alerts/test", { method: "POST" });
      const json = (await res.json()) as { slackSent?: boolean; emailSent?: boolean; error?: string };
      if (!res.ok) {
        notify({ variant: "error", title: "Test alert failed", description: json.error });
        return;
      }
      notify({
        variant: "success",
        title: "Test 24h ENISA alert delivered",
        description: `Slack: ${json.slackSent ? "sent" : "not configured"} · Email: ${json.emailSent ? "sent" : "not configured"}`,
      });
    } finally {
      setSendingTest(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-slate-400">
        <Spinner size="md" label="Loading Cloud Vault" />
        <span>Loading your 10-Year Release Vault...</span>
      </div>
    );
  }

  const projectMap = new Map(data.projects.map((p) => [p.id, p]));
  const releaseMap = new Map(data.releases.map((r) => [r.id, r]));
  const openAlerts = data.alerts.filter((a) => a.status === "open");
  const openKevs = openAlerts.filter((a) => a.is_kev);

  const sampleCliCmd = `KLARSIFT_API_KEY="${newlyCreatedSecret || "ks_live_YOUR_KEY"}" npx klarsift scan . --upload --redact-paths --project "${data.org.slug}/my-service" --tag v1.0.0`;

  const sampleGhAction = `- uses: mmalinovski/klarsift/action@v1
  with:
    fail-on-kev: "true"
    upload-to-vault: "true"
    redact-paths: "true"
    release-tag: \${{ github.ref_name }}
    api-key: \${{ secrets.KLARSIFT_API_KEY }}`;

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-[#10131b] p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
              <Lock className="h-3 w-3" aria-hidden="true" />
              0% Source Code Uploaded
              <InfoTip
                label="What does 0% Source Code Uploaded mean?"
                title="Your Confidential Code Stays Inside Your Network"
                text="Our open-source CLI runs inside your own computer or CI pipeline. Only open-source library lists (SBOM) and compliance summaries sync here — never your proprietary code."
              />
            </span>
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] text-sky-300 uppercase">
              {data.org.plan.replace("_", " ")} · {data.projects.length}/{data.org.max_projects} Projects
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-100">{data.org.name}</h1>
            {data.orgs && data.orgs.length > 1 && (
              <SelectDropdown
                ariaLabel="Switch active workspace"
                size="sm"
                prefix="Workspace:"
                value={data.org.id}
                options={data.orgs.map((o) => ({
                  value: o.id,
                  label: o.name,
                  description: o.role,
                }))}
                onChange={(orgId) => void handleSwitchOrg(orgId)}
                className="min-w-[190px]"
              />
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Signed in as <span className="text-slate-200">{data.user.email}</span> · Flat-rate
            team workspace ({data.members.length} member{data.members.length === 1 ? "" : "s"},
            unlimited seats)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.org.trust_portal_enabled && (
            <Link
              href={`/trust/${data.org.slug}`}
              target="_blank"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trust Portal</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            onClick={handleRunKevWatch}
            disabled={runningKevWatch}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
          >
            {runningKevWatch ? (
              <Spinner size="sm" label="Running KEV watch" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Run KEV Watch Now</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Summary Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <p className="text-xs text-slate-400">Confidential Projects</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-100">
            {data.projects.length}
            <span className="text-sm font-normal text-slate-500"> / {data.org.max_projects}</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Synced via Zero-Source CI CLI</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <p className="text-xs text-slate-400">
            10-Year Locked Releases
            <InfoTip
              label="What is the 10-Year Release Vault?"
              title="EU CRA Article 13.13 Compliance Archive"
              text="European law requires keeping your SBOM and compliance files available for 10 years after shipping a version. Once locked here, a release tag cannot be altered or deleted — proving authenticity to auditors."
            />
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-400">
            {data.releases.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Tamper-proof SHA-256 archive (CRA Art. 13.13)</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <p className="text-xs text-slate-400">
            Active 24h ENISA KEVs
            <InfoTip
              label="What are Active 24h ENISA KEVs?"
              title="Actively Exploited Bugs (24-Hour EU Rule)"
              text="CISA KEV lists vulnerabilities hackers are actively exploiting right now. Under EU CRA Article 14, if an actively exploited bug affects your software, you must notify Europe's cyber agency (ENISA) within 24 hours."
            />
          </p>
          <p
            className={`mt-1 font-mono text-2xl font-bold ${
              openKevs.length > 0 ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {openKevs.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {openKevs.length} KEV trigger{openKevs.length === 1 ? "" : "s"} ·{" "}
            {openAlerts.length - openKevs.length} High/Critical CVE alert
            {openAlerts.length - openKevs.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#10131b] p-4">
          <p className="text-xs text-slate-400">Alert Channels</p>
          <p className="mt-1 font-mono text-base font-bold text-slate-100">
            {data.org.hasSlackWebhook ? "Slack Connected" : "Slack Not Set"}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.org.alert_emails.length} alert email(s) configured
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Cloud Vault sections"
        className="flex flex-wrap gap-2 border-b border-slate-800 pb-3"
      >
        {(
          [
            { id: "vault", label: `10-Year Release Vault (${data.releases.length})`, icon: Archive },
            { id: "alerts", label: `KEV & CVE Watch (${openAlerts.length})`, icon: Bell },
            { id: "keys", label: "CI API Keys & Zero-Source Setup", icon: KeyRound },
            { id: "team", label: `Team (${data.members.length}) & Alerts`, icon: Users },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                active
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                  : "border-slate-800 bg-[#10131b] text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 10-YEAR IMMUTABLE RELEASE VAULT */}
      {tab === "vault" && (
        <section className="space-y-4">
          {data.releases.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#10131b] p-6">
              <h2 className="text-base font-semibold text-slate-100">
                Lock your first confidential release (Zero source code leaves your machine)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Create a CI API key in the <strong>CI API Keys</strong> tab, then run this inside
                any private JS/TS, Python, Go, or Rust repo (GitHub Actions, GitLab CI, Bitbucket,
                or locally). Only the SBOM, OpenVEX, and Annex VII draft upload —{" "}
                <code className="text-emerald-300">--redact-paths</code> even hashes internal file
                names.
              </p>
              <div className="relative mt-4 rounded-xl border border-slate-800 bg-[#090b10] p-4">
                <pre className="overflow-x-auto font-mono text-xs text-sky-300">{sampleCliCmd}</pre>
                <button
                  type="button"
                  onClick={() => copyText("first-cli", sampleCliCmd, "CLI upload command")}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-sky-500/50"
                >
                  {copiedId === "first-cli" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>Copy Command</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setTab("keys")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Generate Your First CI API Key →</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {data.releases.map((rel) => {
                const proj = projectMap.get(rel.project_id);
                return (
                  <div
                    key={rel.id}
                    className="rounded-2xl border border-slate-800 bg-[#10131b] p-5"
                  >
                    <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-slate-100">
                            {proj?.slug || "project"}
                          </span>
                          <span className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-sky-300">
                            {rel.tag_name}
                          </span>
                          {rel.paths_redacted && (
                            <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                              Paths Redacted
                              <InfoTip
                                label="What does Paths Redacted mean?"
                                title="Internal Filenames Hidden"
                                text="Scanned with --redact-paths: internal file and folder names were scrambled into anonymous hashes (like file#a1b2c3d4:42) before leaving your network."
                              />
                            </span>
                          )}
                          <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                            Immutable until {rel.retain_until.slice(0, 10)}
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                          Commit {rel.commit_sha.slice(0, 10)} · {rel.total_deps} SBOM deps (
                          {rel.reachable_deps} reachable) · {rel.raw_vuln_count} →{" "}
                          <strong className="text-slate-200">{rel.reachable_vuln_count}</strong>{" "}
                          reachable CVEs · BSI {rel.bsi_score}% ·{" "}
                          <span className={rel.kev_count > 0 ? "text-rose-400" : "text-emerald-400"}>
                            {rel.kev_count} KEV
                          </span>
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-slate-500">
                          SBOM SHA-256: {rel.sbom_sha256.slice(0, 24)}… · OpenVEX SHA-256:{" "}
                          {rel.vex_sha256.slice(0, 24)}…
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <VerifyShaButton
                          url={`/api/cloud/releases/${rel.id}/download?format=sbom`}
                          expectedSha256={rel.sbom_sha256}
                        />
                        {[
                          { fmt: "sbom", label: "SBOM" },
                          { fmt: "vex", label: "OpenVEX" },
                          { fmt: "annex", label: "Annex VII" },
                          { fmt: "enisa-pack", label: "24h ENISA Pack" },
                        ].map((btn) => (
                          <a
                            key={btn.fmt}
                            href={`/api/cloud/releases/${rel.id}/download?format=${btn.fmt}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-[#090b10] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>{btn.label}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: 24H ENISA KEV WATCH */}
      {tab === "alerts" && (
        <section className="space-y-4">
          {data.alerts.length === 0 ? (
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-6 text-center">
              <ShieldCheck className="mx-auto h-8 w-8 text-emerald-400" aria-hidden="true" />
              <h2 className="mt-2 text-base font-semibold text-slate-100">
                Zero active KEV or critical alerts across archived releases
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Klarsift checks every locked release’s reachable open-source packages against live
                CISA KEV &amp; OSV.dev every 6 hours — without ever cloning your source code.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.alerts.map((alert) => {
                const proj = projectMap.get(alert.project_id);
                const rel = releaseMap.get(alert.release_id);
                return (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-5 ${
                      alert.is_kev
                        ? "border-rose-500/40 bg-rose-950/10"
                        : "border-slate-800 bg-[#10131b]"
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {alert.is_kev ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-300">
                              <ShieldAlert className="h-3 w-3" />
                              24h ENISA KEV
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                              {alert.severity} · Not in CISA KEV
                            </span>
                          )}
                          <span className="font-mono text-sm font-bold text-slate-100">
                            {alert.vuln_id}
                          </span>
                          <span className="font-mono text-xs text-slate-400">
                            {alert.package_name}@{alert.package_version}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">
                          Shipped release:{" "}
                          <strong className="font-mono text-sky-300">
                            {proj?.slug || "project"}@{rel?.tag_name || "release"}
                          </strong>
                          {alert.enisa_deadline_at && (
                            <>
                              {" "}
                              · 24h ENISA Deadline:{" "}
                              <strong className="font-mono text-rose-300">
                                {alert.enisa_deadline_at.slice(0, 16).replace("T", " ")} UTC
                              </strong>
                            </>
                          )}
                        </p>
                        <p className="text-xs text-slate-400">{alert.summary}</p>
                        {alert.call_sites.length > 0 && (
                          <p className="font-mono text-[11px] text-slate-500">
                            Proof: {alert.call_sites.slice(0, 2).join(", ")}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/cloud/releases/${alert.release_id}/download?format=enisa-pack`}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            alert.is_kev
                              ? "bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                              : "border border-slate-700 bg-[#090b10] text-slate-200 hover:border-sky-500/50 hover:text-sky-300"
                          }`}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{alert.is_kev ? "24h ENISA Pack" : "ENISA Draft"}</span>
                        </a>
                        <SelectDropdown
                          ariaLabel={`Status for ${alert.vuln_id}`}
                          size="sm"
                          align="right"
                          value={alert.status}
                          options={ALERT_STATUS_OPTIONS}
                          onChange={(nextStatus) => void handleAlertStatus(alert.id, nextStatus)}
                          className="min-w-[155px]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CI API KEYS & ZERO-SOURCE SETUP */}
      {tab === "keys" && (
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#10131b] p-5">
            <h2 className="text-base font-semibold text-slate-100">Scoped CI Upload Keys</h2>
            <p className="text-xs text-slate-400">
              Add a key as <code className="text-sky-300">KLARSIFT_API_KEY</code> in GitHub Actions,
              GitLab CI, Bitbucket, or Jenkins. Keys only permit uploading compliance metadata — no
              repo access.
            </p>

            <form onSubmit={handleCreateKey} className="flex gap-2">
              <input
                type="text"
                value={keyLabel}
                onChange={(e) => setKeyLabel(e.target.value)}
                placeholder="e.g. GitLab Production Runner"
                className="min-h-[42px] flex-1 rounded-xl border border-slate-700 bg-[#090b10] px-3 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingKey}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-400 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>Create Key</span>
              </button>
            </form>

            {newlyCreatedSecret && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
                <p className="text-xs font-semibold text-emerald-300">
                  Copy your new API key now (shown only once):
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 overflow-x-auto rounded bg-[#090b10] px-2.5 py-1.5 font-mono text-xs text-emerald-200">
                    {newlyCreatedSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText("new-key", newlyCreatedSecret, "API key")}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-400 px-3 text-xs font-semibold text-slate-950"
                  >
                    {copiedId === "new-key" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>Copy</span>
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {data.apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#090b10] px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-200">{k.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {k.key_prefix}•••••••• ·{" "}
                      {k.revoked_at
                        ? "Revoked"
                        : k.last_used_at
                          ? `Last used ${k.last_used_at.slice(0, 10)}`
                          : "Never used"}
                    </p>
                  </div>
                  {!k.revoked_at && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeKey(k.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-rose-300 hover:border-rose-500/50"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Revoke</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#10131b] p-5">
            <h2 className="text-base font-semibold text-slate-100">
              Zero-Source-Code CI Sync Snippets
            </h2>
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-sky-400">GitHub Actions (Release Tag)</span>
                <button
                  type="button"
                  onClick={() => copyText("gh-yaml", sampleGhAction, "GitHub Action YAML")}
                  className="text-xs text-slate-400 hover:text-sky-300"
                >
                  {copiedId === "gh-yaml" ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-xl border border-slate-800 bg-[#090b10] p-3 font-mono text-[11px] text-slate-200">
                {sampleGhAction}
              </pre>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-emerald-400">
                  GitLab CI / Bitbucket / On-Prem / Local CLI
                </span>
                <button
                  type="button"
                  onClick={() => copyText("cli-sync", sampleCliCmd, "CLI sync command")}
                  className="text-xs text-slate-400 hover:text-sky-300"
                >
                  {copiedId === "cli-sync" ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-xl border border-slate-800 bg-[#090b10] p-3 font-mono text-[11px] text-slate-200">
                {sampleCliCmd}
              </pre>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: TEAM INVITES & SLACK/EMAIL ALERTS */}
      {tab === "team" && (
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#10131b] p-5">
            <h2 className="text-base font-semibold text-slate-100">
              Team Members (Unlimited Seats)
            </h2>
            <p className="text-xs text-slate-400">
              Zero per-seat pricing cliffs — invite every engineer, security lead, and compliance
              officer on your team.
            </p>

            <form onSubmit={handleCreateInvite} className="flex gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Optional: restrict to teammate@company.com"
                className="min-h-[42px] flex-1 rounded-xl border border-slate-700 bg-[#090b10] px-3 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingInvite}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-400 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Invite Link</span>
              </button>
            </form>

            {inviteLink && (
              <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3">
                <p className="text-xs font-semibold text-sky-300">
                  Share this 7-day workspace invite link:
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 overflow-x-auto rounded bg-[#090b10] px-2.5 py-1.5 font-mono text-[11px] text-sky-200">
                    {inviteLink}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText("invite-url", inviteLink, "Invite link")}
                    className="rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    {copiedId === "invite-url" ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {data.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#090b10] px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-200">{m.name}</p>
                    <p className="text-[11px] text-slate-500">{m.email}</p>
                  </div>
                  <span className="rounded-full border border-slate-700 px-2.5 py-0.5 font-mono text-[10px] text-slate-300 uppercase">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#10131b] p-5">
            <h2 className="text-base font-semibold text-slate-100">
              24h ENISA Slack &amp; Email Alerts
            </h2>
            <p className="text-xs text-slate-400">
              Receive instant alerts whenever a newly exploited CVE (CISA KEV) hits an older
              shipped version in your 10-Year Vault.
            </p>

            <form onSubmit={handleSaveSettings} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Slack Incoming Webhook URL{" "}
                  {data.org.hasSlackWebhook && (
                    <span className="text-emerald-400">(currently configured)</span>
                  )}
                </label>
                <input
                  type="url"
                  value={slackUrl}
                  onChange={(e) => setSlackUrl(e.target.value)}
                  placeholder={
                    data.org.slack_webhook_url ||
                    "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXX"
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Alert email addresses (comma-separated)
                </label>
                <input
                  type="text"
                  value={emailsInput}
                  onChange={(e) => setEmailsInput(e.target.value)}
                  placeholder="security@company.com, cto@company.com"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-400 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
                >
                  <span>{savingSettings ? "Saving..." : "Save Alert Channels"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestAlert}
                  disabled={sendingTest}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090b10] px-4 text-xs font-semibold text-slate-200 hover:border-sky-500/50 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingTest ? "Sending..." : "Send Test Alert"}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Hosted Public CRA Trust Portal (Growth Feature) */}
          <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-[#10131b] p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-slate-100">
                    Hosted Public CRA Trust Portal
                  </h2>
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                    Growth Preview
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Publish a read-only customer compliance page where enterprise buyers and EU
                  auditors can verify SHA-256 checksums and download CycloneDX 1.7 SBOM + OpenVEX
                  files per release (internal Annex VII and ENISA incident drafts remain strictly
                  private).
                </p>
              </div>
              {data.org.trust_portal_enabled && (
                <Link
                  href={`/trust/${data.org.slug}`}
                  target="_blank"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  <span>Open /trust/{data.org.slug}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>

            <form onSubmit={handleSaveTrustPortal} className="space-y-3">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 bg-[#090b10] px-4 py-3">
                <input
                  type="checkbox"
                  checked={trustEnabled}
                  onChange={(e) => setTrustEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 accent-emerald-400"
                />
                <span className="text-xs font-medium text-slate-200">
                  Enable public read-only Trust Portal at{" "}
                  <code className="font-mono text-emerald-300">/trust/{data.org.slug}</code>
                </span>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Public portal description (optional)
                </label>
                <input
                  type="text"
                  maxLength={220}
                  value={trustHeadline}
                  onChange={(e) => setTrustHeadline(e.target.value)}
                  placeholder={`Verified EU Cyber Resilience Act SBOMs & OpenVEX disclosures for ${data.org.name} customers.`}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={savingTrust}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-400 px-4 text-xs font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
                >
                  <span>{savingTrust ? "Saving..." : "Save Trust Portal Settings"}</span>
                </button>
                {data.org.trust_portal_enabled && (
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        "trust-url",
                        `${window.location.origin}/trust/${data.org.slug}`,
                        "Trust Portal URL"
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090b10] px-3.5 text-xs font-medium text-slate-200 hover:border-emerald-500/50"
                  >
                    {copiedId === "trust-url" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>Copy Portal Link</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
