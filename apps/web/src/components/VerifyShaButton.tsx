"use client";

import { useState } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Spinner } from "./Spinner";
import { useToast } from "./ToastProvider";

interface VerifyShaButtonProps {
  /** Download URL returning the raw artifact bytes (e.g. SBOM JSON) */
  url: string;
  /** Expected 64-char hex SHA-256 checksum recorded in the immutable Vault */
  expectedSha256: string;
  label?: string;
}

/**
 * Client-side cryptographic verifier using Web Crypto API (crypto.subtle.digest).
 * Downloads the artifact in-browser, computes its real SHA-256 digest, and compares
 * against the immutable Vault checksum — zero trust required.
 */
export function VerifyShaButton({
  url,
  expectedSha256,
  label = "Verify SHA-256",
}: VerifyShaButtonProps) {
  const { notify } = useToast();
  const [state, setState] = useState<"idle" | "verifying" | "verified" | "mismatch">("idle");

  async function handleVerify() {
    if (typeof window === "undefined" || !window.crypto?.subtle) {
      notify({
        variant: "error",
        title: "Web Crypto unavailable",
        description: "Browser SHA-256 verification requires HTTPS.",
      });
      return;
    }

    setState("verifying");
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        setState("idle");
        notify({ variant: "error", title: `Could not fetch artifact (HTTP ${res.status})` });
        return;
      }
      const bytes = await res.arrayBuffer();
      const digestBuf = await window.crypto.subtle.digest("SHA-256", bytes);
      const actualHex = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      if (actualHex.toLowerCase() === expectedSha256.toLowerCase()) {
        setState("verified");
        notify({
          variant: "success",
          title: "Cryptographic SHA-256 match verified",
          description: `Browser computed ${actualHex.slice(0, 20)}… — matches the locked 10-Year Vault hash.`,
        });
      } else {
        setState("mismatch");
        notify({
          variant: "error",
          title: "SHA-256 hash mismatch",
          description: `Expected ${expectedSha256.slice(0, 16)}…, got ${actualHex.slice(0, 16)}….`,
        });
      }
    } catch {
      setState("idle");
      notify({ variant: "error", title: "Verification failed — check network connection" });
    }
  }

  if (state === "verified") {
    return (
      <span className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>SHA-256 Verified</span>
      </span>
    );
  }

  if (state === "mismatch") {
    return (
      <span className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300">
        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Hash Mismatch</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleVerify()}
      disabled={state === "verifying"}
      title="Download SBOM in your browser and verify its SHA-256 fingerprint using Web Crypto"
      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-60"
    >
      {state === "verifying" ? (
        <Spinner size="xs" label="Computing SHA-256" />
      ) : (
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{state === "verifying" ? "Verifying..." : label}</span>
    </button>
  );
}
