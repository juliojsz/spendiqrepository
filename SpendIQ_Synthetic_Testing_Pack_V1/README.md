# Synthetic Testing Pack V1
All records are fictional, generated from seed 731 (no corporate data copied). Schema labels are based on the supplied application; confirm permission before external transfer. No application source is included.

## Run
Python 3 + openpyxl: `python generate.py` regenerates the workbooks. In SpendIQ Data & Settings select planning, SKU, COGS, price, guideline and customer masters; queue the three historical workbooks. Set FX to 50, funding to 100%, GSV/NSV scale to 1 (absolute USD), cases to physical cases (all packs equal 9 L). Load & Match. Promo Memory is optional; legacy parser may reject its canonical format.

## Oracle
Expected_Results contains fixed independent absolute-mode results using 120 GSV/EU, 10 other deductions/EU, 60 COGS/EU, 100 funding base/EU, zero counterfactual discount and 50 target GP/EU. Compare only after explicitly setting these economics and commercial uplift; historical estimates are not expected to match this oracle. Blank means unavailable, not zero. TEST-005 has missing cannibal target; last SKU lacks COGS, penultimate lacks financial history. The historical model is illustrative, not a causal benchmark. Planned spend is USD. Dates span 156 weeks; planning follows in July 2026.

## Known limitations
Edge cases are isolated on a separate sheet and must be injected into the active TRADE_SPEND sheet by the test harness; they are not exercised by normal import. The guideline is a simplified regular grid, not a validated seasonal template. The SKU MAP alternative is not independently browser-tested. Historical response patterns include habitual discount, intermittent activation, post-promo dip, weak response and sparse evidence; paired causal cannibalization and marginal optimization oracles remain pending. Channel/SKU historical coverage is intentionally incomplete. PromoIQ actual-source schema and closed-loop round trip remain untested. No browser execution, visual rendering or application certification performed. Workbook checks are structural, not a test of SpendIQ. Fixed expected values are deliberately stored as values rather than formulas to provide machine-readable fixtures.

## External development instruction
Use only authorized code and these fictional fixtures. Build automated import, financial, regression and browser tests. Compare the engine with the independent oracle using explicitly controlled inputs; do not alter expected results to make tests pass. Add isolated edge fixtures to active parser sheets, validate signed reversals and invoice deduplication, and test approval isolation, missing values and export. Report PASS/FAIL/NOT EXECUTED with evidence. Never access corporate data or claim production readiness solely from synthetic tests.
