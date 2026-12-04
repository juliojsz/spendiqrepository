# SpendIQ Approved Plan — Contract v3 Technical Specification

**Contract:** `SPENDIQ-PROMOIQ-APPROVED-PLAN v3` (frozen). **Produced by:** SpendIQ 1.0.0.
- Generated from the production export definition (`src/app/export.js → APPROVED_COLUMNS`).
- Field names, order and types are identical to RC1/RC2 (verified by test CONTRACT-01).

## 1. Workbook structure
| # | Worksheet | Content |
|---|---|---|
| 1 | `Approved Plan` | One row per **currently APPROVED** promotion. Header in row 1, typed cells. Always present (header only when empty). |
| 2 | `Test Authorized (NOT APPROVED)` | Same 63 columns; TEST AUTHORIZED promotions only. Present only when at least one exists. **Never approved.** |
| 3 | `Read Me` | Contract, engine, counts, units, definitions. |

**Excluded from both data sheets:** STALE, REJECTED, DRAFT and ARCHIVED (orphaned) promotions.

## 2. Conventions
- **Units.** Money is USD; volume is EU (9-litre equivalent).
- **Percentages** are numeric **fractions** (0.10 = 10 %) with % number format.
- **iROI** is a numeric multiple.
- **Dates** are ISO 8601.
- **Missing values.** A **blank cell = N.A. (not available), never 0.** Consumers must not coerce blanks to 0.
- **Signed values.** `Expected Uplift %`, `Expected Incremental EU`, `Net Incremental EU`, `Expected GP`, `Expected iROI` and `Break-even Uplift %` can be negative and must be preserved with their sign.
- **Precision.** Full IEEE double precision; nothing is rounded.
- **Text cells** are always strings. No cell is ever a formula, so user text cannot execute.
- **Portfolio iROI** = Σ `Expected GP` ÷ Σ `Approved Spend` over the eligible rows, never an average of row iROIs.
- **Confidentiality.** `COGS per EU (USD)` and `Funding Base per EU (USD)` are confidential. Distribute the file accordingly.

## 3. Fields (63)
| # | Field | Type | Unit | Blank allowed | Semantics |
|---:|---|---|---|---|---|
| 1 | Promotion ID | string | — | no | Commercial Promo_ID from the planning file (or the lab ID for lab-created scenarios). |
| 2 | SpendIQ UID | string | — | no | Stable promotion identity. Equals Promo_ID when unique; Promo_ID#<content hash> when the Promo_ID is repeated; SIQ-<period>-<channel>-<sku>-<seq> for lab scenarios. Never a row position. Join key for planned-vs-actual. |
| 3 | Market | string | — | empty string allowed | Market from the plan. |
| 4 | FY | string | — | empty string allowed | Fiscal year from the plan (e.g. FY27). |
| 5 | Period | string | — | no | Fiscal period (P01–P12). |
| 6 | Channel | string | — | no | Canonical channel (MODERNO, DDR, SMI, ON TRADE, VENTA DIRECTA, CEB (LS & WHS C/TIENDA)). |
| 7 | SKU | string | — | no | Internal SKU code. |
| 8 | Brand | string | — | empty string allowed | NOTE (RC1 semantics, frozen): the SKU Master variant/description — not the plan Brand column. |
| 9 | Variant | string | — | empty string allowed | SKU label (variant + size). |
| 10 | Size | integer | ml | yes | Bottle size. |
| 11 | Mechanic | string | — | no | Promotion mechanic (default Discount). |
| 12 | Start Date | string | ISO yyyy-mm-dd | empty string allowed | Episode start, inclusive. |
| 13 | End Date | string | ISO yyyy-mm-dd | empty string allowed | Episode end, inclusive. |
| 14 | Duration Days | integer | days | yes | Inclusive days between start and end. |
| 15 | Duration Weeks | number (decimal) | weeks | yes | Duration Days / 7. |
| 16 | Approved Discount % | number (fraction, Excel % format) | fraction (0.15 = 15 %) | no | Proposed (approved) discount depth. |
| 17 | Counterfactual Discount % | number (fraction, Excel % format) | fraction | yes | EFFECTIVE counterfactual used by the engine (0 for absolute comparison; habitual or manual value in mode B). Full precision. |
| 18 | Policy Max Discount % | number (fraction, Excel % format) | fraction | yes | Optional Decision Policy cap at decision time. |
| 19 | Policy Status | string | — | no | NONE (no cap) \| WITHIN \| EXCEEDS. |
| 20 | Recommended Discount % | number (fraction, Excel % format) | fraction | yes | Evidenced optimum depth (max net GP among evidenced depths), if any. |
| 21 | Baseline EU | number (decimal) | EU (9 L) | yes | Counterfactual volume of the whole episode (B). |
| 22 | Baseline Source | string | — | no | Lineage text of the baseline (plan conversion or clean history × weeks). |
| 23 | Baseline Units (raw) | number (decimal) | plan unit | yes | Baseline_Units exactly as entered in the plan. |
| 24 | Baseline Unit (raw) | string | — | empty string allowed | Unit of Baseline Units (raw): BOTTLES \| PHYSICAL \| EU. |
| 25 | Baseline Lineage | string | — | no | Same lineage text as Baseline Source (kept for compatibility). |
| 26 | Expected Promo Units (raw) | number (decimal) | plan unit | yes | Expected_Promo_Units as entered. |
| 27 | Forward Buying Risk (qualitative) | string | — | empty string allowed | Forward_Buying_Risk text from the plan. |
| 28 | Expected Uplift % | number (fraction, Excel % format) | fraction | yes | Uplift used by the engine (commercial assumption, or observed median in mode A). SIGNED. |
| 29 | Uplift Source | string | — | no | Commercial assumption \| observed median at depth \| not used (mode D). |
| 30 | Expected EU | number (decimal) | EU | yes | B × (1 + uplift). |
| 31 | Expected Incremental EU | number (decimal) | EU | yes | GROSS incremental volume V − B. SIGNED (negative for a volume loss). |
| 32 | Forward Buying % | number (fraction, Excel % format) | fraction | no (0 when none) | Giveback rate applied to POSITIVE incremental volume only. |
| 33 | Giveback EU | number (decimal) | EU | yes | max(V − B, 0) × giveback rate. |
| 34 | Cannibalized SKU | string | — | empty string allowed | Target SKU of cannibalization. |
| 35 | Cannibalization % | number (fraction, Excel % format) | fraction | no (0 when none) | Share of positive persistent incremental taken from the target. |
| 36 | Cannibalized EU | number (decimal) | EU | yes | max(persistent, 0) × cannibalization rate. |
| 37 | Net Incremental EU | number (decimal) | EU | yes | Persistent incremental − cannibalized EU. SIGNED. |
| 38 | GSV per EU (USD) | number (USD) | USD/EU | yes | Historical GSV per EU (economics tier source). |
| 39 | Other Deductions per EU (USD) | number (USD) | USD/EU | yes | (GSV − NSV − recorded trade spend) per EU. |
| 40 | COGS per EU (USD) | number (USD) | USD/EU | yes | COGS per EU of the SKU (CONFIDENTIAL). |
| 41 | Funding Base per EU (USD) | number (USD) | USD/EU | yes | Distributor list price per EU × funding share (CONFIDENTIAL). |
| 42 | Economics Tier | string | — | no | T1 SKU×Channel \| T2 SKU×Market \| T3 Validated proxy \| T4 DATA REVIEW. |
| 43 | Commercial Planned Spend USD | number (USD) | USD | yes | Planned_Trade_Spend from the plan (commercial estimate). |
| 44 | Approved Spend | number (USD) | USD | yes | MODELED spend = Expected EU × Funding Base/EU × depth. |
| 45 | Expected GSV (USD) | number (USD) | USD | yes | Expected EU × GSV/EU. |
| 46 | Expected NSV (USD) | number (USD) | USD | yes | GSV − other deductions − modeled spend. |
| 47 | Expected Incremental NSV (USD) | number (USD) | USD | yes | Episode NSV − counterfactual NSV. |
| 48 | Pre-Cannibalization GP (USD) | number (USD) | USD | yes | Promo GP − counterfactual GP − giveback GP. |
| 49 | Expected GP | number (USD) | USD | yes | NET incremental GP (after giveback and cannibalization). SIGNED. |
| 50 | Pre-Cannibalization iROI (x) | number (multiple, x) | x | yes | Pre-cannibalization GP / modeled spend. |
| 51 | Expected iROI | number (multiple, x) | x | yes | Net incremental GP / modeled spend (blank when spend = 0). |
| 52 | Break-even Uplift % | number (fraction, Excel % format) | fraction | yes | Exact root of the engine net GP (piecewise; may be NEGATIVE when the depth is below the counterfactual). |
| 53 | Mode | string | — | no | A \| B \| C \| D. |
| 54 | Economic Recommendation | string | — | no | Engine recommendation at export time (equals the decision snapshot for every APPROVED row): APPROVE \| TEST \| OPTIMIZE \| REDESIGN. |
| 55 | Approval Status | string | — | no | APPROVED on sheet "Approved Plan"; TEST AUTHORIZED on the separate NOT APPROVED sheet. |
| 56 | Approval Type | string | — | empty string allowed | COMPLIANT \| COMMERCIAL OVERRIDE (empty on the test sheet). |
| 57 | Policy Breaches | string | — | empty string allowed | Rules not met at approval, " \| " separated (overrides only). |
| 58 | Override Reason | string | — | empty string for compliant rows | Mandatory commercial justification of an override (≥ 20 characters, ≥ 3 words); plain text cell. |
| 59 | Approval Date | string | ISO yyyy-mm-dd | no | Decision date. |
| 60 | Approval Timestamp | string | ISO 8601 | no | Decision timestamp (UTC). |
| 61 | Data Fingerprint | string | — | no | Hash of loaded data + settings + scenario (RC1 meaning). Changes whenever inputs, settings or the scenario change; not a decision identifier. |
| 62 | Engine Version | string | — | no | Producing SpendIQ engine (e.g. SpendIQ 1.0.0). |
| 63 | Contract Version | string | — | no | Always SPENDIQ-PROMOIQ-APPROVED-PLAN v3. |

## 4. Identity and reconciliation rules for consumers
1. **Join key.** `SpendIQ UID` is the stable join key. `Promotion ID` is the commercial label and may repeat across files.
2. **Approval universe.** Approved promotions are exactly the rows of `Approved Plan`. The test sheet is **never** part of the approved plan.
3. **Planned vs actual.** Compare actuals with `Expected EU`, `Approved Spend` (modeled spend) and `Expected GP`. `Commercial Planned Spend USD` is the commercial estimate and may legitimately differ from modeled spend.
4. **Comparison basis.** Use `Counterfactual Discount %` together with `Mode`. A row with a non-zero counterfactual is a **marginal** scenario (vs habitual discount), not an absolute one. Do not pool absolute and marginal iROI.
5. **Versions.** `Data Fingerprint` identifies the data, settings and scenario basis. `Engine Version` and `Contract Version` identify the producer and the format. Reject files whose `Contract Version` is not v3.

## 5. Change control
- Any rename, removal, reordering or change of meaning requires a new contract version (v4) agreed between SpendIQ and PromoIQ owners.
- Candidate additions for v4 (**not part of v3**): `Funding Share`, `Economics Confidence`, `Counterfactual Source`, `Decision Fingerprint`, more explicit test-authorization metadata, and a `Decision History` sheet.
