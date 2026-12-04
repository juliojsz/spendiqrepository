# SpendIQ → PromoIQ Integration Handover v1

**Status:** controlling reference for the future PromoIQ development project.
**Producer:** SpendIQ 1.0.0. **Interface:** Approved Plan Contract v3 (`SPENDIQ-PROMOIQ-APPROVED-PLAN v3`, frozen).

> **End-to-end integration is deferred.** No PromoIQ release was developed, modified or certified as part of SpendIQ 1.0. The outdated PromoIQ V26.2 is not the controlling integration target. The future PromoIQ must conform to the frozen SpendIQ contract.

## 1. Roles
| | SpendIQ (delivered) | PromoIQ (future project) |
|---|---|---|
| **Question answered** | Should we run this promotion, at what depth, and what is it expected to return? | What did the promotion actually return, and what should we learn? |
| **Timing** | Before execution (planning) | After execution (post-promotion measurement) |
| **Grain** | Channel × SKU × Period (episode) | Customer and Channel × SKU × Period |
| **Output** | Approved Plan (contract v3) | Promo Memory (feedback to SpendIQ) |

## 2. Inbound contract (SpendIQ → PromoIQ)
The full field-level specification is in **`SpendIQ_Contract_v3_Technical_Specification.md`**: 63 fields, types, units, blank rules and signed fields. A machine-readable copy is in `contract_v3_schema.json`. Mandatory consumer rules:

1. **Promotion identity.**
   - Join on `SpendIQ UID`, never on row position.
   - `Promotion ID` is the commercial label and can repeat across planning files. SpendIQ disambiguates repeated IDs with a content hash (`Promo_ID#xxxxxx`).
   - Store both values.
2. **Approved vs test-authorized.**
   - Only rows of sheet `Approved Plan` are approved.
   - Rows of `Test Authorized (NOT APPROVED)` are controlled tests. They must be measured and reported **separately**, and never counted as approved investment.
3. **Expected financial metrics.**
   - `Approved Spend` is the modeled spend (USD): Expected EU × Funding Base/EU × depth.
   - `Expected GP` is the **net incremental GP** after giveback and cannibalization (USD).
   - `Expected iROI` = Expected GP ÷ Approved Spend.
   - `Commercial Planned Spend USD` is the commercial estimate. It is not the modeled spend.
4. **Baseline definition.**
   - `Baseline EU` is the counterfactual volume of the **whole episode** in EU.
   - It comes either from the commercial plan (`Baseline Units (raw)` + `Baseline Unit (raw)` → `Baseline Lineage`) or from the clean historical baseline × weeks. The lineage text says which.
   - PromoIQ's measured baseline should be reported next to it, not overwrite it.
5. **Effective counterfactual.**
   - `Counterfactual Discount %` is the discount the plan was compared against: 0 for an absolute comparison, or the habitual or manual discount for a marginal comparison (`Mode` = B).
   - Measurement must use the **same comparison basis**, or explicitly report the difference.
   - Absolute and marginal results must not be pooled into one iROI.
6. **Planned vs actual reconciliation (minimum set).**
   - Expected EU vs actual EU.
   - Expected Incremental EU vs measured incremental EU.
   - Approved Spend vs actual trade spend (USD, same funding basis).
   - Expected GP vs realized net incremental GP.
   - Expected iROI vs realized iROI.
   - Break-even Uplift vs realized uplift.
7. **Signed incremental volume.**
   - `Expected Uplift %`, `Expected Incremental EU`, `Net Incremental EU`, `Expected GP`, `Expected iROI` and `Break-even Uplift %` can be **negative**: a discount reduction can plan a tolerated volume loss.
   - Preserve the sign.
   - Giveback applies only to positive incremental volume.
8. **Missing values.** A blank cell means **not available**. It must never be read or written as 0, on input or in the Promo Memory output.
9. **Versions and fingerprint.**
   - Reject any file whose `Contract Version` ≠ v3.
   - Keep `Engine Version` for audit.
   - `Data Fingerprint` identifies the data + settings + scenario basis of the plan. It is an audit reference, not an identity key.

## 3. Outbound interface expected from PromoIQ (Promo Memory → SpendIQ)
SpendIQ 1.0 accepts an optional **Promo Memory** workbook. It uses it only as **context**: it never infers uplift from it.
- **Sheet:** `Promo Memory`. The header row may follow title rows.
- **Required columns:** `Channel`, `SKU`.
- **Read when present:**
  - `Market`, `FY`, `Period`
  - `Realized iROI`, `Persistent iROI`
  - `Recommended Action`
  - `Confidence`
  - `Trade Spend USD`, `Net Incremental EU`
- **Grain:** Channel × SKU × Period. Channel values must map to SpendIQ canonical channels.
- **Unmeasured economics:** `Confidence` = `N.A.`, and the iROI cells must be **blank**, never 0. SpendIQ already treats Confidence "N.A." as unmeasured.

## 4. Historical findings in the outdated PromoIQ V26.2 (to reproduce and validate in the future project)
These findings come from synthetic closed-loop tests run during SpendIQ RC1/RC2 against the unmodified PromoIQ V26.2 file. They are **historical observations, not corrected**, and must be reproduced before any conclusion is drawn.

| ID | Finding | Observed effect | Required validation in the future PromoIQ |
|---|---|---|---|
| PIQ-H-01 | Post-promotion window extends beyond the planned period | GSV/NSV rows of post-promotion weeks in the next period were filtered out by the measurement scope | The measurement window must include the post-promotion weeks regardless of the plan period |
| PIQ-H-02 | Missing financial records in post-promotion measurement | Episodes never reached "economics ready" | Diagnose and report missing records explicitly |
| PIQ-H-03 | Zero where a metric should be unavailable | Realized / persistent iROI exported as 0 with Confidence "N.A.", and a value verdict derived from those zeros | Unavailable metrics must be blank / N.A. |
| PIQ-H-04 | Forward buying, giveback and persistent iROI | Not validated against designed synthetic truth because of PIQ-H-01 | Validate with designed synthetic actuals: incremental, giveback and persistent iROI |
| PIQ-H-05 | Initialization error | One page error on opening the file, before any input | Clean start-up |
| PIQ-H-06 | Percentage convention | Reads `Approved Discount %` (a fraction) and converts it to percentage points × 100 | Keep a consistent, documented convention |

Volume measurement on designed synthetic actuals was close to the designed truth: spend exact, incremental EU within −3 %. That is a single synthetic observation, not a certification.

## 5. Possible future contract enhancements (v4 candidates — NOT requirements for SpendIQ 1.0)
- `Funding Share` (explicit share used in `Funding Base per EU`).
- `Economics Confidence` (HIGH / MEDIUM / LOW / INSUFFICIENT) and its failed checks.
- Additional scenario provenance:
  - `Counterfactual Source` (automatic habitual / manual / default);
  - `Uplift Source` detail;
  - `Decision Fingerprint`.
- More explicit test-authorization metadata: test objective, success criterion, test window.
- A `Decision History` sheet (in-session audit trail).

Any of these requires a **new contract version** agreed by both owners. v3 stays unchanged.

## 6. Hand-over assets
| Asset | Location in the release package |
|---|---|
| Contract specification | `07_Integration/SpendIQ_Contract_v3_Technical_Specification.md` |
| Machine-readable schema | `07_Integration/contract_v3_schema.json` |
| Validation report | `07_Integration/SpendIQ_Contract_v3_Validation_Report.md` |
| Synthetic Approved Plan example (APPROVED + TEST sheets) | `07_Integration/` |
| Synthetic Promo Memory example (SpendIQ-readable) | `04_Input_Templates/examples/SpendIQ_Example_08_Promo_Memory_OPTIONAL.xlsx` |
| Synthetic PromoIQ-format actuals used in earlier closed-loop tests (V26.2 input formats, historical) | Pack V2 `promoiq_actuals/` in `05_Testing` |
