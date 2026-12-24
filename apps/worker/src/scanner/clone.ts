import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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
  const workDir = path.join(os.tmpdir(), `vexline-scan-${scanId}`);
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
    await execFileAsync(
      "git",
      ["clone", "--depth", "1", "--single-branch", "--no-tags", "--filter=blob:limit=1m", repoUrl, repoDir],
      {
        timeout: 90_000,
        maxBuffer: 10 * 1024 * 1024,
        env: {
          PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
          GIT_TERMINAL_PROMPT: "0",
          HOME: workDir,
        },
      }
    );

    const { stdout } = await execFileAsync("git", ["-C", repoDir, "rev-parse", "HEAD"], {
      timeout: 5_000,
      env: {
        PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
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
