# SpendIQ 1.0.0 — Build Reproduction Instructions

## Prerequisites
| Item | Version used for the release build | Required |
|---|---|---|
| Node.js | v22 (see `08_Release_Control/build_metadata.json`) | ≥ 20 |
| npm | bundled with Node | yes |
| esbuild | 0.25.10 (pinned in `package.json`, locked in `package-lock.json`) | yes (installed by `npm ci`) |
| Python 3 + openpyxl | 3.x / 3.1.5 | for the oracle and generator checks only |
| Playwright + Chromium | preinstalled globally (resolved via `npm root -g`) | for browser E2E only |
| `zip`, `unzip`, `pdfinfo` | any | packaging and verification only |

There are **no runtime dependencies**: the application is a single self-contained HTML file.

## Build

```bash
unzip SpendIQ_1.0.0_Source.zip -d spendiq && cd spendiq
```

```bash
npm ci
```

```bash
npm run build
```

The output is `dist/SpendIQ.html`. Its SHA-256 must equal the hash of `01_Application/SpendIQ_1.0.0.html` in `SHA256SUMS.txt`. The esbuild bundle is deterministic: no timestamps are embedded, so the rebuild is byte-identical. The release script verifies this on every build.

## Test

```bash
npm test
```

```bash
npm run e2e
```

```bash
npm run oracle
```

```bash
npm run generator
```

```bash
node scripts/ga/equivalence.mjs ga-baseline-rc2
```

| Command | What it checks |
|---|---|
| `npm test` | Unit + integration tests (financial engine, parsers, governance, contract, templates, golden datasets, pilot) |
| `npm run e2e` | Builds, then runs the Chromium browser suites |
| `npm run oracle` | Independent Python/openpyxl check of exported workbooks |
| `npm run generator` | Synthetic generators reproduce every fixture cell by cell |
| `node scripts/ga/equivalence.mjs ga-baseline-rc2` | RC2 vs current engine equivalence; needs the git repository with tag `ga-baseline-rc2` |

Without `reference/PromoIQ_V26_2.html`, the PromoIQ closed-loop browser tests report **NOT RUN (skipped)**. That file is user-supplied and is not distributed.

## Full release
`node scripts/ga/release.mjs` runs every suite, computes the release gates, generates the reports, assembles `SpendIQ_1.0_GA_Release_Package.zip`, scans it, verifies the extracted package, and writes the manifest and checksums.
