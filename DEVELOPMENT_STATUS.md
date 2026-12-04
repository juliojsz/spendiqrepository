# Development Status — SpendIQ

**Current version:** 1.0.0 (GA release package; corporate authorization pending). **Branch:** `claude/pensive-bardeen-ax46x3`. **Baseline tag:** `v25-baseline`.

## Phases
| Phase | Content | State |
|---|---|---|
| 0 | Audit V25, Git baseline, legacy copy, run V25 on the synthetic pack (9/30 rows differ from the oracle) | done |
| 1 | Modular engine: xlsx, parsers, trade, evidence, calc, policy, governance, export; PromoIQ V26.2 added as reference | done |
| 2 | UI for the 4 workspaces, esbuild build to `dist/SpendIQ.html`; unit + integration tests; 30/30 oracle | done |
| 3 | Playwright E2E, PromoIQ closed loop (real parser), Python oracle, V25 regression | done |
| 4 | Docs, scale check, generated TEST_REPORT, release checklist | done |
| 5 | Real-file parsing pass (RD exports): guideline chart, trade coverage, SKU pack, plan cases → EU, template V8 | done |
| 6 | Final release build: security (XSS fix, CSP), performance, generator check, release package and artifact verification | done |
| 7 | P0 units, simplified data architecture, economics confidence and decision experience | done |
| 8 | Feature freeze and release certification: Pack V2 golden datasets, phases 1–6, DEF-24…27, gates report (RELEASE_CERTIFICATION.md) | done |
| 10 | GA release package: version metadata only, RC2 equivalence, templates and dictionary, Spanish PDFs, contract spec, handover, risk register, `release/SpendIQ_1.0_GA/` (`npm run ga-release`) | done |
| 9 | RC2 corporate pilot remediation: BUG-01/02, GOV-01, DATA-01, UX-01/02/03, RC2 pilot pack, contract v3 regression, RC1 vs RC2 performance, `release/SpendIQ_1.0_RC2/` | done |

## Next steps (in priority order)
1. Add `MASTER_BUILD_V25.txt`, `SpendIQ_V24.html` and `the controlled BW test file`, then run the blocked gates (KNOWN_LIMITATIONS).
2. Corporate validation on real RD exports: confirm the K-USD scale, the 60.50 FX, the channel map (PSMT / CEB vs PromoIQ WHS) and the thresholds.
3. Guideline: parse the `Calendario Activaciones` period calendar and seasonal validity.
4. Decide whether approvals must persist across sessions (they currently live in memory until export).
5. Report the PromoIQ V26.2 initial-load `renderResults` error and PIQ-EXT-01 (post-promo economics dropped by the scope filter; 0 instead of N.A. in the Promo Memory) to the PromoIQ owners. Both need authorization to fix.
6. Run gate G14 (Edge / Firefox / Safari) on the corporate builds.

## Resume checklist
1. `npm install`
2. `npm run report`: all suites should pass.
3. Read `CLAUDE.md` (module map, conventions) and `KNOWN_LIMITATIONS.md`.
