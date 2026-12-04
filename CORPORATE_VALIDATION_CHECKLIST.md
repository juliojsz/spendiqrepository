# SpendIQ V1.0 RC — Corporate Validation & UAT Checklist

Technical QA on synthetic data is complete (see TEST_REPORT.md). The items below are **mandatory before any production use**. Corporate owners execute them on real data, inside the corporate environment. Each item needs evidence and a sign-off.

**Status legend:** ☐ open · ☑ done (attach evidence) · ✖ failed (raise a defect).

## A. Data inputs (Data owner / RGM)
| # | Check | How | Status |
|---|---|---|---|
| A1 | All production sources load without header errors | Load & Match with real files; *Data issues* has no `error` level items | ☐ |
| A2 | Row counts match the source systems | Compare "Session loaded" counts with BW / SAP extracts | ☐ |
| A3 | **GSV/NSV scale** confirmed (K USD) | Scale check = OK; GSV/EU ≈ GSV list price/EU | ☐ |
| A4 | **Depletion quantity unit** confirmed (physical cases vs EU) | Owner confirmation, plus one SKU recomputed by hand | ☐ |
| A5 | **Plan unit contract**: `Baseline_Units` / `Expected_Promo_Units` = bottles per episode (V8, P0 fix 2026-12-02); `Volume_Unit` filled; prices USD per bottle; planned spend absolute USD | Recompute 2 promotions by hand: bottles × ml / 9000; compare modeled vs planned spend | ☐ |
| A6 | Customer master coverage | Share of Trade Spend mapped vs unmapped (Food Services out of scope) | ☐ |
| A7 | Trade Spend materials without Internal_SKU resolved (27 materials, about 15 % of gross spend on the files seen) | Review the TRADE_SKU_NOT_IN_MAPPING list and MATERIAL_REVIEW | ☐ |
| A8 | **Trade Spend history** long enough for evidence (FY25–FY27, ≥ 26 weeks) | TRADE_COVERAGE info / no TRADE_COVERAGE_SHORT | ☐ |
| A9 | Weekly Sales History: production export carries Depletion Volume + GSV + NSV per Customer × SKU × Week; no SALES_OVERLAP between files; legacy vs consolidated give the same results on one real period | Load both layouts once and compare Simulation Results | ☐ |
| A10 | Real COGS loaded and validated (confidential: never committed) | Finance spot-check of 5 SKUs | ☐ |

## B. Financial methodology (Finance)
| # | Check | Status |
|---|---|---|
| B1 | **Funding base** = distributor list price per EU is the correct base for the discount (vs GSV list / retail) | ☐ |
| B2 | **Funding share** (share of the discount Diageo funds) defined per channel or mechanic | ☐ |
| B3 | **NSV as margin base**: GSV − NSV is a large share of GSV on RD exports, beyond trade spend. Confirm what it contains (excise / ISC) and that GP = NSV − COGS is the agreed definition | ☐ |
| B4 | FX 60.50 DOP/USD for historical Trade Spend conversion | ☐ |
| B5 | Net GP / net iROI definitions, break-even 0.00x and the approval **hurdle** value | ☐ |
| B6 | Thresholds (clean baseline 26 weeks / ≥ 4 clean weeks; habitual > 50 %; confidence n ≥ 8 / n ≥ 4; economics window 52 weeks) | ☐ |
| B7 | Independent reconciliation of 3 real promotions: an Excel model built by Finance vs SpendIQ (tolerance USD 1 / 0.01x) | ☐ |

## C. Commercial process (RGM / Commercial)
| # | Check | Status |
|---|---|---|
| C1 | Template V8 adopted; `Cannibalized_SKU` filled whenever `Cannibalization_%` > 0 | ☐ |
| C2 | Planned spend currency (USD) and planned vs modeled spend gap explained | ☐ |
| C3 | Decision Policy agreed (maximum discount, hurdle, evidence requirement, budget) to replace the retired Promo Guideline | ☐ |
| C4 | Channel grouping (PSMT / CEB) agreed with the PromoIQ channel taxonomy | ☐ |

## D. Closed loop (RGM / PromoIQ owner)
| # | Check | Status |
|---|---|---|
| D1 | Real Approved Plan export loaded into PromoIQ V26.2 with real actuals; measurement scope correct | ☐ |
| D2 | PromoIQ V26.2 initial-load error (`renderResults`, pre-existing) triaged by its owner | ☐ |
| D3 | Promo Memory round trip (PromoIQ → SpendIQ) validated on real actuals (synthetic round trip passed: CL-01…05) | ☐ |
| D4 | PIQ-EXT-01 fixed by the PromoIQ owner: post-promo GSV/NSV kept, so realized iROI is measured instead of 0 | ☐ |

## E. IT / Security
| # | Check | Status |
|---|---|---|
| E1 | SHA-256 of the distributed HTML matches MANIFEST.sha256 | ☐ |
| E2 | Runs in the corporate Chrome / Edge build (manual smoke test, DEPLOYMENT_AND_ROLLBACK §3). Gate G14: only Chromium was certified | ☐ |
| E5 | Confidentiality limitations accepted (SECURITY_AND_CONFIDENTIALITY.md): the export carries COGS/EU and the funding base/EU | ☐ |
| E3 | CSP / offline behaviour accepted by Information Security (no outbound connections) | ☐ |
| E4 | Distribution location and access control defined; rollback owner named | ☐ |

## G. User acceptance test (UAT) scripts — run with real data by Commercial / RGM users
| # | Scenario | Expected | Status |
|---|---|---|---|
| U1 | Load the 7 core inputs plus multi-file Weekly Sales History | Load & Match completes; data issues reviewed; scale check OK | ☐ |
| U2 | Review Data readiness | Each gap has a cause and an owner; no unexplained DATA REVIEW | ☐ |
| U3 | Approve one compliant promotion | Exactly one row approved | ☐ |
| U4 | Approve a non-compliant promotion as a commercial override, with a rationale | Breaches and rationale visible in Decision Home and in the export | ☐ |
| U5 | Authorize a test; reject a promotion; reset | Statuses distinct; test never counted as approved | ☐ |
| U6 | Edit an approved promotion in Plan a Promotion | Row becomes STALE; re-approval keeps the same ID | ☐ |
| U7 | Change FX or funding share | Decided rows become STALE; export blocked until re-decided | ☐ |
| U8 | Modes A / B / C / D on a known SKU × channel | Mode A only where history exists; B uses the habitual depth; D shows break-even only | ☐ |
| U9 | Export the Approved Plan and load it in PromoIQ | Scope READY; values equal SpendIQ | ☐ |
| U10 | Load the PromoIQ Promo Memory back into SpendIQ | Context shown; unmeasured rows N.A. | ☐ |
| U11 | Finance re-computes 3 promotions by hand from the masters | Matches spend, net GP, iROI and break-even | ☐ |

## F. Blocked inputs from the original mandate
| # | Item | Status |
|---|---|---|
| F1 | V24 regression (`SpendIQ_V24.html` not provided) | ☐ blocked |
| F2 | Master Build §31 test list (`MASTER_BUILD_V25.txt` not provided) | ☐ blocked |
| F3 | BW controlled test with a real SKU (code withheld) DATA REVIEW (SKU not in the plan provided) | ☐ partial |

## Sign-off
| Role | Name | Date | Decision |
|---|---|---|---|
| RGM owner | | | |
| Finance | | | |
| Commercial | | | |
| IT / Security | | | |

**Production readiness: NOT DECLARED.** It requires sections A–E complete and signed.
