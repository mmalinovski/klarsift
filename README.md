# Vexline

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)
[![EU CRA](https://img.shields.io/badge/EU%20CRA-Regulation%202024%2F2847-0284c7.svg)](https://vexline-production.up.railway.app/scope)
[![Vexline EU CRA Readiness](https://vexline-production.up.railway.app/api/badge/mmalinovski/vexline)](https://vexline-production.up.railway.app/report/mmalinovski/vexline)

**Zero-install EU Cyber Resilience Act (CRA) reachability scanner, BSI TR-03183-2 CycloneDX 1.7 SBOM generator, OpenVEX v0.2.0 drafter, and 24-hour ENISA Article 14 filing pack for JavaScript/TypeScript, Python, Go & Rust software.**

> **Docker Hardened Images & Chainguard clean your Linux base OS. Vexline handles your app code** — pruning false-alarm CVEs directly from your JS/TS, Python, Go, and Rust imports without running `npm install`, `pip`, `go build`, or `cargo`, exporting EU-ready compliance artifacts in ~15 seconds.

- **Instant Public Repo Scanner (no signup):** https://vexline-production.up.railway.app
- **Live 100-Repo Self-Hosted CRA Benchmark:** https://vexline-production.up.railway.app/benchmark
- **60-Second EU CRA Scope Checker:** https://vexline-production.up.railway.app/scope
- **Cloud Beta Pricing (Private Repos & 10-Year Archives):** https://vexline-production.up.railway.app/pricing

---

## Screenshots

### CRA Readiness Cockpit (Zero-Install Reachability + OpenVEX + Annex VII)
![Vexline CRA Readiness Cockpit for umami-software/umami](./docs/report-cockpit.png)

### Live 100-Repo Self-Hosted EU CRA Benchmark
![Vexline 100-Repo Self-Hosted EU CRA Benchmark](./docs/benchmark.png)

---

## 100-Repo Self-Hosted Benchmark Highlights

We scanned **100 popular self-hosted & open-core JS/TS repositories** ahead of the **Dec 11, 2027** EU CRA full enforcement deadline (with Article 14 24-hour ENISA reporting already active since Sept 2026):

| Metric | Verified Live Result |
|---|---|
| **Repositories Benchmarked** | **100 / 100** self-hosted JS/TS apps |
| **SBOM Packages Inventoried** | **206,691** npm components (CycloneDX 1.7 + SHA-512 hashes) |
| **Raw OSV Alerts → Reachable** | **17,134 → 9,667** (**7,467 false alarms eliminated**, **44% overall cut**) |
| **Top Individual Noise Cuts** | `Lissy93/dashy` (**100%**), `ekko-studio` (**98%**), `ClickHouse/ClickStack` (**96%**), `umami` (**86%**), `suitenumerique/docs` (**80%**), `actual` (**75%**) |
| **`SECURITY.md` Present** | **78 / 100** (78%) |
| **RFC 9116 `/.well-known/security.txt`** | **3 / 100** (**97% missing**) |

---

## 5-Line GitHub Action (Self-Contained)

Drop Vexline into any JS/TS, Python, Go, or Rust repo (including hybrid monorepos) to generate `sbom.cdx.json`, `vex.openvex.json`, and `annex-vii-draft.md` on every PR/release, post a Markdown table to your GitHub Step Summary, and fail CI if a reachable actively exploited bug (CISA KEV / 24h ENISA trigger) appears:

```yaml
name: EU CRA Readiness & OpenVEX
on:
  pull_request:
  release:
    types: [published]

jobs:
  vexline-cra:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: mmalinovski/vexline/action@v1
        with:
          fail-on-kev: "true"
          upload-artifacts: "true"
```

## CLI Usage

```bash
# Scan any local JS/TS, Python, Go, or Rust repository (zero install required)
npx vexline scan .

# Fail CI on reachable 24-hour ENISA KEV triggers and save all compliance files
npx vexline scan . --out ./cra-bundle --fail-on-kev
```

Generated artifacts in `./cra-bundle/`:
- `sbom.cdx.json` — CycloneDX 1.7 SBOM with SHA-512 hashes, `purl`, and licenses (BSI TR-03183-2 aligned)
- `vex.openvex.json` — Separated OpenVEX v0.2.0 exploitability statements for pruned alerts
- `annex-vii-draft.md` — Pre-filled EU CRA Annex VII Technical Documentation Markdown draft
- `cra-report.json` — Full JSON metrics, runtime import call sites, and CRA hygiene checks

## Embed a Live README Badge

Add a live EU CRA badge for any scanned public GitHub repo:

```markdown
[![Vexline EU CRA Readiness](https://vexline-production.up.railway.app/api/badge/OWNER/REPO)](https://vexline-production.up.railway.app/report/OWNER/REPO)
```

---

## How It Works (Zero Untrusted Code Execution)

1. **Read-only shallow snapshot** (`git clone --depth 1 --filter=blob:limit=1m`) — never runs `npm install`, `pip install`, `go build`, or `cargo`.
2. **BSI TR-03183-2 SBOM generation** via `@cyclonedx/cdxgen` (CycloneDX 1.7, SHA-512 hashes, `purl`, licenses) across `npm`, `PyPI`, `Go`, and `Cargo` ecosystems, strictly separated from live vulnerability state.
3. **Multi-language AST & static import reachability** — TypeScript Compiler API (`ts.createSourceFile`), Python import/stdlib parser, Go `import` / `go.mod` parser, and Rust `use` / `extern crate` / `Cargo.lock` parser + CycloneDX dependency-graph BFS propagation to separate dev/test-only and unreachable transitive chains from actual runtime call sites.
4. **OSV.dev + CISA KEV correlation & 24h ENISA Article 14 Pack** — resolves `GHSA` aliases to CVE IDs, flags reachable actively exploited vulnerabilities that trigger EU CRA Article 14 24-hour ENISA reporting clocks, and pre-fills the 3-stage ENISA filing dossier (24h Early Warning, 72h Notification, 14-Day Final Report).
5. **Honest dynamic-import disclosure** — explicitly counts and surfaces dynamic `import()` / `require()` / `importlib` expressions instead of pretending static analysis has zero false negatives.

---

## Monorepo Architecture

- `packages/cli` (`vexline`) — Standalone CLI binary (`vexline scan .`).
- `packages/shared` (`@vexline/shared`) — Shared Zod schemas, strict GitHub URL allowlist validator, OpenVEX types, and `SECURITY.md` / `security.txt` / Annex VII generators.
- `action/action.yml` — Self-contained composite GitHub Action (`mmalinovski/vexline/action@v1`).
- `apps/worker` (`@vexline/worker`) — Stateless Fastify scanner service (`:4001`).
- `apps/web` (`@vexline/web`) — Next.js 15 App Router UI + SSE real-time updates (`/api/events`) + SVG badges (`/api/badge/[owner]/[repo]`) + dynamic OpenGraph cards.
- `supabase/schema.sql` — PostgreSQL schema with RLS for Supabase cloud persistence (falls back to `.vexline-data/` locally).

## Local Development

```bash
npm install
npm rebuild typescript
npm run build

# Terminal 1 — start scanner worker on :4001
npm run dev:worker

# Terminal 2 — start Next.js web app on :3000
npm run dev:web
```

## License

[Apache-2.0](./LICENSE)
