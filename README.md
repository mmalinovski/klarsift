# Vexline

**EU Cyber Resilience Act (CRA) Reachability, BSI TR-03183-2 SBOM & OpenVEX Autopilot for modern JS/TS software.**

> Docker Hardened Images clean your base OS. Vexline handles the other 80% of EU CRA compliance: your application-layer `npm` dependencies, zero-install TypeScript AST reachability, BSI TR-03183-2 CycloneDX 1.7 SBOMs, OpenVEX v0.2.0 drafts, and live CISA KEV 24-hour ENISA triggers.

## Architecture

- `packages/shared` — Shared Zod schemas, strict GitHub URL allowlist validator, OpenVEX types, and `SECURITY.md` / `security.txt` templates.
- `apps/worker` — Stateless Fastify scanner container (`git clone --depth 1` with zero `npm install`, `@cyclonedx/cdxgen` CycloneDX 1.7 + BSI scorer, TypeScript Compiler API reachability & transitive graph pruning, OSV.dev alias resolution + CISA KEV).
- `apps/web` — Next.js App Router + TypeScript + Tailwind CSS UI (`/` Repo Scanner, `/scope` 60s CRA Scope Checker, `/report/[owner]/[repo]` CRA Readiness Cockpit, `/benchmark` Self-Hosted CRA Benchmark).
- `supabase/schema.sql` — Ready-to-run PostgreSQL schema for cloud deployment (works locally out of the box via `.vexline-data/` without external DB setup).

## Local Quickstart

```bash
npm install
npm run build --workspace=@vexline/shared

# Terminal 1 — start scanner worker on :4001
npm run dev:worker

# Terminal 2 — start Next.js web app on :3000
npm run dev:web
```

Open `http://localhost:3000` and scan any public JS/TS GitHub repository (e.g. `umami-software/umami`).
