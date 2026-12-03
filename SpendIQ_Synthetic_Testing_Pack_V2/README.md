# SpendIQ Synthetic Testing Pack V2 — golden certification datasets

All data in this pack is **fictitious**. Values are derived from design parameters in `generate_v2.py`, so every expected result can be computed by hand.

## Regenerate
```bash
python3 -I generate_v2.py
```
```bash
python3 -I generate_promoiq_actuals.py
```
`tests/oracle/verify_generator.py` checks that a fresh run reproduces every workbook cell by cell.

## SpendIQ settings for this pack
| Setting | Value |
|---|---|
| FX (DOP per USD) | 58 |
| GSV/NSV scale | ×1000 (K USD) |
| Funding share | 100% (golden also at 60%) |
| Depletion unit | Physical cases |
| Plan volume unit | none: the plan declares `Volume_Unit` per row |
| Forward_Buying_Risk | Qualitative (giveback from `Giveback_%`) |

## Design (per SKU, USD)
| SKU | Pack | EU/case | List price | COGS | GSV/EU | Other/EU | History | Purpose |
|---|---|---|---|---|---|---|---|---|
| 770001 | 12×750 | 1.0 | 120 /case | 40 /EU | 180 | 25 | MODERNO, 52 wks, 12 promo weeks (8×15% +30%, 4×10% +18%) | evidence, modes A/B, HIGH confidence |
| 770002 | 06X01 700 | 0.4667 | 6,960 DOP /case | 21 /case | 200 | 30 | SMI, one customer | currency, COGS per case, MEDIUM confidence |
| 770003 | 12×1L | 1.3333 | 150 /EU | 50 /EU | 210 | 20 | ON TRADE, 6 weeks | price per EU, LOW confidence |
| 770004 | 04X06 375 | 1.0 | 100 /case | 30 /EU | 150 | 15 | DDR, 5 weeks, 1 case/wk | INSUFFICIENT confidence |
| 770005 | 06X01 750 | 0.5 | 70 /case | 35 /EU | 170 | 20 | MODERNO, no promo | cannibalization target (margin 115/EU) |
| 770006 | 12×750 | 1.0 | 110 /case | 38 /EU | 175 | 22 | DDR, promoted 3 of every 4 weeks at 10% | habitual promotion, mode B |
| 770007 | 12×750 | 1.0 | 100 /case (to 2026-03-31) | 40 /EU | 160 | 20 | MODERNO | price not effective → DATA REVIEW |
| 770008 | 12×750 | 1.0 | 100 /case | none | 160 | 20 | MODERNO | missing COGS → DATA REVIEW |
| 770099 | 12×750 | 1.0 | 100 /case | 40 /EU | 150 | 20 | SMI, promos at weeks 0 and 51 + a reversal pair | Trade Spend coverage window, reversals |

**Construction.** NSV per cell is (GSV/EU − other/EU) × EU − trade spend USD. The engine must therefore recover *other deductions/EU* exactly. That only happens if FX, the K-USD scale, the physical-case → EU conversion and trade matching are all correct.

**Edge cases built in:**
- one exact duplicate trade line (same `Record_ID`);
- a +5,000 / −5,000 DOP reversal pair;
- the history split into two files that overlap on week 27.

## Files
| File | Content |
|---|---|
| `Promo_Planning_V2.xlsx` | 16 promotions (V8 layout), `Volume_Unit` in BOTTLES / CASES / EU / "PALLETS" (invalid), `Giveback_%`, cannibalization |
| `SKU_Master_V2.xlsx`, `Customer_Channel_Master_V2.xlsx`, `Price_Master_V2.xlsx`, `COGS_Master_V2.xlsx` | Masters. Price and COGS stay separate. |
| `Weekly_Sales_History_V2_H1.xlsx`, `_H2.xlsx` | Consolidated weekly sales history, multi-file with one overlapping week |
| `Trade_Spend_V2.xlsx` | Signed trade lines in DOP |
| `Promo_Memory_V2.xlsx` | Measured memory in SpendIQ format (context only) |
| `Expected_Results_V2.xlsx`, `expected_golden.json` | Golden expectations: plan at funding 100% and 60%, modes, policy, sensitivity, portfolio, confidence, evidence, habitual, units, trade |
| `promoiq_actuals/` | Synthetic actuals in PromoIQ V26.2 input formats, plus `expected_actuals.json` (closed loop) |

## Tests that use this pack
- `tests/integration/certification.test.js` (CERT-FIN, CERT-ANA)
- `tests/e2e/certification.e2e.test.js` (CERT-E2E)
- `tests/e2e/closedloop.e2e.test.js` (CL)
- `tests/e2e/zz_performance_security.e2e.test.js` (PS-04)
- `tests/oracle/verify_export.py` (label `v2`)
