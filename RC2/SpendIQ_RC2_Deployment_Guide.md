# SpendIQ 1.0 RC2 — Deployment Guide

## 1. What is deployed
`SpendIQ_1.0_RC2.html` is one self-contained HTML file (about 245 KB) holding all JavaScript and CSS inline.
- No server and no installation.
- No external CDN, fonts, analytics or telemetry.
- Its Content Security Policy blocks every network connection (`default-src 'none'; connect-src 'none'`).

## 2. Supported environment
| Item | Status |
|---|---|
| Google Chrome / Chromium (≥ 110) | **Tested** (Chromium 158 in the build environment) |
| Microsoft Edge (Chromium, ≥ 110) | Expected to work (same engine). **NOT RUN** as a separate binary |
| Firefox ≥ 113, Safari ≥ 16.4 | Required APIs exist (`DecompressionStream`). **NOT RUN** |
| Screen | Desktop, 1280 px wide or more; tested at 1280, 1440 and 1920 px and at 100, 125 and 150 % zoom |
| Network | None required. Fully tested with the network disabled |

## 3. Install and run
1. Copy `SpendIQ_1.0_RC2.html` to the authorized location: a local folder or a controlled share.
2. Verify the file against the release manifest. On Windows, `CertUtil -hashfile SpendIQ_1.0_RC2.html SHA256` prints the hash to compare. On Linux or macOS:

```bash
sha256sum -c MANIFEST.sha256
```

3. Open the file in Chrome or Edge (double-click).
4. Go to **Data & Settings** and load the 7 core inputs. Promo Memory is optional.
5. Set the FX, funding share, GSV/NSV scale and the plan unit (needed only if the plan has no `Volume_Unit`).
6. Click **Load & Match**.

## 4. Input loading and data handling
- Files are read by the browser only. Nothing is uploaded, and nothing is written to `localStorage`, `sessionStorage`, IndexedDB or cookies.
- Price Master and COGS Master stay separate files, but once both are loaded the on-screen economics show COGS and margins. Restrict operation to people cleared for both.
- The exported Approved Plan is an unencrypted XLSX. It contains COGS per EU and the funding base per EU (contract v3). Store and share it according to its classification.
- Justification text is exported as plain text cells, never as formulas.

## 5. Session limitations
- Decisions (approvals, tests, rejections, overrides, history) live in the open tab only. **Closing or reloading the tab discards them.** Export the Approved Plan before closing.
- Load & Match and setting changes keep decisions, marking them STALE when their basis changed. Re-approval is always explicit.
- A failed Load & Match leaves the previous session unchanged.

## 6. Troubleshooting
| Symptom | Action |
|---|---|
| `required column(s) not found … Closest header row …` | Rename the column to one of the listed aliases. |
| Load & Match refuses: "no Volume_Unit" | Choose the plan volume unit in Assumptions, or add `Volume_Unit` to the template. |
| A row is DATA REVIEW "Volume_Unit … not recognised" | Use BOTTLES, CASES or EU. |
| Mode B shows "Effective counterfactual: N.A. — required" | No habitual discount was detected. Enter the counterfactual discount explicitly. |
| The override dialog will not confirm | Write a justification of at least 20 characters and 3 words, then tick the confirmation box. |
| Decisions became STALE after Load & Match | Open **Details** in Decision Home to see the invalidation reason, then re-decide explicitly. |
| Coverage check N.A. or below 80 % | See the coverage diagnostics under Economics confidence (unmatched, returned, duplicate records). |
| Scale check SUSPECT | Check the GSV/NSV scale (K USD vs USD) and the FX. |

## 7. Rollback
1. Keep the RC1 file (`SpendIQ_V1.0_RC.html`, SHA-256 `18e85cbc0db3e9de9e3d317714dbbb84279fc27818fbcc8c1f05323bde68d26d`) next to RC2.
2. To roll back, replace the RC2 file with RC1 in the distribution location and tell users. There is no data migration, because nothing is persisted.
3. Approved Plans exported by RC2 use the same contract v3 and stay readable by PromoIQ. Re-approval in RC1 is only needed if users must keep working in RC1.
4. The source rollback point is git tag `rc2-rollback-checkpoint-rc1` (commit `7203cfd`).

## 8. Rebuild from source (reproducible)
Requires Node ≥ 20. The tests also need Python 3 with `openpyxl`, and Playwright with Chromium for the E2E suite.

```bash
npm ci
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run e2e
```

```bash
npm run oracle
```

`dist/SpendIQ.html` must be byte-identical to `SpendIQ_1.0_RC2.html`; compare against the manifest. The packaging script verifies this automatically.

## 9. Corporate acceptance checklist
| # | Check | Owner | Status |
|---|---|---|---|
| 1 | SHA-256 of the distributed HTML matches the manifest | IT | ☐ |
| 2 | Runs in the corporate Chrome/Edge build with group policies (manual smoke test) | IT | ☐ |
| 3 | Information Security accepts the CSP, offline operation and the confidentiality notes (export contains COGS/EU and funding base/EU) | InfoSec | ☐ |
| 4 | Real 7 core inputs load; data readiness reviewed; scale check OK | RGM / Data owner | ☐ |
| 5 | Finance recomputes 3 promotions by hand (spend, net GP, iROI, break-even, including one negative break-even) | Finance | ☐ |
| 6 | BUG-01 sequence repeated with real data (override + test → funding change → Load & Match → STALE → explicit re-approval) | RGM | ☐ |
| 7 | Override justification rules accepted by Commercial | Commercial | ☐ |
| 8 | Coverage metric reviewed on real data (expect lower values than RC1 where RC1 was above 100 %) | RGM | ☐ |
| 9 | Approved Plan exported and loaded into PromoIQ; scope READY; values match | RGM / PromoIQ owner | ☐ |
| 10 | Session-only persistence accepted, or persistence requested as a separate requirement | Business owner | ☐ |
| 11 | Edge / Firefox / Safari decision (if required) | IT | ☐ |
| 12 | Explicit GO for GA signed by RGM, Finance, Commercial and IT | All | ☐ |
