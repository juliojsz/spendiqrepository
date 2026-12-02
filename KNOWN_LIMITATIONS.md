# Known Limitations — SpendIQ 1.0.0-rc.1

Synthetic testing establishes **technical readiness only**. Corporate data validation and business/Finance approval are separate and have **not** been performed.

## Blocked: inputs not in the repository
| Item | Impact | Needed to unblock |
|---|---|---|
| `SpendIQ_V24.html` | V24 regression NOT EXECUTED (V25 regression is automated in `tests/integration/regression.test.js`). | Add the file; extend `tests/legacy/run_legacy.mjs`. |
| `MASTER_BUILD_V25.txt` | The §31 test list and the "complete fields of the original Master Build" for the export cannot be traced line by line. The requirements come from `CLAUDE_CODE_MASTER_PROMPT.md`. | Add the file; update `REQUIREMENTS_TRACEABILITY.md`. |
| `BW_OldParr_Test.xlsx` | The 11 BW/Old Parr eligible promotions test and the SKU 799674 DATA REVIEW check are NOT EXECUTED. The equivalent behaviour (missing-COGS SKU stays visible as DATA REVIEW) is tested on synthetic SKU 990030. | Add the controlled test file (do not commit real commercial data unless authorized). |
| Real RD exports (Trade Spend, Weekly Depletion, GSV/NSV) | The K-USD scale default, the 60.50 FX and the real column variants are unvalidated on real data. | Corporate validation run outside this repo. |

## PromoIQ V26.2 (reference, unmodified)
- PromoIQ throws `TypeError: Cannot read properties of undefined (reading 'length')` in `renderResults` (line 855) **on initial page load, before any file is selected**. It is recorded in `evidence/e2e/metrics.json`. Loading the SpendIQ export adds no new errors. The file was not modified (no authorization to change PromoIQ).
- Only the Approved Plan intake (`parseApprovedPlanRows` + measurement scope) was exercised. A full PromoIQ round trip (actuals → Promo Memory → back into SpendIQ) needs PromoIQ actual-source files, which are not in the pack.
- PromoIQ groups CEB channels as `WHS` and keeps PSMT separate. SpendIQ uses the V25 RD channel map. This needs business confirmation (see FINANCIAL_METHODOLOGY §8).

## Methodology and engine
- **Response evidence is associational.** Uplift by depth compares promoted weeks with the prior clean baseline per SKU × channel. There is no causal model, no seasonality or price-elasticity model, and no paired cannibalization estimate. Cannibalization and giveback are commercial inputs.
- **Optimizer.** It searches only observed depth buckets (2.5 pp) with MEDIUM/HIGH confidence. With sparse history the recommended depth is N.A. by design.
- **Thresholds are documented defaults, not business-validated:**
  - clean baseline: 26-week window, ≥ 4 clean weeks, 1 post-promo week excluded
  - habitual promotion: promo share > 50 %
  - confidence: n ≥ 8 and IQR ≤ 25 pp for HIGH; n ≥ 4 for MEDIUM
  - economics window: 52 weeks
- **Guideline.** Only `Descuento …` / `Escalonados …` DESC MAX grids are parsed. The V25 `Calendario Activaciones` period calendar and seasonal validity dates are not parsed, so rules apply to every period. Seasonal templates have not been validated (the pack has only a regular grid).
- **Price regimes.** Only `Price_Channel = ALL` rows are used. Channel-specific prices are ignored.
- **Tier-3 proxy.** Off by default. It requires explicit validation and an "other deductions / EU" value.
- **Funding share** applies to modeled spend only. Historical trade spend is treated as recorded company spend.
- **Material mapping.** Trade lines map by `Internal_SKU` (or `Material`) exactly. The V25 fuzzy material/description matcher was intentionally not carried over.
- **Promo Memory** is context only and never feeds uplift.
- **PromoIQ Learning file (`Customer x SKU` sheet, V25 source 09)** is not supported in 1.0 RC. Promo Memory replaces it as optional evidence.

## Product
- No persistence across browser sessions. Approvals live in memory until export, like V25.
- Large files are parsed on the main thread with progress updates. Tested with the 4.4 MB synthetic pack: load ~1.2 s, ~125 MB heap. Much larger real exports have not been tested.
- Browser coverage: Chromium (Playwright) only. Microsoft Edge and Google Chrome desktop are the same engine but were not run.
- The approval actor is not recorded (no identity in a local file).

## Findings from the real RD file structure (2026-12-02)
- **Trade Spend covers only FY27 P01–P03** (14 weeks). Clean baselines and response curves are therefore sparse, and most rows show "recommended depth N.A.". Load FY25–FY26 Trade Spend to build evidence.
- **Large "other deductions".** On the RD exports, GSV − NSV is a large share of GSV, far beyond the matched trade spend. This is probably excise/ISC. Finance must confirm that NSV is the right margin base.
- **Funding base.** On the RD price master, the distributor list price per case is above the Diageo GSV list price. With funding share 100 %, the modeled discount cost is high. Finance must confirm the funding base and share.
- **COGS.** Not shared (confidential). Any GP computed with synthetic COGS is illustrative only.
- **Guideline matching.** Labels without a size (e.g. "BUCH 12", "SMICE") apply to every size of that variant. The Calendario Activaciones period calendar and the PSMT sheet are still not parsed.
- **Material codes.** 27 Trade Spend materials have no Internal_SKU in the SKU mapping (about 15 % of gross spend). They count only as unmapped spend.

## Units (P0 fix, 2026-12-02)
- Plans exported before V8 have no `Volume_Unit`, so the user must select the import unit. A wrong selection is not detectable from the plan alone. Cross-check against history with the plan/history volume comparison described in the corporate checklist.
- The bottle size comes from the SKU mapping (or PRICE_MASTER). If the plan's `Pack_ml` disagrees with the master, the master is used.
