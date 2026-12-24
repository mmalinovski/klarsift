import Fastify from "fastify";
import { parseGitHubRepoInput, ScanRequestSchema } from "@vexline/shared";
import { runFullRepoScan } from "./scanner/index.js";

const PORT = Number(process.env.WORKER_PORT || 4001);
const WORKER_API_KEY = process.env.WORKER_API_KEY || "dev-vexline-local-key";

const app = Fastify({ logger: true });

app.get("/health", async () => {
  return { ok: true, service: "vexline-worker", timestamp: new Date().toISOString() };
});

app.post("/scan", async (request, reply) => {
  const apiKey = request.headers["x-vexline-key"];
  if (apiKey !== WORKER_API_KEY) {
    return reply.status(401).send({ error: "Unauthorized worker request" });
  }

  const parsedBody = ScanRequestSchema.safeParse(request.body);
  if (!parsedBody.success) {
    return reply.status(400).send({ error: "Invalid scan payload", details: parsedBody.error.flatten() });
  }

  const repoInfo = parseGitHubRepoInput(parsedBody.data.repoUrl);
  if (!repoInfo) {
    return reply.status(400).send({
      error: "Please enter a valid public GitHub repository URL (e.g. https://github.com/owner/repo)",
    });
  }

  try {
    const payload = await runFullRepoScan(repoInfo.owner, repoInfo.repo);
    return reply.status(200).send(payload);
  } catch (err) {
    request.log.error(err);
    const message = err instanceof Error ? err.message : "Scan failed";
    return reply.status(500).send({ error: message });
  }
});

app.listen({ port: PORT, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
