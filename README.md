# Klarsift

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)
[![EU CRA](https://img.shields.io/badge/EU%20CRA-Regulation%202024%2F2847-0284c7.svg)](https://klarsift.com/scope)
[![Klarsift EU CRA Readiness](https://klarsift.com/api/badge/mmalinovski/klarsift)](https://klarsift.com/report/mmalinovski/klarsift)

**Zero-install EU Cyber Resilience Act (CRA) reachability scanner, BSI TR-03183-2 CycloneDX 1.7 SBOM generator, OpenVEX v0.2.0 drafter, 24-hour ENISA Article 14 filing pack, and 10-year zero-source-code release vault for JavaScript/TypeScript, Python, Go, Rust & Java software.**

> **Docker Hardened Images & Chainguard clean your Linux base OS. Klarsift handles your app code** — pruning false-alarm CVEs directly from your JS/TS, Python, Go, Rust, and Java/Kotlin imports & function calls without running `npm install`, `pip`, `go build`, `cargo`, or `mvn`, exporting EU-ready compliance artifacts in ~15 seconds.

- **Instant Public Repo Scanner (no signup):** https://klarsift.com
- **Live 115-Repo 5-Language CRA Benchmark:** https://klarsift.com/benchmark
- **60-Second EU CRA Scope Checker:** https://klarsift.com/scope
- **Zero-Source Cloud Vault & Pricing:** https://klarsift.com/pricing

---

## Screenshots

### Symbol-Level Reachability Cockpit (`pocketbase/pocketbase` — `Fn Called` vs `Fn Not Directly Called`)
![Klarsift Symbol-Level Reachability Cockpit for pocketbase/pocketbase](./docs/report-cockpit.png)

### Live 115-Repo 5-Language EU CRA Benchmark
![Klarsift 115-Repo 5-Language EU CRA Benchmark](./docs/benchmark.png)

---

## 115-Repo 5-Language Self-Hosted Benchmark Highlights

We scanned **115 popular self-hosted & open-core repositories across JS/TS, Python, Go, Rust & Java** ahead of the **Dec 11, 2027** EU CRA full enforcement deadline (with Article 14 24-hour ENISA reporting already active since Sept 2026):

| Metric | Verified Live Result |
|---|---|
| **Repositories Benchmarked** | **115 / 115** self-hosted apps across **JS/TS, Python, Go, Rust & Java** (`216,064` SBOM packages) |
| **Raw OSV Alerts → Reachable** | **17,906 → 10,247** (**7,659 false alarms pruned**, **43% aggregate cut**) |
| **CISA KEV False-Alarm Elimination** | **37 raw CISA KEVs → 4 reachable 24h ENISA triggers** (**89% false-alarm KEVs pruned**) |
| **Top Individual Noise Cuts** | `Lissy93/dashy` (**100%**), `ekko-studio` (**98%**), `ClickHouse/ClickStack` (**96%**), `kestra-io/kestra` (**96%**, Java), `umami` (**86%**), `suitenumerique/docs` (**80%**), `actual` (**75%**) |
| **Symbol-Level Proof** | Isolates exact vulnerable function calls (e.g. `html.Parse()` on `pocketbase/pocketbase`) vs. unused sibling CVEs in the same package |
| **RFC 9116 `/.well-known/security.txt`** | **4 / 115** (**96.5% missing**) |
| **Public OpenVEX v0.2.0 per Release** | **0 / 115** |

---

## 5-Line GitHub Action (Self-Contained)

Drop Klarsift into any JS/TS, Python, Go, Rust, or Java repo (including hybrid monorepos) to generate `sbom.cdx.json`, `vex.openvex.json`, and `annex-vii-draft.md` on every PR/release, post a Markdown table to your GitHub Step Summary, and fail CI if a reachable actively exploited bug (CISA KEV / 24h ENISA trigger) appears:

```yaml
name: EU CRA Readiness & OpenVEX
on:
  pull_request:
  release:
    types: [published]

jobs:
  klarsift-cra:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: mmalinovski/klarsift/action@v1
        with:
          fail-on-kev: "true"
          upload-artifacts: "true"
```

## CLI Usage

```bash
# Scan any local JS/TS, Python, Go, Rust, or Java repository (zero install required)
npx klarsift scan .

# Fail CI on reachable 24-hour ENISA KEV triggers and save all compliance files
npx klarsift scan . --out ./cra-bundle --fail-on-kev

# Lock a confidential release in your 10-Year EU CRA Vault (0% source code uploaded)
KLARSIFT_API_KEY="ks_live_..." npx klarsift scan . --upload --redact-paths --tag v1.0.0
```

Generated artifacts in `./cra-bundle/`:
- `sbom.cdx.json` — CycloneDX 1.7 SBOM with SHA-512 hashes, `purl`, and licenses (BSI TR-03183-2 aligned)
- `vex.openvex.json` — Separated OpenVEX v0.2.0 exploitability statements for pruned alerts
- `annex-vii-draft.md` — Pre-filled EU CRA Annex VII Technical Documentation Markdown draft
- `cra-report.json` — Full JSON metrics, runtime import call sites, and CRA hygiene checks

## Embed a Live README Badge

Add a live EU CRA badge for any scanned public GitHub repo:

```markdown
[![Klarsift EU CRA Readiness](https://klarsift.com/api/badge/OWNER/REPO)](https://klarsift.com/report/OWNER/REPO)
```

---

## How It Works (Zero Untrusted Code Execution)

1. **Read-only shallow snapshot** (`git clone --depth 1 --filter=blob:limit=1m`) — never runs `npm install`, `pip install`, `go build`, `cargo`, or `mvn`.
2. **BSI TR-03183-2 SBOM generation** via `@cyclonedx/cdxgen` (CycloneDX 1.7, SHA-512 hashes, `purl`, licenses) across `npm`, `PyPI`, `Go`, `Cargo`, and `Maven/Gradle` ecosystems, strictly separated from live vulnerability state.
3. **Multi-language AST, import & symbol-level reachability** — TypeScript Compiler API (`ts.createSourceFile`), Python import/stdlib parser, Go `import` / `go.mod` parser, Rust `use` / `Cargo.lock` parser, and Java/Kotlin `import` / `pom.xml` / Gradle parser + CycloneDX dependency-graph BFS propagation & OSV vulnerable-symbol call matching to separate dev/test-only and unreachable transitive chains from actual runtime call sites.
4. **OSV.dev + CISA KEV correlation & 24h ENISA Article 14 Pack** — resolves `GHSA` aliases to CVE IDs, flags reachable actively exploited vulnerabilities that trigger EU CRA Article 14 24-hour ENISA reporting clocks, and pre-fills the 3-stage ENISA filing dossier (24h Early Warning, 72h Notification, 14-Day Final Report).
5. **Honest dynamic-import disclosure** — explicitly counts and surfaces dynamic `import()` / `require()` / `importlib` / `Class.forName()` expressions instead of pretending static analysis has zero false negatives.

---

## Monorepo Architecture

- `packages/cli` (`klarsift`) — Standalone CLI binary (`klarsift scan .`).
- `packages/shared` (`@klarsift/shared`) — Shared Zod schemas, strict GitHub URL allowlist validator, OpenVEX types, and `SECURITY.md` / `security.txt` / Annex VII generators.
- `action/action.yml` — Self-contained composite GitHub Action (`mmalinovski/klarsift/action@v1`).
- `apps/worker` (`@klarsift/worker`) — Stateless Fastify scanner service (`:4001`).
- `apps/web` (`@klarsift/web`) — Next.js 15 App Router UI + SSE real-time updates (`/api/events`) + SVG badges (`/api/badge/[owner]/[repo]`) + dynamic OpenGraph cards.
- `supabase/schema.sql` — PostgreSQL schema with RLS for Supabase cloud persistence (falls back to `.klarsift-data/` locally).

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
