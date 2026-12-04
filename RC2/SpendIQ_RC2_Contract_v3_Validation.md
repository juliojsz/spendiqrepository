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
Generated 2026-12-04T17:07:38.790Z. 36/36 programmatic checks passed (`evidence/rc2/contract_v3_validation.json`); Python/openpyxl oracle 292/292.

| # | Field (RC2) | Type | RC1 field | Compatible |
|---:|---|---|---|---|
| 1 | Promotion ID | text | Promotion ID (text) | yes |
| 2 | SpendIQ UID | text | SpendIQ UID (text) | yes |
| 3 | Market | text | Market (text) | yes |
| 4 | FY | text | FY (text) | yes |
| 5 | Period | text | Period (text) | yes |
| 6 | Channel | text | Channel (text) | yes |
| 7 | SKU | text | SKU (text) | yes |
| 8 | Brand | text | Brand (text) | yes |
| 9 | Variant | text | Variant (text) | yes |
| 10 | Size | int | Size (int) | yes |
| 11 | Mechanic | text | Mechanic (text) | yes |
| 12 | Start Date | text | Start Date (text) | yes |
| 13 | End Date | text | End Date (text) | yes |
| 14 | Duration Days | int | Duration Days (int) | yes |
| 15 | Duration Weeks | dec | Duration Weeks (dec) | yes |
| 16 | Approved Discount % | pct | Approved Discount % (pct) | yes |
| 17 | Counterfactual Discount % | pct | Counterfactual Discount % (pct) | yes |
| 18 | Policy Max Discount % | pct | Policy Max Discount % (pct) | yes |
| 19 | Policy Status | text | Policy Status (text) | yes |
| 20 | Recommended Discount % | pct | Recommended Discount % (pct) | yes |
| 21 | Baseline EU | dec | Baseline EU (dec) | yes |
| 22 | Baseline Source | text | Baseline Source (text) | yes |
| 23 | Baseline Units (raw) | dec | Baseline Units (raw) (dec) | yes |
| 24 | Baseline Unit (raw) | text | Baseline Unit (raw) (text) | yes |
| 25 | Baseline Lineage | text | Baseline Lineage (text) | yes |
| 26 | Expected Promo Units (raw) | dec | Expected Promo Units (raw) (dec) | yes |
| 27 | Forward Buying Risk (qualitative) | text | Forward Buying Risk (qualitative) (text) | yes |
| 28 | Expected Uplift % | pct | Expected Uplift % (pct) | yes |
| 29 | Uplift Source | text | Uplift Source (text) | yes |
| 30 | Expected EU | dec | Expected EU (dec) | yes |
| 31 | Expected Incremental EU | dec | Expected Incremental EU (dec) | yes |
| 32 | Forward Buying % | pct | Forward Buying % (pct) | yes |
| 33 | Giveback EU | dec | Giveback EU (dec) | yes |
| 34 | Cannibalized SKU | text | Cannibalized SKU (text) | yes |
| 35 | Cannibalization % | pct | Cannibalization % (pct) | yes |
| 36 | Cannibalized EU | dec | Cannibalized EU (dec) | yes |
| 37 | Net Incremental EU | dec | Net Incremental EU (dec) | yes |
| 38 | GSV per EU (USD) | money | GSV per EU (USD) (money) | yes |
| 39 | Other Deductions per EU (USD) | money | Other Deductions per EU (USD) (money) | yes |
| 40 | COGS per EU (USD) | money | COGS per EU (USD) (money) | yes |
| 41 | Funding Base per EU (USD) | money | Funding Base per EU (USD) (money) | yes |
| 42 | Economics Tier | text | Economics Tier (text) | yes |
| 43 | Commercial Planned Spend USD | money | Commercial Planned Spend USD (money) | yes |
| 44 | Approved Spend | money | Approved Spend (money) | yes |
| 45 | Expected GSV (USD) | money | Expected GSV (USD) (money) | yes |
| 46 | Expected NSV (USD) | money | Expected NSV (USD) (money) | yes |
| 47 | Expected Incremental NSV (USD) | money | Expected Incremental NSV (USD) (money) | yes |
| 48 | Pre-Cannibalization GP (USD) | money | Pre-Cannibalization GP (USD) (money) | yes |
| 49 | Expected GP | money | Expected GP (money) | yes |
| 50 | Pre-Cannibalization iROI (x) | mult | Pre-Cannibalization iROI (x) (mult) | yes |
| 51 | Expected iROI | mult | Expected iROI (mult) | yes |
| 52 | Break-even Uplift % | pct | Break-even Uplift % (pct) | yes |
| 53 | Mode | text | Mode (text) | yes |
| 54 | Economic Recommendation | text | Economic Recommendation (text) | yes |
| 55 | Approval Status | text | Approval Status (text) | yes |
| 56 | Approval Type | text | Approval Type (text) | yes |
| 57 | Policy Breaches | text | Policy Breaches (text) | yes |
| 58 | Override Reason | text | Override Reason (text) | yes |
| 59 | Approval Date | text | Approval Date (text) | yes |
| 60 | Approval Timestamp | text | Approval Timestamp (text) | yes |
| 61 | Data Fingerprint | text | Data Fingerprint (text) | yes |
| 62 | Engine Version | text | Engine Version (text) | yes |
| 63 | Contract Version | text | Contract Version (text) | yes |

### Checks executed
- PASS — same number of fields (63 vs 63)
- PASS — same headers, order and types
- PASS — PIL-019 stale
- PASS — sheet names (Approved Plan\|Test Authorized (NOT APPROVED)\|Read Me)
- PASS — sheet names valid for Excel
- PASS — only APPROVED rows (PIL-001,PIL-003,PIL-010)
- PASS — TEST / STALE / REJECTED / DRAFT excluded
- PASS — test sheet holds only TEST AUTHORIZED
- PASS — PIL-001 spend full precision
- PASS — PIL-001 GP full precision
- PASS — PIL-001 iROI
- PASS — PIL-001 counterfactual
- PASS — PIL-001 recommendation preserved
- PASS — PIL-001 versions
- PASS — PIL-001 approval timestamp
- PASS — PIL-003 spend full precision
- PASS — PIL-003 GP full precision
- PASS — PIL-003 iROI
- PASS — PIL-003 counterfactual
- PASS — PIL-003 recommendation preserved
- PASS — PIL-003 versions
- PASS — PIL-003 approval timestamp
- PASS — PIL-010 spend full precision
- PASS — PIL-010 GP full precision
- PASS — PIL-010 iROI
- PASS — PIL-010 counterfactual
- PASS — PIL-010 recommendation preserved
- PASS — PIL-010 versions
- PASS — PIL-010 approval timestamp
- PASS — effective habitual counterfactual exported exactly (8.7654 %) (0.087654)
- PASS — signed (negative) break-even exported (-0.01844962138084627)
- PASS — override justification exported verbatim
- PASS — approval type
- PASS — no formula cells anywhere (user text can never execute)
- PASS — workbook parts present
- PASS — approved KPI iROI = Σ GP / Σ spend of the exported rows (not an average of row iROIs)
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
