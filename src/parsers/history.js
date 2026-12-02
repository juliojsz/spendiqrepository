// Historical evidence parsers: Weekly Depletion, GSV/NSV, Trade Spend.
import { locateHeader, locateInWorkbook, cell } from './headers.js';
import { num, fraction } from '../util/num.js';
import { cleanId, weekKey, parseDate } from '../domain/keys.js';

const issue = (level, code, msg, ref) => ({ level, code, msg, ref });
const text = (v) => (v == null ? '' : String(v).trim());

// NOTE: "Volume" is deliberately NOT a quantity alias: in the RD depletion export it is the bottle size ("750ml").
const VOL_SPEC = {
  period: ['Fiscal Period Name', 'Fiscal Period', 'Period'], week: ['Calendar Week', 'Week'], customer: ['Point Of Purchase Code', 'Customer_ID', 'Customer ID', 'Customer Code', 'Customer'],
  segment: ['Segment'], sku: ['SKU', 'Internal_SKU', 'Internal SKU', 'Material'], qty: ['Depletion Volume', 'Qty', 'Actual Volume', 'Cases'],
};
export async function parseVolume(wb, fileName = '') {
  const { sheet, rows, headerRow, idx } = await locateInWorkbook(wb, ['Weekly Depletion', 'BW', 'OP12', 'Depletion'], /DEPLETION|BW|OP12|HIST/, VOL_SPEC, ['week', 'customer', 'sku', 'qty']);
  return parseVolumeRows(rows, headerRow, idx, `${fileName}!${sheet}`);
}
const isTotal = (v) => /\b(grand\s+)?total\b/i.test(String(v ?? ''));
export function parseVolumeRows(rows, headerRow, idx, source) {
  const out = [], issues = [];
  let badWeek = 0, blankQty = 0, totals = 0;
  const carry = { period: null, week: null, customer: null }; // pivot exports may leave repeated labels blank
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;
    if ([idx.period, idx.week, idx.customer, idx.sku].some((i) => isTotal(cell(row, i)))) { totals++; continue; }
    for (const k of ['period', 'week', 'customer']) { const v = cell(row, idx[k]); if (v != null && String(v).trim() !== '') carry[k] = v; }
    const sku = cleanId(cell(row, idx.sku)), cust = cleanId(cell(row, idx.customer) ?? carry.customer);
    if (!sku) continue;
    const wk = weekKey(cell(row, idx.week) ?? carry.week);
    const qty = num(cell(row, idx.qty));
    if (wk == null) { badWeek++; continue; }
    if (qty == null) { blankQty++; continue; }
    out.push({ cust, sku, wk, qty, period: text(cell(row, idx.period) ?? carry.period), segment: text(cell(row, idx.segment)) });
  }
  if (totals) issues.push(issue('info', 'VOLUME_TOTAL_ROWS', `${totals} pivot subtotal/total rows ignored.`, source));
  if (badWeek) issues.push(issue('warn', 'VOLUME_WEEK_INVALID', `${badWeek} depletion rows with unreadable week skipped.`, source));
  if (blankQty) issues.push(issue('warn', 'VOLUME_QTY_BLANK', `${blankQty} depletion rows with blank quantity skipped (not treated as zero).`, source));
  return { rows: out, issues, source };
}

const VAL_SPEC = {
  period: ['Fiscal Period Name', 'Fiscal Period', 'Period'], week: ['Calendar Week', 'Week'], customer: ['Point Of Purchase Code', 'Customer_ID', 'Customer ID', 'Customer Code', 'Customer'],
  sku: ['SKU', 'Internal_SKU', 'Material'], gsv: ['Depletion GSV', 'GSV', 'GSV USD'], nsv: ['Depletion NSV', 'NSV', 'NSV USD'],
};
export async function parseValue(wb, fileName = '') {
  const { sheet, rows, headerRow, idx } = await locateInWorkbook(wb, ['Financial History', 'GSV NSV', 'GSV_NSV'], /FINANC|GSV|NSV|HIST/, VAL_SPEC, ['week', 'customer', 'sku', 'gsv', 'nsv']);
  const out = [], issues = [];
  let blanks = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;
    const sku = cleanId(cell(row, idx.sku)), cust = cleanId(cell(row, idx.customer));
    if (!sku && !cust) continue;
    const wk = weekKey(cell(row, idx.week)), gsv = num(cell(row, idx.gsv)), nsv = num(cell(row, idx.nsv));
    if (wk == null || gsv == null || nsv == null) { blanks++; continue; } // F24-style blanks never enter denominators
    out.push({ cust, sku, wk, gsv, nsv, period: text(cell(row, idx.period)) });
  }
  if (blanks) issues.push(issue('info', 'VALUE_BLANK', `${blanks} GSV/NSV rows without values excluded from financial denominators.`, fileName));
  return { rows: out, issues, source: `${fileName}!${sheet}` };
}

// ---------------------------------------------------------------- Weekly Sales History (consolidated)
// One source, grain Customer × SKU × Week: Depletion Volume (physical cases) + Depletion GSV / NSV (configurable scale).
// Compatible with the RD OLAP export headers. Volume and value are emitted as the same structures the engine already uses.
export const SALES_SPEC = {
  fy: ['Fiscal Year Name', 'Fiscal Year', 'Fiscal_Year', 'FY'], period: ['Fiscal Period Name', 'Fiscal Period', 'Fiscal_Period', 'Period'],
  week: ['Calendar Week', 'Week', 'Week_Start', 'Week Start'], customer: ['Point Of Purchase Code', 'Customer_ID', 'Customer ID', 'Customer Code', 'Customer'],
  segment: ['Segment'], sku: ['SKU', 'Internal_SKU', 'Internal SKU', 'Material'], desc: ['Individual Variant', 'Product_Description', 'Product Description', 'Variant'],
  pack: ['Volume', 'Pack', 'Bottle_Size', 'Package Configuration'], market: ['Country Name', 'Market', 'Country'],
  qty: ['Depletion Volume', 'Depletion_Volume'], gsv: ['Depletion GSV', 'Depletion_GSV', 'GSV'], nsv: ['Depletion NSV', 'Depletion_NSV', 'NSV'],
};
export async function parseSales(wb, fileName = '') {
  const { sheet, rows, headerRow, idx } = await locateInWorkbook(wb, ['Weekly Sales History', 'Weekly Sales', 'SALES', 'BW', 'OP12', 'Weekly Depletion'], /SALES|HIST|BW|OP12|DEPLETION/, SALES_SPEC, ['week', 'customer', 'sku', 'qty', 'gsv', 'nsv']);
  return parseSalesRows(rows, headerRow, idx, `${fileName}!${sheet}`);
}
/**
 * Pure: aggregates repeated rows of the same Customer × SKU × Week inside one file (pivot splits), keeps blanks as
 * missing (volume-only weeks such as F24 never enter financial denominators) and returns { volume, value, keys }.
 */
export function parseSalesRows(rows, headerRow, idx, source) {
  const issues = [], cells = new Map();
  let badWeek = 0, totals = 0, noQty = 0, merged = 0;
  const carry = { period: null, week: null, customer: null, fy: null };
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;
    if ([idx.fy, idx.period, idx.week, idx.customer, idx.sku].some((i) => isTotal(cell(row, i)))) { totals++; continue; }
    for (const k of ['period', 'week', 'customer', 'fy']) { const v = cell(row, idx[k]); if (v != null && String(v).trim() !== '') carry[k] = v; }
    const sku = cleanId(cell(row, idx.sku)), cust = cleanId(cell(row, idx.customer) ?? carry.customer);
    if (!sku) continue;
    const wk = weekKey(cell(row, idx.week) ?? carry.week);
    if (wk == null) { badWeek++; continue; }
    const qty = num(cell(row, idx.qty)), gsv = num(cell(row, idx.gsv)), nsv = num(cell(row, idx.nsv));
    if (qty == null && gsv == null && nsv == null) { noQty++; continue; }
    const key = cust + '|' + sku + '|' + wk;
    const z = cells.get(key);
    if (z) { merged++; z.qty = add(z.qty, qty); z.gsv = add(z.gsv, gsv); z.nsv = add(z.nsv, nsv); continue; }
    cells.set(key, { cust, sku, wk, qty, gsv, nsv, period: text(cell(row, idx.period) ?? carry.period), fy: text(cell(row, idx.fy) ?? carry.fy), segment: text(cell(row, idx.segment)), desc: text(cell(row, idx.desc)), pack: text(cell(row, idx.pack)) });
  }
  const volume = [], value = [];
  let volumeOnly = 0;
  for (const z of cells.values()) {
    if (z.qty != null) volume.push({ cust: z.cust, sku: z.sku, wk: z.wk, qty: z.qty, period: z.period, segment: z.segment });
    if (z.gsv != null && z.nsv != null) value.push({ cust: z.cust, sku: z.sku, wk: z.wk, gsv: z.gsv, nsv: z.nsv, period: z.period });
    else volumeOnly++;
  }
  if (badWeek) issues.push(issue('warn', 'SALES_WEEK_INVALID', `${badWeek} sales rows with unreadable week skipped.`, source));
  if (totals) issues.push(issue('info', 'SALES_TOTAL_ROWS', `${totals} pivot subtotal/total rows ignored.`, source));
  if (merged) issues.push(issue('info', 'SALES_ROWS_MERGED', `${merged} repeated Customer × SKU × Week rows in the same file were summed (pivot split).`, source));
  if (volumeOnly) issues.push(issue('info', 'SALES_VALUE_BLANK', `${volumeOnly} Customer × SKU × Week cells have volume but no GSV/NSV; excluded from financial denominators.`, source));
  if (noQty) issues.push(issue('info', 'SALES_EMPTY_ROWS', `${noQty} rows with no volume and no value skipped.`, source));
  return { rows: volume, volume, value, keys: [...cells.keys()], issues, source };
}
const add = (a, b) => (a == null ? b : b == null ? a : a + b);

export const TRADE_SPEC = {
  customer: ['Customer_ID', 'Customer ID'], sku: ['Internal_SKU', 'Internal SKU'], channel: ['Canonical_Channel', 'Channel'], cases: ['Cases_Unique', 'Cases Unique'],
  spend: ['Total_Trade_Spend_DOP', 'Total Trade Spend DOP', 'Spend_DOP'], rate: ['Discount_Rate', 'Discount Rate'], ratePP: ['Raw_Discount_Pct', 'Raw Discount Pct'], date: ['Invoice_Date', 'Invoice Date'],
  period: ['Fiscal_Period', 'Fiscal Period'], material: ['Material'], desc: ['Product_Description'], invoice: ['Invoice_ID', 'Invoice ID'],
  position: ['Invoice_Position', 'Invoice Position'], condition: ['Condition_Code', 'Condition Code'], recordId: ['Record_ID', 'Record ID'], sourceRow: ['Source_Row'],
};
export async function parseTrade(wb, fileName = '') {
  const { sheet, rows, headerRow, idx } = await locateInWorkbook(wb, ['TRADE_SPEND'], /TRADE|SPEND/, TRADE_SPEC, ['spend', 'invoice']);
  return parseTradeRows(rows, headerRow, idx, `${fileName}!${sheet}`);
}
/** Pure: rows → trade records with original sign preserved. */
export function parseTradeRows(rows, headerRow, idx, source) {
  const out = [], issues = [];
  let notDecimal = 0, mismatch = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;
    const spend = num(cell(row, idx.spend));
    if (spend == null) continue;
    const rawDate = cell(row, idx.date);
    const date = parseDate(rawDate);
    out.push({
      cust: cleanId(cell(row, idx.customer)), sku: cleanId(cell(row, idx.sku)) || cleanId(cell(row, idx.material)),
      channelRaw: text(cell(row, idx.channel)), cases: num(cell(row, idx.cases)), spendDop: spend,
      // Discount_Rate is a normalized decimal (0.15); Raw_Discount_Pct is signed percentage points (−15). Never guessed.
      ...(() => {
        const dec = num(cell(row, idx.rate)), pp = num(cell(row, idx.ratePP));
        if (dec != null && Math.abs(dec) > 1) notDecimal++;
        const fromPP = pp == null ? null : Math.abs(pp) / 100;
        const rate = dec != null && Math.abs(dec) <= 1 ? Math.abs(dec) : fromPP;
        if (dec != null && fromPP != null && Math.abs(Math.abs(dec) - fromPP) > 0.0005) mismatch++;
        return { rate, rateRaw: dec, ratePctPoints: pp };
      })(),
      date, wk: date == null ? null : weekKey(rawDate), period: text(cell(row, idx.period)),
      invoice: text(cell(row, idx.invoice)), position: text(cell(row, idx.position)), condition: text(cell(row, idx.condition)),
      recordId: text(cell(row, idx.recordId)), source, sourceRow: r + 1,
    });
  }
  if (notDecimal) issues.push(issue('warn', 'DISCOUNT_RATE_NOT_DECIMAL', `${notDecimal} Discount_Rate values > 1 are not decimal rates; Raw_Discount_Pct (percentage points) used where available.`, source));
  if (mismatch) issues.push(issue('warn', 'DISCOUNT_RATE_MISMATCH', `${mismatch} lines where Discount_Rate ≠ |Raw_Discount_Pct| / 100.`, source));
  return { rows: out, issues, source };
}
