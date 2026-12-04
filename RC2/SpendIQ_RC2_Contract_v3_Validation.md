# SpendIQ 1.0 RC2 — Approved Plan Contract v3 Validation

**Contract:** `SPENDIQ-PROMOIQ-APPROVED-PLAN v3`. **Engine:** `SpendIQ 1.0.0-rc.2`. **PromoIQ:** V26.2, not modified in this release.

## Method
- **Field list.** `APPROVED_COLUMNS` (RC2) is compared with the RC1 field list extracted from git tag `v1.0.0-rc.1` (`tests/fixtures/contract_v3_columns_rc1.json`): headers, order and types (CONTRACT-01).
- **Approved universe and governance fields.** A registry built from the RC2 synthetic pilot holds APPROVED (compliant, override, mode-B habitual override), TEST, STALE, REJECTED and DRAFT rows. Its export is read back programmatically and reconciled with the application state (CONTRACT-02).
- **Independent read.** Python/openpyxl opens the RC2 exports and re-derives expected EU, spend, NSV identity and pre-cannibalization GP from the exported per-EU economics (`tests/oracle/verify_export.py`, labels `rc2` and `rc2_pilot_e2e`).
- **Browser export.** The workbook exported in the 20-step pilot workflow is reconciled with the in-app state and with KPIs (RC2-09).
- **PromoIQ ingestion.** The unmodified PromoIQ V26.2 parser reads the SpendIQ export (CL-01, E2E-13). These tests run when `reference/PromoIQ_V26_2.html` is present; otherwise they are NOT RUN.

## Field-level compatibility
<!-- CONTRACT:BEGIN (scripts/rc2-release.mjs — generated) -->
Not yet generated.
<!-- CONTRACT:END -->

## Governance fields: representability
| Requirement | Contract v3 field | Status |
|---|---|---|
| Commercial override justification | `Override Reason` | Represented (verbatim, text cell) |
| Override indicator | `Approval Type` (`COMPLIANT` / `COMMERCIAL OVERRIDE`) | Represented |
| Original economic recommendation | `Economic Recommendation` | Represented (equals the snapshot recommendation for every APPROVED row) |
| Original risk flags | `Policy Breaches` | Represented |
| Decision status and timestamp | `Approval Status`, `Approval Date`, `Approval Timestamp` | Represented |
| Effective counterfactual discount | `Counterfactual Discount %` | Represented at full precision (e.g. 0.087654) |
| Engine and contract versions | `Engine Version`, `Contract Version` | Represented |
| Data fingerprint | `Data Fingerprint` | Represented (RC1 meaning kept: data + settings + scenario) |
| Counterfactual **source** (automatic / manual) | — | **Not representable in v3.** Available in the app (detail dialog). Proposed v4 field: `Counterfactual Source` |
| Decision fingerprint (decision basis) | — | **Not representable in v3.** In-app only. Proposed v4 field: `Decision Fingerprint` |
| Decision history (in-session audit trail) | — | **Not representable in v3.** In-app only. Proposed v4: a separate `Decision History` sheet |
| STALE invalidation reason | — | Not applicable: STALE rows are excluded from the export by contract |

## Exclusion rules (verified)
- `Approved Plan`: APPROVED only.
- `Test Authorized (NOT APPROVED)`: TEST_AUTHORIZED only.
- STALE, REJECTED, DRAFT and ARCHIVED rows are excluded from both sheets.

## Notes for future PromoIQ development
1. PromoIQ reads `Approved Discount %` (a fraction) as percentage points (× 100). Keep that convention or add a unit marker.
2. **PIQ-EXT-01.** PromoIQ's measurement scope drops GSV/NSV rows of the post-promotion weeks outside the plan period. Its Promo Memory export then writes 0 instead of N.A. for realized and persistent iROI, so the value verdict rests on zeros. SpendIQ RC2 reads such rows (Confidence "N.A.") as unmeasured.
3. PromoIQ throws one page error on open (`renderResults`), before any file is loaded.
4. To carry the full RC2 governance trail, a v4 contract should add `Counterfactual Source`, `Decision Fingerprint` and a `Decision History` sheet. This must be agreed with the PromoIQ owner before any change.
