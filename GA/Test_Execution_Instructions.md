# SpendIQ 1.0.0 — Test Execution Instructions

All tests use **synthetic, fictitious data**: Pack V1, Pack V2 golden datasets, the RC2 Corporate Pilot, and the unit fixtures.

| Suite | Command | Content | Evidence |
|---|---|---|---|
| Unit | `node --test tests/unit/*.test.js` | Engine oracle, break-even (BUG-02), coverage (DATA-01), domain, parsers, governance, policy, xlsx | TAP log |
| Integration | `node --test tests/integration/*.test.js` | Golden datasets (V2), pilot (57 promotions), governance (BUG-01 / GOV-01), contract v3, templates, V25 regression, units, equivalence, performance | TAP log, `evidence/certification`, `evidence/rc2`, `evidence/ga` |
| Browser E2E | `npm run e2e` | Four workspaces, decisions, overrides, STALE, sorting / filtering, export, offline GA governance sequence, security, performance, templates Load & Match | TAP log, screenshots, exported workbooks |
| Independent oracle | `npm run oracle` | Python/openpyxl re-derivation of exported workbooks | `evidence/oracle/oracle_report.json` |
| Generators | `npm run generator` | Pack V1 / V2 / RC2 pilot regenerated and compared cell by cell | `evidence/release/generator_reproducibility.json` |
| RC2 equivalence | `node scripts/ga/equivalence.mjs ga-baseline-rc2` | Frozen RC2 engine vs current engine on identical inputs | `evidence/ga/equivalence_rc2_vs_ga.json` |
| Release | `node scripts/ga/release.mjs` | Everything above, plus gates, package, scan and package verification | `06_Deployment/SpendIQ_1.0_Final_QA_Report.md` |

**PromoIQ closed-loop tests.** They require the user-supplied `reference/PromoIQ_V26_2.html`, which is not distributed. Without it they report NOT RUN. PromoIQ integration is not a SpendIQ 1.0 release gate.

**Python oracle pre-check.** `npm run oracle` reads the exports produced by the integration and E2E suites, so run those first.
