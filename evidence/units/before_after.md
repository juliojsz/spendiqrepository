# Before / after reconciliation — P0 input-unit fix (synthetic UNIT fixture)

*Before:* plan `Baseline_Units` (bottles) interpreted as physical cases. *After:* bottles → EU = bottles × ml / 9000. FX 60, scale ×1, funding 100 %, same eligible universe (5/5 rows).

| Promotion | Pack | Baseline (bottles) | Baseline EU before | Baseline EU after | Inflation | Modeled spend before | Modeled spend after | Planned spend | Net GP before | Net GP after |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| UNIT-001 | 12 × 700 ml | 1,397 | 1,303.87 | 108.66 | 12.00× | $23,973 | $1,998 | $1,998 | −$5,113 | −$426 |
| UNIT-002 | 12 × 1000 ml | 2,400 | 3,200 | 266.67 | 12.00× | $39,744 | $3,312 | $3,312 | −$17,280 | −$1,440 |
| UNIT-003 | 24 × 375 ml | 4,800 | 4,800 | 200 | 24.00× | $107,136 | $4,464 | $4,464 | −$44,640 | −$1,860 |
| UNIT-004 | 48 × 200 ml | 9,600 | 10,240 | 213.33 | 48.00× | $98,842 | $2,059 | $2,059 | −$35,251 | −$734 |
| UNIT-005 | 6 × 750 ml | 300 | 150 | 25 | 6.00× | $20,160 | $3,360 | $3,360 | −$8,928 | −$1,488 |
| **Total** | | | | | | **$289,854** | **$15,193** | **$15,193** | **−$111,212** | **−$5,948** |

Net iROI before -0.384x → after -0.392x. Financial formulas unchanged; only the input unit normalization changed. After the fix, Σ modeled spend equals Σ commercial planned spend on the same universe.
