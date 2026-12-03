# SpendIQ V1.0 RC — Technical Architecture

## 1. Runtime model
- **One self-contained HTML file** (`SpendIQ_V1.0_RC.html`): inline JS (an esbuild IIFE bundle) and inline CSS. There are no external scripts, fonts, styles or network calls.
- **Local processing only.** Files are read with the browser File API, unzipped with `DecompressionStream('deflate-raw')` and parsed in memory. Nothing is persisted or transmitted.
- **Content-Security-Policy** (meta): `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; …`. Fetch, XHR, WebSocket, external images, fonts, frames and form posts are all blocked. SEC-02 checks this.
- **Supported browsers:** current Chrome or Edge (Chromium ≥ 110). Tested with Playwright Chromium.

## 2. Data flow
```
7 core xlsx inputs ──► xlsx/reader ──► parsers/{masters,history} ──► app/loader (src)
  (plan · SKU · customer · price · COGS · Weekly Sales History · Trade Spend; + optional Promo Memory)
  Weekly Sales History emits volume + value at Customer × SKU × Week; cross-file overlaps de-duplicated
                                                               │
settings ─────────────────────────────────────────────────────►│
                                                               ▼
                       app/model.createModel(src, settings)  ── builds once per load / settings change:
                         ├─ engine/trade.reconcileTrade       (sign, reversals, duplicates, mapping, coverage)
                         ├─ engine/evidence.buildEvidence     (series, promo weeks, economics profiles)
                         └─ evaluate(scenario)  ◄── the ONLY producer of financial results
                               ├─ economicsFor (tiers 1–4), funding base, COGS, cannibal target
                               ├─ cleanBaseline / observedResponse / assumptionSupport
                               ├─ engine/calc.calc (modes A–D) + reconcile()
                               ├─ engine/policy.policyFor / optimize / decide   (optional Decision Policy)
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
| Domain | `domain/units.js` | Input unit contract: bottles / cases / EU → EU, USD per bottle / case → USD per EU, lineage |
| | `domain/keys.js` | RD channel map, dates (ISO, dd/mm/yyyy, `WC dd/mm/yyyy`, Excel serial, epoch ms), Monday week key, inclusive duration, EU/case |
| Parsing | `parsers/headers.js` | Alias-based header discovery across all sheets (first 60 rows), diagnostic errors |
| | `parsers/masters.js` | Plan (V7/V8, `Volume_Unit`), SKU master (SKU_MASTER / SKU MAP / BW export, `Package Configuration`), customers, price, COGS, Promo Memory |
| | `parsers/history.js` | **Weekly Sales History** (consolidated volume + GSV/NSV; OLAP headers), legacy depletion and GSV/NSV loaders, Trade Spend (signed; decimal vs pp rates) |
| Engine | `engine/trade.js` | Gross / reversal / net, duplicate Record_ID, Cases_Unique, mapped vs unmapped, effective vs max discount |
| | `engine/evidence.js` | Weekly series, trade coverage window, economics profiles (T1/T2), clean baseline without leakage, observed response, assumption support |
| | `engine/calc.js` | Scenario P&L, modes A–D, break-even, reconciliation identities |
| | `engine/policy.js` | Optional Decision Policy (max discount, hurdle, evidence, budget), evidence-bound optimizer, economic recommendation |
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
- **New Weekly Sales History headers:** add aliases to `SALES_SPEC` in `parsers/history.js`.
- **New decision rules:** change `engine/policy.decide`, then update `tests/unit/policy.test.js`.
- **Any change to `calc`/`evidence`** must keep both oracle suites passing: `calc.oracle.test.js` and `pack.test.js`.

## 7. Simplified data architecture (2026-12-02)

**Inputs.** Seven core inputs in four sections, plus optional Promo Memory; see DATA_DICTIONARY.md.
- Price and COGS stay separate files, for access control.
- The Promo Guideline was removed. Its parser, matching, compliance metrics, KPI, chart annotation and approval conditions are all gone.

**Weekly Sales History** replaces the separate depletion and GSV/NSV loaders.
- The legacy loaders remain available as a transition path.
- Both paths feed the same `history.volume` / `history.value` structures.
- Results are proven identical by the ARCH-EQ tests.

**Recommendation vs authorization.**
- The engine produces an **economic recommendation** (APPROVE / TEST / OPTIMIZE / REDESIGN / DATA REVIEW), constrained only by the optional **Decision Policy**.
- **Commercial authorization** lives in governance: compliant approval, or a commercial override with recorded breaches.

**Unchanged contracts.**
- Approved Plan export, now contract **v3**: guideline columns replaced by `Policy Max Discount %` / `Policy Status`; `Decision` renamed `Economic Recommendation`. The PromoIQ V26.2 parser is still verified in E2E-13.
- Promo Memory intake is unchanged.

## 8. Certification test layers (2026-12-03)

| Layer | Files | Oracle |
|---|---|---|
| Golden financial / analytical | `tests/integration/certification.test.js` + `tests/helpers/pack_v2.js` | `SpendIQ_Synthetic_Testing_Pack_V2/expected_golden.json` (plain Python, `generate_v2.py`) |
| Functional browser | `tests/e2e/certification.e2e.test.js` | the same golden file |
| Closed loop | `tests/e2e/closedloop.e2e.test.js` with the unmodified `reference/PromoIQ_V26_2.html` | `promoiq_actuals/expected_actuals.json` |
| Performance / security | `tests/e2e/zz_performance_security.e2e.test.js` | CDP heap and network metrics, static scan |
| Gates | `scripts/test-report.mjs` → `RELEASE_CERTIFICATION.md`; `scripts/package.mjs --verify` sets G17 | TAP logs + evidence JSON |
