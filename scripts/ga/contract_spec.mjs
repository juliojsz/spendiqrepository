// Approved Plan Contract v3 — technical specification generated from the frozen export definition (APPROVED_COLUMNS) plus documented
// semantics. Fails if any exported field is undocumented. Usage: node scripts/ga/contract_spec.mjs <out.md> <out.json>
import { writeFileSync } from 'node:fs';
import { APPROVED_COLUMNS, CONTRACT_VERSION, ENGINE_VERSION } from '../../src/app/export.js';

const TYPE = { text: 'string', int: 'integer', dec: 'number (decimal)', pct: 'number (fraction, Excel % format)', money: 'number (USD)', mult: 'number (multiple, x)' };
// field → [semantics, unit, nullable (blank = N.A., never 0)]
const S = {
  'Promotion ID': ['Commercial Promo_ID from the planning file (or the lab ID for lab-created scenarios).', '—', 'no'],
  'SpendIQ UID': ['Stable promotion identity. Equals Promo_ID when unique; Promo_ID#<content hash> when the Promo_ID is repeated; SIQ-<period>-<channel>-<sku>-<seq> for lab scenarios. Never a row position. Join key for planned-vs-actual.', '—', 'no'],
  Market: ['Market from the plan.', '—', 'empty string allowed'], FY: ['Fiscal year from the plan (e.g. FY27).', '—', 'empty string allowed'], Period: ['Fiscal period (P01–P12).', '—', 'no'],
  Channel: ['Canonical channel (MODERNO, DDR, SMI, ON TRADE, VENTA DIRECTA, CEB (LS & WHS C/TIENDA)).', '—', 'no'], SKU: ['Internal SKU code.', '—', 'no'],
  Brand: ['NOTE (RC1 semantics, frozen): the SKU Master variant/description — not the plan Brand column.', '—', 'empty string allowed'],
  Variant: ['SKU label (variant + size).', '—', 'empty string allowed'], Size: ['Bottle size.', 'ml', 'yes'], Mechanic: ['Promotion mechanic (default Discount).', '—', 'no'],
  'Start Date': ['Episode start, inclusive.', 'ISO yyyy-mm-dd', 'empty string allowed'], 'End Date': ['Episode end, inclusive.', 'ISO yyyy-mm-dd', 'empty string allowed'],
  'Duration Days': ['Inclusive days between start and end.', 'days', 'yes'], 'Duration Weeks': ['Duration Days / 7.', 'weeks', 'yes'],
  'Approved Discount %': ['Proposed (approved) discount depth.', 'fraction (0.15 = 15 %)', 'no'],
  'Counterfactual Discount %': ['EFFECTIVE counterfactual used by the engine (0 for absolute comparison; habitual or manual value in mode B). Full precision.', 'fraction', 'yes'],
  'Policy Max Discount %': ['Optional Decision Policy cap at decision time.', 'fraction', 'yes'], 'Policy Status': ['NONE (no cap) | WITHIN | EXCEEDS.', '—', 'no'],
  'Recommended Discount %': ['Evidenced optimum depth (max net GP among evidenced depths), if any.', 'fraction', 'yes'],
  'Baseline EU': ['Counterfactual volume of the whole episode (B).', 'EU (9 L)', 'yes'], 'Baseline Source': ['Lineage text of the baseline (plan conversion or clean history × weeks).', '—', 'no'],
  'Baseline Units (raw)': ['Baseline_Units exactly as entered in the plan.', 'plan unit', 'yes'], 'Baseline Unit (raw)': ['Unit of Baseline Units (raw): BOTTLES | PHYSICAL | EU.', '—', 'empty string allowed'],
  'Baseline Lineage': ['Same lineage text as Baseline Source (kept for compatibility).', '—', 'no'], 'Expected Promo Units (raw)': ['Expected_Promo_Units as entered.', 'plan unit', 'yes'],
  'Forward Buying Risk (qualitative)': ['Forward_Buying_Risk text from the plan.', '—', 'empty string allowed'],
  'Expected Uplift %': ['Uplift used by the engine (commercial assumption, or observed median in mode A). SIGNED.', 'fraction', 'yes'],
  'Uplift Source': ['Commercial assumption | observed median at depth | not used (mode D).', '—', 'no'],
  'Expected EU': ['B × (1 + uplift).', 'EU', 'yes'], 'Expected Incremental EU': ['GROSS incremental volume V − B. SIGNED (negative for a volume loss).', 'EU', 'yes'],
  'Forward Buying %': ['Giveback rate applied to POSITIVE incremental volume only.', 'fraction', 'no (0 when none)'], 'Giveback EU': ['max(V − B, 0) × giveback rate.', 'EU', 'yes'],
  'Cannibalized SKU': ['Target SKU of cannibalization.', '—', 'empty string allowed'], 'Cannibalization %': ['Share of positive persistent incremental taken from the target.', 'fraction', 'no (0 when none)'],
  'Cannibalized EU': ['max(persistent, 0) × cannibalization rate.', 'EU', 'yes'], 'Net Incremental EU': ['Persistent incremental − cannibalized EU. SIGNED.', 'EU', 'yes'],
  'GSV per EU (USD)': ['Historical GSV per EU (economics tier source).', 'USD/EU', 'yes'], 'Other Deductions per EU (USD)': ['(GSV − NSV − recorded trade spend) per EU.', 'USD/EU', 'yes'],
  'COGS per EU (USD)': ['COGS per EU of the SKU (CONFIDENTIAL).', 'USD/EU', 'yes'], 'Funding Base per EU (USD)': ['Distributor list price per EU × funding share (CONFIDENTIAL).', 'USD/EU', 'yes'],
  'Economics Tier': ['T1 SKU×Channel | T2 SKU×Market | T3 Validated proxy | T4 DATA REVIEW.', '—', 'no'],
  'Commercial Planned Spend USD': ['Planned_Trade_Spend from the plan (commercial estimate).', 'USD', 'yes'], 'Approved Spend': ['MODELED spend = Expected EU × Funding Base/EU × depth.', 'USD', 'yes'],
  'Expected GSV (USD)': ['Expected EU × GSV/EU.', 'USD', 'yes'], 'Expected NSV (USD)': ['GSV − other deductions − modeled spend.', 'USD', 'yes'],
  'Expected Incremental NSV (USD)': ['Episode NSV − counterfactual NSV.', 'USD', 'yes'], 'Pre-Cannibalization GP (USD)': ['Promo GP − counterfactual GP − giveback GP.', 'USD', 'yes'],
  'Expected GP': ['NET incremental GP (after giveback and cannibalization). SIGNED.', 'USD', 'yes'], 'Pre-Cannibalization iROI (x)': ['Pre-cannibalization GP / modeled spend.', 'x', 'yes'],
  'Expected iROI': ['Net incremental GP / modeled spend (blank when spend = 0).', 'x', 'yes'], 'Break-even Uplift %': ['Exact root of the engine net GP (piecewise; may be NEGATIVE when the depth is below the counterfactual).', 'fraction', 'yes'],
  Mode: ['A | B | C | D.', '—', 'no'], 'Economic Recommendation': ['Engine recommendation at export time (equals the decision snapshot for every APPROVED row): APPROVE | TEST | OPTIMIZE | REDESIGN.', '—', 'no'],
  'Approval Status': ['APPROVED on sheet "Approved Plan"; TEST AUTHORIZED on the separate NOT APPROVED sheet.', '—', 'no'],
  'Approval Type': ['COMPLIANT | COMMERCIAL OVERRIDE (empty on the test sheet).', '—', 'empty string allowed'], 'Policy Breaches': ['Rules not met at approval, " | " separated (overrides only).', '—', 'empty string allowed'],
  'Override Reason': ['Mandatory commercial justification of an override (≥ 20 characters, ≥ 3 words); plain text cell.', '—', 'empty string for compliant rows'],
  'Approval Date': ['Decision date.', 'ISO yyyy-mm-dd', 'no'], 'Approval Timestamp': ['Decision timestamp (UTC).', 'ISO 8601', 'no'],
  'Data Fingerprint': ['Hash of loaded data + settings + scenario (RC1 meaning). Changes whenever inputs, settings or the scenario change; not a decision identifier.', '—', 'no'],
  'Engine Version': ['Producing SpendIQ engine (e.g. SpendIQ 1.0.0).', '—', 'no'], 'Contract Version': ['Always SPENDIQ-PROMOIQ-APPROVED-PLAN v3.', '—', 'no'],
};
const missing = APPROVED_COLUMNS.map(([h]) => h).filter((h) => !S[h]);
const extra = Object.keys(S).filter((h) => !APPROVED_COLUMNS.some(([x]) => x === h));
if (missing.length || extra.length) { console.error('contract spec out of sync', { missing, extra }); process.exit(1); }
const fields = APPROVED_COLUMNS.map(([h, t], i) => ({ position: i + 1, name: h, type: t, valueType: TYPE[t], semantics: S[h][0], unit: S[h][1], nullable: S[h][2] }));
const md = `# SpendIQ Approved Plan — Contract v3 Technical Specification

**Contract:** \`${CONTRACT_VERSION}\` (frozen). **Produced by:** ${ENGINE_VERSION}.
- Generated from the production export definition (\`src/app/export.js → APPROVED_COLUMNS\`).
- Field names, order and types are identical to RC1/RC2 (verified by test CONTRACT-01).

## 1. Workbook structure
| # | Worksheet | Content |
|---|---|---|
| 1 | \`Approved Plan\` | One row per **currently APPROVED** promotion. Header in row 1, typed cells. Always present (header only when empty). |
| 2 | \`Test Authorized (NOT APPROVED)\` | Same 63 columns; TEST AUTHORIZED promotions only. Present only when at least one exists. **Never approved.** |
| 3 | \`Read Me\` | Contract, engine, counts, units, definitions. |

**Excluded from both data sheets:** STALE, REJECTED, DRAFT and ARCHIVED (orphaned) promotions.

## 2. Conventions
- **Units.** Money is USD; volume is EU (9-litre equivalent).
- **Percentages** are numeric **fractions** (0.10 = 10 %) with % number format.
- **iROI** is a numeric multiple.
- **Dates** are ISO 8601.
- **Missing values.** A **blank cell = N.A. (not available), never 0.** Consumers must not coerce blanks to 0.
- **Signed values.** \`Expected Uplift %\`, \`Expected Incremental EU\`, \`Net Incremental EU\`, \`Expected GP\`, \`Expected iROI\` and \`Break-even Uplift %\` can be negative and must be preserved with their sign.
- **Precision.** Full IEEE double precision; nothing is rounded.
- **Text cells** are always strings. No cell is ever a formula, so user text cannot execute.
- **Portfolio iROI** = Σ \`Expected GP\` ÷ Σ \`Approved Spend\` over the eligible rows, never an average of row iROIs.
- **Confidentiality.** \`COGS per EU (USD)\` and \`Funding Base per EU (USD)\` are confidential. Distribute the file accordingly.

## 3. Fields (${fields.length})
| # | Field | Type | Unit | Blank allowed | Semantics |
|---:|---|---|---|---|---|
${fields.map((f) => `| ${f.position} | ${f.name} | ${f.valueType} | ${f.unit} | ${f.nullable} | ${f.semantics.replace(/\|/g, '\\|')} |`).join('\n')}

## 4. Identity and reconciliation rules for consumers
1. **Join key.** \`SpendIQ UID\` is the stable join key. \`Promotion ID\` is the commercial label and may repeat across files.
2. **Approval universe.** Approved promotions are exactly the rows of \`Approved Plan\`. The test sheet is **never** part of the approved plan.
3. **Planned vs actual.** Compare actuals with \`Expected EU\`, \`Approved Spend\` (modeled spend) and \`Expected GP\`. \`Commercial Planned Spend USD\` is the commercial estimate and may legitimately differ from modeled spend.
4. **Comparison basis.** Use \`Counterfactual Discount %\` together with \`Mode\`. A row with a non-zero counterfactual is a **marginal** scenario (vs habitual discount), not an absolute one. Do not pool absolute and marginal iROI.
5. **Versions.** \`Data Fingerprint\` identifies the data, settings and scenario basis. \`Engine Version\` and \`Contract Version\` identify the producer and the format. Reject files whose \`Contract Version\` is not v3.

## 5. Change control
- Any rename, removal, reordering or change of meaning requires a new contract version (v4) agreed between SpendIQ and PromoIQ owners.
- Candidate additions for v4 (**not part of v3**): \`Funding Share\`, \`Economics Confidence\`, \`Counterfactual Source\`, \`Decision Fingerprint\`, more explicit test-authorization metadata, and a \`Decision History\` sheet.
`;
writeFileSync(process.argv[2], md);
writeFileSync(process.argv[3], JSON.stringify({ contract: CONTRACT_VERSION, producer: ENGINE_VERSION, sheets: ['Approved Plan', 'Test Authorized (NOT APPROVED)', 'Read Me'], fields }, null, 1));
console.log(`contract spec: ${fields.length} fields documented`);
