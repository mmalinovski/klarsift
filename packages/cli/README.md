# klarsift

Zero-install **EU Cyber Resilience Act (CRA)** reachability scanner, **BSI TR-03183-2 CycloneDX 1.7 SBOM**, **OpenVEX v0.2.0**, and **Annex VII** technical dossier CLI for **JavaScript/TypeScript, Python, Go, Rust, and Java/Kotlin** repositories (including hybrid monorepos).

- **Web Scanner & 115-Repo Live Benchmark:** https://klarsift.up.railway.app
- **Cloud Beta Pricing:** https://klarsift.up.railway.app/pricing
- **Source & GitHub Action:** https://github.com/mmalinovski/klarsift

## Quickstart

```bash
# Scan the current JS/TS, Python, Go, Rust, or Java repo (zero install required)
npx klarsift scan .

# Fail CI if a reachable CISA KEV (24h ENISA Article 14 trigger) is detected
npx klarsift scan . --out ./cra-bundle --fail-on-kev

# Lock a confidential release in your 10-Year EU CRA Vault (0% source code uploaded)
KLARSIFT_API_KEY="ks_live_..." npx klarsift scan . --upload --redact-paths --tag v1.0.0
```

## Generated Files (`./klarsift-out/`)

| File | Purpose |
|---|---|
| `sbom.cdx.json` | CycloneDX 1.7 SBOM with SHA-512 hashes, `purl`, and licenses (BSI TR-03183-2 aligned) |
| `vex.openvex.json` | Separated OpenVEX v0.2.0 document proving why dev-only / type-only / unreachable CVEs don't affect runtime |
| `annex-vii-draft.md` | Pre-filled EU CRA Annex VII Technical Documentation Markdown draft |
| `cra-report.json` | Structured JSON report with metrics, call sites, and hygiene checklist |

## GitHub Actions (5 Lines)

```yaml
- uses: actions/checkout@v4
- uses: mmalinovski/klarsift/action@v1
  with:
    fail-on-kev: "true"
    upload-artifacts: "true"
```

## License

Apache-2.0
