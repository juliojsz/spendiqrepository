# SpendIQ — Input Data Dictionary

There are **seven core inputs**, grouped into four Data Import Center sections, plus the optional **Promo Memory**.
- Headers are matched by alias. Case, spaces, underscores and `%` are ignored.
- Every parser searches all sheets (preferred names first), up to row 60, for the header.
- If a header can't be found, the error lists the accepted names and the closest header row that was found.
- **Blank never means zero.** A blank value is treated as missing.

## 1 · Commercial Planning

### Promo Planning Template (V8)
**Sheet:** `1_PROMO_PLAN`. **Grain:** one row = one promotional episode × channel × SKU.

| Field | Aliases | Unit / type | Use |
|---|---|---|---|
| Promo_ID | Promo ID | text | Immutable ID (exported) |
| Market, Fiscal_Year, Period | FY | text (`P01`…) | Grain / export |
| Channel | | text → canonical RD channel | Grain |
| SKU_Selection / Material | SKU | `Label \| ml \| code` / code | SKU key |
| Start_Date, End_Date | | date | Inclusive duration, days / 7 |
| **Volume_Unit** | Volume Unit, Baseline_Unit | `Bottles` \| `Cases` \| `EU` | Unit of the quantities below. Required (or set the import unit). |
| Baseline_Units | Baseline EU | **bottles**, episode total (V8) | EU = bottles × ml / 9000 |
| Expected_Promo_Units | | bottles, episode total | Uplift when `Expected_Uplift_%` is blank |
| Expected_Uplift_% | | fraction / % | Commercial uplift (mode C) |
| Proposed_Discount_% | | fraction / % | Depth |
| Regular_Price_Unit, Proposed_Promo_Price, NSV_per_Unit, COGS_per_Unit | | USD per bottle | Information only, shown as USD/EU (× 9000 / ml). The engine uses masters and history. |
| Planned_Trade_Spend | | absolute USD | Compared with modeled spend (same universe) |
| Cannibalization_% | | fraction | Cannibalization share |
| Cannibalized_SKU | Cannibalized SKU | code / `Label \| code` | Required when Cannibalization_% > 0 |
| Forward_Buying_Risk | | qualitative (Low / Medium / High…) | Displayed only; **not** a giveback rate |
| Giveback_% | Forward_Buying_% | fraction | Optional numeric giveback |
| Promo_Mechanic | Mechanic | text | Export |

## 2 · Master Data

### SKU Master
Accepted sheets: `SKU_MASTER`, `SKU MAP`, or the BW export.

| Field | Aliases | Unit | Use |
|---|---|---|---|
| SKU | Internal_SKU, Material | code | Key |
| Individual Variant | Variant | text | Label |
| Volume | Bottle_Size_ML, Size, Pack_ml | `0.75L` / `750ml` / 750 | Bottle size, ml |
| Package Configuration | Bottles_Per_Case, Units_per_Case | `12X01 STANDARD` → 12; `04X06` → 24 | Bottles per physical case; EU/case = bottles × ml / 9000 |

### Customer Channel Master
**Sheet:** `CUSTOMER_MASTER`. Fields: `Customer_ID`, `Customer_Name`, `Canonical_Channel`, `Mapping_Status`. Only `OBSERVED_UNIQUE` customers are mapped to a channel; all others count for Total Market only.

### Price Master
**Sheet:** `PRICE_MASTER`. Kept as a **separate file** (access control).

| Field | Unit | Use |
|---|---|---|
| Internal_SKU | code | Key |
| Distributor_List_Price | USD per physical case | **Funding base**: USD/EU = USD/case ÷ EU/case |
| Diageo_GSV_List_Price | USD per physical case | Scale check, optional tier-3 proxy |
| Effective_From / Effective_To | date | Price regime (effective-dated) |
| Bottles_Per_Case, Bottle_Size_ML | count, ml | Pack fallback |
| Currency, Price_Unit, Price_Channel | `USD`, `CASE`, `ALL` | Explicit metadata |

### COGS Master
**Sheet:** `COGS_MASTER`. Kept as a **separate, confidential file**.

| Field | Unit | Use |
|---|---|---|
| Internal_SKU | code | Key: never another SKU's COGS |
| COGS_USD_Per_EU | USD per EU | Used when present |
| COGS_USD_Per_Case (+ EU_Per_Case) | USD per physical case | USD/case ÷ EU/case. Without EU_Per_Case, the SKU pack is used. |

## 3 · Historical Evidence (multi-file)

### Weekly Sales History (consolidated)
**Grain:** Customer × SKU × Week. OLAP export headers are supported.

| Field | Aliases | Unit | Use |
|---|---|---|---|
| Fiscal Year Name | Fiscal Year, FY | text | Dimension |
| Fiscal Period Name | Fiscal Period | text | Dimension |
| Calendar Week | Week, Week_Start | `WC dd/mm/yyyy`, ISO or Excel date | Monday week key |
| Point Of Purchase Code | Customer_ID, Customer | code | Customer key |
| SKU | Internal_SKU, Material | code | SKU key |
| Individual Variant, Volume (pack), Segment | | text | Description / pack |
| **Depletion Volume** | | **physical cases** (setting) | EU via pack |
| **Depletion GSV / Depletion NSV** | GSV, NSV | **thousands of USD** in production, absolute USD in the synthetic pack (setting) | GSV/EU and NSV/EU from matched cells |

**Rules:**
- Repeated rows of the same cell in one file are summed (pivot splits).
- A cell already loaded from another file is ignored and reported as SALES_OVERLAP, so nothing is double counted.
- A cell with volume but no values is volume-only: it never enters financial denominators.
- Pivot total rows are ignored.

**Legacy (transition):** separate *Weekly Depletion* (volume) and *GSV / NSV* (values) files are still accepted. They produce identical results (ARCH-EQ tests).

### Trade Spend History
**Sheet:** `TRADE_SPEND`.

| Field | Unit | Use |
|---|---|---|
| Total_Trade_Spend_DOP | absolute local currency, original sign | Gross positive, reversals, net; ÷ FX |
| Discount_Rate | decimal rate (0.15) | Depth |
| Raw_Discount_Pct | signed percentage points (−15) | Used only if Discount_Rate is missing; mismatches are flagged |
| Cases_Unique | physical cases | Effective discount |
| Customer_ID, Internal_SKU / Material, Canonical_Channel, Invoice_Date | | Keys; channel checked against the customer master |
| Invoice_ID, Invoice_Position, Condition_Code, Record_ID | | Deduplication (duplicate Record_ID dropped; legitimate conditions kept) |

**Trade coverage:** the weeks covered by Trade Spend define where weeks can be "clean" and where economics are measured.

## 4 · Continuous Learning (optional)
### Promo Memory
**Sheet:** `Promo Memory`. Fields: `Market`, `FY`, `Period`, `Channel`, `SKU`, `Realized iROI`, `Persistent iROI`, `Recommended Action`.
- Optional fields (PromoIQ export): `Confidence`, `Trade Spend USD`, `Net Incremental EU`.
- When `Confidence` is "N.A.", the iROI columns are read as N.A. and the row is flagged MEMORY_NOT_MEASURED. PromoIQ V26.2 writes 0 there (PIQ-EXT-01).
- The PromoIQ export itself (`PromoIQ_Promo_Memory_*.xlsx`, title rows above the header) is accepted directly.
- Promo Memory is shown as context only and never infers uplift.

## Settings (explicit normalization metadata)

| Setting | Values | Default |
|---|---|---|
| FX | local currency per USD | 60.50 |
| Funding share | % of the discount funded | 100 % |
| Sales GSV/NSV monetary scale | ×1000 (thousands) / ×1 (absolute) | ×1000 |
| Sales Depletion Volume unit | physical cases / EU | physical cases |
| Plan volume unit (only if no `Volume_Unit`) | bottles / physical cases / EU | **none: must be chosen** |
| Forward_Buying_Risk | qualitative / numeric rate (legacy) | qualitative |
| Decision Policy | max discount (optional), hurdle, evidence required, budget | none, 0.00x, yes, none |

## Removed input
The **Promo Guideline** is no longer an input. Its role is replaced by the optional **Decision Policy** (maximum discount, hurdle, evidence requirement, budget). These affect only the *economic recommendation*. Commercial authorization (compliant approval or commercial override) is separate.
