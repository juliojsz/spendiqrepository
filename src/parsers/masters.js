// Master-data parsers. Each takes an opened workbook and returns { rows, issues, sheet }.
import { locateHeader, locateInWorkbook, pickSheet, cell } from './headers.js';
import { num, fraction } from '../util/num.js';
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
    if (seen.has(promoId)) issues.push(issue('error', 'DUPLICATE_PROMO_ID', `Promo_ID ${promoId} repeated (rows ${seen.get(promoId)} and ${r + 1}); second occurrence suffixed.`, `row ${r + 1}`));
    rec.uid = seen.has(promoId) ? `${promoId}#${r + 1}` : promoId;
    seen.set(promoId, r + 1);
    out.push(rec);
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

// ---------------------------------------------------------------- guideline
/**
 * Parses "Descuento <event>" / "Escalonados <event>" grids. Supports both layouts:
 *  - simple: product label directly above each "Desc Max" column;
 *  - RD chart: product blocks (List/Retail Price | Promo Price | Desc Max …) with the product label at the
 *    block start in a label row above the header; several header sections per sheet; negative Desc Max (−0.08 = 8 %).
 * Notes such as "*Solo aplica del día 17 al 26" are kept as the rule's validity text.
 */
const HEADER_WORDS = /^(DESC MAX|PROMO PRICE|LIST PRICE|RETAIL PRICE|UNIDAD|CANTIDAD|SELL (IN|OUT) CHANNELS|CHANNEL|BOTELLA|CAJA)$|^(LIST|RETAIL|PROMO) PRICE/;
export async function parseGuideline(wb) {
  const rules = [], issues = [], sheets = [];
  for (const name of wb.sheetNames) {
    const up = name.toUpperCase().trim();
    if (!/^(DESCUENTO|ESCALONADOS)/.test(up)) continue;
    const event = up.replace(/^DESCUENTOS?\s*/, '').replace(/^ESCALONADOS\s*/, 'ESCALONADO ').trim() || 'REGULAR';
    const rows = await wb.readSheet(name);
    sheets.push(name);
    const isHeaderRow = (r) => (rows[r] || []).some((v) => normText(v) === 'DESC MAX');
    // a data row: a channel in column A with numbers to the right (label search must not cross it)
    const isDataRow = (r) => { const R = rows[r] || []; return R.slice(2).some((v) => typeof v === 'number'); };
    let prevProducts = new Map(); // DESC MAX column → product of the previous section (sections repeat the grid without labels)
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const maxCols = row.map((v, i) => (normText(v) === 'DESC MAX' ? i : -1)).filter((i) => i >= 0);
      if (!maxCols.length) continue;
      // label row: nearest row above that is not a header row and holds a product label in the block range
      const okLabel = (v) => v != null && typeof v === 'string' && v.trim() && !HEADER_WORDS.test(normText(v)) && !v.trim().startsWith('*');
      const labelFor = (ci, prev, single) => {
        const lo = Math.max(1, prev + 1);
        for (let lr = r - 1; lr >= Math.max(0, r - 8); lr--) {
          if (isHeaderRow(lr) || isDataRow(lr)) break;
          const L = rows[lr] || [];
          for (let c = lo; c <= ci; c++) if (okLabel(L[c])) return L[c].trim();
          // single-product sheets put the product name alone in column A (e.g. "SMICE" above the grid)
          if (single && okLabel(L[0]) && L.slice(1).every((v) => v == null || v === '')) return L[0].trim();
        }
        return prevProducts.get(ci) || '';
      };
      let validity = '';
      for (let lr = r - 1; lr >= 0; lr--) { const v = (rows[lr] || [])[0]; if (typeof v === 'string' && v.trim().startsWith('*')) { validity = v.trim().replace(/^\*+/, ''); break; } if (lr < r - 12) break; }
      const products = maxCols.map((ci, k) => labelFor(ci, k ? maxCols[k - 1] : 0, maxCols.length === 1));
      prevProducts = new Map(maxCols.map((ci, k) => [ci, products[k]]));
      for (let rr = r + 1; rr < rows.length; rr++) {
        const cr = rows[rr] || [];
        const chRaw = cr[0];
        if (chRaw == null || String(chRaw).trim() === '' || isHeaderRow(rr)) break;
        const channel = canonicalChannel(chRaw);
        let any = false;
        maxCols.forEach((ci, k) => {
          const product = products[k];
          const raw = fraction(cr[ci]);
          if (!product || raw == null) return;
          const depth = Math.abs(raw); // RD chart stores the maximum discount as a negative price change
          any = true;
          rules.push({ event, channel, channelRaw: text(chRaw), product, productKey: normText(product), depth, unit: text(cr[1]), validity, source: `${name}!R${rr + 1}C${ci + 1}`, validFrom: null, validTo: null, kind: event === 'REGULAR' ? 'REGULAR' : 'SEASONAL' });
        });
        if (any && !channel) issues.push(issue('warn', 'GUIDELINE_CHANNEL', `Guideline channel "${chRaw}" not canonical; its rules are unusable.`, `${name}!R${rr + 1}`));
      }
    }
  }
  if (!sheets.length) throw new Error('Promo Guideline: no "Descuento …" / "Escalonados …" sheet found.');
  if (!rules.length) issues.push(issue('error', 'GUIDELINE_EMPTY', 'No guideline rules could be read (no "Desc Max" values with a product label).'));
  return { rules, issues, sheets };
}

// Product-label → SKU matching for guideline charts that use short names ("B&W 700ML", "OP 18", "BUCH 12").
const BRAND_ALIASES = [[/\bB\s*&\s*W\b/g, 'BLACK WHITE'], [/\bJW\b/g, 'JOHNNIE WALKER'], [/\bOP\b/g, 'OLD PARR'], [/\bBUCH\b/g, 'BUCHANANS'], [/\bDJ\b/g, 'DON JULIO'], [/\bSMICE\b/g, 'SMIRNOFF ICE']];
const STOP = new Set(['ML', 'L', 'CL', 'LT', 'THE', 'DE', 'AND']);
export function productTokens(label) {
  let s = String(label ?? '').toUpperCase().replace(/[’']/g, '');
  for (const [re, rep] of BRAND_ALIASES) s = s.replace(re, rep);
  const size = parseSizeMl((s.match(/(\d+(?:[.,]\d+)?)\s*(ML|CL|LT?)\b/) || [])[0]);
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(ML|CL|LT?)\b/g, ' ');
  const tokens = s.replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter((t) => t && !STOP.has(t));
  return { tokens, size };
}
/** For each SKU, the most specific matching guideline product label(s). Returns Map productLabel → Set(skuId). */
export function matchGuidelineProducts(labels, skus) {
  const out = new Map(labels.map((l) => [l, new Set()]));
  const lt = labels.map((l) => [l, productTokens(l)]);
  for (const s of skus) {
    const vt = productTokens(`${s.variant}`).tokens;
    const has = (t) => vt.some((v) => v === t || (t.length >= 4 && v.startsWith(t)));
    const hits = lt.filter(([, p]) => p.tokens.length && p.tokens.every(has) && (p.size == null || s.size == null || Math.abs(p.size - s.size) < 1));
    if (!hits.length) continue;
    const best = Math.max(...hits.map(([, p]) => p.tokens.length + (p.size != null ? 0.5 : 0)));
    for (const [l, p] of hits) if (p.tokens.length + (p.size != null ? 0.5 : 0) === best) out.get(l).add(s.id);
  }
  return out;
}

// ---------------------------------------------------------------- promo memory (optional evidence)
export async function parsePromoMemory(wb) {
  const sheet = pickSheet(wb.sheetNames, ['Promo Memory'], { pattern: /MEMORY/ });
  if (!sheet) throw new Error('Promo Memory: sheet "Promo Memory" not found.');
  const rows = await wb.readSheet(sheet);
  const spec = { market: ['Market'], fy: ['FY', 'Fiscal_Year'], period: ['Period'], channel: ['Channel'], sku: ['SKU', 'Internal_SKU'], realized: ['Realized iROI'], persistent: ['Persistent iROI'], action: ['Recommended Action'] };
  const { headerRow, idx } = locateHeader(rows, spec, ['channel', 'sku'], { context: 'Promo Memory' });
  const out = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const sku = cleanId(cell(row, idx.sku));
    if (!sku) continue;
    out.push({ market: text(cell(row, idx.market)), fy: text(cell(row, idx.fy)), period: text(cell(row, idx.period)), channel: canonicalChannel(cell(row, idx.channel)), sku, realized: num(cell(row, idx.realized)), persistent: num(cell(row, idx.persistent)), action: text(cell(row, idx.action)) });
  }
  return { rows: out, issues: [], sheet };
}
