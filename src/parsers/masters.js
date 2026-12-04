// Master-data parsers. Each takes an opened workbook and returns { rows, issues, sheet }.
import { locateHeader, locateInWorkbook, pickSheet, cell } from './headers.js';
import { num, fraction, stableHash } from '../util/num.js';
import { canonicalChannel, cleanId, parseDate, isoDate, duration, euPerCase, normText } from '../domain/keys.js';
import { parseVolumeUnit } from '../domain/units.js';

const issue = (level, code, msg, ref) => ({ level, code, msg, ref });
const text = (v) => (v == null ? '' : String(v).trim());

// ---------------------------------------------------------------- planning
export async function parsePlanning(wb) {
  const sheet = pickSheet(wb.sheetNames, ['1_PROMO_PLAN'], { pattern: /PROMO.?PLAN/ });
  if (!sheet) throw new Error('Promo Planning: sheet "1_PROMO_PLAN" not found.');
  const rows = await wb.readSheet(sheet);
  const spec = {
    promoId: ['Promo_ID', 'Promo ID'], market: ['Market'], fy: ['Fiscal_Year', 'Fiscal Year', 'FY'], period: ['Period'],
    channel: ['Channel'], skuSelection: ['SKU_Selection', 'SKU Selection', 'SKU'], material: ['Material'], brand: ['Brand'],
    start: ['Start_Date', 'Start Date'], end: ['End_Date', 'End Date'], discount: ['Proposed_Discount_%', 'Proposed Discount %', 'Proposed Discount'],
    baseline: ['Baseline_Units', 'Baseline Units', 'Baseline EU'], promoUnits: ['Expected_Promo_Units', 'Expected Promo Units'],
    uplift: ['Expected_Uplift_%', 'Expected Uplift %', 'Expected Uplift'], plannedSpend: ['Planned_Trade_Spend', 'Planned Trade Spend'],
    cannibSku: ['Cannibalized_SKU', 'Cannibalized SKU'], cannib: ['Cannibalization_%', 'Cannibalization %'],
    forward: ['Forward_Buying_Risk', 'Forward Buying Risk'], giveback: ['Giveback_%', 'Giveback %', 'Forward_Buying_%', 'Forward Buying %'],
    mechanic: ['Promo_Mechanic', 'Promo Mechanic', 'Mechanic'], volumeUnit: ['Volume_Unit', 'Volume Unit', 'Baseline_Unit', 'Units_Basis'],
    packMl: ['Pack_ml', 'Pack ML', 'Pack_ML', 'Bottle_Size_ML'], regularPrice: ['Regular_Price_Unit', 'Regular Price Unit'], promoPrice: ['Proposed_Promo_Price', 'Proposed Promo Price'],
    nsvUnit: ['NSV_per_Unit', 'NSV per Unit'], cogsUnit: ['COGS_per_Unit', 'COGS per Unit'],
  };
  const { headerRow, idx } = locateHeader(rows, spec, ['promoId', 'channel', 'skuSelection', 'discount', 'period'], { context: 'Promo Planning' });
  const out = [], issues = [], seen = new Map();
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const c = (k) => cell(row, idx[k]);
    // template rows pre-filled by formulas (Promo_ID / Material = 0, no SKU) are empty, not promotions
    if (!text(c('skuSelection')) && (!cleanId(c('material')) || cleanId(c('material')) === '0')) continue;
    const promoId = text(c('promoId')) || `ROW-${r + 1}`;
    const material = cleanId(c('material')) || (text(c('skuSelection')).match(/\|\s*(\d+)(?:\.0)?\s*$/)?.[1] ?? '');
    const d = duration(c('start'), c('end'));
    const rec = {
      promoId, market: text(c('market')), fy: text(c('fy')), period: text(c('period')).toUpperCase(),
      channelRaw: text(c('channel')), channel: canonicalChannel(c('channel')),
      skuSelection: text(c('skuSelection')), material, brand: text(c('brand')),
      start: isoDate(parseDate(c('start'))), end: isoDate(parseDate(c('end'))), days: d.days, weeks: d.weeks,
      discount: fraction(c('discount')),
      // raw quantities are kept as entered; conversion to EU happens once, in the model, with explicit unit metadata
      baselineQty: num(c('baseline')), promoQty: num(c('promoUnits')),
      volumeUnitRaw: text(c('volumeUnit')), volumeUnit: parseVolumeUnit(c('volumeUnit')), packMl: num(c('packMl')),
      regularPriceUnit: num(c('regularPrice')), promoPriceUnit: num(c('promoPrice')), nsvPerUnit: num(c('nsvUnit')), cogsPerUnit: num(c('cogsUnit')),
      uplift: fraction(c('uplift')), plannedSpend: num(c('plannedSpend')),
      cannibSku: cleanId(c('cannibSku')), cannib: fraction(c('cannib')) ?? 0,
      // Forward_Buying_Risk is a qualitative classification in template V8; a numeric giveback rate only comes from
      // an explicit Giveback_% column (or, for legacy/synthetic files, the "numeric risk = rate" setting in the model)
      forwardRaw: c('forward') == null ? '' : String(c('forward')).trim(), givebackRate: fraction(c('giveback')),
      mechanic: text(c('mechanic')) || 'Discount', sourceRow: r + 1,
    };
    if (c('volumeUnit') != null && String(c('volumeUnit')).trim() && !rec.volumeUnit) issues.push(issue('error', 'VOLUME_UNIT_UNKNOWN', `${promoId}: Volume_Unit "${c('volumeUnit')}" not recognised (use BOTTLES, CASES or EU).`, `row ${r + 1}`));
    // uplift from units is unit-independent (same unit in numerator and denominator)
    if (rec.uplift == null && rec.baselineQty > 0 && rec.promoQty != null) rec.uplift = rec.promoQty / rec.baselineQty - 1;
    if (rec.uplift != null && rec.baselineQty > 0 && rec.promoQty != null && Math.abs(rec.baselineQty * (1 + rec.uplift) - rec.promoQty) > 0.5)
      issues.push(issue('warn', 'UPLIFT_UNITS_MISMATCH', `${promoId}: Expected_Uplift_% and Expected_Promo_Units disagree; uplift % used.`, `row ${r + 1}`));
    if (!rec.channel) issues.push(issue('warn', 'CHANNEL_UNMAPPED', `${promoId}: channel "${rec.channelRaw}" has no canonical mapping.`, `row ${r + 1}`));
    if (rec.days == null) issues.push(issue('warn', 'DATES_INVALID', `${promoId}: start/end dates missing or inverted.`, `row ${r + 1}`));
    if (seen.has(promoId)) issues.push(issue('error', 'DUPLICATE_PROMO_ID', `Promo_ID ${promoId} repeated (rows ${seen.get(promoId)} and ${r + 1}); each occurrence gets a content-based UID suffix.`, `row ${r + 1}`));
    else seen.set(promoId, r + 1);
    out.push(rec);
  }
  // Stable UID (RC2 BUG-01): never the row position. Unique Promo_ID → UID = Promo_ID. A repeated Promo_ID → every occurrence gets
  // a suffix hashed from its content (channel, SKU, period, dates), so re-ordering rows never swaps identities.
  const count = new Map();
  for (const x of out) count.set(x.promoId, (count.get(x.promoId) || 0) + 1);
  const used = new Map();
  for (const x of out) {
    if (count.get(x.promoId) === 1) { x.uid = x.promoId; continue; }
    const base = `${x.promoId}#${stableHash([x.channelRaw, x.material, x.period, x.start, x.end]).slice(0, 6)}`;
    const n = (used.get(base) || 0) + 1; used.set(base, n);
    x.uid = n === 1 ? base : `${base}~${n}`;
    if (n > 1) issues.push(issue('error', 'DUPLICATE_PROMO_ROW', `${x.promoId}: identical duplicate rows (same channel, SKU, period and dates); identity falls back to occurrence order (${x.uid}).`, `row ${x.sourceRow}`));
  }
  return { rows: out, issues, sheet };
}

// ---------------------------------------------------------------- SKU
/** Bottle size in ml from "750ml", "0.75L", "1.0 L", "700 ML", 750 or 0.75 (litres when ≤ 5). */
export function parseSizeMl(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 0 ? (v <= 5 ? Math.round(v * 1000) : v) : null;
  const s = String(v).trim().toUpperCase().replace(',', '.');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(ML|CL|L)?\b/);
  if (!m) return null;
  const x = Number(m[1]), u = m[2] || (x <= 5 ? 'L' : 'ML');
  const ml = u === 'L' ? x * 1000 : u === 'CL' ? x * 10 : x;
  return ml > 0 ? Math.round(ml * 100) / 100 : null;
}
/** Bottles per physical case from "06X01 STANDARD" (6×1), "04X06" (24), "12" or 12. */
export function parseUnitsPerCase(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 0 ? v : null;
  const s = String(v).trim().toUpperCase();
  const m = s.match(/(\d+)\s*X\s*(\d+)/);
  if (m) return Number(m[1]) * Number(m[2]) || null;
  const n = s.match(/^(\d+)/);
  return n && Number(n[1]) > 0 ? Number(n[1]) : null;
}

export async function parseSku(wb) {
  const issues = [];
  const spec = {
    id: ['Internal_SKU', 'SKU', 'Material'], variant: ['Variant', 'Individual Variant'],
    size: ['Bottle_Size_ML', 'Bottle Size ML', 'Volume', 'Size', 'Pack_ml'],
    pack: ['Package Configuration', 'Package_Configuration', 'Bottles_Per_Case', 'Bottles Per Case', 'Units_per_Case', 'Units Per Case'],
  };
  const { sheet, rows, headerRow, idx } = await locateInWorkbook(wb, ['SKU_MASTER', 'SKU MAP'], /SKU/, spec, ['id', 'variant']);
  const mode = sheet.toUpperCase() === 'SKU MAP' ? 'SKU_MAP' : sheet.toUpperCase() === 'SKU_MASTER' ? 'SKU_MASTER' : 'SKU_EXPORT';
  const map = new Map();
  let totals = 0, noPack = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const rawId = cell(row, idx.id);
    if (/\b(grand\s+)?total\b/i.test(String(rawId ?? ''))) { totals++; continue; }
    const id = cleanId(rawId);
    if (!id) continue;
    const variant = text(cell(row, idx.variant));
    const size = parseSizeMl(cell(row, idx.size));
    const bpc = parseUnitsPerCase(cell(row, idx.pack));
    const packRaw = text(cell(row, idx.pack));
    const prev = map.get(id);
    if (prev) {
      if (prev.variant !== variant || prev.size !== size || (prev.bpc != null && bpc != null && prev.bpc !== bpc))
        issues.push(issue('error', 'SKU_CONFLICT', `SKU ${id} has conflicting attributes (variant/size/package); first occurrence kept.`, `row ${r + 1}`));
      continue;
    }
    if (idx.pack >= 0 && bpc == null) noPack++;
    map.set(id, { id, variant, size, bpc, packRaw, euFactor: euPerCase(bpc, size), label: `${variant}${size ? ' ' + size + 'ml' : ''}` });
  }
  if (totals) issues.push(issue('info', 'SKU_TOTAL_ROWS', `${totals} pivot total rows ignored in SKU mapping.`));
  if (noPack) issues.push(issue('warn', 'SKU_PACK_MISSING', `${noPack} SKU(s) without a readable Package Configuration; EU conversion falls back to PRICE_MASTER pack.`));
  return { rows: [...map.values()], issues, sheet, mode };
}

// ---------------------------------------------------------------- customers
export async function parseCustomers(wb) {
  const sheet = pickSheet(wb.sheetNames, ['CUSTOMER_MASTER'], { pattern: /CUSTOMER/ });
  if (!sheet) throw new Error('Customer Channel Master: sheet CUSTOMER_MASTER not found.');
  const rows = await wb.readSheet(sheet);
  const spec = { id: ['Customer_ID', 'Customer ID', 'Point Of Purchase Code'], name: ['Customer_Name', 'Customer Name'], channel: ['Canonical_Channel', 'Canonical Channel', 'Channel'], status: ['Mapping_Status', 'Mapping Status'] };
  const { headerRow, idx } = locateHeader(rows, spec, ['id', 'channel'], { context: 'CUSTOMER_MASTER' });
  const map = new Map(), issues = [], conflicts = new Set();
  let skipped = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const id = cleanId(cell(row, idx.id));
    if (!id) continue;
    const status = text(cell(row, idx.status)).toUpperCase() || 'OBSERVED_UNIQUE';
    const ch = canonicalChannel(cell(row, idx.channel));
    if (status !== 'OBSERVED_UNIQUE' || !ch) { skipped++; continue; }
    if (map.has(id) && map.get(id).channel !== ch) conflicts.add(id);
    map.set(id, { id, name: text(cell(row, idx.name)), channel: ch });
  }
  for (const id of conflicts) {
    map.delete(id);
    issues.push(issue('error', 'CUSTOMER_CONFLICT', `Customer ${id} mapped to multiple channels; treated as unmapped (Total Market only).`));
  }
  if (skipped) issues.push(issue('info', 'CUSTOMER_NOT_MAPPED', `${skipped} customer rows not OBSERVED_UNIQUE or without canonical channel; used for Total Market only.`));
  return { map, rows: [...map.values()], issues, sheet };
}

// ---------------------------------------------------------------- price
export async function parsePrice(wb) {
  const sheet = pickSheet(wb.sheetNames, ['PRICE_MASTER'], { pattern: /PRICE/ });
  if (!sheet) throw new Error('Price List: sheet PRICE_MASTER not found.');
  const rows = await wb.readSheet(sheet);
  const spec = {
    id: ['Internal_SKU', 'SKU'], variant: ['Variant'], size: ['Bottle_Size_ML'], bpc: ['Bottles_Per_Case', 'Bottles Per Case'],
    distributor: ['Distributor_List_Price', 'Distributor List Price'], gsvList: ['Diageo_GSV_List_Price', 'GSV_List_Price', 'GSV List Price'],
    from: ['Effective_From', 'Effective From'], to: ['Effective_To', 'Effective To'], currency: ['Currency'], unit: ['Price_Unit', 'Price Unit'], channel: ['Price_Channel', 'Price Channel'],
  };
  const { headerRow, idx } = locateHeader(rows, spec, ['id', 'distributor'], { context: 'PRICE_MASTER' });
  const out = [], issues = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const id = cleanId(cell(row, idx.id));
    if (!id) continue;
    const currency = text(cell(row, idx.currency)).toUpperCase() || 'USD';
    const unit = text(cell(row, idx.unit)).toUpperCase() || 'CASE';
    const rec = {
      id, variant: text(cell(row, idx.variant)), size: num(cell(row, idx.size)), bpc: num(cell(row, idx.bpc)),
      distributor: num(cell(row, idx.distributor)), gsvList: num(cell(row, idx.gsvList)),
      from: parseDate(cell(row, idx.from)), to: parseDate(cell(row, idx.to)), currency, unit,
      channel: text(cell(row, idx.channel)).toUpperCase() || 'ALL', sourceRow: r + 1,
    };
    rec.euFactor = euPerCase(rec.bpc, rec.size);
    if (currency !== 'USD') issues.push(issue('warn', 'PRICE_CURRENCY', `SKU ${id}: price currency ${currency} — converted with the FX setting.`, `row ${r + 1}`));
    if (!['CASE', 'EU'].includes(unit)) issues.push(issue('error', 'PRICE_UNIT', `SKU ${id}: unsupported price unit ${unit}; row ignored.`, `row ${r + 1}`));
    else out.push(rec);
  }
  return { rows: out, issues, sheet };
}

// ---------------------------------------------------------------- COGS
export async function parseCogs(wb) {
  const sheet = pickSheet(wb.sheetNames, ['COGS_MASTER'], { pattern: /COGS/ });
  if (!sheet) throw new Error('COGS: sheet COGS_MASTER not found.');
  const rows = await wb.readSheet(sheet);
  const spec = { id: ['Internal_SKU', 'SKU'], desc: ['Product_Description'], size: ['Bottle_Size_ML'], euPerCase: ['EU_Per_Case'], perCase: ['COGS_USD_Per_Case'], perEU: ['COGS_USD_Per_EU'], currency: ['Currency'], status: ['Mapping_Status'] };
  const { headerRow, idx } = locateHeader(rows, spec, ['id'], { context: 'COGS_MASTER' });
  if (idx.perEU < 0 && idx.perCase < 0) throw new Error('COGS_MASTER: need COGS_USD_Per_EU or COGS_USD_Per_Case.');
  const map = new Map(), issues = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const id = cleanId(cell(row, idx.id));
    if (!id) continue;
    let perEU = num(cell(row, idx.perEU));
    const perCase = num(cell(row, idx.perCase)), epc = num(cell(row, idx.euPerCase));
    if (perEU == null && perCase != null && epc > 0) perEU = perCase / epc;
    // per-case COGS without EU_Per_Case: converted later in the model with the SKU pack (USD/case ÷ EU/case)
    if (perEU == null && perCase != null && perCase >= 0) { map.set(id, { id, perEU: null, perCase, needsPack: true, sourceRow: r + 1 }); continue; }
    if (perEU != null && perCase != null && epc > 0 && Math.abs(perEU - perCase / epc) > 0.01) issues.push(issue('warn', 'COGS_UNIT_MISMATCH', `SKU ${id}: COGS_USD_Per_EU ${perEU} ≠ COGS_USD_Per_Case ${perCase} ÷ EU_Per_Case ${epc}; per-EU value used.`, `row ${r + 1}`));
    if (perEU == null || perEU < 0) { issues.push(issue('warn', 'COGS_INVALID', `SKU ${id}: COGS missing/negative; SKU will be DATA REVIEW.`, `row ${r + 1}`)); continue; }
    if (map.has(id) && Math.abs(map.get(id).perEU - perEU) > 1e-9) { issues.push(issue('error', 'COGS_CONFLICT', `SKU ${id}: conflicting COGS rows; SKU excluded (DATA REVIEW).`, `row ${r + 1}`)); map.set(id, { id, perEU: null, conflict: true }); continue; }
    map.set(id, { id, perEU, status: text(cell(row, idx.status)), sourceRow: r + 1 });
  }
  return { map, rows: [...map.values()], issues, sheet };
}

// ---------------------------------------------------------------- promo memory (optional evidence)
export async function parsePromoMemory(wb) {
  const sheet = pickSheet(wb.sheetNames, ['Promo Memory'], { pattern: /MEMORY/ });
  if (!sheet) throw new Error('Promo Memory: sheet "Promo Memory" not found.');
  const rows = await wb.readSheet(sheet);
  const spec = { market: ['Market'], fy: ['FY', 'Fiscal_Year'], period: ['Period'], channel: ['Channel'], sku: ['SKU', 'Internal_SKU'], realized: ['Realized iROI'], persistent: ['Persistent iROI'], action: ['Recommended Action'],
    confidence: ['Confidence'], spend: ['Trade Spend USD'], netIncEU: ['Net Incremental EU'] };
  const { headerRow, idx } = locateHeader(rows, spec, ['channel', 'sku'], { context: 'Promo Memory' });
  const out = [], issues = [];
  let notMeasured = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const sku = cleanId(cell(row, idx.sku));
    if (!sku) continue;
    // PromoIQ marks unmeasured economics with Confidence "N.A." but writes 0 in the iROI columns: read those as N.A., never as 0
    const confidence = text(cell(row, idx.confidence)).toUpperCase();
    const measured = !/^N\.?\s*A\.?$/.test(confidence);
    if (!measured) notMeasured++;
    out.push({ market: text(cell(row, idx.market)), fy: text(cell(row, idx.fy)), period: text(cell(row, idx.period)), channel: canonicalChannel(cell(row, idx.channel)), sku,
      realized: measured ? num(cell(row, idx.realized)) : null, persistent: measured ? num(cell(row, idx.persistent)) : null, action: text(cell(row, idx.action)),
      measured, confidence: confidence || null, spend: num(cell(row, idx.spend)), netIncEU: num(cell(row, idx.netIncEU)) });
  }
  if (notMeasured) issues.push(issue('warn', 'MEMORY_NOT_MEASURED', `${notMeasured} Promo Memory row(s) have Confidence "N.A." (economics not measured by PromoIQ); their iROI is read as N.A., not 0.`));
  return { rows: out, issues, sheet };
}
