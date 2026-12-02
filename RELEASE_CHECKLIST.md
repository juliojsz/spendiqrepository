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
| 10 | V24 regression | — | **BLOCKED** (file missing) |
| 11 | Master Build §31 tests | — | **BLOCKED** (file missing) |
| 12 | BW / Old Parr controlled test (11 promos, SKU 799674) | — | **BLOCKED** (file missing) |
| 13 | Real corporate data validation (scale, FX, mapping, reconciliation) | — | **NOT EXECUTED** (outside scope; corporate) |
| 14 | Finance / business approval of methodology and thresholds | — | **NOT EXECUTED** (separate from QA) |
| 15 | Edge / Chrome desktop smoke test by a user | — | **NOT EXECUTED** |

**Verdict.** Technically ready as a **release candidate for synthetic testing and corporate validation**. It is **not production-ready**. Gates 10–15 remain open, and production deployment requires them plus explicit approval.
