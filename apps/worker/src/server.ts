import crypto from "node:crypto";
import Fastify from "fastify";
import { parseGitHubRepoInput, ScanRequestSchema, type ScanPayload } from "@klarsift/shared";
import { reapStaleTempDirs } from "./scanner/clone.js";
import { runFullRepoScan } from "./scanner/index.js";

const PORT = Number(process.env.WORKER_PORT || 4001);
const HOST = process.env.WORKER_HOST || "127.0.0.1";
const WORKER_API_KEY = process.env.WORKER_API_KEY || "dev-klarsift-local-key";

const MAX_CONCURRENT_SCANS = Math.max(1, Number(process.env.MAX_CONCURRENT_SCANS || 2));
const MAX_QUEUED_SCANS = Math.max(2, Number(process.env.MAX_QUEUED_SCANS || 8));
const QUEUE_WAIT_TIMEOUT_MS = Math.max(5_000, Number(process.env.QUEUE_WAIT_TIMEOUT_MS || 45_000));

let activeScans = 0;
const waitQueue: Array<{ resolve: () => void; timer: ReturnType<typeof setTimeout> }> = [];
const inFlightByRepo = new Map<string, Promise<ScanPayload>>();

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function acquireScanSlot(): Promise<void> {
  if (activeScans < MAX_CONCURRENT_SCANS) {
    activeScans += 1;
    return;
  }
  if (waitQueue.length >= MAX_QUEUED_SCANS) {
    throw new Error("SCANNER_BUSY");
  }
  await new Promise<void>((resolve, reject) => {
    const entry = {
      resolve: () => {
        clearTimeout(entry.timer);
        resolve();
      },
      timer: setTimeout(() => {
        const idx = waitQueue.indexOf(entry);
        if (idx !== -1) waitQueue.splice(idx, 1);
        reject(new Error("SCANNER_BUSY"));
      }, QUEUE_WAIT_TIMEOUT_MS),
    };
    waitQueue.push(entry);
  });
  activeScans += 1;
}

function releaseScanSlot(): void {
  activeScans = Math.max(0, activeScans - 1);
  const next = waitQueue.shift();
  if (next) next.resolve();
}

async function runCoalescedScan(owner: string, repo: string): Promise<ScanPayload> {
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const existing = inFlightByRepo.get(key);
  if (existing) {
    return existing;
  }

  const job = (async () => {
    await acquireScanSlot();
    try {
      return await runFullRepoScan(owner, repo);
    } finally {
      releaseScanSlot();
    }
  })();

  inFlightByRepo.set(key, job);
  try {
    return await job;
  } finally {
    inFlightByRepo.delete(key);
  }
}

const app = Fastify({ logger: true });

app.get("/health", async () => {
  return {
    ok: true,
    service: "klarsift-worker",
    activeScans,
    queuedScans: waitQueue.length,
    maxConcurrentScans: MAX_CONCURRENT_SCANS,
    timestamp: new Date().toISOString(),
  };
});

app.post("/scan", async (request, reply) => {
  const rawKey = request.headers["x-klarsift-key"];
  const apiKey = typeof rawKey === "string" ? rawKey : "";
  if (!apiKey || !timingSafeCompare(apiKey, WORKER_API_KEY)) {
    return reply.status(401).send({ error: "Unauthorized worker request" });
  }

  const parsedBody = ScanRequestSchema.safeParse(request.body);
  if (!parsedBody.success) {
    return reply
      .status(400)
      .send({ error: "Invalid scan payload", details: parsedBody.error.flatten() });
  }

  const repoInfo = parseGitHubRepoInput(parsedBody.data.repoUrl);
  if (!repoInfo) {
    return reply.status(400).send({
      error: "Please enter a valid public GitHub repository URL (e.g. https://github.com/owner/repo)",
    });
  }

  try {
    const payload = await runCoalescedScan(repoInfo.owner, repoInfo.repo);
    return reply.status(200).send(payload);
  } catch (err) {
    if (err instanceof Error && err.message === "SCANNER_BUSY") {
      return reply
        .status(503)
        .header("Retry-After", "15")
        .send({
          error: "The scanner is handling heavy traffic right now. Please try again in 15 seconds.",
        });
    }
    request.log.error(err);
    const message = err instanceof Error ? err.message : "Scan failed";
    return reply.status(500).send({ error: message });
  }
});

// Clean up any orphaned temp clone dirs on boot and every 30 minutes
const reapedOnBoot = reapStaleTempDirs();
if (reapedOnBoot > 0) {
  app.log.info({ reapedOnBoot }, "Cleaned up orphaned scan temp directories on startup");
}
const reaperInterval = setInterval(() => {
  const count = reapStaleTempDirs();
  if (count > 0) {
    app.log.info({ reaped: count }, "Cleaned up stale scan temp directories");
  }
}, 30 * 60 * 1000);
reaperInterval.unref();

// Graceful shutdown so Railway container swaps drain in-flight HTTP responses cleanly
let shuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(reaperInterval);
  app.log.info({ signal }, "Shutting down klarsift-worker gracefully");
  try {
    await app.close();
  } catch (err) {
    app.log.error(err, "Error closing worker server");
  } finally {
    process.exit(0);
  }
}

process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => void gracefulShutdown("SIGINT"));

app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
