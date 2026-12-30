"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { humanizeError } from "@/lib/errors";
import { Spinner } from "./Spinner";
import { useToast } from "./ToastProvider";

export function CloudAuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite") || "";
  const { notify } = useToast();

  const [mode, setMode] = useState<"register" | "login">(inviteToken ? "register" : "register");
  const [name, setName] = useState("");
  const [orgName, setOrgName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const emailId = useId();
  const passId = useId();
  const nameId = useId();
  const orgId = useId();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "register" ? "/api/cloud/auth/register" : "/api/cloud/auth/login";
      const payload =
        mode === "register"
          ? {
              email: email.trim(),
              password,
              name: name.trim() || email.split("@")[0],
              orgName: orgName.trim() || undefined,
              inviteToken: inviteToken || undefined,
            }
          : {
              email: email.trim(),
              password,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error || humanizeError(undefined, res.status);
        setErrorMsg(msg);
        notify({ variant: "error", title: "Authentication failed", description: msg });
        return;
      }

      // If existing user logged in with an invite link, accept invite immediately
      if (mode === "login" && inviteToken) {
        await fetch("/api/cloud/invites/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: inviteToken }),
        }).catch(() => {});
      }

      notify({
        variant: "success",
        title: mode === "register" ? "Cloud Beta workspace created" : "Signed in to Klarsift Cloud",
        description: "Redirecting to your 10-Year Release Vault...",
      });
      router.push("/cloud");
      router.refresh();
    } catch (err) {
      const msg = humanizeError(err);
      setErrorMsg(msg);
      notify({ variant: "error", title: "Connection error", description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-500/40 bg-sky-500/10 text-sky-400">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-100">
          {inviteToken
            ? "Join your team’s Klarsift Vault"
            : mode === "register"
              ? "Start Klarsift Cloud Beta"
              : "Sign in to Klarsift Cloud"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Zero-source-code 10-Year EU CRA Release Vault &amp; daily 24h ENISA KEV Watch. No credit
          card required during beta.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#10131b] p-6">
        <div className="mb-5 grid grid-cols-2 rounded-xl border border-slate-800 bg-[#090b10] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setErrorMsg(null);
            }}
            className={`min-h-[38px] rounded-lg transition ${
              mode === "register"
                ? "bg-sky-400 font-semibold text-slate-950"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Create Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMsg(null);
            }}
            className={`min-h-[38px] rounded-lg transition ${
              mode === "login"
                ? "bg-sky-400 font-semibold text-slate-950"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <>
              <div>
                <label htmlFor={nameId} className="block text-xs font-medium text-slate-300">
                  Your name
                </label>
                <input
                  id={nameId}
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Novak"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
                />
              </div>

              {!inviteToken && (
                <div>
                  <label htmlFor={orgId} className="block text-xs font-medium text-slate-300">
                    Company / Team workspace name
                  </label>
                  <input
                    id={orgId}
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Acme Systems EU"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
                  />
                </div>
              )}
            </>
          )}

          <div>
            <label htmlFor={emailId} className="block text-xs font-medium text-slate-300">
              Work email
            </label>
            <input
              id={emailId}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor={passId} className="block text-xs font-medium text-slate-300">
              Password
            </label>
            <input
              id={passId}
              type="password"
              required
              minLength={8}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-rose-400">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Spinner size="sm" label="Signing in" />
                <span>{mode === "register" ? "Creating workspace..." : "Signing in..."}</span>
              </>
            ) : (
              <>
                <span>
                  {mode === "register" ? "Create Cloud Beta Workspace" : "Sign In to Vault"}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-[11px] leading-relaxed text-slate-400">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            <strong className="text-slate-200">0% Source Code Uploaded:</strong> Your confidential
            repos stay inside your own CI runner. Only open-source SBOM &amp; reachability metadata
            syncs to your 10-Year Vault.
          </span>
        </div>
      </div>

      <p className="text-center text-xs text-slate-500">
        Need only a public repo scan?{" "}
        <Link href="/" className="text-sky-400 hover:underline">
          Use the free scanner without logging in →
        </Link>
      </p>
    </div>
  );
}
