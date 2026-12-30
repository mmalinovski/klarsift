import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const TEMP_DIR_PREFIXES = ["klarsift-scan-", "vexline-scan-"];

/**
 * Sweep orphaned scan temp directories older than maxAgeMs so a crash/OOM
 * can never slowly fill ephemeral container disk on Railway.
 */
export function reapStaleTempDirs(maxAgeMs = 30 * 60 * 1000): number {
  let removed = 0;
  const tmp = os.tmpdir();
  const cutoff = Date.now() - maxAgeMs;
  try {
    for (const entry of fs.readdirSync(tmp)) {
      if (!TEMP_DIR_PREFIXES.some((p) => entry.startsWith(p))) continue;
      const fullPath = path.join(tmp, entry);
      try {
        const stat = fs.lstatSync(fullPath);
        if (stat.isDirectory() && stat.mtimeMs < cutoff) {
          fs.rmSync(fullPath, { recursive: true, force: true });
          removed += 1;
        }
      } catch {
        // Ignore racing deletions
      }
    }
  } catch {
    // Best-effort sweep
  }
  return removed;
}

export interface CloneResult {
  workDir: string;
  repoDir: string;
  commitSha: string;
  durationMs: number;
  cleanup: () => void;
}

export async function safeShallowClone(owner: string, repo: string): Promise<CloneResult> {
  const t0 = performance.now();
  const scanId = crypto.randomUUID();
  const workDir = path.join(os.tmpdir(), `klarsift-scan-${scanId}`);
  const repoDir = path.join(workDir, "repo");
  fs.mkdirSync(workDir, { recursive: true });

  const cleanup = () => {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  };

  const repoUrl = `https://github.com/${owner}/${repo}.git`;

  try {
    // Hardened clone against untrusted public repos:
    // - Disable symlinks so malicious repos cannot point into /etc or /proc
    // - Disable git hooks, fsmonitor, submodules, and local file:// protocol
    // - Limit blob size to 1 MB to prevent huge binary DoS
    await execFileAsync(
      "git",
      [
        "clone",
        "-c",
        "core.symlinks=false",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "submodule.recurse=false",
        "-c",
        "protocol.file.allow=never",
        "--no-recurse-submodules",
        "--depth",
        "1",
        "--single-branch",
        "--no-tags",
        "--filter=blob:limit=1m",
        repoUrl,
        repoDir,
      ],
      {
        timeout: 90_000,
        maxBuffer: 10 * 1024 * 1024,
        env: {
          PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
          GIT_TERMINAL_PROMPT: "0",
          GIT_ALLOW_PROTOCOL: "https",
          HOME: workDir,
        },
      }
    );

    const { stdout } = await execFileAsync("git", ["-C", repoDir, "rev-parse", "HEAD"], {
      timeout: 5_000,
      env: {
        PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
        HOME: workDir,
      },
    });

    return {
      workDir,
      repoDir,
      commitSha: stdout.trim(),
      durationMs: Math.round(performance.now() - t0),
      cleanup,
    };
  } catch (err) {
    cleanup();
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to clone https://github.com/${owner}/${repo}: ${message}`);
  }
}
