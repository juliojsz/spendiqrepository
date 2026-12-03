# Test Report — SpendIQ 1.0.0-rc.1

**Scope.** Technical QA on the fictional synthetic pack (`SpendIQ_Synthetic_Testing_Pack_V1`, seed 731) only. No corporate data was used.

**Oracle.** `Expected_Results.xlsx` (Golden Absolute, 30 promotions; Edge expectations, 7 items). Expected values were never edited to make tests pass.

**Tolerances**
- Pure engine vs oracle: relative 1e-6
- History-driven engine vs oracle: USD 0.01
- iROI: 1e-9
- Reconciliation identities: 1e-6 USD

**How it is produced.** `npm run report` runs every suite, saves the raw TAP and logs to `evidence/test-logs/`, and regenerates the table below. Every result is from an actual execution in this repository.

## Edge expectations (Expected_Results / Edge expectations)
| Expectation | Expected | Test |
|---|---|---|
| Reversal only | 800 | U trade "reversal only…" |
| Unique invoice cases | 10 | U trade "Cases_Unique…" |
| Zero spend ROI | N.A. | U calc "zero spend…", I pack "zero spend…", E2E-03 |
| Missing COGS | DATA REVIEW | I pack TEST-030, E2E-03 |
| One approval | 1 | U governance "one approval…", E2E-04 |
| Duration days | 28 | U domain, I pack (all rows) |
| Baseline period EU | 1000 | I pack (all rows) |

## Not executed / blocked
| ID | Test | Status | Reason |
|---|---|---|---|
| NE-01 | V24 regression | NOT EXECUTED | `SpendIQ_V24.html` not in repository |
| NE-02 | Master Build §31 test list | NOT EXECUTED | `MASTER_BUILD_V25.txt` not in repository |
| NE-03 | BW / Old Parr 11 eligible promotions; SKU 799674 DATA REVIEW | NOT EXECUTED | `BW_OldParr_Test.xlsx` not in repository (synthetic equivalent: TEST-030) |
| NE-04 | Real corporate data reconciliation | NOT EXECUTED | Outside scope (corporate validation) |
| NE-05 | Edge / Chrome desktop manual run | NOT EXECUTED | Only Playwright Chromium is available in this environment |
| NE-06 | PromoIQ actuals → Promo Memory → SpendIQ full round trip | NOT EXECUTED | No PromoIQ actual-source fixtures; Approved Plan intake was tested (E2E-13) |

## Results

<!-- AUTO:BEGIN (scripts/test-report.mjs — do not edit by hand) -->
Generated 2026-12-03T00:07:28.178Z · Node v22.23.5 · build: dist/SpendIQ.html 208.6 KB sha256 962231cf922ea629…

| Suite | Scope | Pass | Fail | Exit | Duration |
|---|---|---:|---:|---:|---:|
| UNIT | Unit (engine, parsers, governance, policy, xlsx) | 81 | 0 | 0 | 0.5 s |
| INT | Integration (real synthetic workbooks, export, V25 regression) | 115 | 0 | 0 | 6.9 s |
| E2E | Browser E2E (Chromium/Playwright, dist/SpendIQ.html, PromoIQ V26.2) | 26 | 0 | 0 | 32.3 s |
| ORACLE | Independent Python/openpyxl verification of exported XLSX vs Expected_Results | 142 | 0 | 0 | 0.4 s |
| GENERATOR | Synthetic generator reproduces all fixtures cell by cell (generate.py, seed 731) | 13 | 0 | 0 | 37.9 s |

Browser metrics (E2E-02): Load & Match 1373 ms for the full synthetic pack (4.4 MB, 109k history rows); JS heap 179 MB; SpendIQ console errors: 0. PromoIQ pre-existing page errors on open (not caused by SpendIQ): 1.

### Test case results

| ID | Test (expected behaviour) | Obtained | Evidence |
|---|---|---|---|
| UNIT-001 | oracle TEST-001 | PASS | evidence/test-logs/unit.tap |
| UNIT-002 | oracle TEST-002 | PASS | evidence/test-logs/unit.tap |
| UNIT-003 | oracle TEST-003 | PASS | evidence/test-logs/unit.tap |
| UNIT-004 | oracle TEST-004 | PASS | evidence/test-logs/unit.tap |
| UNIT-005 | oracle TEST-005 | PASS | evidence/test-logs/unit.tap |
| UNIT-006 | oracle TEST-006 | PASS | evidence/test-logs/unit.tap |
| UNIT-007 | oracle TEST-007 | PASS | evidence/test-logs/unit.tap |
| UNIT-008 | oracle TEST-008 | PASS | evidence/test-logs/unit.tap |
| UNIT-009 | oracle TEST-009 | PASS | evidence/test-logs/unit.tap |
| UNIT-010 | oracle TEST-010 | PASS | evidence/test-logs/unit.tap |
| UNIT-011 | oracle TEST-011 | PASS | evidence/test-logs/unit.tap |
| UNIT-012 | oracle TEST-012 | PASS | evidence/test-logs/unit.tap |
| UNIT-013 | oracle TEST-013 | PASS | evidence/test-logs/unit.tap |
| UNIT-014 | oracle TEST-014 | PASS | evidence/test-logs/unit.tap |
| UNIT-015 | oracle TEST-015 | PASS | evidence/test-logs/unit.tap |
| UNIT-016 | oracle TEST-016 | PASS | evidence/test-logs/unit.tap |
| UNIT-017 | oracle TEST-017 | PASS | evidence/test-logs/unit.tap |
| UNIT-018 | oracle TEST-018 | PASS | evidence/test-logs/unit.tap |
| UNIT-019 | oracle TEST-019 | PASS | evidence/test-logs/unit.tap |
| UNIT-020 | oracle TEST-020 | PASS | evidence/test-logs/unit.tap |
| UNIT-021 | oracle TEST-021 | PASS | evidence/test-logs/unit.tap |
| UNIT-022 | oracle TEST-022 | PASS | evidence/test-logs/unit.tap |
| UNIT-023 | oracle TEST-023 | PASS | evidence/test-logs/unit.tap |
| UNIT-024 | oracle TEST-024 | PASS | evidence/test-logs/unit.tap |
| UNIT-025 | oracle TEST-025 | PASS | evidence/test-logs/unit.tap |
| UNIT-026 | oracle TEST-026 | PASS | evidence/test-logs/unit.tap |
| UNIT-027 | oracle TEST-027 | PASS | evidence/test-logs/unit.tap |
| UNIT-028 | oracle TEST-028 | PASS | evidence/test-logs/unit.tap |
| UNIT-029 | oracle TEST-029 | PASS | evidence/test-logs/unit.tap |
| UNIT-030 | oracle TEST-030 | PASS | evidence/test-logs/unit.tap |
| UNIT-031 | zero spend → iROI N.A. (edge) | PASS | evidence/test-logs/unit.tap |
| UNIT-032 | missing COGS → GP N.A., not zero; spend still modeled | PASS | evidence/test-logs/unit.tap |
| UNIT-033 | cannibalization without valid target keeps pre-cannib GP, net N.A. | PASS | evidence/test-logs/unit.tap |
| UNIT-034 | break-even uplift makes net GP zero | PASS | evidence/test-logs/unit.tap |
| UNIT-035 | counterfactual discount (mode B): compares against habitual depth, not zero | PASS | evidence/test-logs/unit.tap |
| UNIT-036 | duration is inclusive days/7 | PASS | evidence/test-logs/unit.tap |
| UNIT-037 | CONF-01 exact match with strong history → HIGH; reliability is independent of the source tier | PASS | evidence/test-logs/unit.tap |
| UNIT-038 | CONF-02 exact match but thin, concentrated, dispersed or stale history is NOT high confidence | PASS | evidence/test-logs/unit.tap |
| UNIT-039 | CONF-03 thresholds are configurable | PASS | evidence/test-logs/unit.tap |
| UNIT-040 | CONF-04 low-confidence economics never yield an automated APPROVE (capped at TEST) | PASS | evidence/test-logs/unit.tap |
| UNIT-041 | BE-01 basic and risk-adjusted break-even; the engine net GP at the displayed break-even is zero | PASS | evidence/test-logs/unit.tap |
| UNIT-042 | BE-02 habitual counterfactual break-even (negative when depth < habitual) and no break-even when promo GP/EU ≤ 0 | PASS | evidence/test-logs/unit.tap |
| UNIT-043 | FMT-01 no negative zero; cents when whole dollars would hide the value; fractional EU for small volumes | PASS | evidence/test-logs/unit.tap |
| UNIT-044 | PORT-01 absolute and marginal outcomes are not pooled into one iROI; one universe for GP, spend and EU | PASS | evidence/test-logs/unit.tap |
| UNIT-045 | num keeps missing as null, never 0 | PASS | evidence/test-logs/unit.tap |
| UNIT-046 | fraction preserves sign and disambiguates percent points (V25 rate() defect) | PASS | evidence/test-logs/unit.tap |
| UNIT-047 | dates: ISO, dd/mm/yyyy (RD), Excel serial, epoch ms | PASS | evidence/test-logs/unit.tap |
| UNIT-048 | weekKey anchors to Monday regardless of input format | PASS | evidence/test-logs/unit.tap |
| UNIT-049 | inclusive duration days/7 | PASS | evidence/test-logs/unit.tap |
| UNIT-050 | RD channel rules preserved; unmapped → null (Total Market only) | PASS | evidence/test-logs/unit.tap |
| UNIT-051 | EU per case = bottles × ml / 9000 | PASS | evidence/test-logs/unit.tap |
| UNIT-052 | fiscal year July start | PASS | evidence/test-logs/unit.tap |
| UNIT-053 | stableHash deterministic and key-order independent | PASS | evidence/test-logs/unit.tap |
| UNIT-054 | one approval approves exactly one row | PASS | evidence/test-logs/unit.tap |
| UNIT-055 | non-compliant rows need an explicit commercial override; DATA REVIEW is never approvable | PASS | evidence/test-logs/unit.tap |
| UNIT-056 | re-approval / edit upserts same id without duplicating | PASS | evidence/test-logs/unit.tap |
| UNIT-057 | lab IDs are generated once and are immutable on re-save | PASS | evidence/test-logs/unit.tap |
| UNIT-058 | data/assumption change invalidates decided rows (STALE); drafts untouched | PASS | evidence/test-logs/unit.tap |
| UNIT-059 | portfolio uses one valid universe for GP and spend; planned spend separate | PASS | evidence/test-logs/unit.tap |
| UNIT-060 | Decision Policy: no cap by default; optional maximum discount | PASS | evidence/test-logs/unit.tap |
| UNIT-061 | economic recommendation order: data review → test(D) → redesign → policy/optimum → evidence → approve | PASS | evidence/test-logs/unit.tap |
| UNIT-062 | no guideline anywhere: a missing guideline can never produce DATA REVIEW or TEST | PASS | evidence/test-logs/unit.tap |
| UNIT-063 | assumption support: no extrapolation, LOW confidence rejected, above-range rejected | PASS | evidence/test-logs/unit.tap |
| UNIT-064 | optimizer: N.A. without evidence; optional cap and budget respected | PASS | evidence/test-logs/unit.tap |
| UNIT-065 | empty <si/> keeps shared-string indices; phonetic text excluded | PASS | evidence/test-logs/unit.tap |
| UNIT-066 | BW-style export parses: header row 8, "WC dd/mm/yyyy" week, carried labels, total row skipped | PASS | evidence/test-logs/unit.tap |
| UNIT-067 | week label variants | PASS | evidence/test-logs/unit.tap |
| UNIT-068 | V7 template formula rows (Promo_ID 0, Material 0, no SKU) are not promotions | PASS | evidence/test-logs/unit.tap |
| UNIT-069 | SALES-01 OLAP headers; volume and value emitted from one row; GSV/NSV blanks stay missing (volume-only) | PASS | evidence/test-logs/unit.tap |
| UNIT-070 | SALES-02 repeated Customer × SKU × Week rows in one file are summed once (pivot split), totals ignored | PASS | evidence/test-logs/unit.tap |
| UNIT-071 | SALES-03 missing value columns produce a diagnostic error listing accepted names | PASS | evidence/test-logs/unit.tap |
| UNIT-072 | size parsing: litres and millilitres | PASS | evidence/test-logs/unit.tap |
| UNIT-073 | units per case from Package Configuration | PASS | evidence/test-logs/unit.tap |
| UNIT-074 | BW SKU export parses from any sheet name; EU per case = bottles × ml / 9000 | PASS | evidence/test-logs/unit.tap |
| UNIT-075 | reversal only: positive + signed reversal = 800 (original sign preserved) | PASS | evidence/test-logs/unit.tap |
| UNIT-076 | Cases_Unique counted once per invoice = 10; repeated cases flagged none | PASS | evidence/test-logs/unit.tap |
| UNIT-077 | duplicate Record_ID removed; legitimate second condition kept | PASS | evidence/test-logs/unit.tap |
| UNIT-078 | unmapped customer and channel conflicts separated | PASS | evidence/test-logs/unit.tap |
| UNIT-079 | effective discount is spend/(cases×list price), distinct from max condition rate | PASS | evidence/test-logs/unit.tap |
| UNIT-080 | writer → reader round trip keeps types, blanks and special characters | PASS | evidence/test-logs/unit.tap |
| UNIT-081 | reader rejects non-xlsx input with a clear error | PASS | evidence/test-logs/unit.tap |
| INT-001 | UNITS-FIX-01 plan V8 declares Volume_Unit = Bottles on every row; no import-unit setting needed | PASS | evidence/test-logs/int.tap |
| INT-002 | UNITS-FIX UNIT-001 (700 ml × 12) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-003 | UNITS-FIX UNIT-002 (1000 ml × 12) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-004 | UNITS-FIX UNIT-003 (375 ml × 24) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-005 | UNITS-FIX UNIT-004 (200 ml × 48) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-006 | UNITS-FIX UNIT-005 (750 ml × 6) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-007 | UNITS-FIX-REC before/after reconciliation over the same eligible universe | PASS | evidence/test-logs/int.tap |
| INT-008 | SPEND-REC-01 planned vs modeled spend bridge: sequential effects sum exactly; funding and discount explained; nothing forced | PASS | evidence/test-logs/int.tap |
| INT-009 | ARCH-EQ-01 synthetic pack: consolidated Weekly Sales History ≡ legacy depletion + GSV/NSV (30 promotions, all financial fields) | PASS | evidence/test-logs/int.tap |
| INT-010 | ARCH-EQ-02 unit fixture (5 packs, bottles plan): consolidated ≡ legacy | PASS | evidence/test-logs/int.tap |
| INT-011 | ARCH-EQ-03 the same sales file loaded twice is not double counted (overlap reported) | PASS | evidence/test-logs/int.tap |
| INT-012 | ARCH-EQ-04 sales and legacy loaded together: legacy overlap is ignored, not added | PASS | evidence/test-logs/int.tap |
| INT-013 | ARCH-EQ-05 the application runs without any Promo Guideline input | PASS | evidence/test-logs/int.tap |
| INT-014 | export contains only APPROVED rows on "Approved Plan"; test rows on separate sheet | PASS | evidence/test-logs/int.tap |
| INT-015 | typed numeric cells: percentages are fractions, money numeric, blanks for N.A. | PASS | evidence/test-logs/int.tap |
| INT-016 | SKU MAP alternative path parses (no SKU_MASTER sheet) | PASS | evidence/test-logs/int.tap |
| INT-017 | duplicate Promo_ID and blank baseline are reported, baseline stays null (not 0) | PASS | evidence/test-logs/int.tap |
| INT-018 | all sources parsed with expected row counts (manifest.json) | PASS | evidence/test-logs/int.tap |
| INT-019 | historical engine reproduces oracle TEST-001 | PASS | evidence/test-logs/int.tap |
| INT-020 | historical engine reproduces oracle TEST-002 | PASS | evidence/test-logs/int.tap |
| INT-021 | historical engine reproduces oracle TEST-003 | PASS | evidence/test-logs/int.tap |
| INT-022 | historical engine reproduces oracle TEST-004 | PASS | evidence/test-logs/int.tap |
| INT-023 | historical engine reproduces oracle TEST-005 | PASS | evidence/test-logs/int.tap |
| INT-024 | historical engine reproduces oracle TEST-006 | PASS | evidence/test-logs/int.tap |
| INT-025 | historical engine reproduces oracle TEST-007 | PASS | evidence/test-logs/int.tap |
| INT-026 | historical engine reproduces oracle TEST-008 | PASS | evidence/test-logs/int.tap |
| INT-027 | historical engine reproduces oracle TEST-009 | PASS | evidence/test-logs/int.tap |
| INT-028 | historical engine reproduces oracle TEST-010 | PASS | evidence/test-logs/int.tap |
| INT-029 | historical engine reproduces oracle TEST-011 | PASS | evidence/test-logs/int.tap |
| INT-030 | historical engine reproduces oracle TEST-012 | PASS | evidence/test-logs/int.tap |
| INT-031 | historical engine reproduces oracle TEST-013 | PASS | evidence/test-logs/int.tap |
| INT-032 | historical engine reproduces oracle TEST-014 | PASS | evidence/test-logs/int.tap |
| INT-033 | historical engine reproduces oracle TEST-015 | PASS | evidence/test-logs/int.tap |
| INT-034 | historical engine reproduces oracle TEST-016 | PASS | evidence/test-logs/int.tap |
| INT-035 | historical engine reproduces oracle TEST-017 | PASS | evidence/test-logs/int.tap |
| INT-036 | historical engine reproduces oracle TEST-018 | PASS | evidence/test-logs/int.tap |
| INT-037 | historical engine reproduces oracle TEST-019 | PASS | evidence/test-logs/int.tap |
| INT-038 | historical engine reproduces oracle TEST-020 | PASS | evidence/test-logs/int.tap |
| INT-039 | historical engine reproduces oracle TEST-021 | PASS | evidence/test-logs/int.tap |
| INT-040 | historical engine reproduces oracle TEST-022 | PASS | evidence/test-logs/int.tap |
| INT-041 | historical engine reproduces oracle TEST-023 | PASS | evidence/test-logs/int.tap |
| INT-042 | historical engine reproduces oracle TEST-024 | PASS | evidence/test-logs/int.tap |
| INT-043 | historical engine reproduces oracle TEST-025 | PASS | evidence/test-logs/int.tap |
| INT-044 | historical engine reproduces oracle TEST-026 | PASS | evidence/test-logs/int.tap |
| INT-045 | historical engine reproduces oracle TEST-027 | PASS | evidence/test-logs/int.tap |
| INT-046 | historical engine reproduces oracle TEST-028 | PASS | evidence/test-logs/int.tap |
| INT-047 | historical engine reproduces oracle TEST-029 | PASS | evidence/test-logs/int.tap |
| INT-048 | historical engine reproduces oracle TEST-030 | PASS | evidence/test-logs/int.tap |
| INT-049 | economics derived from history equal the oracle inputs (GSV 120, other 10, COGS 60, funding 100, target GP 50) | PASS | evidence/test-logs/int.tap |
| INT-050 | missing financial history → tier 4 DATA REVIEW but spend still modeled (TEST-029) | PASS | evidence/test-logs/int.tap |
| INT-051 | missing COGS stays visible as DATA REVIEW, no other SKU COGS used (TEST-030) | PASS | evidence/test-logs/int.tap |
| INT-052 | cannibalization without target: pre-cannib GP kept, net N.A., approval blocked (TEST-005) | PASS | evidence/test-logs/int.tap |
| INT-053 | zero spend → iROI N.A. (TEST-001, TEST-006) | PASS | evidence/test-logs/int.tap |
| INT-054 | no Promo Guideline: 25% rows are judged on economics only (REDESIGN), never TEST/DATA REVIEW for a missing guideline | PASS | evidence/test-logs/int.tap |
| INT-055 | optional Decision Policy maximum discount restores a cap (OPTIMIZE above it) without a guideline file | PASS | evidence/test-logs/int.tap |
| INT-056 | APPROVE only where the commercial uplift is evidenced in history and net iROI clears hurdle | PASS | evidence/test-logs/int.tap |
| INT-057 | habitual discount SKU: clean baseline not identifiable, flagged as habitual (kind 1, TEST-002) | PASS | evidence/test-logs/int.tap |
| INT-058 | baseline has no temporal leakage: future weeks cannot change it | PASS | evidence/test-logs/int.tap |
| INT-059 | wrong GSV/NSV scale is detectable (K USD on absolute data inflates GSV/EU ×1000) | PASS | evidence/test-logs/int.tap |
| INT-060 | FX and funding move spend/economics consistently | PASS | evidence/test-logs/int.tap |
| INT-061 | trade reconciliation on full file: no duplicates, all mapped, net = gross | PASS | evidence/test-logs/int.tap |
| INT-062 | performance: 30 evaluations < 2 s | PASS | evidence/test-logs/int.tap |
| INT-063 | blank plan baseline falls back to clean history × duration, labelled (no arbitrary value) | PASS | evidence/test-logs/int.tap |
| INT-064 | cannibalized SKU accepted as code, "Label \| code" or exact label; specific reasons otherwise | PASS | evidence/test-logs/int.tap |
| INT-065 | P0-UNITS-01 bottles → EU: 1,397 bottles × 700 ml / 9000 = 108.65555556 EU; expected 141.25222222 EU | PASS | evidence/test-logs/int.tap |
| INT-066 | P0-UNITS-02 the old defect value (bottles read as cases = 1,303.86666667 EU) only appears when cases are declared | PASS | evidence/test-logs/int.tap |
| INT-067 | P0-UNITS-03 Volume_Unit column overrides the import setting; EU input is not converted again | PASS | evidence/test-logs/int.tap |
| INT-068 | P0-UNITS-04 no silent default: undeclared unit → baseline N.A. (DATA REVIEW), never history-substituted | PASS | evidence/test-logs/int.tap |
| INT-069 | P0-UNITS-05 plan episode totals are never multiplied by duration | PASS | evidence/test-logs/int.tap |
| INT-070 | P0-UNITS-06 Forward_Buying_Risk is qualitative by default (no giveback); numeric rate only under the legacy setting | PASS | evidence/test-logs/int.tap |
| INT-071 | SKU mapping Package Configuration drives EU/case (priority over PRICE_MASTER) for plan cases and funding base | PASS | evidence/test-logs/int.tap |
| INT-072 | trade coverage: weeks outside the Trade Spend window are never clean, and economics use covered weeks only | PASS | evidence/test-logs/int.tap |
| INT-073 | CONF-INT-01 synthetic economics are HIGH confidence; stricter thresholds cap APPROVE at TEST without changing financials | PASS | evidence/test-logs/int.tap |
| INT-074 | SENS-INT-01 feasibility without evidence: no response points invented; gap = assumption − break-even; habitual column | PASS | evidence/test-logs/int.tap |
| INT-075 | READY-INT-01 missing record vs missing effective date vs failed mapping are distinguished | PASS | evidence/test-logs/int.tap |
| INT-076 | PERF-01 model build + 30 evaluations on 4× history within budget | PASS | evidence/test-logs/int.tap |
| INT-077 | legacy snapshot has 30 rows and no errors | PASS | evidence/test-logs/int.tap |
| INT-078 | regression TEST-001 | PASS | evidence/test-logs/int.tap |
| INT-079 | regression TEST-002 | PASS | evidence/test-logs/int.tap |
| INT-080 | regression TEST-003 | PASS | evidence/test-logs/int.tap |
| INT-081 | regression TEST-004 | PASS | evidence/test-logs/int.tap |
| INT-082 | regression TEST-005 | PASS | evidence/test-logs/int.tap |
| INT-083 | regression TEST-006 | PASS | evidence/test-logs/int.tap |
| INT-084 | regression TEST-007 | PASS | evidence/test-logs/int.tap |
| INT-085 | regression TEST-008 | PASS | evidence/test-logs/int.tap |
| INT-086 | regression TEST-009 | PASS | evidence/test-logs/int.tap |
| INT-087 | regression TEST-010 | PASS | evidence/test-logs/int.tap |
| INT-088 | regression TEST-011 | PASS | evidence/test-logs/int.tap |
| INT-089 | regression TEST-012 | PASS | evidence/test-logs/int.tap |
| INT-090 | regression TEST-013 | PASS | evidence/test-logs/int.tap |
| INT-091 | regression TEST-014 | PASS | evidence/test-logs/int.tap |
| INT-092 | regression TEST-015 | PASS | evidence/test-logs/int.tap |
| INT-093 | regression TEST-016 | PASS | evidence/test-logs/int.tap |
| INT-094 | regression TEST-017 | PASS | evidence/test-logs/int.tap |
| INT-095 | regression TEST-018 | PASS | evidence/test-logs/int.tap |
| INT-096 | regression TEST-019 | PASS | evidence/test-logs/int.tap |
| INT-097 | regression TEST-020 | PASS | evidence/test-logs/int.tap |
| INT-098 | regression TEST-021 | PASS | evidence/test-logs/int.tap |
| INT-099 | regression TEST-022 | PASS | evidence/test-logs/int.tap |
| INT-100 | regression TEST-023 | PASS | evidence/test-logs/int.tap |
| INT-101 | regression TEST-024 | PASS | evidence/test-logs/int.tap |
| INT-102 | regression TEST-025 | PASS | evidence/test-logs/int.tap |
| INT-103 | regression TEST-026 | PASS | evidence/test-logs/int.tap |
| INT-104 | regression TEST-027 | PASS | evidence/test-logs/int.tap |
| INT-105 | regression TEST-028 | PASS | evidence/test-logs/int.tap |
| INT-106 | regression TEST-029 | PASS | evidence/test-logs/int.tap |
| INT-107 | regression TEST-030 | PASS | evidence/test-logs/int.tap |
| INT-108 | UNITS-FIX-01 plan V8 declares Volume_Unit = Bottles on every row; no import-unit setting needed | PASS | evidence/test-logs/int.tap |
| INT-109 | UNITS-FIX UNIT-001 (700 ml × 12) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-110 | UNITS-FIX UNIT-002 (1000 ml × 12) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-111 | UNITS-FIX UNIT-003 (375 ml × 24) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-112 | UNITS-FIX UNIT-004 (200 ml × 48) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-113 | UNITS-FIX UNIT-005 (750 ml × 6) matches the independent oracle | PASS | evidence/test-logs/int.tap |
| INT-114 | UNITS-FIX-REC before/after reconciliation over the same eligible universe | PASS | evidence/test-logs/int.tap |
| INT-115 | SPEND-REC-01 planned vs modeled spend bridge: sequential effects sum exactly; funding and discount explained; nothing forced | PASS | evidence/test-logs/int.tap |
| E2E-001 | E2E-01 load error handling: missing required sources reported inline, no crash | PASS | evidence/test-logs/e2e.tap |
| E2E-002 | E2E-02 Load & Match with the synthetic pack; 30 rows; no console errors | PASS | evidence/test-logs/e2e.tap |
| E2E-003 | E2E-03 displayed values reconcile with the independent oracle | PASS | evidence/test-logs/e2e.tap |
| E2E-004 | E2E-04 single-row approval approves exactly one row | PASS | evidence/test-logs/e2e.tap |
| E2E-005 | E2E-05 open in Plan, slider edit → STALE, re-approve upserts same ID (no duplicate) | PASS | evidence/test-logs/e2e.tap |
| E2E-006 | E2E-06 scenario persists across navigation | PASS | evidence/test-logs/e2e.tap |
| E2E-007 | E2E-07 context change (SKU) detaches and resets baseline from clean history; Clear has no arbitrary baseline | PASS | evidence/test-logs/e2e.tap |
| E2E-008 | E2E-08 new lab scenario: TEST decision → authorize test (never counted as approved) | PASS | evidence/test-logs/e2e.tap |
| E2E-009 | E2E-09 approve remaining evidenced rows individually; Decision Home KPIs use one universe | PASS | evidence/test-logs/e2e.tap |
| E2E-010 | E2E-10 export Approved Plan XLSX (download) | PASS | evidence/test-logs/e2e.tap |
| E2E-011 | E2E-11 chart export SVG and PNG 2x/4x | PASS | evidence/test-logs/e2e.tap |
| E2E-012 | E2E-12 assumption change marks decided rows STALE; export disabled until re-approval | PASS | evidence/test-logs/e2e.tap |
| E2E-013 | E2E-13 closed loop: real PromoIQ V26.2 parser reads the SpendIQ export | PASS | evidence/test-logs/e2e.tap |
| E2E-014 | E2E-15 commercial override: cancel leaves the row untouched; confirm approves with breaches visible and exported | PASS | evidence/test-logs/e2e.tap |
| E2E-015 | E2E-14 no console errors across the session | PASS | evidence/test-logs/e2e.tap |
| E2E-016 | EXP-01 opening an existing promotion preserves Commercial Planned Spend and shows the spend reconciliation | PASS | evidence/test-logs/e2e.tap |
| E2E-017 | EXP-02 break-even explained reconciles with the engine (net GP at break-even = $0) | PASS | evidence/test-logs/e2e.tap |
| E2E-018 | EXP-03 no evidence: feasibility table + annotated chart, no fabricated curve | PASS | evidence/test-logs/e2e.tap |
| E2E-019 | EXP-04 economics confidence panel separates tier from reliability | PASS | evidence/test-logs/e2e.tap |
| E2E-020 | EXP-05 data readiness reports promotions, planned spend, SKUs, channels and categorized causes | PASS | evidence/test-logs/e2e.tap |
| E2E-021 | EXP-06 no negative-zero labels anywhere (results, lab, decision home) | PASS | evidence/test-logs/e2e.tap |
| E2E-022 | EXP-07 absolute and marginal (habitual) outcomes are not pooled into one iROI | PASS | evidence/test-logs/e2e.tap |
| E2E-023 | SEC-01 hostile strings in plan / SKU master / guideline are rendered inert | PASS | evidence/test-logs/e2e.tap |
| E2E-024 | SEC-02 no network requests; CSP blocks fetch and external resources | PASS | evidence/test-logs/e2e.tap |
| E2E-025 | UNITS-E2E-01 legacy plan without Volume_Unit is rejected until the import unit is selected | PASS | evidence/test-logs/e2e.tap |
| E2E-026 | UNITS-E2E-02 V8 plan in bottles: 1,397 bottles × 700 ml → 108.66 EU, expected 141.25 EU, lineage shown | PASS | evidence/test-logs/e2e.tap |
<!-- AUTO:END -->
