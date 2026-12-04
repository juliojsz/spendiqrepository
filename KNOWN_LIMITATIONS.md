# Known Limitations — SpendIQ 1.0.0

The release risk register is `GA/SpendIQ_1.0_Known_Limitations_and_Risk_Register.md` (RISK-01…09, acceptance pending). In particular, **RISK-05**: duplicate rows inside one Weekly Sales History file are summed as pivot splits, and only `SALES_ROWS_MERGED` (informational) is raised.

Synthetic testing establishes **technical readiness only**. Corporate data validation and business/Finance approval are separate and have **not** been performed.

## Blocked: inputs not in the repository
| Item | Impact | Needed to unblock |
|---|---|---|
| `SpendIQ_V24.html` | V24 regression NOT EXECUTED (V25 regression is automated in `tests/integration/regression.test.js`). | Add the file; extend `tests/legacy/run_legacy.mjs`. |
| `MASTER_BUILD_V25.txt` | The §31 test list and the "complete fields of the original Master Build" for the export cannot be traced line by line. The requirements come from `CLAUDE_CODE_MASTER_PROMPT.md`. | Add the file; update `REQUIREMENTS_TRACEABILITY.md`. |
| `the controlled BW test file` | The 11 BW eligible promotions test and the a real SKU (code withheld) DATA REVIEW check are NOT EXECUTED. The equivalent behaviour (missing-COGS SKU stays visible as DATA REVIEW) is tested on synthetic SKU 990030. | Add the controlled test file (do not commit real commercial data unless authorized). |
| Real RD exports (Trade Spend, Weekly Depletion, GSV/NSV) | The K-USD scale default, the 60.50 FX and the real column variants are unvalidated on real data. | Corporate validation run outside this repo. |

## PromoIQ V26.2 (reference, unmodified)
- PromoIQ throws `TypeError: Cannot read properties of undefined (reading 'length')` in `renderResults` (line 855) **on initial page load, before any file is selected**. It is recorded in `evidence/e2e/metrics.json`. Loading the SpendIQ export adds no new errors. The file was not modified (no authorization to change PromoIQ).
- The full round trip was executed with synthetic actuals: SpendIQ export → PromoIQ measurement → Promo Memory → SpendIQ (CL-01…05). PromoIQ measures spend exactly, and incremental volume within 3 % of the designed truth.
- **PIQ-EXT-01:** PromoIQ drops post-promo GSV/NSV rows outside the plan period, so realized and persistent iROI are never computed. Its export then writes 0 instead of N.A. SpendIQ reads those rows as N.A. (DEF-27). The fix belongs to the PromoIQ owner.
- PromoIQ groups CEB channels as `WHS` and keeps PSMT separate. SpendIQ uses the V25 RD channel map. This needs business confirmation (see FINANCIAL_METHODOLOGY §8).
- Approved Plan contract v3 no longer carries `Guideline Max`. PromoIQ's `guideline_max` is therefore empty; its parser treats it as optional (verified in E2E-13).

## Methodology and engine
- **Response evidence is associational.** Uplift by depth compares promoted weeks with the prior clean baseline per SKU × channel. There is no causal model, no seasonality or price-elasticity model, and no paired cannibalization estimate. Cannibalization and giveback are commercial inputs.
- **Optimizer.** It searches only observed depth buckets (2.5 pp) with MEDIUM/HIGH confidence. With sparse history the recommended depth is N.A. by design.
- **Thresholds are documented defaults, not business-validated:**
  - clean baseline: 26-week window, ≥ 4 clean weeks, 1 post-promo week excluded
  - habitual promotion: promo share > 50 %
  - confidence: n ≥ 8 and IQR ≤ 25 pp for HIGH; n ≥ 4 for MEDIUM
  - economics window: 52 weeks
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
- **Material codes.** 27 Trade Spend materials have no Internal_SKU in the SKU mapping (about 15 % of gross spend). They count only as unmapped spend.

## Units (P0 fix, 2026-12-02)
- Plans exported before V8 have no `Volume_Unit`, so the user must select the import unit. A wrong selection is not detectable from the plan alone. Cross-check against history with the plan/history volume comparison described in the corporate checklist.
- The bottle size comes from the SKU mapping (or PRICE_MASTER). If the plan's `Pack_ml` disagrees with the master, the master is used.

## Simplified data architecture (2026-12-02)
- The **Promo Guideline was removed**. Any channel × SKU ceiling must now be configured as the global *Decision Policy → Maximum discount*. Per-channel or per-SKU policy caps are not supported yet.
- The **Weekly Sales History** must carry Depletion Volume, GSV and NSV at Customer × SKU × Week. Overlapping files keep the first file loaded. Legacy separate files are still accepted during the transition.
- The two attached real exports (`Historico_Data_OP12.xlsx`, `Historico_Data_BW.xlsx`) were **not opened**, per the instruction to use synthetic data only. Compatibility relies on the documented OLAP headers.

## Economics confidence & decision experience (2026-12-03)
- Confidence thresholds are documented defaults (FINANCIAL_METHODOLOGY §7c). They are not calibrated on real RD data (hypothesis H-1).
- The spend bridge needs `Regular_Price_Unit` (USD per bottle) to separate the price effect. Without it, price is combined with the currency / spend-basis residual.
- Feasibility shows required uplift only. It does not estimate the probability of achieving it.

## Release certification (2026-12-03)
- **Browsers:** certified on Chromium 158 only. Microsoft Edge, Firefox and Safari were **NOT EXECUTED** because those engines are not installed in the build environment. The app needs `DecompressionStream` (Chrome/Edge 80+, Firefox 113+, Safari 16.4+).
- **Performance:**
  - Measured on synthetic data: 224,640 history rows (191 MB uncompressed XLSX) in about 4 s, with a 47 MB JS heap.
  - Real RD exports are compressed and wider. Re-measure them during corporate validation.
- **Confidentiality:**
  - The exported Approved Plan carries COGS/EU and the funding base/EU, unencrypted.
  - Price and COGS separation protects the files at rest, not the open session.
  - See SECURITY_AND_CONFIDENTIALITY.md.
- **Golden datasets are deliberately clean:** constant volumes, exact deductions. They certify arithmetic and rules, not the robustness of the evidence on noisy real data (hypotheses H-1…H-3).
- **Open, blocked by missing inputs:** the V24 regression and Master Build §31 traceability (gate G18).

## RC2 (2026-12-04)
- **Session-only decisions.** Decisions persist within the browser session (navigation, recalculation, Load & Match, settings changes), not across restarts. This is by design: there is no browser storage of business data.
- **Identical duplicate plan rows** (same Promo ID, channel, SKU, period and dates) can only be told apart by order (`DUPLICATE_PROMO_ROW`).
- **Contract v3 limits.** It cannot carry the counterfactual source, the decision fingerprint or the decision history. A v4 is proposed in `RC2/SpendIQ_RC2_Contract_v3_Validation.md`.
- **Coverage on real data.** Coverage now uses positive volume. Real profiles that showed above 100 % in RC1 may now fail the 80 % check.
- **RC2 packages exclude user-supplied files.** `legacy/`, `reference/` and the original mandate are excluded because they contain real product names. Closed-loop tests are NOT RUN from the package.
