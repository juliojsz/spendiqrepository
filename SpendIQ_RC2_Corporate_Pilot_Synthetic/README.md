# SpendIQ RC2 Corporate Pilot — Synthetic Test Pack

All data is **fictitious**: products (Aurora, Borealis, Cirrus, Delta, Echo, Fjord, Gale, Halo, Iris, Zenith), codes 8800xx, customers 670xxx, prices and costs. No corporate information is included.

## Contents
| Folder / file | Content |
|---|---|
| `inputs/RC2_Promo_Planning_Template.xlsx` | 57 planned promotions (FY27 P01–P03, 4 channels), template V8 with `Volume_Unit` (bottles / cases / EU) and `Giveback_%` |
| `inputs/RC2_SKU_Master.xlsx`, `RC2_Customer_Channel_Master.xlsx` | Masters |
| `inputs/RC2_Price_Master.xlsx`, `RC2_COGS_Master.xlsx` | Separate price and COGS masters: DOP price, price per EU, COGS per case, price expired before the promotion, missing COGS |
| `inputs/RC2_Weekly_Sales_History_FY26_H1.xlsx`, `_H2.xlsx` | 52 weeks of Customer × SKU × Week volume + GSV/NSV (K USD), split into 2 files; returns and unmatched sales on 880009 |
| `inputs/RC2_Trade_Spend_History.xlsx` | Signed trade lines (DOP), including one duplicate and one ± reversal pair |
| `inputs/RC2_Promo_Memory.xlsx` | Optional memory, including one row PromoIQ could not measure (Confidence N.A.) |
| `expected/expected_results.json`, `expected/Expected_Results.xlsx` | Independently computed expectations (plain Python): every promotion at funding 50 % and 60 %, portfolio, decision mix, mode B lab workflow (habitual 8.7654 %), coverage, confidence, trade |
| `generate_rc2_pilot.py` | Generator and oracle (`python3 -I generate_rc2_pilot.py` reproduces every file) |

## Scenarios covered
- Financially positive, negative and near-break-even promotions.
- A habitually promoted SKU (880002 in DDR, 8.7654 % in 3 of every 4 weeks): discount reduction, negative uplift and giveback in mode B.
- Low (880004) and insufficient (880008) economics confidence; no historical response evidence (most rows).
- Missing financial history (880010), missing COGS (880007) and a missing effective price date (880006).
- Returns, reversals, duplicate trade lines and unmatched sales (880009, coverage ≈ 95.7 %).
- Commercial overrides, test authorizations and STALE decisions, through the workflow below.

## Settings in SpendIQ
FX **58** · funding share **50 %** · GSV/NSV scale **×1000** · depletion unit **physical cases** · plan unit: none needed (`Volume_Unit` per row) · Forward_Buying_Risk **qualitative**.

## Manual workflow (automated in `tests/e2e/rc2_pilot.e2e.test.js`)
1. Load all inputs, then click Load & Match (57 rows).
2. Check Data readiness.
3. Review the portfolio KPIs.
4. Sort by Net GP.
5. Filter Recommendation = OPTIMIZE.
6. Open PIL-010 (habitual) in Plan a Promotion.
7. Choose mode B and check that the effective counterfactual shows 8.77 % (automatic); set the discount to 5 %.
8. Set the uplift to −3 % (below the −1.84 % break-even: REDESIGN).
9. Set the giveback to 20 % (the break-even must not change).
10. Check that Break-even explained shows net GP = $0.00 at the break-even.
11. Set the uplift to −1 %, then click Authorize test.
12. Approve PIL-003 as a commercial override (a justification of at least 20 characters plus the confirmation box).
13. Decision Home shows 1 approved and 1 test-authorized promotion.
14. Set funding share to 60 %.
15. Run Load & Match.
16. Both decisions are STALE, and Details shows the reason, the earlier economics and the justification.
17. Restore 50 % and run Load & Match: still STALE. Re-approve PIL-003 explicitly.
18. Export the Approved Plan.
19. Open the workbook and check it.
20. Only APPROVED rows appear on "Approved Plan"; TEST rows are on their own sheet; STALE rows are absent.
