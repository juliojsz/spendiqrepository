# Release Checklist — SpendIQ 1.0.0-rc.1

| # | Gate | Evidence | Status |
|---|---|---|---|
| 1 | Reproducible build of a self-contained `dist/SpendIQ.html` (no external references) | `evidence/test-logs/build.log`, `dist/SpendIQ.html.sha256` | PASS |
| 2 | Unit tests | TEST_REPORT.md (UNIT) | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 3 | Integration tests on the real synthetic workbooks | TEST_REPORT.md (INT) | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 4 | Engine reconciles with the independent oracle, 30/30 promotions (pure and history-driven) | `calc.oracle.test.js`, `pack.test.js` | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 5 | Independent XLSX verification (Python / openpyxl) | `evidence/oracle/oracle_report.json` | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 6 | Browser E2E in Chromium across the 4 workspaces | TEST_REPORT.md (E2E), `evidence/screenshots/` | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 7 | Closed loop: the real PromoIQ V26.2 parser accepts the export | E2E-13, `evidence/e2e/promoiq_closed_loop.json` | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 8 | V25 regression; differences are documented defect fixes | `regression.test.js`, CHANGELOG DEF-01…03 | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 9 | No SpendIQ console errors | `evidence/e2e/metrics.json` | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 9a | Security: hostile workbook content inert (XSS); CSP blocks network; no external requests | SEC-01, SEC-02, `evidence/e2e/security.json` | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 9b | Performance: 4× synthetic history; browser load of full pack | PERF-01 `evidence/performance/perf.json`, E2E-02 metrics | PASS (TEST_REPORT.md, 2026-12-02 run) |
| 9c | Synthetic generator reproduces fixtures cell by cell | `evidence/release/generator_reproducibility.json` | PASS |
| 9d | Release artifact integrity: release HTML = built HTML (SHA-256); full E2E executed against the release file; package rebuilt from extracted source | `evidence/release/artifact_verification.json` | PASS (2026-12-02: manifest 132/132, byte-identical rebuild, 156 unit+integration, 16 E2E on release HTML, 140 oracle) |
| 10 | V24 regression | — | **BLOCKED** (file missing) |
| 11 | Master Build §31 tests | — | **BLOCKED** (file missing) |
| 12 | BW controlled test (11 promos, a real SKU (code withheld)) | — | **BLOCKED** (file missing) |
| 13 | Real corporate data validation (scale, FX, mapping, reconciliation) | — | **NOT EXECUTED** (outside scope; corporate) |
| 14 | Finance / business approval of methodology and thresholds | — | **NOT EXECUTED** (separate from QA) |
| 15 | Edge / Chrome desktop smoke test by a user | — | **NOT EXECUTED** |
| 16 | Corporate validation (CORPORATE_VALIDATION_CHECKLIST.md sections A–E) | — | **NOT EXECUTED** (corporate environment) |

**Verdict.** Technically ready as a **release candidate for synthetic testing and corporate validation**. It is **not production-ready**. Gates 10–15 remain open, and production deployment requires them plus explicit approval.
