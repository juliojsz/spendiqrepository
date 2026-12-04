# Requirements Traceability — SpendIQ 1.0.0-rc.1

**Source.** `CLAUDE_CODE_MASTER_PROMPT.md`, plus the user's takeover brief. `MASTER_BUILD_V25.txt` is not in the repo, so its §31 items cannot be traced individually (see KNOWN_LIMITATIONS).

**Status values**
- **DONE**: implemented and covered by an executed test
- **PARTIAL**: implemented with a documented gap
- **BLOCKED**: needs an input that isn't in the repo
- **NOT DONE**

**Test references**
- U = `tests/unit`
- I = `tests/integration`
- E = `tests/e2e/app.e2e.test.js`
- O = `tests/oracle/verify_export.py`

## Architecture and product
| Req | Implementation | Test | Status |
|---|---|---|---|
| Keep the 4 workspaces | `src/ui/index.html`, `src/ui/app.js` | E-02…E-12, screenshots | DONE |
| Local processing; self-contained HTML | `scripts/build.mjs` (fails on external refs), `dist/SpendIQ.html` | E-02 (file://) | DONE |
| Modules: parsing, normalization, mapping, baseline, response, economics, optimization, governance, export, UI; pure functions | `src/*` (see CLAUDE.md) | U, I | DONE |
| Remove conflicting overrides; one financial result for all views and exports | `model.evaluate()` → `calc()` | I pack, E-03, E-09, O | DONE |
| Reproducible build; tests in repo | `package.json` scripts | `npm run report` | DONE |
| Simplified levers, advanced grouped | depth + uplift visible; giveback / cannib under "Advanced levers" | E-05 | DONE |
| KPI sources, formula, unit, period, tier, confidence, limitation | `kpi()` "source · formula" details; masters panel | manual + screenshot 02 | DONE |
| Charts readable with negatives and missing values; economic response; reconciled waterfall; SVG / PNG 2x / 4x | `ui/charts.js` | E-11; bridge residual shown | DONE |
| Keep the scenario across navigation; reset the baseline on context change | `S.lab`, `onContextChange` | E-06, E-07 | DONE |

## Financial
| Req | Implementation | Test | Status |
|---|---|---|---|
| Trade spend: original sign, gross positive, reversals, net, mapped / unmapped, FX | `engine/trade.js` | U trade (EDGE_CASES injected), I pack | DONE |
| Funding share | `fundingBaseFor` (modeled spend) | I pack (funding 50 %) | DONE |
| Cases_Unique; duplicates vs legitimate conditions; effective vs max discount | `engine/trade.js` | U trade | DONE |
| Market / FY / Period / Customer / SKU / Week keys; exact mapping; explicit conflicts; unmapped → Total Market only; RD rules | `domain/keys.js`, `parseCustomers`, `reconcileTrade` | U domain, U trade | DONE |
| GSV / NSV scale explicit and configurable (default K USD); FX 60.50 adjustable; cases → EU 9L; plan baseline = episode EU; inclusive dates, days / 7; blank financial weeks excluded | `model.js` settings, `evidence.js` | U domain, I pack (scale test) | DONE |
| Scale validation | `model.scaleCheck`: history GSV/EU vs GSV list price/EU, warning shown in Data health | I pack (×1000 → SUSPECT, ×1 → OK) | DONE |
| Economics tiers 1–4; distributor price only as funding base; no other SKU's COGS | `economicsFor`, `econBundle` | I pack (T4 TEST-029, TEST-030) | DONE |
| GSV − other − spend = NSV; NSV − COGS = GP; no double discount | `calc()`, `reconcile()` | U oracle, I pack, O | DONE |
| Counterfactual discount (not always 0); net GP formula; net iROI; break-even 0x; separate hurdle; zero denominator → N.A.; no missing → 0 | `calc()`, settings | U oracle + edge, I pack, E-03 | DONE |
| Positive cannibalization without a target: keep pre-cannib GP, net N.A., block approval; target counterfactual margin; giveback on positive incremental | `calc()`, `decide()` | U, I (TEST-005, TEST-013, TEST-017) | DONE |
| Baseline without leakage; promo coverage before calling a week clean; habitual vs clean separated | `cleanBaseline` | I leakage test, I habitual test | DONE |
| Response: sample, customers, weeks, depth, dispersion, outliers, price regime, confidence; no causal claims or extrapolation | `observedResponse`, `assumptionSupport` | U policy, I pack | DONE |
| Modes A, B, C, D | `calc()`, `evaluate()` | U (B, D), lab UI | DONE (A and B are not E2E-driven) |
| Maximize incremental GP subject to the optional policy cap, evidence, hurdle, risk and budget; recommended depth N.A. when evidence is insufficient | `optimize()` | U policy, I pack | PARTIAL: "risk" is covered by the confidence filter only |
| *Superseded 2026-12-02:* Promo Guideline removed; replaced by the optional Decision Policy (max discount, hurdle, evidence, budget); a missing guideline never triggers DATA REVIEW / TEST | `engine/policy.js` | U policy, I pack (ARCH-EQ-05, policy cap test) | DONE |
| Simplified architecture: 7 core inputs in 4 sections; consolidated Weekly Sales History (multi-file, de-duplicated); legacy loaders kept; equivalence proven | `app/loader.js`, `parsers/history.parseSales` | U sales, I ARCH-EQ-01…05, E2E (all suites load the consolidated file) | DONE |

## Governance
| Req | Implementation | Test | Status |
|---|---|---|---|
| Unique immutable IDs; individual approval; upsert editing; clear without an arbitrary baseline; invalidation on data or assumption change | `governance.js` | U governance, E-04, E-05, E-07, E-12 | DONE |
| Draft / Test Authorized / Approved / Rejected / Stale. *Changed by business decision 2026-12-02:* non-compliant rows (TEST / OPTIMIZE / REDESIGN) can be approved as a COMMERCIAL OVERRIDE, with breaches recorded and exported; DATA REVIEW is never approvable | `STATUS`, `setStatus`, `policyBreaches`, export columns | U governance, E-04, E-08, E-15 | DONE |
| Decision Home: same valid universe for Σ GP / Σ modeled spend; planned spend separate | `portfolio()` | U governance, E-09 | DONE |

## Closed loop
| Req | Implementation | Test | Status |
|---|---|---|---|
| Read the real PromoIQ V26.2 parser; export compatible headers with IDs, dates, units and unambiguous % | `app/export.js` | E-13 (real parser), O | DONE |
| Complete fields of the original Master Build | 56 columns | — | BLOCKED (MASTER_BUILD_V25.txt missing) |
| Authorized tests are not APPROVED | separate sheet; PromoIQ reads only APPROVED | E-10, E-13 | DONE |
| Promo Memory as optional evidence; no uplift inference | `parsePromoMemory`, lab context card | I pack (30 rows) | DONE |
| Document GP / iROI / fiscal period / scale / matching differences | FINANCIAL_METHODOLOGY §8 | — | DONE |

## QA gates
| Req | Status |
|---|---|
| Unit, integration and browser E2E (Chromium) tests; independent XLSX validation | DONE (TEST_REPORT.md) |
| V25 regression | DONE (`regression.test.js`) |
| V24 regression | BLOCKED |
| Master Build §31 test list | BLOCKED |
| BW 11 promotions; a real SKU (code withheld) DATA REVIEW | BLOCKED (equivalent synthetic: TEST-030) |
| Navigation, sliders, single approval, re-approval without duplicate, clear, SKU / channel change, stale, export, load errors | DONE (E-01…E-12) |
| Performance, memory, console errors | DONE on synthetic pack (metrics.json); real-size data not tested |
| Real financial reconciliation | NOT EXECUTED: needs corporate data, outside scope |

## Economics confidence & decision experience (2026-12-03)
| Req | Implementation | Test | Status |
|---|---|---|---|
| Confidence separate from tier; EU, weeks, concentration, NSV/GSV dispersion, recency, matched coverage, price regime; configurable; no invented values; no automated approval on low confidence | `evidence.economicsConfidence`, `policy.decide` | CONF-01…04, CONF-INT-01, EXP-04 | DONE |
| Feasibility without evidence: no fabricated curve; required uplift by depth; assumption; break-even; gap pp; absolute and habitual counterfactuals | `model.evaluate().sensitivity`, `charts.responseChart`, Lab panel | SENS-INT-01, BE-02, EXP-03 | DONE |
| Break-even explainability (all components, basic vs risk-adjusted), reconciled with the engine | `calc().breakEven`, Lab panel | BE-01, EXP-02 | DONE |
| Planned spend preserved in Lab; planned vs modeled explained (funding, volume, price, discount, currency); not forced | `model.spendReconciliation`, Lab panel | SPEND-REC-01, EXP-01 | DONE |
| Readiness by promotions, planned spend, SKU, channel, reason; missing record vs failed mapping vs missing effective date | `econBundle.reasons`, `renderDiagnostics` | READY-INT-01, EXP-05 | DONE |
| Dynamic axes incl. scenario and break-even; no silent clipping; fractional EU; cents; no negative zero | `charts.js`, `format.js` | FMT-01, EXP-03, EXP-06 | DONE |
| Absolute vs marginal outcomes separated; consistent eligible universes | `governance.portfolio` | PORT-01, EXP-07 | DONE |

## Feature freeze & release certification (2026-12-03)
| Req | Implementation / evidence | Test | Status |
|---|---|---|---|
| Phase 1 golden financial tests (volume, currency, scales, funding, GSV, NSV, COGS, spend, GP, iROI, break-even, forward buying, cannibalization); portfolio and counterfactual consistency | Pack V2 + `expected_golden.json` | CERT-FIN-01…10 | DONE |
| Phase 2 modes A–D, evidence eligibility, habitual, confidence, counterfactual, sensitivity; no fabricated evidence | same | CERT-ANA-01…07, CERT-E2E-08 | DONE |
| Phase 3 browser functional certification | `certification.e2e.test.js` | CERT-E2E-01…13 | DONE |
| Phase 4 closed loop: export → PromoIQ ingestion; PromoIQ measurement; Promo Memory ingestion | `closedloop.e2e.test.js`, `promoiq_actuals/` | CL-01…05 | DONE. PromoIQ realized economics FAIL (PIQ-EXT-01, external) |
| Phase 5 large / multi-file, memory, offline, browsers, no transmission, confidentiality | `zz_performance_security.e2e.test.js`, SECURITY_AND_CONFIDENTIALITY.md | PS-01…06, SEC-01/02 | DONE (Chromium). Edge / Firefox / Safari NOT EXECUTED |
| Phase 6 release package (13 deliverables), PASS / FAIL / NOT EXECUTED gates with evidence | `scripts/package.mjs`, RELEASE_CERTIFICATION.md | artifact verification | DONE |
