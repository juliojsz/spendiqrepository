# SpendIQ V1.0 RC — Release Certification (feature freeze)

**Scope.** This is the final technical certification of the Release Candidate. It used the **Synthetic Testing Pack V2** (golden datasets) and Pack V1, plus synthetic PromoIQ actuals. No real or corporate data was used.

**Outcome.** This is a technically verified Release Candidate for subsequent validation in the authorized corporate environment.
- **Corporate production readiness is not declared.** Synthetic tests establish technical readiness only.
- Gates G14, G18 and G19 are NOT EXECUTED by design or because inputs are missing.
- G09 is a FAIL caused by PromoIQ V26.2, which this project is not authorized to modify.

## Method
| Phase | What was executed | Oracle |
|---|---|---|
| 1 Financial | 16 golden plan rows × 2 funding settings. Every metric from units to decision, the P&L identities, per-SKU economics recovered from history, unit conversion, trade reconciliation, multi-file de-duplication, and portfolio aggregation (absolute vs marginal). | `SpendIQ_Synthetic_Testing_Pack_V2/expected_golden.json`, computed in plain Python from design parameters (`generate_v2.py`). No SpendIQ code is used. |
| 2 Analytical | Modes A–D, evidence points, habitual promotion, confidence levels with failed checks, decision policy (cap, hurdle, evidence, confidence cap), and break-even sensitivity by depth. | Same golden file. |
| 3 Functional | Chromium on the built single-file app: imports, scenario creation, navigation, approval, override, test, rejection, reset, editing, stale invalidation, Decision Home and XLSX export. | Golden values compared in the browser. The export is re-verified by the Python oracle. |
| 4 Closed loop | SpendIQ V2 export → unmodified PromoIQ V26.2 → measurement on synthetic actuals → Promo Memory export → SpendIQ ingestion. | Designed truth in `promoiq_actuals/expected_actuals.json`. |
| 5 Performance & security | Large file (224,640 rows, 191 MB), 4-file split, 5 load cycles, offline context, CDP network log, static bundle scan, CSP, XSS. | Measured. Thresholds are stated in the tests. |
| 6 Package | Release zip, SHA-256 manifest, byte-identical rebuild, and every suite re-run from the extracted package. | `evidence/release/artifact_verification.json` |

## Mandatory release gates
<!-- GATES:BEGIN (scripts/test-report.mjs — do not edit by hand) -->
Computed 2026-12-03T00:38:01.229Z from the TAP logs in evidence/test-logs/ and the JSON evidence files.

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
| G01 | Financial certification — golden datasets (units, FX, scale, funding, GSV, NSV, COGS, spend, GP, iROI, break-even, forward buying, cannibalization) | **PASS** | 10/10 tests · 1083 golden comparisons, 0 failed · evidence/certification/golden_comparison.json |
| G02 | Portfolio aggregation and counterfactual consistency | **PASS** | 2/2 tests · tests/integration/certification.test.js |
| G03 | Optimization modes A / B / C / D (no fabricated evidence) | **PASS** | 2/2 tests · golden modes + lab in browser |
| G04 | Evidence eligibility, habitual promotion, confidence classification, counterfactual selection, financial sensitivity | **PASS** | 15/15 tests |
| G05 | Regression: V1 oracle 30/30, V25 regression, legacy ↔ consolidated history equivalence, unit contract | **PASS** | 27/27 tests |
| G06 | Functional E2E: imports, scenarios, navigation, approvals, overrides, tests, rejection, editing, stale invalidation, Decision Home, XLSX export | **PASS** | 28/28 tests · evidence/certification/*.png, evidence/e2e/ |
| G07 | Closed loop — SpendIQ Approved Plan export ingested by PromoIQ V26.2 | **PASS** | 2/2 tests |
| G08 | Closed loop — PromoIQ measurement of synthetic actuals (spend, baseline, incremental volume) | **PASS** | 1/1 tests · spend exact; net incremental EU deviation -2.9% vs designed; baseline max deviation 0.54% · evidence/certification/closed_loop.json |
| G09 | Closed loop — PromoIQ realized economics (realized / persistent iROI) on synthetic actuals | **FAIL** | PIQ-EXT-01 (PromoIQ defect, not modified): 0/16 post-promo weeks with GSV/NSV after PromoIQ scope filter; exported Realized iROI 0 with Confidence N.A. · evidence/certification/closed_loop.json |
| G10 | Closed loop — Promo Memory ingestion into SpendIQ (unmeasured economics stay N.A.) | **PASS** | 3/3 tests |
| G11 | Performance — large file, multi-file, memory | **PASS** | 4/4 tests · 224,640 rows / 182 MB in 3.5 s, heap 47 MB; 4 files identical; heap over 5 cycles 21→22→22→22→22 MB · evidence/certification/performance_security.json |
| G12 | Security — offline operation, no transmission of uploaded data (CDP network log, CSP, static scan), XSS | **PASS** | 4/4 tests · request schemes: file; network APIs in bundle: 0 |
| G13 | Browser compatibility — Chromium | **PASS** | Chromium 158.0.8127.36 · 1/1 tests |
| G14 | Browser compatibility — Microsoft Edge, Firefox, Safari | **NOT EXECUTED** | Firefox and WebKit (Safari) engines are not installed in this environment; Edge shares the Chromium engine but was not run as a separate binary. |
| G15 | Independent Python oracle on exported XLSX (V1 + V2) and generator reproducibility (V1 + V2) | **PASS** | ORACLE 203 pass / 0 fail · GENERATOR 32 pass / 0 fail · evidence/oracle/oracle_report.json, evidence/release/generator_reproducibility.json |
| G16 | Critical and high-severity defects resolved | **PASS** | SpendIQ: DEF-24 (high), DEF-26 (high), DEF-27 (medium) fixed with regression tests; open external: PIQ-EXT-01 (PromoIQ, not authorized to modify) — see CHANGELOG |
| G17 | Release artifact: extracted package verified (manifest, byte-identical rebuild, tests from package) | **PASS** | manifest OK, rebuild byte-identical, unit/integration/e2e/oracle pass from the extracted package · zip sha256 a718f20f1c110ba1… · evidence/release/artifact_verification.json |
| G18 | V24 regression and Master Build §31 traceability | **NOT EXECUTED** | SpendIQ_V24.html and MASTER_BUILD_V25.txt not provided (KNOWN_LIMITATIONS) |
| G19 | Corporate validation on real data and business sign-off | **NOT EXECUTED** | out of scope of synthetic certification; CORPORATE_VALIDATION_CHECKLIST.md |

**Totals:** PASS 15 · FAIL 1 · NOT EXECUTED 3 · PENDING 0
<!-- GATES:END -->

## Defects found during certification
Each defect was confirmed by execution before it was fixed, and is now covered by a regression test. Details are in CHANGELOG.md.

| ID | Severity | Defect | Status |
|---|---|---|---|
| DEF-24 | High | A missing depth or uplift (mode C blank, or mode A without evidence) returned REDESIGN "Zero modeled spend". REDESIGN is override-approvable, so a row with no financial result could be approved and exported. | Fixed. Now DATA REVIEW, not approvable (CERT-FIN-01 V2-P15, CERT-ANA-01, CERT-E2E-08). |
| DEF-26 | High | An explicit but unrecognised `Volume_Unit` (for example "PALLETS") was silently replaced by the import-unit setting: 10 pallets became 10 bottles. The UI also blocked Load & Match with a misleading message. | Fixed. The row is now N.A. and DATA REVIEW (CERT-FIN-10, CERT-E2E-01). |
| DEF-27 | Medium | PromoIQ Promo Memory rows with Confidence "N.A." carry 0 in the iROI columns, and SpendIQ displayed "0.00x" as a realized result. | Fixed at the SpendIQ boundary. Those rows are read as N.A. and flagged MEMORY_NOT_MEASURED (CL-04). |
| DEF-25 | Low | The scale check and the tier-3 proxy divided an EU-priced list price by EU/case. | Fixed (CERT-FIN-09). |
| UI-01 | Low | The column headers of the Financial feasibility table overlapped, and a chart note rounded to "may fall 0%". | Fixed (visual check, `evidence/certification/cert_02_lab_mode_b_habitual.png`). |
| PIQ-EXT-01 | High (PromoIQ) | PromoIQ V26.2 drops the GSV/NSV rows of the post-promo weeks, because they fall outside the approved plan period. Episodes therefore never reach economics. The learning export then writes 0 instead of N.A. for realized and persistent iROI, plus a verdict built on those zeros. | **Open, external.** PromoIQ was not modified (no authorization). SpendIQ guards its ingestion (DEF-27). This must be fixed by the PromoIQ owner. |

**Oracle corrections (not engine defects):** the first golden run showed 4 discrepancies, all caused by the Python oracle not propagating values that do not depend on economics. Those values are break-even without a baseline, volume lines and net EU without economics, and counterfactual spend without COGS. The oracle was corrected, and the engine needed no change for them.
