// Historical evidence parsers: Weekly Depletion, GSV/NSV, Trade Spend.
import { locateHeader, pickSheet, cell } from './headers.js';
import { num, fraction } from '../util/num.js';
import { cleanId, weekKey, parseDate } from '../domain/keys.js';

const issue = (level, code, msg, ref) => ({ level, code, msg, ref });
const text = (v) => (v == null ? '' : String(v).trim());

// NOTE: "Volume" is deliberately NOT a quantity alias: in the RD depletion export it is the bottle size ("750ml").
const VOL_SPEC = {
  period: ['Fiscal Period Name', 'Fiscal Period', 'Period'], week: ['Calendar Week', 'Week'], customer: ['Point Of Purchase Code', 'Customer_ID', 'Customer ID', 'Customer Code'],
  segment: ['Segment'], sku: ['SKU', 'Internal_SKU', 'Internal SKU', 'Material'], qty: ['Depletion Volume', 'Qty', 'Actual Volume', 'Cases'],
};
export async function parseVolume(wb, fileName = '') {
  const sheet = pickSheet(wb.sheetNames, ['Weekly Depletion', 'BW', 'OP12', 'Depletion'], { pattern: /DEPLETION/ }) || wb.sheetNames[0];
  const rows = await wb.readSheet(sheet);
  const { headerRow, idx } = locateHeader(rows, VOL_SPEC, ['week', 'customer', 'sku', 'qty'], { context: `Weekly Depletion (${fileName})` });
  return parseVolumeRows(rows, headerRow, idx, `${fileName}!${sheet}`);
}
export function parseVolumeRows(rows, headerRow, idx, source) {
  const out = [], issues = [];
  let badWeek = 0, blankQty = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) continue;
    const sku = cleanId(cell(row, idx.sku)), cust = cleanId(cell(row, idx.customer));
    if (!sku && !cust) continue;
    const wk = weekKey(cell(row, idx.week));
    const qty = num(cell(row, idx.qty));
    if (wk == null) { badWeek++; continue; }
    if (qty == null) { blankQty++; continue; }
    out.push({ cust, sku, wk, qty, period: text(cell(row, idx.period)), segment: text(cell(row, idx.segment)) });
  }
  if (badWeek) issues.push(issue('warn', 'VOLUME_WEEK_INVALID', `${badWeek} depletion rows with unreadable week skipped.`, source));
  if (blankQty) issues.push(issue('warn', 'VOLUME_QTY_BLANK', `${blankQty} depletion rows with blank quantity skipped (not treated as zero).`, source));
  return { rows: out, issues, source };
}

const VAL_SPEC = {
  period: ['Fiscal Period Name', 'Fiscal Period', 'Period'], week: ['Calendar Week', 'Week'], customer: ['Point Of Purchase Code', 'Customer_ID', 'Customer ID', 'Customer Code'],
  sku: ['SKU', 'Internal_SKU', 'Material'], gsv: ['Depletion GSV', 'GSV', 'GSV USD'], nsv: ['Depletion NSV', 'NSV', 'NSV USD'],
};
export async function parseValue(wb, fileName = '') {
  const sheet = pickSheet(wb.sheetNames, ['Financial History', 'GSV NSV', 'GSV_NSV'], { pattern: /FINANC|GSV/ }) || wb.sheetNames[0];
  const rows = await wb.readSheet(sheet);
  const { headerRow, idx } = locateHeader(rows, VAL_SPEC, ['week', 'customer', 'sku', 'gsv', 'nsv'], { context: `GSV/NSV (${fileName})` });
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

export const TRADE_SPEC = {
  customer: ['Customer_ID', 'Customer ID'], sku: ['Internal_SKU', 'Internal SKU'], channel: ['Canonical_Channel', 'Channel'], cases: ['Cases_Unique', 'Cases Unique'],
  spend: ['Total_Trade_Spend_DOP', 'Total Trade Spend DOP', 'Spend_DOP'], rate: ['Discount_Rate', 'Discount Rate'], date: ['Invoice_Date', 'Invoice Date'],
  period: ['Fiscal_Period', 'Fiscal Period'], material: ['Material'], desc: ['Product_Description'], invoice: ['Invoice_ID', 'Invoice ID'],
  position: ['Invoice_Position', 'Invoice Position'], condition: ['Condition_Code', 'Condition Code'], recordId: ['Record_ID', 'Record ID'], sourceRow: ['Source_Row'],
};
export async function parseTrade(wb, fileName = '') {
  const sheet = pickSheet(wb.sheetNames, ['TRADE_SPEND'], { pattern: /TRADE/ }) || wb.sheetNames[0];
  const rows = await wb.readSheet(sheet);
  const { headerRow, idx } = locateHeader(rows, TRADE_SPEC, ['spend', 'invoice'], { context: `Trade Spend (${fileName})` });
  return parseTradeRows(rows, headerRow, idx, `${fileName}!${sheet}`);
}
/** Pure: rows → trade records with original sign preserved. */
export function parseTradeRows(rows, headerRow, idx, source) {
  const out = [], issues = [];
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
      rate: fraction(cell(row, idx.rate)), date, wk: date == null ? null : weekKey(rawDate), period: text(cell(row, idx.period)),
      invoice: text(cell(row, idx.invoice)), position: text(cell(row, idx.position)), condition: text(cell(row, idx.condition)),
      recordId: text(cell(row, idx.recordId)), source, sourceRow: r + 1,
    });
  }
  return { rows: out, issues, source };
}
