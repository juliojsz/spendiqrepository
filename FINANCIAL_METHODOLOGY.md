# SpendIQ 1.0 RC — Financial Methodology

All money is in **USD** and all volume in **EU (9-litre equivalent)**. Missing inputs stay **N.A.**; they are never converted to zero. The same function, `src/engine/calc.js → calc()`, produces every number shown in the four workspaces and in the export. `src/app/model.js → evaluate()` is its only caller.

## 1. Inputs and units

| Input | Source | Rule |
|---|---|---|
| Baseline EU | `Baseline_Units` (1_PROMO_PLAN) | **Episode total in the declared unit** (see §1b). V8 contract: **bottles**, so EU = bottles × ml / 9000. The value is converted once, never multiplied by duration, and the raw value is kept alongside the EU figure. With no declared unit the baseline is N.A. If the plan baseline is blank, the clean historical baseline × duration is used and labelled. |
| Duration | `Start_Date`, `End_Date` | Counted inclusively: days = end − start + 1, and weeks = days / 7. 2026-07-01 → 2026-07-28 = 28 days = 4 weeks. |
| Cannibalized SKU | `Cannibalized_SKU` (template V8, column AU) | Required when `Cannibalization_%` > 0. Accepts a code, `Label \| code` (dropdown format) or an exact label. |
| Depth, uplift, giveback, cannibalization | plan / levers | Numeric fractions with the sign kept (`fraction()`): `-15` → −0.15, `"12%"` → 0.12, and `1.2` → +120 %. This fixes V25 `rate()`, which flipped signs. |
| GSV / EU, NSV / EU | GSV/NSV history × **scale** | Scale defaults to **K USD (×1000)** for the known RD inputs. Set it to ×1 for absolute USD, as in the synthetic pack. Scale is explicit and validated: a wrong scale inflates GSV/EU by 1000× and other deductions turn incoherent, which the tests check. |
| Trade spend (history) | `Total_Trade_Spend_DOP` ÷ **FX** | FX defaults to 60.50 DOP/USD as an adjustable assumption. Historical trade spend is recorded company spend and is **not** scaled by the funding share. |
| Volume (history) | `Depletion Volume` | Physical cases are converted to EU as cases × bottles × ml / 9000, using the pack from PRICE_MASTER. Choose *Already EU* if the input is already in 9L. The column `Volume` is the bottle size, never a quantity (fixes V25 DEF-04). |
| EU per physical case | SKU mapping `Package Configuration` (e.g. `06X01 STANDARD` = 6 × 1 bottles) × `Volume` (`0.75L` = 750 ml) / 9000 | Takes priority over the PRICE_MASTER pack. It is used for plan cases → EU, depletion cases → EU, and distributor price per case → funding base per EU. A PACK_MISMATCH warning is shown when the two masters disagree. |
| Funding base / EU | PRICE_MASTER `Distributor_List_Price` per case ÷ EU per case × funding share | Used **only** as the base for funding the discount. It is never used as GSV or NSV. |
| COGS / EU | COGS_MASTER `COGS_USD_Per_EU`, or per case ÷ `EU_Per_Case` | Only the promoted SKU's own COGS is used, never another SKU's. If missing → DATA REVIEW. |

## 1a. Unrecognised units
An explicit `Volume_Unit` that is not recognised (for example "PALLETS") makes that row's baseline N.A., and the row goes to DATA REVIEW. It is never replaced by the import-unit setting, which applies only to rows whose unit is blank (DEF-26).

## 1b. Input unit contract (P0, 2026-12-02)
| Source | Field | Unit | Normalization |
|---|---|---|---|
| Weekly Sales History (or legacy Weekly Depletion) | Depletion Volume | Physical cases | EU = cases × bottles/case × ml / 9000 (pack from SKU mapping, PRICE_MASTER fallback) |
| Trade Spend | Cases_Unique | Physical cases | Same as above |
| Trade Spend | Total_Trade_Spend_DOP | Absolute local currency (DOP) | ÷ FX |
| Trade Spend | Discount_Rate / Raw_Discount_Pct | Decimal rate / signed percentage points | Rate = Discount_Rate; Raw_Discount_Pct is used as \|pp\| / 100 only when Discount_Rate is absent. Mismatches are flagged. |
| Weekly Sales History (or legacy GSV / NSV) | Depletion GSV / NSV | Configurable scale | Production: thousands of USD (×1000). Synthetic Pack V1: absolute USD (×1). Scaled exactly once (in the evidence builder). |
| Price Master | Distributor / Diageo GSV list price | USD per physical case | USD/EU = USD/case ÷ EU per case. The funding base uses the distributor price. |
| COGS Master | COGS_USD_Per_Case / COGS_USD_Per_EU | USD per case / USD per EU | The per-EU value is used when present. Otherwise USD/case ÷ EU per case (SKU pack). A mismatch between the two is flagged. |
| Promo Planning V8 | Baseline_Units, Expected_Promo_Units | **Bottles**, episode total | EU = bottles × ml / 9000 |
| Promo Planning V8 | Regular_Price_Unit, Proposed_Promo_Price, NSV_per_Unit, COGS_per_Unit | USD per bottle | USD/EU = USD/bottle × 9000 / ml. Shown for information only; the engine uses masters and history. |
| Promo Planning V8 | Planned_Trade_Spend | Absolute USD | Compared with modeled spend over the same eligible universe |
| Promo Planning V8 | Forward_Buying_Risk | Qualitative classification | **Not** a giveback rate. A numeric giveback comes only from a `Giveback_%` column, or from the explicit legacy setting used by the synthetic pack. |

**Unit declaration.**
- Template V8 declares its unit per row in `Volume_Unit` (Bottles / Cases / EU).
- Legacy templates without that column require an explicit import unit in Data & Settings ("Plan volume unit"). Load & Match is refused until one is selected; there is no silent default.
- Every converted figure keeps its raw value and a lineage string (e.g. "1,397 bottles × 700 ml ÷ 9000 = 108.6556 EU · unit from Volume_Unit "Bottles""). The lineage appears in "source · formula" and in the export (`Baseline Lineage`).

**Regression fixture** (12 × 700 ml, 1,397 bottles, uplift 30 %, discount 10 %):
- baseline **108.65555556 EU**;
- expected **141.25222222 EU**;
- the defect value 1,303.86666667 EU (bottles read as cases) is reproduced only when cases are declared explicitly.

## 2. Economics tiers

| Tier | Definition |
|---|---|
| T1 SKU × Channel | Trailing 52 financial weeks in the current price regime, over customer × SKU × week cells that have both GSV/NSV and depletion volume. Only customers mapped through CUSTOMER_MASTER (`OBSERVED_UNIQUE`) count. |
| T2 SKU × Market | The same, over all customers, EU-weighted. Unmapped customers contribute only here (Total Market). |
| T3 Validated proxy | Used only when *Allow tier-3 proxy* is ticked **and** other deductions / EU are entered: GSV list price / EU. Off by default. |
| T4 DATA REVIEW | No financial history, missing COGS, or missing funding base. Spend is still modeled, but GP is N.A. |

Ready criteria: GSV/EU > 0, other deductions ≥ 0, at least 4 financial weeks. Weeks without GSV/NSV values (for example F24) never enter the denominators.

`other deductions / EU = (GSV − NSV − matched trade spend USD) / EU`, all from the same cells. This share is held constant per EU within a scenario.

## 3. Scenario P&L (per episode)

```
m(d)      = GSV − other − fundingBase × d − COGS           GP per EU at depth d
vol       = baseline × (1 + uplift)
inc       = vol − baseline
giveback  = max(0, inc) × forward
persistent= inc − giveback
cannibEU  = max(0, persistent) × cannib            (needs an identified target SKU)
spend     = vol × fundingBase × d                  modeled spend (USD)
promoGP   = vol × m(d)
cfGP      = baseline × m(cf)                       counterfactual GP (cf = counterfactual discount, default 0)
givebackGP= giveback × m(cf)
cannibGP  = cannibEU × m_target(0)                 target's counterfactual (undiscounted) GP/EU
preGP     = promoGP − cfGP − givebackGP
netGP     = preGP − cannibGP
netIROI   = netGP / spend      (N.A. if spend = 0 or netGP N.A.)
```

**Reconciliation (checked on every evaluation):**
- GSV − other deductions − spend = NSV
- NSV − COGS = promo GP

The Net GP bridge chart reconciles to net GP:

```
−baseline × (m(cf) − m(d)) + inc × m(d) − givebackGP − cannibGP = netGP
```

The discount is applied exactly once, through `fundingBase × d`. GSV and other deductions are taken from undiscounted history, so there is no double discount.

**Cannibalization with no valid target.** Pre-cannibalization GP and iROI are kept. Net GP, net iROI and net EU are N.A. and approval is blocked (DATA REVIEW). Cannibalized EU is computed whenever the target SKU is identified, even if the target's economics are missing.

**Break-even and hurdle.** Break-even is net iROI = 0.00x. The approval hurdle is a separate setting, default 0.00x. The break-even uplift solves netGP = 0, including giveback and cannibalization:

```
u* = (m(cf) − m(d)) / (m(d) − f × m(cf) − (1 − f) × c × m_t)
```

## 4. Modes

| Mode | Counterfactual | Uplift |
|---|---|---|
| A · Absolute | cf = setting (default 0) | The observed historical median at that depth. If none exists (MEDIUM/HIGH confidence), net GP is N.A. |
| B · Marginal vs habitual | cf = habitual depth from history, or user input | User input, relative to the habitual baseline. Also reports spend saving, marginal GP, tolerable volume loss = 1 − m(h)/m(d), and break-even. |
| C · Commercial assumption | cf = setting (default 0) | Plan or lever value, labelled *Commercial assumption*. This is the default for planned rows. |
| D · Break-even only | — | Not used. Only the break-even uplift and volume are shown; the row cannot be approved. |

## 5. Baseline and response evidence (`src/engine/evidence.js`)

**Clean baseline.** The median EU of clean weeks in the 26 weeks **strictly before** the reference week, so there is no leakage. A clean week has volume, no promo spend, and is not the week after a promo (post-promo dip). At least 4 clean weeks are required, otherwise N.A. A promo share above 50 % is flagged as a **habitual promotion**; its habitual depth and habitual volume are reported separately.

**Observed response.** Each promoted week is compared with its own prior clean baseline. Results are bucketed by depth in 2.5 pp steps and only the current price regime is used. Each bucket reports n weeks, number of customers, median, IQR, outliers (1.5 × IQR, excluded from the median) and confidence:
- HIGH: n ≥ 8 and IQR ≤ 25 pp
- MEDIUM: n ≥ 4
- LOW: otherwise

These are associations, not causal effects. Nothing is extrapolated beyond the observed depths.

**Assumption support.** A commercial uplift counts as evidenced only if a MEDIUM or HIGH bucket exists at that depth and the uplift is ≤ max(Q3, median + 5 pp).

**Optimizer.** Maximizes net GP over **evidenced** depths within the guideline ceiling, the hurdle and the budget. If no depth qualifies, the recommended depth is N.A.

## 6. Decision Policy (replaces the Promo Guideline, 2026-12-02)
The Promo Guideline is **no longer an input**. Restrictions come from an **optional, configurable Decision Policy**:

| Parameter | Default | Effect |
|---|---|---|
| Maximum discount | none | Depth above the cap → OPTIMIZE; the optimizer stays at or below the cap |
| Hurdle (net iROI) | 0.00x | Below hurdle → REDESIGN. Break-even is always 0.00x. |
| Evidence required | yes | Commercial uplift not supported by history → TEST (else APPROVE) |
| Budget | none | Optimizer modeled-spend cap |

A missing policy value never triggers DATA REVIEW or TEST.

## 7. Economic recommendation order (`src/engine/policy.js → decide`)
1. DATA REVIEW: economics, baseline or cannibal target missing.
2. TEST: mode D (break-even only).
3. DATA REVIEW: discount depth missing, or no volume assumption. In mode C the uplift is blank. In mode A there is no observed evidence at that depth: SpendIQ never fabricates it, and suggests mode C or D instead. The result is N.A., not a zero-spend promotion, and it is not approvable (DEF-24).
4. REDESIGN: zero spend (a real 0% depth), net iROI < 0, or below the hurdle.
5. OPTIMIZE: above the policy maximum discount, or above the evidenced optimum.
6. TEST: evidence required and the uplift is not evidenced.
7. TEST: economics confidence LOW or INSUFFICIENT.
8. APPROVE.

This is an **economic recommendation**. Commercial authorization is separate (§7b).

## 7b. Approval governance: commercial override (business decision, 2026-12-02)
The engine decision is **advisory**. The simulator is Commercial's planning space.

| Engine decision | Approval |
|---|---|
| APPROVE | Approved as **COMPLIANT** |
| TEST, OPTIMIZE, REDESIGN | Approvable as a **COMMERCIAL OVERRIDE**, through an explicit confirmation dialog |
| DATA REVIEW | **Not approvable.** Economics are incomplete, so there is no result to decide on. |

A commercial override records three things:
- **Policy Breaches**: above guideline ceiling, net iROI below break-even or hurdle, above the evidenced optimum, uplift not evidenced, no guideline rule.
- The optional **Override Reason**.
- An audit entry in the row history.

**Visibility.** Overrides are:
- marked in Simulation Results and Decision Home;
- counted in the Decision Home KPI;
- exported with `Approval Status = APPROVED`, `Approval Type = COMMERCIAL OVERRIDE`, `Policy Breaches` and `Override Reason`, so RGM and PromoIQ can see which approved promotions were outside policy.

**Test authorization** remains a separate, non-approved status.

## 7c. Economics confidence (reliability ≠ source tier)

The tier says where the economics come from (T1 SKU × Channel … T4). Confidence says whether that history can be relied on. An exact match can still be LOW.

| Check | Default threshold |
|---|---|
| Historical EU | ≥ 50 |
| Distinct weeks | ≥ 8 |
| Top-customer share of EU | ≤ 60 % |
| NSV/EU weekly CV | ≤ 25 % |
| GSV/EU weekly CV | ≤ 15 % |
| Weeks since the last financial week | ≤ 26 |
| Volume with matched GSV/NSV | ≥ 80 % |
| Share of cells in the current price regime | ≥ 90 % |

**Levels:**
- **INSUFFICIENT:** ≥ 2 of {EU, weeks, coverage} fail, or there is no history.
- **LOW:** one of those fails, or ≥ 3 checks fail in total.
- **MEDIUM:** 1–2 other checks fail.
- **HIGH:** all checks pass.

LOW and INSUFFICIENT cap the economic recommendation at TEST. Values are shown as measured, never imputed.

## 7d. Financial feasibility vs demand response
When no observed response exists, SpendIQ does not draw or assume a response curve. It shows the **required uplift** (break-even) by depth:
- against no promotion (absolute);
- against the habitual discount, when one is detected or entered.

It also shows the current commercial assumption and the gap in percentage points. This is financial feasibility, not a prediction of demand.

## 7e. Break-even decomposition (reconciles with `calc`)

```
baseline GP/EU         m(cf) = GSV − other − fundingBase × cf − COGS
promo GP/EU            m(d)  = GSV − other − fundingBase × d  − COGS
discount cost / baseline EU    = m(cf) − m(d)
forward adj / incremental EU   = f × m(cf)
cannib adj / incremental EU    = (1 − f) × c × m_target
net GP / incremental EU        = m(d) − f × m(cf) − (1 − f) × c × m_target
basic break-even uplift        = (m(cf) − m(d)) / m(d)
risk-adjusted break-even       = (m(cf) − m(d)) / net GP per incremental EU   (= engine beUplift)
```

The Lab recomputes net GP with the engine at the risk-adjusted break-even and shows that it is $0. If net GP per incremental EU ≤ 0, no break-even exists.

## 7f. Spend reconciliation
Sequential substitution from commercial planned spend to modeled spend:
1. **Residual** = planned − plan volume × plan price × plan depth. This captures currency and spend-basis differences. Without a template price, price is folded into this residual.
2. **Funding share.**
3. **Volume:** modeled EU vs plan EU.
4. **Price:** distributor list price per EU vs template regular price per bottle → per EU.
5. **Discount:** scenario depth vs plan depth.

The effects sum exactly to modeled − planned; the closing residual is reported. Planned and modeled spend are not forced to match.

## 7g. Portfolio comparability
Net GP, modeled spend, planned spend and net EU are aggregated over one eligible universe: rows with net GP and modeled spend > 0. Absolute scenarios (counterfactual discount 0) and marginal scenarios (counterfactual = habitual discount) are reported separately. A pooled iROI is shown only when all rows share the same framing.

## 8. PromoIQ V26.2 contract and methodological differences

The export contract is `SPENDIQ-PROMOIQ-APPROVED-PLAN v3` (v3: guideline columns removed; `Policy Max Discount %`, `Policy Status`, `Economic Recommendation`, `Approval Type`, `Policy Breaches`, `Override Reason` added) (`src/app/export.js`). It was verified against the **real** PromoIQ parser (`reference/PromoIQ_V26_2.html → parseApprovedPlanRows`) in E2E-13.

**Layout.**
- Sheet `Approved Plan`, header in row 1, rows with `Approval Status = APPROVED` only.
- Test-authorized rows go on a separate `Test Authorized (NOT APPROVED)` sheet, which PromoIQ does not read.

**Headers match PromoIQ's aliases exactly.**

| SpendIQ export column | Meaning | PromoIQ field |
|---|---|---|
| Approved Spend | Modeled spend (USD) | `approved_spend` |
| Expected GP | Net incremental GP | `expected_gp` |
| Expected iROI | Net iROI | `expected_iroi` |
| Approved Discount % | Depth | `approved_discount` |
| Expected EU | Expected volume | `expected_eu` |
| Expected Incremental EU | Incremental volume | `expected_incremental_eu` |
| Approval Date | ISO date | `approval_date` |

**Percentages.** These are numeric fractions (0.10). PromoIQ's `calendarDiscountPct` converts them to percent points (10). This was verified.

**`Expected Uplift %`.** Exported as a fraction. PromoIQ stores it raw and does not use it in its current calculations.

**Channel taxonomy.** PromoIQ's `calBroadChannel` groups `CEB (LS & WHS C/TIENDA)` as `WHS` and keeps `PSMT` separate. SpendIQ maps PSMT → MODERNO (RD rule kept from V25). Matching across the loop is at Channel × SKU × Period, so differences in the CEB/WHS/PSMT grouping need business confirmation.

**GP and iROI definitions.**
- SpendIQ "Expected GP" is *net incremental GP* after giveback and cannibalization, and its iROI uses modeled spend.
- PromoIQ's realized iROI is persistent GP / actual trade spend.
- These definitions are comparable only when the giveback and cannibalization assumptions are realized as modeled.

**Fiscal period.** SpendIQ exports the plan's `P01`-style period and FY (July fiscal start). PromoIQ accepts `P\d+` or derives the period from dates.

**Promo Memory.** Shown as context only. It is never used to infer uplift.
