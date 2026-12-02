# SpendIQ V1.0 RC — Technical Architecture

## 1. Runtime model
- **One self-contained HTML file** (`SpendIQ_V1.0_RC.html`): inline JS (an esbuild IIFE bundle) and inline CSS. There are no external scripts, fonts, styles or network calls.
- **Local processing only.** Files are read with the browser File API, unzipped with `DecompressionStream('deflate-raw')` and parsed in memory. Nothing is persisted or transmitted.
- **Content-Security-Policy** (meta): `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; …`. Fetch, XHR, WebSocket, external images, fonts, frames and form posts are all blocked. SEC-02 checks this.
- **Supported browsers:** current Chrome or Edge (Chromium ≥ 110). Tested with Playwright Chromium.

## 2. Data flow
```
xlsx files ──► xlsx/reader ──► parsers/{masters,history} ──► app/loader (src)
                                                               │
settings ─────────────────────────────────────────────────────►│
                                                               ▼
                       app/model.createModel(src, settings)  ── builds once per load / settings change:
                         ├─ engine/trade.reconcileTrade       (sign, reversals, duplicates, mapping, coverage)
                         ├─ engine/evidence.buildEvidence     (series, promo weeks, economics profiles)
                         ├─ guideline product → SKU matching  (parsers/masters.matchGuidelineProducts)
                         └─ evaluate(scenario)  ◄── the ONLY producer of financial results
                               ├─ economicsFor (tiers 1–4), funding base, COGS, cannibal target
                               ├─ cleanBaseline / observedResponse / assumptionSupport
                               ├─ engine/calc.calc (modes A–D) + reconcile()
                               ├─ engine/policy.guidelineFor / optimize / decide
                               └─ fingerprint (data + settings + inputs)
                                         │
             app/governance registry ◄───┘  (DRAFT / TEST_AUTHORIZED / APPROVED / REJECTED / STALE)
                    │
     ui/app (4 workspaces) ──► ui/charts (SVG/PNG)      app/export ──► xlsx/writer ──► Approved Plan .xlsx ──► PromoIQ V26.2
```

## 3. Modules
| Layer | Module | Responsibility |
|---|---|---|
| Utilities | `util/num.js` | Null-preserving numerics, sign-preserving `fraction()`, statistics, `stableHash` |
| | `util/format.js` | Display formatting; `esc()` for every data value written to HTML |
| XLSX | `xlsx/reader.js` | ZIP central directory, lazy inflate, shared/inline strings (empty `<si/>` safe), typed cells |
| | `xlsx/writer.js` | STORE zip, typed cells, number formats (pct / money / multiple) |
| Domain | `domain/keys.js` | RD channel map, dates (ISO, dd/mm/yyyy, `WC dd/mm/yyyy`, Excel serial, epoch ms), Monday week key, inclusive duration, EU/case |
| Parsing | `parsers/headers.js` | Alias-based header discovery across all sheets (first 60 rows), diagnostic errors |
| | `parsers/masters.js` | Plan (V7/V8), SKU mapping (SKU_MASTER / SKU MAP / BW export, `Package Configuration`), customers, price, COGS, guideline (simple and RD block charts), Promo Memory |
| | `parsers/history.js` | Weekly depletion (pivot exports), GSV/NSV, Trade Spend (signed) |
| Engine | `engine/trade.js` | Gross / reversal / net, duplicate Record_ID, Cases_Unique, mapped vs unmapped, effective vs max discount |
| | `engine/evidence.js` | Weekly series, trade coverage window, economics profiles (T1/T2), clean baseline without leakage, observed response, assumption support |
| | `engine/calc.js` | Scenario P&L, modes A–D, break-even, reconciliation identities |
| | `engine/policy.js` | Guideline status, evidence-bound optimizer, decision rules |
| Application | `app/loader.js` | Orchestrates parsing and progress reporting |
| | `app/model.js` | Indices, pack priority, plan cases → EU, scale check, `evaluate()` |
| | `app/governance.js` | Registry, status guards, upsert, stale invalidation, portfolio KPIs |
| | `app/export.js` | Approved Plan contract (PromoIQ V26.2 header aliases) |
| UI | `ui/index.html`, `ui/styles.css`, `ui/app.js`, `ui/charts.js` | The four workspaces (glass design language), charts with SVG/PNG export |

## 4. Design rules
1. **Single source of truth.** Every number in every view and in the export comes from `evaluate()`.
2. **Missing ≠ zero.** `null` propagates and is shown as "N.A." or as a blank XLSX cell.
3. **Pure engine.** `engine/*` and `parsers/*` have no DOM dependency and run identically in Node, which the tests rely on.
4. **Explicit units.** Money is USD and volume is EU 9L. Percentages are fractions; scale, FX, funding and units are explicit settings.
5. **Governance guards** live in `governance.setStatus` (data layer), not only in the UI.
6. **Escaping.** Every data-derived string written via `innerHTML` passes through `esc()` (SEC-01).

## 5. Build and test toolchain
- Node ≥ 20 with esbuild (dev only). `scripts/build.mjs` writes `dist/SpendIQ.html` and its sha256. The build fails on any external `<script src>` or `<link href=http…>`.
- Tests:
  - `node:test` unit and integration tests run against the real synthetic workbooks.
  - Playwright Chromium runs the E2E suite, including security and the PromoIQ closed loop.
  - Python/openpyxl provides the independent oracle.
- `scripts/test-report.mjs` regenerates `TEST_REPORT.md` from raw TAP logs.
- `scripts/package.mjs` assembles the release folder and zip with a SHA-256 manifest.

## 6. Extension points
- **New source column names:** add aliases in the parser `spec` objects. Errors list the accepted aliases and the closest header row found.
- **New guideline brand abbreviations:** add them to `BRAND_ALIASES` in `parsers/masters.js`.
- **New decision rules:** change `engine/policy.decide`, then update `tests/unit/policy.test.js`.
- **Any change to `calc`/`evidence`** must keep both oracle suites passing: `calc.oracle.test.js` and `pack.test.js`.
