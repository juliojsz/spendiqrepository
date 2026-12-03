# SpendIQ V1.0 RC — User Guide

SpendIQ simulates and governs promotions at **Channel × SKU × Period**. Everything runs inside your browser: no installation, no internet, and no data leaves your computer.

## 1. Start
1. Open **`SpendIQ_V1.0_RC.html`** in Google Chrome or Microsoft Edge (double-click).
2. The sidebar has four workspaces: **Simulation Results**, **Plan a Promotion**, **Decision Home** and **Data & Settings**.
3. The grey dot in the top bar turns **green** once a session is loaded.

## 2. Load data (Data & Settings)
The Data Import Center has four sections. Full field list: DATA_DICTIONARY.md.

| Section | Input | Notes |
|---|---|---|
| 1 · Commercial Planning | **Promo Planning Template** | V8: `Volume_Unit` = Bottles, `Cannibalized_SKU` |
| 2 · Master Data | **SKU Master** | Variant, size, Package Configuration |
| | **Customer Channel Master** | `OBSERVED_UNIQUE` customers mapped to a channel |
| | **Price Master** | USD per physical case. Separate file. |
| | **COGS Master** | Separate, confidential file |
| 3 · Historical Evidence | **Weekly Sales History** (+ Add, multi-file) | Depletion Volume + GSV + NSV per Customer × SKU × Week |
| | **Trade Spend History** (+ Add, multi-file) | |
| | *Legacy loaders* (collapsed) | Separate Weekly Depletion and GSV/NSV, for the transition period |
| 4 · Continuous Learning | **Promo Memory** (optional) | |

The **Promo Guideline is no longer needed.** Use the optional **Decision Policy** (maximum discount, hurdle, evidence required, budget) if you want the recommendation to respect a cap.

### Assumptions

| Setting | RD default | Synthetic pack |
|---|---|---|
| FX (DOP per USD) | 60.50 | 50 |
| Funding share % (share of the discount Diageo funds) | confirm with Finance | 100 |
| GSV/NSV input scale | K USD (×1000) | USD (×1) |
| Depletion quantity unit | Physical cases | Physical cases |
| Plan volume unit (only if the plan has no `Volume_Unit` column) | **Bottles** (V8 contract); Load & Match refuses to run until it is set | EU |
| Forward_Buying_Risk | Qualitative (no giveback) | Numeric giveback rate (legacy) |
| Decision Policy: max discount / hurdle / evidence / budget | none / 0.00x / required / none | same |

### Load & Match
Click **Load & Match**. Then check:
- **Session loaded**: row counts and the **Scale check**. "SUSPECT" means the scale or FX is wrong.
- **Trade spend reconciliation**: gross, reversals, net, duplicates, coverage window, effective vs maximum discount.
- **Data issues**: every warning has a code, for example TRADE_COVERAGE_SHORT, GUIDELINE_PRODUCT_UNMATCHED, PACK_MISMATCH, COGS_MISSING.

> Changing an assumption after loading recomputes every row. Approved or test-authorized rows whose result changes become **STALE** and must be decided again.

## 3. Simulation Results
- **KPIs**: planned spend (commercial), modeled spend and net GP over one consistent *valid universe*, and portfolio net iROI.
- **Data readiness**: why rows lack full economics, counted by cause, with the SKUs affected.
- **Table columns**:
  - promotion details;
  - depth vs guideline, and the evidenced recommended depth;
  - volumes;
  - **Planned spend**, **Modeled spend** and **Spend gap** (amber above ±20 %);
  - **Plan uplift**, **Break-even uplift** and **Uplift vs BE** (red when the plan uplift is short);
  - net GP and net iROI;
  - economics tier, **Decision**, **Status**.
- **Actions per row**: **Plan** (open in the lab), **Approve**, **Test**, **Reject**, **Reset**. Each action affects only that row.

### Decisions

| Decision | Meaning |
|---|---|
| APPROVE | Economics complete, clears the hurdle, within the policy cap (if any), uplift supported by history. Approved as *compliant*. |
| TEST | Economically positive but the uplift is not evidenced. Can be test-authorized, or approved as a *commercial override*. |
| OPTIMIZE | Above the policy maximum discount or the evidenced optimum. Approvable as a *commercial override*. |
| REDESIGN | Net iROI below break-even or hurdle, or zero spend. Approvable as a *commercial override*. |
| DATA REVIEW | Missing economics, baseline or cannibal target. **Cannot be approved** until the data is fixed. |

### Commercial override
Rows that don't meet policy show an amber **Override** button. Clicking it opens a dialog listing the rules the promotion breaks (above guideline, negative iROI, uplift not evidenced…). Add a rationale and confirm, or cancel.

The row is approved and marked **override**. Decision Home counts and lists the overrides with their breaches and rationale, and the exported plan carries `Approval Type = COMMERCIAL OVERRIDE`, `Policy Breaches` and `Override Reason`.

## 4. Plan a Promotion
1. Pick **Channel / Period / SKU**, dates and the **baseline** (EU for the whole episode).
   - Changing SKU, channel or period starts a *new* scenario, and the baseline resets from clean history.
2. Choose a **mode**:

| Mode | Use |
|---|---|
| C · Commercial assumption | Default: the uplift entered by Commercial |
| A · Absolute (historical evidence) | Uplift taken from observed promoted weeks |
| B · Marginal vs habitual discount | Compare against the usual discount |
| D · Break-even only | No volume assumption; shows the uplift required |

3. Move the levers: **Discount depth** and **Expected uplift**. **Advanced levers** holds forward buying / giveback and cannibalization (with the target SKU).
4. Read the outputs:
   - KPI cards, each with **ⓘ source · formula**;
   - the decision and its reason;
   - the masters panel: GSV, other deductions, COGS, funding base, guideline, clean baseline, habitual flag;
   - **Response evidence**: observed points with the break-even line;
   - **Net GP bridge**, which reconciles to net GP.
5. Act:
   - **Approve** (only when the decision is APPROVE), **Authorize test**, **Save draft** or **Clear**;
   - edits to an existing row update the same ID, with no duplicates;
   - export any chart as **SVG** or **PNG 2x/4x**.

### Explainability panels (Plan a Promotion)
- **Break-even explained**: every component from baseline GP/EU to the risk-adjusted break-even, plus a check that the engine's net GP at that uplift is $0.
- **Economics confidence**: source tier and reliability (HIGH / MEDIUM / LOW / INSUFFICIENT), with each check, its value and its threshold. LOW or INSUFFICIENT economics are never recommended for automatic approval.
- **Financial feasibility**: the uplift needed at each depth (vs no promotion and vs the habitual discount), your assumption, and the gap in pp. It is not a demand forecast. With no observed history, no response curve is drawn.
- **Spend reconciliation**: why commercial planned spend differs from modeled spend (funding share, volume, price, discount, currency or basis).
- **Chart**: axes always include your scenario and its break-even. Anything outside the chart is listed under it (▲), never silently cut.

## 5. Decision Home
- **KPIs**: approved spend and GP over the same valid universe. Planned spend is shown separately.
- **Lists by status**: Approved, Test Authorized, Stale, Rejected.
- **Export Approved Plan** creates `SpendIQ_Approved_Plan_<date>.xlsx`:
  - sheet **Approved Plan**: only APPROVED rows, in the PromoIQ V26.2 contract;
  - sheet **Test Authorized (NOT APPROVED)**;
  - sheet **Read Me**: units and definitions.
- Load that file into PromoIQ as the *SpendIQ Approved Plan*.

## 6. Reading the numbers
- **N.A.** means unavailable, never zero.
- **Money** is USD; **volume** is EU (9-litre cases); percentages are fractions in the export.
- **Net GP** = promo GP − counterfactual GP − giveback GP − cannibalization GP.
- **Net iROI** = net GP ÷ modeled spend.

See FINANCIAL_METHODOLOGY.md for the full formulas.

## 7. Troubleshooting

| Message | Action |
|---|---|
| `required column(s) not found … Closest header row N contains: …` | Rename the column or ask for an alias to be added. The message lists the accepted names. |
| Scale check SUSPECT | Switch the GSV/NSV scale (K USD vs USD) or check the FX. |
| TRADE_COVERAGE_SHORT | Load more Trade Spend periods; evidence is sparse. |
| All rows DATA REVIEW · cannibalization | Fill `Cannibalized_SKU` (template V8) or set `Cannibalization_%` to 0. |
| SALES_OVERLAP | Two sales files cover the same Customer × SKU × Week. The first file is kept; check the file periods. |
| VOLUME_UNIT_UNKNOWN / row in DATA REVIEW with "Volume_Unit … not recognised" | Use BOTTLES, CASES or EU in `Volume_Unit`. An unrecognised unit is never replaced by the import-unit setting. |
| DATA REVIEW "Uplift missing" or "Mode A: no observed historical response at this depth" | Enter `Expected_Uplift_%`. For mode A, choose a depth with observed evidence, or use mode C or D. |
| MEMORY_NOT_MEASURED | PromoIQ did not measure the economics of those rows. Their iROI is shown as N.A. |
