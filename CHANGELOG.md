# Changelog

## 1.0.0 — General Availability release package (2026-12-04)

Functional freeze of 1.0.0-rc.2. **No production logic change.**
- **Version metadata:** `ENGINE_VERSION = 'SpendIQ 1.0.0'`, `package.json` / `package-lock.json` 1.0.0, application title and brand "SpendIQ 1.0". The contract stays `SPENDIQ-PROMOIQ-APPROVED-PLAN v3`.
- **Equivalence:** the frozen RC2 engine and the 1.0.0 engine were compared on identical synthetic inputs (`scripts/ga/equivalence.mjs`, `evidence/ga/equivalence_rc2_vs_ga.json`): 1,267 evaluations and every exported cell, 0 differences other than `Engine Version`. The built HTML with its version strings mapped back is byte-identical to the RC2 HTML.
- **Test infrastructure (new):** `tests/e2e/ga_release.e2e.test.js` (offline 20-step governance sequence, security), `tests/integration/templates.ga.test.js` (TPL-01…03). In `rc2_pilot.e2e.test.js`, the version literal was replaced by the application's version constant.
- **Release assets (new):** Spanish PDF documentation (`docs_src/ga`, `scripts/ga/build_docs.mjs`), input templates and data dictionary (`input_templates/`, generated from the parser specs), contract v3 specification, PromoIQ handover v1, risk register, deployment / release / approval / rollback docs (`GA/`), and the release pipeline `scripts/ga/release.mjs` (`npm run ga-release`).
- **Disclosed condition (not changed):** RISK-05. Duplicate rows inside one Weekly Sales History file are summed as pivot splits (reproduced in `evidence/ga/risk05_reproduction.json`).

## 1.0.0-rc.1 — 2026-12-02

The original `SpendIQ_V25 (1).html` (single 205 KB file, layered v4–v25 code) is rebuilt as modular ES modules under `src/`, with a reproducible build to `dist/SpendIQ.html` (self-contained, offline). The original is kept unchanged at the repo root and as `legacy/SpendIQ_V25.html` (tag `v25-baseline`).

### Architecture
- Modules:
  - `xlsx/`: reader + typed writer
  - `parsers/`: masters and history
  - `domain/keys`
  - `engine/`: calc, trade, evidence, policy
  - `app/`: loader, model, governance, export
  - `ui/`
- One producer of results, `model.evaluate()`, feeds every view and the export. The V25 duplicate stacks are removed: two ZIP readers, v4/v19/v23 parsers, chart overrides and the dead code listed in the audit.
- The four workspaces are kept: Simulation Results, Plan a Promotion, Decision Home, Data & Settings. Processing stays in the browser.

### Fixed V25 defects (proven by `tests/integration/regression.test.js`)
- **DEF-01** Spend and pre-cannibalization GP were hidden (N.A.) when a cannibal target, COGS or financial history was missing. Spend is now always modeled, pre-cannib GP is kept, and only net is N.A. (TEST-005, TEST-029, TEST-030).
- **DEF-02** Economics needed ≥ 3 *promoted* financial weeks, so rarely promoted SKUs and cannibal targets became DATA REVIEW. Profiles now use all financial weeks (TEST-009/010/020/025).
- **DEF-03** The cannibal target margin used post-spend NSV (40/EU instead of 50/EU). It now uses the counterfactual target margin GSV − other − COGS (TEST-013/017).
- **DEF-04** The depletion header alias `Volume` (bottle size) could be read as quantity. It is removed from the quantity aliases.
- **DEF-05** `rate()` flipped signs (−15 → +0.15) and misread 1.5. Replaced by a sign-preserving `fraction()`.
- **DEF-06** A blank `Baseline_Units` became 0. It now stays N.A.
- **DEF-07** Unmapped channels matched unmapped guideline rows (`'UNMAPPED'` was truthy). Unmapped channels are now null and Total Market only.
- **DEF-08** Funding share was applied to historical trade spend, which shifted "other deductions" whenever funding changed. Fixed.
- **DEF-09** Export percentages were text ("10.0%"), uplift was ×100, and document properties said "PromoIQ". Values are now typed numeric fractions, the PromoIQ header aliases are verified, and the creator is SpendIQ.
- **DEF-10** Unreachable decision branches; guideline check duplicated.
- **DEF-11** Load badge said "5 required · 4 optional" against 6 + 1 actual; version strings were inconsistent.
- **DEF-12** Scenario inputs rendered 2–3 times per change. Now one render per event.

### New
- Trade reconciliation: gross positive, signed reversals, net, duplicate `Record_ID` removal, legitimate multi-condition lines, Cases_Unique, mapped/unmapped, channel conflicts, effective vs maximum discount.
- Economics tiers T1–T4 with source text for every KPI ("source · formula").
- Leakage-free clean baseline; habitual promotion flag; observed response with n, customers, IQR, outliers, confidence and price regime.
- Modes A (absolute, evidence), B (marginal vs habitual), C (commercial assumption), D (break-even only).
- Optimizer over evidenced depths only (guideline, hurdle, budget); otherwise the recommended depth is N.A.
- Guideline statuses NO_RULE / AMBIGUOUS / WITHIN / EXCEEDS; no auto-approval without a valid rule.
- Governance:
  - statuses Draft / Test Authorized / Approved / Rejected / Stale
  - immutable lab IDs (`SIQ-P01-SMI-990003-001`)
  - per-row approval and upsert re-approval
  - Stale on edits, data or assumption changes
- Decision Home: Σ net GP / Σ modeled spend over one valid universe; planned spend shown separately.
- Charts:
  - response (evidence points with IQR, break-even line, guideline, recommendation)
  - reconciled net GP bridge
  - SVG / PNG 2x / 4x export
- Promo Memory (optional evidence, context only).
- Approved Plan export compatible with PromoIQ V26.2 (verified with its real parser), plus a "Test Authorized (NOT APPROVED)" sheet and a Read Me sheet.

### Tests and tooling
- Node 22 + esbuild build; node:test unit + integration suites; Playwright Chromium E2E; Python/openpyxl independent oracle; V25 legacy characterization; `npm run report` generates TEST_REPORT.md from TAP logs.

## 1.0.0-rc.2 — 2026-12-02
- History loaders (Weekly Depletion, GSV/NSV, Trade Spend) search every sheet, preferred ones first, up to 60 rows for the header.
- The customer alias `Customer` is accepted (as in V25).
- Header errors list the accepted aliases and the closest header row actually found, so real-file column names can be mapped.
- Removed the duplicated file/label prefix from load errors.
- **DEF-13** XLSX reader: empty shared strings (`<si/>`, common in pivot/OLAP exports) shifted every later text label, so headers were not found in the real BW depletion export. Fixed; phonetic runs (`<rPh>`) are excluded from text.
- Week labels such as `WC 03/07/2023` are read as dates. Pivot subtotal/total rows are ignored, and blank repeated period/week/customer labels are carried down.
- UI: restored the V25 "glass" design language (floating translucent sidebar and top bar with blur, rounded cards, pill buttons and statuses, session indicator, numbered source cards with Choose/Add buttons). Functionality and element IDs unchanged; all E2E tests pass.
- When `Baseline_Units` is blank, the clean historical baseline × duration is used. Its source is shown in the KPI details and in the export column `Baseline Source`; it stays N.A. if there is no clean history.
- Simulation Results now has a "Data readiness" panel that counts why rows lack full economics (baseline, uplift, COGS, funding base, financial history, cannibal target, mapping), listing only SKUs and no figures.
- The cannibalized SKU is resolved like the promoted SKU: code, `Label | code`, a code inside the text, or a unique exact label. The export writes the resolved code.
- Specific reasons are given when the cannibal target is unusable: blank, not found (showing the value received), equal to the promoted SKU, or lacking COGS / financial history. They appear in Data readiness and in the lab.
- **Plan volume unit.** `Baseline_Units` is read as physical cases by default (business confirmation) and converted to EU 9L in the engine using the SKU pack. New setting *Plan Baseline_Units unit*. New export column `Baseline Physical Cases (plan)`. Plan rows not edited by hand are recomputed when the unit changes.
- **Template.** The RD promo template V7 has no `Cannibalized_SKU` column, so any `Cannibalization_%` > 0 blocks net GP. A V8 test template adds it (column AU, SKU dropdown).
- **SKU mapping from the BW export.** Any sheet name is accepted; pivot total rows are ignored. `Volume` is read in litres or ml (`0.75L` = 750). `Package Configuration` is read as bottles per case (`06X01` = 6, `04X06` = 24). This pack drives EU per case for plan volume, depletion and funding base, with priority over PRICE_MASTER, and disagreements are reported as PACK_MISMATCH.

### Real-file parsing pass (RD exports, 2026-12-02)
These fixes were driven by the structure of the real RD files: they were analysed locally, and none was committed.
- **Guideline chart.**
  - Product blocks (List/Retail Price | Promo Price | Desc Max) with the label at the block start are now read.
  - "Sell Out" sections inherit their labels from the section above, and products named in column A are supported.
  - Negative Desc Max (−0.08 = 8 %) is read as its absolute value; blank Desc Max means no rule.
  - "*Solo aplica…" notes are kept as the rule's validity text.
  - Short names map to SKUs through an alias table (B&W, JW, OP, BUCH, DJ, SMICE) plus size; the most specific label wins.
  - Unmatched labels are reported as GUIDELINE_PRODUCT_UNMATCHED.
  - On the real chart this goes from 0 rules to 231 rules.
- **Trade Spend coverage window.** Weeks outside the Trade Spend files are never "clean" (their promo status is unknown). Economics (other deductions) use covered weeks only. The coverage is shown in Data & Settings, with TRADE_COVERAGE_SHORT when it is under 26 weeks.
- **Trade SKUs missing from the SKU mapping** are reported as TRADE_SKU_NOT_IN_MAPPING, with their share of gross spend.
- **Promo template V7.** Formula-prefilled empty rows (Promo_ID/Material = 0) are no longer read as promotions.
- **Lab.** A cannibalized SKU in `Label | code` format now selects correctly when a plan row is opened.
- **Simulation Results columns.**
  - New columns: commercial planned spend, spend gap (modeled − planned, with % of planned, amber above ±20 %), plan uplift, break-even uplift, and uplift vs break-even (pp; red when short).
  - They show at a glance which promotions can be rescued and where the commercial spend estimate disagrees with the engine.

### Final release build (2026-12-02)
- **DEF-14 (high, security).** The plan `Period` value was written unescaped into the lab's period dropdown, so a crafted workbook could inject HTML/JS. Fixed with `esc()`. SEC-01 now loads hostile strings in plan IDs, periods, brands, mechanics and SKU variants and verifies that nothing executes.
- **Content-Security-Policy.** Added `default-src 'none'; connect-src 'none'; …`. The page cannot make network requests or load external resources. SEC-02 verifies that only `file:`, `data:` and `blob:` URLs are ever requested.
- **Performance test.** PERF-01 runs the engine on 4× the synthetic history: about 225k depletion, 145k GSV/NSV and 68k trade rows.
- **Generator reproducibility.** `generate.py` reproduces all 11 synthetic workbooks cell for cell (evidence/release/generator_reproducibility.json).
- **New documentation:** ARCHITECTURE.md, USER_GUIDE.md, DEPLOYMENT_AND_ROLLBACK.md, CORPORATE_VALIDATION_CHECKLIST.md.
- **Release package.** `npm run package` builds `release/SpendIQ_V1.0_RC/` and `SpendIQ_V1.0_RC.zip` with a SHA-256 manifest.
- **UI.** The SKU column in Simulation Results and Decision Home now shows the product name (variant + size), with the code in small type beside it. The lab SKU dropdowns are sorted by name and show "name · code".
- **Governance: commercial override (business decision).**
  - The simulator no longer blocks approval of promotions with negative results, above the guideline, or without evidence. Commercial can approve them through an explicit override dialog that lists the policy breaches and accepts a rationale.
  - Overrides are marked in Simulation Results and Decision Home and counted in the KPI.
  - They are exported as `Approval Status = APPROVED` with `Approval Type = COMMERCIAL OVERRIDE`, `Policy Breaches` and `Override Reason` for RGM / PromoIQ visibility.
  - DATA REVIEW (incomplete economics) stays non-approvable.

### P0 — Input unit normalization fix (2026-12-02)
- **DEF-15 (critical).** Promo Planning `Baseline_Units` / `Expected_Promo_Units` are **bottles** (V8 contract), but they were read as physical cases. The baseline was inflated × bottles per case: 12× for 12-packs, 24× for 375 ml × 24, 48× for 200 ml × 48. On the regression fixture this gave 1,303.87 EU instead of 108.66 EU. The fix converts EU = bottles × ml / 9000. Financial formulas are unchanged.
- **Unit metadata.**
  - `src/domain/units.js` centralizes the conversions (bottles / cases / EU → EU; USD per bottle / case → USD per EU) and returns raw value, normalized value and lineage.
  - Plan `Volume_Unit` column (Bottles / Cases / EU). Without it, an explicit import unit is mandatory: no silent default, and Load & Match is refused.
  - Each quantity is converted once. Plan episode totals are never multiplied by duration (P0-UNITS-05).
  - Raw values are preserved (`baselineRaw`, `baselineUnit`, `promoRaw`) and exported (`Baseline Units (raw)`, `Baseline Unit (raw)`, `Baseline Lineage`, `Expected Promo Units (raw)`).
  - Lineage is shown in every baseline "source · formula" detail, plus a "Plan volume (raw → EU)" card in the lab. The template's per-bottle NSV is shown per EU for information.
- **Forward_Buying_Risk** is qualitative: it no longer drives giveback. A numeric giveback comes from `Giveback_%`, or from the explicit legacy setting "Numeric giveback rate" (used by Synthetic Pack V1).
- **Trade Spend.** `Discount_Rate` (decimal) and `Raw_Discount_Pct` (percentage points) are read as distinct fields. Values > 1 in Discount_Rate and mismatches between the two are flagged.
- **COGS.** `COGS_USD_Per_Case` without `EU_Per_Case` is now converted with the SKU pack instead of being dropped. Per-EU vs per-case inconsistencies are flagged.
- **Spend reconciliation.** Commercial planned spend is reported over the same eligible universe as modeled spend and net GP; the all-rows total is shown as secondary.
- **Extended synthetic UNIT fixture** (`tests/fixtures/units/generate_units.py`): five packs (12×700, 12×1000, 24×375, 48×200, 6×750 ml), a V8 plan in bottles, per-case masters and Trade Spend with both rate fields. Expected results are computed independently in Python.
- **Before/after reconciliation:** `evidence/units/before_after.md`.
- **Templates.** V8 blank and the BW test plan gain column AV `Volume_Unit` (dropdown Bottles / Cases / EU). The test plan is filled with "Bottles".
- **New tests:**
  - P0-UNITS-01…06 (integration);
  - UNITS-FIX (5 packs vs the Python oracle, plus before/after);
  - UNITS-E2E-01/02 (browser: refusal without a unit; bottles lineage).
- **Synthetic Pack V1** is run with an explicit plan unit of EU (its 9 L packs make cases = EU) and the legacy numeric giveback setting. Its oracle results are unchanged.

### Simplified data architecture (2026-12-02)
- **Inputs.**
  - Seven core inputs in four Data Import Center sections: Commercial Planning · Master Data · Historical Evidence · Continuous Learning. Promo Memory is optional.
  - Price and COGS Masters stay separate files.
- **Weekly Sales History.**
  - New consolidated multi-file loader (`parseSales`) at Customer × SKU × Week, with Depletion Volume, GSV and NSV. OLAP headers are compatible.
  - Pivot splits are summed within a file; overlapping cells across files are ignored and reported (`SALES_OVERLAP`); volume-only cells never enter financial denominators; scale is applied once.
  - The legacy Weekly Depletion and GSV/NSV loaders are kept for the transition.
- **Promo Guideline removed.**
  - Removed: parser, product matching, coverage/compliance metrics, Guideline Max KPI and column, chart annotation, guideline-based optimizer limits and approval conditions.
  - A missing guideline no longer produces DATA REVIEW or TEST.
  - Replaced by an optional **Decision Policy**: maximum discount, hurdle, evidence requirement, budget.
- **Recommendation vs authorization.** The engine output is labelled *Economic Recommendation* (results column and export). Authorization stays in governance (compliant / commercial override).
- **Approved Plan contract v3.**
  - `Guideline Max %`, `Guideline Status` and `Guideline Source` replaced by `Policy Max Discount %` and `Policy Status`.
  - `Decision` renamed `Economic Recommendation`.
  - The PromoIQ V26.2 parser is still verified in E2E-13.
- **Synthetic pack.** `generate.py` also writes `Weekly_Sales_History_Synthetic.xlsx`. The existing workbooks are unchanged, which generator reproducibility verifies.
- **Unit fixture.** Adds `Units_Weekly_Sales_History.xlsx`; its guideline file was removed.
- **Synthetic decisions after the guideline removal.** The 25 % rows (TEST-010/015/020/025) change from OPTIMIZE (guideline) to REDESIGN (negative net iROI). Every financial value is unchanged, oracle 30/30.
- **New tests:**
  - SALES-01…03 (parser);
  - ARCH-EQ-01…05: legacy ≡ consolidated on the pack and the unit fixture, no double counting, mixed loading, operation without a guideline;
  - policy tests rewritten for the Decision Policy.
- **New document:** DATA_DICTIONARY.md.

### Economics confidence & decision experience (2026-12-03)

#### Confirmed defects (each reproduced by execution before fixing; regression-tested)
| ID | Defect | Evidence before fix | Fix / test |
|---|---|---|---|
| DEF-16 | Negative-zero labels | `money(-0.3)` → "−$0", `pct(-0.00001)` → "-0.0%", `mult(-0.001)` → "-0.00x" | Sign dropped when the rounded value is 0 · FMT-01, EXP-06 |
| DEF-17 | Cents hidden | `money(0.4)` → "$0" | Cents shown when \|v\| < 100 and whole dollars would change the value · FMT-01 |
| DEF-18 | Fractional EU hidden | `int(0.4)` → "0" in the EU columns | New `eu()` formatter: 2 decimals below 100 EU when fractional · FMT-01 |
| DEF-19 | Chart values silently clipped | Response chart capped the y-axis at 300 % / −100 % and at 1.6× the data; off-range break-even segments disappeared without notice | Axes always include the current scenario and its break-even; off-range break-even is annotated (▲ notes); depths with no possible break-even are shaded · EXP-03 |
| DEF-20 | Net incremental EU KPI on a different universe | `portfolio().incEU` summed every row, while GP/spend used the eligible universe | Net EU uses the same eligible universe · PORT-01 |
| DEF-21 | iROI pooled across non-comparable counterfactuals | Absolute and habitual-discount scenarios were summed into one Σ GP / Σ spend | Separate absolute and marginal iROI; pooled iROI only when comparable · PORT-01, EXP-07 |
| DEF-22 | Missing funding base reasons conflated | "No effective price row" for both "no PRICE_MASTER record" and "record not effective on the date" | `PRICE_NO_RECORD` (Missing record) vs `PRICE_NOT_EFFECTIVE` (Missing effective date) · READY-INT-01 |
| DEF-23 | Data readiness under-reported | 21/30 complete but only 4 causes listed (zero-discount rows unexplained) | "Not a priced promotion" category · EXP-05 |

**Verified as not a defect:** Commercial Planned Spend is preserved when an existing promotion is opened and edited in Scenario Lab (regression test EXP-01).

**Caught during development:** the new break-even panel's engine re-check initially omitted the depth and showed "N.A.". EXP-02 failed on it; fixed before release.

#### Hypotheses (not confirmed; need real data or business input)
- **H-1.** On real RD history, customer concentration and NSV/EU dispersion may push many SKU × channel profiles to MEDIUM/LOW confidence. The default thresholds are documented starting points, not validated values.
- **H-2.** The planned vs modeled spend gap on the real BW plan is probably dominated by the funding base (distributor price vs the price used by Commercial) and by currency, if `Planned_Trade_Spend` was entered in DOP. The bridge now quantifies this, but the root cause needs Commercial confirmation.
- **H-3.** With only 14 weeks of real Trade Spend, the detected habitual depth may be unstable. The habitual-counterfactual sensitivity should be read with that in mind.

#### Added
- **Economics confidence** (`economicsConfidence`), separate from the source tier.
  - Checks: historical EU, distinct weeks, top-customer share, NSV/EU and GSV/EU weekly dispersion, recency, volume with matched GSV/NSV, current price regime share.
  - Thresholds are configurable (`settings.econConfidence`).
  - Levels HIGH / MEDIUM / LOW / INSUFFICIENT. LOW or INSUFFICIENT caps the economic recommendation at TEST, so they never produce an automated APPROVE.
  - Values are never imputed.
- **Financial feasibility** (always shown; labelled "not predicted demand").
  - Required uplift by depth against no promotion, and against the habitual discount when known.
  - Current assumption, break-even and the gap in pp.
  - No response curve is drawn when there is no observed evidence.
- **Break-even explained.**
  - Baseline GP/EU, promo GP/EU, discount cost per baseline EU, forward-buying and cannibalization adjustments, net GP per incremental EU.
  - Basic vs risk-adjusted break-even.
  - Reconciliation line: the engine's net GP recomputed at the displayed break-even equals $0.
- **Spend reconciliation.**
  - Sequential bridge from commercial planned spend to modeled spend: spend-basis/currency residual, funding share, volume, price (template price per bottle vs distributor price per EU) and discount.
  - The closing residual is shown. Nothing is forced to match.
- **Data readiness.**
  - Coverage by promotions, planned spend, SKUs and channels.
  - Causes classified as Missing record, Failed mapping, Missing effective date, Insufficient history, Plan input, Low confidence or Not a priced promotion.
- **Portfolio.** Absolute vs marginal (habitual) outcomes are reported separately in Simulation Results and Decision Home.
- **Tests:**
  - unit CONF-01…04, BE-01/02, FMT-01, PORT-01;
  - integration CONF-INT-01, SENS-INT-01, READY-INT-01, SPEND-REC-01;
  - browser EXP-01…07.
- **Financial calculations.** Unchanged: oracle 30/30, V25 regression and unit-contract tests all pass.

### Feature freeze & release certification (2026-12-03)
No new product features were added. Every change below fixes a defect that was confirmed by execution, and each one has a regression test.

#### Confirmed defects
| ID | Severity | Defect | Evidence before the fix | Fix / test |
|---|---|---|---|---|
| DEF-24 | High | Missing depth or uplift was classified as REDESIGN "Zero modeled spend" (mode C with a blank uplift; mode A at a depth with no observed evidence). REDESIGN is override-approvable, so a row with a net GP of N.A. could be approved and exported. | Probe: `uplift=null` → REDESIGN; `mode A @37%` → REDESIGN | `decide()` returns DATA REVIEW with the reason (it is never approvable) · CERT-FIN-01 (V2-P15), CERT-ANA-01, CERT-E2E-08 |
| DEF-25 | Low | The scale check and the tier-3 proxy divided a GSV list price with `Price_Unit = EU` by EU/case. | Synthetic SKU 770003: ratio 1.333 instead of 1.000 | Shared `usdPerEU()` honours currency and price unit · CERT-FIN-09 |
| DEF-26 | High | An explicit but unrecognised `Volume_Unit` fell back to the import-unit setting. | "10 PALLETS" with the import unit set to Bottles → 0.8333 EU | The row's baseline is N.A. with a conversion error, and the row goes to DATA REVIEW. The UI requires the import unit only for rows whose unit is blank. · CERT-FIN-10, CERT-E2E-01 |
| DEF-27 | Medium | A PromoIQ Promo Memory row with Confidence "N.A." carries 0 in Realized / Persistent iROI. SpendIQ showed it as a realized 0.00x. | Closed-loop export (`evidence/certification/closed_loop.json`) | `parsePromoMemory` reads those iROIs as N.A. and adds the MEMORY_NOT_MEASURED warning; the lab label says "not measured by PromoIQ" · CL-04 |
| UI-01 | Low | Financial feasibility: the column headers overlapped; the chart note rounded to "volume may fall 0%". | Screenshot review | Headers wrap; the note shows one decimal; the gap column is labelled "vs no promo" |

#### External finding (not fixed: PromoIQ is not authorized for modification)
- **PIQ-EXT-01 (PromoIQ V26.2).** `applyMeasurementScope` keeps only the GSV/NSV rows of the approved plan periods. Post-promotion weeks (the next period) therefore have no economics. Episodes never reach `economics_ready`, and `learningRows` sums missing contributions as 0. The Promo Memory export then shows Realized iROI 0, Confidence N.A. and a value verdict built on those zeros.
  - It was reproduced with synthetic actuals: 0 of 16 post weeks have economics.
  - Mitigated in SpendIQ by DEF-27. It must be fixed by the PromoIQ owner.

#### Oracle corrections (not engine defects)
The first golden run showed 4 discrepancies. All of them came from the new Python oracle, which did not propagate values that do not depend on economics:
- break-even uplift without a baseline;
- volume lines and net EU without economics;
- counterfactual spend without COGS.

The engine output was correct in each case.

#### Added (certification assets only)
- **Synthetic Testing Pack V2.** Golden datasets with expectations computed independently in plain Python (`expected_golden.json`), plus synthetic PromoIQ actuals.
- **Tests:**
  - `certification.test.js`: CERT-FIN-01…10, CERT-ANA-01…07, about 1,100 golden comparisons;
  - `certification.e2e.test.js`: CERT-E2E-01…13;
  - `closedloop.e2e.test.js`: CL-01…05;
  - `zz_performance_security.e2e.test.js`: PS-01…06.
- **Python oracle:** now also checks the V2 export against the golden values. The generator check covers Pack V2.
- **RELEASE_CERTIFICATION.md:** gates computed from the test logs. Also added SECURITY_AND_CONFIDENTIALITY.md.

## 1.0.0-rc.2 — Corporate pilot remediation (2026-12-04)
Stabilization release. Details: `RC2/SpendIQ_RC2_Remediation_Report.md`; executed results: `RC2/SpendIQ_RC2_QA_Report.md`.

| ID | Priority | Confirmed root cause | Fix |
|---|---|---|---|
| BUG-01 | P0 | `loadAll()` called `S.reg.clearAll()`. Also: position-based UIDs for repeated Promo IDs; `applySettings()` overwrote Lab-edited parameters | Decision snapshots separate from the simulation; decision fingerprint; `reconcile()` (STALE with reason, ARCHIVED, RESTORED); content-based UIDs; edited rows protected; failed loads keep state |
| BUG-02 | P0 | The break-even used the positive-increment formula for negative roots: −5.376 % displayed, −1,182.80 USD residual | Piecewise root of the engine's own net GP, validated against the engine; N.A. with a reason; tolerable loss = −BE |
| GOV-01 | P1 | Justification optional in the UI and unvalidated in `setStatus` | `validateJustification` + explicit confirmation in the decision layer |
| DATA-01 | P1 | Coverage denominator netted returns (143 %); duplicate financial rows inflated the numerator (182 %); price-regime filter on the numerator only | Positive-volume cell basis, same universe, diagnostics, N.A. instead of clipping |
| UX-01 | P1 | Mode B showed 0 % while using the habitual depth; with no habitual depth it silently used 0 % | Effective counterfactual with source and exact value; N.A. / DATA REVIEW when unavailable |
| UX-02 | P1 | No sorting; only recommendation/status filters | 22 sortable columns, search and filters, labelled filtered-view KPIs |
| UX-03 | P2 | Long justifications inflated Decision Home rows; the header could hide the title after navigation | Compact table, detail dialog, instant scroll reset |

**Oracle correction:** the V2 Python oracle had copied the defective negative-branch break-even; 30 sensitivity values changed.
**Tests added:**
- unit: `breakeven.rc2`, `coverage.rc2`;
- integration: `governance.rc2`, `pilot.rc2`, `export.rc2`;
- E2E: `rc2_pilot` (20-step workflow).

**Synthetic pack:** `SpendIQ_RC2_Corporate_Pilot_Synthetic` (57 promotions).
