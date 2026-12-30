import crypto from "node:crypto";
import { spawn } from "node:child_process";

const webPort = process.env.PORT || "3000";
const workerPort = process.env.WORKER_PORT || "4001";
// Generate a strong random per-boot internal secret if none is explicitly configured
const internalKey =
  process.env.KLARSIFT_WORKER_API_KEY ||
  process.env.VEXLINE_WORKER_API_KEY ||
  process.env.WORKER_API_KEY ||
  crypto.randomBytes(32).toString("hex");

const sharedEnv = {
  ...process.env,
  WORKER_HOST: "127.0.0.1",
  WORKER_PORT: workerPort,
  WORKER_API_KEY: internalKey,
  KLARSIFT_WORKER_URL: `http://127.0.0.1:${workerPort}`,
  KLARSIFT_WORKER_API_KEY: internalKey,
  VEXLINE_WORKER_URL: `http://127.0.0.1:${workerPort}`,
  VEXLINE_WORKER_API_KEY: internalKey,
};

console.log(`[klarsift] Starting internal worker on 127.0.0.1:${workerPort}...`);
const worker = spawn("node", ["apps/worker/dist/server.js"], {
  env: sharedEnv,
  stdio: "inherit",
});

console.log(`[klarsift] Starting Next.js web server on 0.0.0.0:${webPort}...`);
const web = spawn(
  "./node_modules/.bin/next",
  ["start", "apps/web", "-H", "0.0.0.0", "-p", webPort],
  {
    env: sharedEnv,
    stdio: "inherit",
  }
);

function shutdown(signal) {
  console.log(`[klarsift] Received ${signal}, shutting down...`);
  worker.kill(signal);
  web.kill(signal);
  setTimeout(() => process.exit(0), 3000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

worker.on("exit", (code) => {
  console.error(`[klarsift] Worker exited with code ${code}`);
  web.kill("SIGTERM");
  process.exit(code ?? 1);
});

web.on("exit", (code) => {
  console.error(`[klarsift] Web server exited with code ${code}`);
  worker.kill("SIGTERM");
  process.exit(code ?? 1);
});
