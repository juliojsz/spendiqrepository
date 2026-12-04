# CLAUDE.md — SpendIQ working notes (read first when resuming)

## Mandate
`CLAUDE_CODE_MASTER_PROMPT.md` (Spanish) is the primary development mandate.

- Use **only** the synthetic data in `SpendIQ_Synthetic_Testing_Pack_V1/`.
- Never fabricate test results.
- Never declare production readiness from synthetic tests.
- Do not modify `reference/PromoIQ_V26_2.html` without authorization.
- Keep the root `SpendIQ_V25 (1).html` and `legacy/` unchanged.

## Commands
```bash
npm install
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
```bash
npm run report
```

| Command | Purpose |
|---|---|
| `npm run build` | Writes `dist/SpendIQ.html` |
| `npm test` | Unit + integration tests |
| `npm run e2e` | Builds, then runs Chromium E2E |
| `npm run oracle` | Python independent check |
| `npm run report` | Runs everything and regenerates `TEST_REPORT.md` |

Playwright is preinstalled globally. `tests/helpers/browser.js` resolves it through `npm root -g`, so do not run `playwright install`.

## Module map (`src/`)
| Module | Responsibility |
|---|---|
| `util/num.js` | Null-preserving numbers, `fraction()` (sign-preserving %), median/quantile, `stableHash` |
| `util/format.js` | Display formatting (N.A. for missing) |
| `xlsx/reader.js` | ZIP + sheet XML reader. Browser uses DecompressionStream; Node injects `zlib.inflateRawSync` |
| `xlsx/writer.js` | Typed XLSX writer (pct / money / int / multiple styles) |
| `domain/units.js` | Input unit contract (bottles / cases / EU), per-bottle / per-case → per-EU, lineage |
| `domain/keys.js` | Canonical channels (V25 RD rules), dates (ISO, dd/mm/yyyy, Excel serial, epoch ms), Monday week keys, inclusive duration, EU per case |
| `parsers/masters.js` | Plan (V8 `Volume_Unit`), SKU master (incl. BW export), customers, price, COGS, promo memory |
| `parsers/history.js` | **Weekly Sales History** (consolidated), legacy depletion + GSV/NSV, trade spend (signed) |
| `engine/trade.js` | Trade reconciliation (reversals, duplicates, cases, mapping, effective discount) |
| `engine/evidence.js` | Series, economics profiles and tiers, clean baseline (no leakage), observed response, assumption support |
| `engine/calc.js` | **The** financial calculation (modes A–D) plus `reconcile()` |
| `engine/policy.js` | Optional Decision Policy, optimizer, economic recommendation (no Promo Guideline) |
| `app/loader.js` | Parses all sources |
| `app/model.js` | Builds indices; `evaluate(scenario)` is the single result producer |
| `app/governance.js` | Registry, statuses, upsert, stale, portfolio KPIs |
| `app/export.js` | Approved Plan contract for PromoIQ V26.2 |
| `ui/app.js`, `ui/charts.js`, `ui/index.html`, `ui/styles.css` | The four workspaces |

`window.SpendIQ.state` is exposed for E2E inspection only.

## Conventions
- Missing values are `null` → shown as "N.A." and left blank in XLSX. Never use 0 for missing.
- Percentages are fractions internally and in the export.
- Money is USD; volume is EU 9L.
- Any change to calc/evidence must keep both of these passing:
  - `tests/unit/calc.oracle.test.js` (pure oracle)
  - `tests/integration/pack.test.js` (real files → oracle)
- An intended change in V25-comparable numbers must be added to `FIXED` in `tests/integration/regression.test.js` with a DEF id in CHANGELOG.
- Update `DEVELOPMENT_STATUS.md`, `CHANGELOG.md` and `KNOWN_LIMITATIONS.md` after each phase, then run `npm run report`.

## Gotchas found
- `weekKey`/`parseDate` must accept epoch ms. A bug here once silently zeroed all trade matching.
- PromoIQ matches headers by exact canonical alias. Renaming export columns breaks the closed loop, which E2E-13 catches.
- PromoIQ V26.2 throws one page error on open (its own defect). The E2E test separates it from errors caused by SpendIQ.

- Architecture (2026-12-02): 7 core inputs (DATA_DICTIONARY.md). No Promo Guideline. Synthetic tests load `Weekly_Sales_History_Synthetic.xlsx`; the legacy layout is covered by `tests/integration/equivalence.test.js` (must stay identical).
- Plan quantities: V8 = bottles (`Volume_Unit`). Without it the import unit must be chosen; the synthetic pack uses EU + legacy numeric giveback (`PACK_SETTINGS`).
- Certification (2026-12-03), feature freeze:
  - Pack V2 golden datasets live in `SpendIQ_Synthetic_Testing_Pack_V2/` (expectations in plain Python, `expected_golden.json`).
  - Any calc/evidence change must also keep `tests/integration/certification.test.js` passing.
  - `RELEASE_CERTIFICATION.md` gates are computed by `npm run report`; G17 is set by `scripts/package.mjs --verify`. Never edit the gate tables by hand.
- PromoIQ round trip: `SpendIQ_Synthetic_Testing_Pack_V2/promoiq_actuals/` holds PromoIQ-format actuals. The product master maps Material → SKU directly. Open the PromoIQ learning workspace (`.nav-btn[data-ws=learning]`) before clicking `#exportLearning`.
- RC2 (2026-12-04):
  - Decision state is separate from simulation (`governance.js`: `rec.decision` snapshot, `history`, `reconcile()` on Load & Match, `ARCHIVED`).
  - Never call `clearAll()` on Load & Match.
  - Break-even is the piecewise root validated against the engine (`calc.js`).
  - Overrides need `{ reason, confirmed: true }`.
  - Coverage uses the positive-volume cell basis.
  - Release: `npm run rc2-release` (gates, QA report, package, verification).
  - RC2 packages exclude `legacy/`, `reference/` and the original mandate (they contain real product names).
- GA 1.0.0 (2026-12-04):
  - Version metadata only vs tag `ga-baseline-rc2`. The engine is frozen.
  - `npm run ga-release` runs suites + RC2 equivalence + gates, builds docs/PDFs, and assembles and verifies `release/SpendIQ_1.0_GA/`.
  - Release docs live in `GA/`. The QA report, assessment, change report and contract validation report are generated; never edit them by hand.
  - Templates are generated by `scripts/ga/dictionary.mjs` + `build_templates.py` from the parser specs.
  - RISK-05 (duplicate sales rows are summed) is a disclosed condition, not fixed.
