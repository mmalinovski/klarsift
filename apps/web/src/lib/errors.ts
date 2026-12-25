/**
 * Converts low-level network, git, or worker errors into clear,
 * plain-English messages that tell the user what happened and what to do next.
 */
export function humanizeError(raw: unknown, status?: number): string {
  const text =
    typeof raw === "string"
      ? raw.trim()
      : raw instanceof Error
        ? raw.message.trim()
        : "";
  const lower = text.toLowerCase();

  if (status === 429 || lower.includes("rate limit") || lower.includes("too many requests")) {
    return text || "You've reached the hourly limit for fresh scans. Cached reports still open right away — please try again shortly.";
  }

  if (
    lower.includes("not found") ||
    lower.includes("repository not found") ||
    lower.includes("could not read username") ||
    lower.includes("authentication failed")
  ) {
    return "We couldn't access that repository on GitHub. Make sure the link is spelled right and the repo is public (private repos aren't supported in the web scanner yet).";
  }

  if (
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("aborted") ||
    status === 504
  ) {
    return "This repository is huge and took longer than our 3-minute web scan limit. Try running the free CLI locally (`npx @vexline/cli scan .`) for instant, unlimited scans.";
  }

  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network error") ||
    lower.includes("econnrefused") ||
    lower.includes("enotfound") ||
    status === 502 ||
    status === 503
  ) {
    return "We couldn't reach the scanning service right now. Check your internet connection or try again in a few seconds.";
  }

  if (lower.includes("valid public github") || lower.includes("invalid scan request")) {
    return "Please enter a public GitHub URL (like https://github.com/umami-software/umami) or a short owner/repo name.";
  }

  if (lower.includes("valid work email") || lower.includes("valid email")) {
    return "That doesn't look like a valid email address. Double-check for typos and try again.";
  }

  if (lower.includes("clone failed") || lower.includes("git clone")) {
    return "We couldn't download a snapshot of that repository from GitHub. It may be private, renamed, or temporarily unavailable.";
  }

  if (text && text.length < 220 && !lower.includes("stack") && !lower.includes("exception")) {
    return text;
  }

  return "Something went wrong while running this request. Please wait a moment and try again.";
}

/**
 * Lightweight client-side check for GitHub repo inputs.
 * Returns null if valid, or a friendly hint if clearly malformed.
 */
export function validateGitHubInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Paste a GitHub repo link or type owner/repo to start a scan.";
  }

  // Allow owner/repo shorthand
  if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\.git)?$/.test(trimmed)) {
    return null;
  }

  // Allow github.com URLs (with or without https://)
  const withProto = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase();
    if (host !== "github.com" && host !== "www.github.com") {
      return "Right now the web scanner supports public GitHub.com repositories (e.g. github.com/owner/repo).";
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) {
      return "Include both the organization and repository name, like github.com/umami-software/umami.";
    }
    return null;
  } catch {
    return "Try a link like https://github.com/umami-software/umami or just umami-software/umami.";
  }
}
