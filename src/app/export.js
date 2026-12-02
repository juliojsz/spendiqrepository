// Approved Plan export (SpendIQ → PromoIQ handoff). Header row 1, typed numeric cells,
// percentages as numeric fractions (0.10 = 10%) with % format; ISO dates; USD and EU (9L) units in headers.
import { buildWorkbook } from '../xlsx/writer.js';
import { STATUS, STATUS_LABEL } from './governance.js';

export const ENGINE_VERSION = 'SpendIQ 1.0.0-rc.1';
export const CONTRACT_VERSION = 'SPENDIQ-PROMOIQ-APPROVED-PLAN v2';

export const APPROVED_COLUMNS = [
  ['Promotion ID', 'text', (r) => r.promoId],
  ['SpendIQ UID', 'text', (r) => r.uid],
  ['Market', 'text', (r) => r.scenario.market || ''],
  ['FY', 'text', (r) => r.scenario.fy || ''],
  ['Period', 'text', (r) => r.scenario.period],
  ['Channel', 'text', (r) => r.scenario.channel],
  ['SKU', 'text', (r) => r.scenario.skuId],
  ['Brand', 'text', (r) => r.evaluation.sku?.variant || ''],
  ['Variant', 'text', (r) => r.evaluation.sku?.label || ''],
  ['Size', 'int', (r) => r.evaluation.sku?.size ?? null],
  ['Mechanic', 'text', (r) => r.scenario.mechanic || 'Discount'],
  ['Start Date', 'text', (r) => r.scenario.start || ''],
  ['End Date', 'text', (r) => r.scenario.end || ''],
  ['Duration Days', 'int', (r) => r.evaluation.input.days ?? null],
  ['Duration Weeks', 'dec', (r) => r.evaluation.input.weeks ?? null],
  ['Approved Discount %', 'pct', (r) => r.scenario.discount],
  ['Counterfactual Discount %', 'pct', (r) => r.evaluation.input.cfDiscount],
  ['Guideline Max %', 'pct', (r) => r.evaluation.guideline.depth],
  ['Guideline Status', 'text', (r) => r.evaluation.guideline.status],
  ['Guideline Source', 'text', (r) => r.evaluation.guideline.source || ''],
  ['Recommended Discount %', 'pct', (r) => r.evaluation.opt.best?.d ?? null],
  ['Baseline EU', 'dec', (r) => r.evaluation.result.base],
  ['Baseline Source', 'text', (r) => r.evaluation.input.baselineSource || ''],
  ['Baseline Units (raw)', 'dec', (r) => r.scenario.baselineRaw ?? null],
  ['Baseline Unit (raw)', 'text', (r) => r.scenario.baselineUnit || ''],
  ['Baseline Lineage', 'text', (r) => r.evaluation.input.baselineSource || ''],
  ['Expected Promo Units (raw)', 'dec', (r) => r.scenario.promoRaw ?? null],
  ['Forward Buying Risk (qualitative)', 'text', (r) => r.scenario.forwardRisk || ''],
  ['Expected Uplift %', 'pct', (r) => r.evaluation.input.uplift ?? null],
  ['Uplift Source', 'text', (r) => r.evaluation.upliftSource],
  ['Expected EU', 'dec', (r) => r.evaluation.result.vol],
  ['Expected Incremental EU', 'dec', (r) => r.evaluation.result.inc],
  ['Forward Buying %', 'pct', (r) => r.scenario.forward ?? 0],
  ['Giveback EU', 'dec', (r) => r.evaluation.result.giveback],
  ['Cannibalized SKU', 'text', (r) => r.evaluation.target?.sku?.id || r.scenario.cannibSku || ''],
  ['Cannibalization %', 'pct', (r) => r.scenario.cannib ?? 0],
  ['Cannibalized EU', 'dec', (r) => r.evaluation.result.cannibEU],
  ['Net Incremental EU', 'dec', (r) => r.evaluation.result.netEU],
  ['GSV per EU (USD)', 'money', (r) => r.evaluation.econ.gsv],
  ['Other Deductions per EU (USD)', 'money', (r) => r.evaluation.econ.other],
  ['COGS per EU (USD)', 'money', (r) => r.evaluation.econ.cogs],
  ['Funding Base per EU (USD)', 'money', (r) => r.evaluation.econ.fundingBase],
  ['Economics Tier', 'text', (r) => r.evaluation.econ.tierLabel],
  ['Commercial Planned Spend USD', 'money', (r) => r.scenario.plannedSpend ?? null],
  ['Approved Spend', 'money', (r) => r.evaluation.result.spend], // = modeled spend, USD (PromoIQ alias)
  ['Expected GSV (USD)', 'money', (r) => r.evaluation.result.gsvTotal],
  ['Expected NSV (USD)', 'money', (r) => r.evaluation.result.nsvTotal],
  ['Expected Incremental NSV (USD)', 'money', (r) => r.evaluation.result.incrementalNSV],
  ['Pre-Cannibalization GP (USD)', 'money', (r) => r.evaluation.result.preGP],
  ['Expected GP', 'money', (r) => r.evaluation.result.netGP], // = net incremental GP, USD (PromoIQ alias)
  ['Pre-Cannibalization iROI (x)', 'mult', (r) => r.evaluation.result.preIroi],
  ['Expected iROI', 'mult', (r) => r.evaluation.result.netIroi], // = net iROI, numeric multiple (PromoIQ alias)
  ['Break-even Uplift %', 'pct', (r) => r.evaluation.result.beUplift],
  ['Mode', 'text', (r) => r.evaluation.input.mode],
  ['Decision', 'text', (r) => r.evaluation.decision.action],
  ['Approval Status', 'text', (r) => STATUS_LABEL[r.status].toUpperCase()],
  ['Approval Type', 'text', (r) => (r.approvalType === 'COMMERCIAL_OVERRIDE' ? 'COMMERCIAL OVERRIDE' : r.approvalType === 'COMPLIANT' ? 'COMPLIANT' : '')],
  ['Policy Breaches', 'text', (r) => (r.breaches || []).join(' | ')],
  ['Override Reason', 'text', (r) => r.overrideReason || ''],
  ['Approval Date', 'text', (r) => (r.decidedAt || '').slice(0, 10)],
  ['Approval Timestamp', 'text', (r) => r.decidedAt || ''],
  ['Data Fingerprint', 'text', (r) => r.fingerprint],
  ['Engine Version', 'text', () => ENGINE_VERSION],
  ['Contract Version', 'text', () => CONTRACT_VERSION],
];

export function approvedPlanSheets(records) {
  const cols = APPROVED_COLUMNS.map(([header, type]) => ({ header, type }));
  const toRows = (list) => list.map((r) => APPROVED_COLUMNS.map(([, , f]) => f(r)));
  const approved = records.filter((r) => r.status === STATUS.APPROVED);
  const tests = records.filter((r) => r.status === STATUS.TEST);
  const sheets = [{ name: 'Approved Plan', columns: cols, rows: toRows(approved) }];
  if (tests.length) sheets.push({ name: 'Test Authorized (NOT APPROVED)', columns: cols, rows: toRows(tests) });
  sheets.push({ name: 'Read Me', columns: [{ header: 'Field', type: 'text', width: 34 }, { header: 'Value', type: 'text', width: 100 }], rows: [
    ['Contract', CONTRACT_VERSION], ['Engine', ENGINE_VERSION],
    ['Approved rows', String(approved.length)], ['Commercial overrides (approved outside policy)', String(approved.filter((r) => r.approvalType === 'COMMERCIAL_OVERRIDE').length)], ['Test-authorized rows (separate sheet, not approved)', String(tests.length)],
    ['Spend / GP / iROI', 'Approved Spend = modeled spend (USD); Expected GP = net incremental GP (USD); Expected iROI = net GP / modeled spend'],
    ['Units', 'Volume in EU (9-litre equivalent); money in USD; percentages are numeric fractions (0.10 = 10%) formatted as %; iROI numeric multiple'],
    ['Dates', 'ISO 8601 yyyy-mm-dd, inclusive; duration weeks = days / 7'],
    ['Net GP', 'Promo GP − counterfactual GP − giveback GP − cannibalization GP (target counterfactual margin)'],
    ['Net iROI', 'Net GP / modeled spend; blank when spend is 0 or net GP is not computable'],
    ['Blank cells', 'Unavailable (N.A.), never zero'],
  ] });
  return sheets;
}

export function approvedPlanWorkbook(records, date = new Date()) {
  return buildWorkbook(approvedPlanSheets(records), { title: 'SpendIQ Approved Plan', creator: ENGINE_VERSION, date });
}
