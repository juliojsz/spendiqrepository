// Parses all sources (browser or Node) into the `src` structure consumed by createModel.
import { openWorkbook } from '../xlsx/reader.js';
import { parsePlanning, parseSku, parseCustomers, parsePrice, parseCogs, parseGuideline, parsePromoMemory } from '../parsers/masters.js';
import { parseVolume, parseValue, parseTrade } from '../parsers/history.js';

export const SOURCES = [
  { id: 'planning', name: 'Promo Planning Template', role: '1_PROMO_PLAN — planned promotions', required: true },
  { id: 'sku', name: 'SKU Mapping', role: 'SKU_MASTER (or SKU MAP)', required: true },
  { id: 'cogs', name: 'COGS', role: 'COGS_MASTER — USD / EU', required: true },
  { id: 'price', name: 'Price List', role: 'PRICE_MASTER — distributor list price (funding base)', required: true },
  { id: 'guideline', name: 'Promo Guideline', role: 'Descuento … sheets — channel × SKU ceilings', required: true },
  { id: 'customer', name: 'Customer Channel Master', role: 'CUSTOMER_MASTER — canonical channel', required: true },
  { id: 'memory', name: 'Promo Memory', role: 'Optional realized iROI evidence (never infers uplift)', required: false },
];
export const HISTORY = [
  { id: 'volume', name: 'Weekly Depletion', parse: parseVolume },
  { id: 'trade', name: 'Trade Spend', parse: parseTrade },
  { id: 'value', name: 'GSV / NSV', parse: parseValue },
];

/**
 * @param files { planning:{name,buffer}, ..., history:{volume:[{name,buffer}], trade:[], value:[]} }
 * @param opts { inflateRaw, onProgress(pct,label), extraTradeRows? }
 */
export async function loadSources(files, opts = {}) {
  const { inflateRaw, onProgress = () => {} } = opts;
  const missing = SOURCES.filter((s) => s.required && !files[s.id]).map((s) => s.name);
  if (missing.length) throw new Error('Missing required source(s): ' + missing.join(', '));
  const open = (f) => openWorkbook(f.buffer, inflateRaw ? { inflateRaw } : undefined).catch((e) => { throw new Error(`${f.name}: ${e.message}`); });
  const wrap = async (label, f, fn) => { try { return await fn(await open(f)); } catch (e) { throw new Error(`${label} (${f.name}): ${e.message}`); } };
  const issues = [];
  onProgress(5, 'Customer master…');
  const customers = await wrap('Customer Channel Master', files.customer, parseCustomers);
  onProgress(12, 'Promo plan…');
  const planning = await wrap('Promo Planning', files.planning, parsePlanning);
  onProgress(18, 'SKU master…');
  const sku = await wrap('SKU Mapping', files.sku, parseSku);
  onProgress(24, 'Price list…');
  const price = await wrap('Price List', files.price, parsePrice);
  onProgress(30, 'COGS…');
  const cogs = await wrap('COGS', files.cogs, parseCogs);
  onProgress(36, 'Guideline…');
  const guideline = await wrap('Promo Guideline', files.guideline, parseGuideline);
  let memory = null;
  if (files.memory) {
    try { memory = await wrap('Promo Memory', files.memory, parsePromoMemory); }
    catch (e) { issues.push({ level: 'warn', code: 'MEMORY_SKIPPED', msg: 'Promo Memory skipped: ' + e.message }); }
  }
  const history = { volume: [], trade: [], value: [] };
  const hFiles = files.history || {};
  let step = 0;
  const total = HISTORY.reduce((s, h) => s + (hFiles[h.id]?.length || 0), 0) || 1;
  for (const h of HISTORY) {
    for (const f of hFiles[h.id] || []) {
      onProgress(40 + Math.round((50 * step++) / total), `${h.name}: ${f.name}…`);
      const parsed = await wrap(h.name, f, (wb) => h.parse(wb, f.name));
      for (const r of parsed.rows) history[h.id].push(r);
      issues.push(...parsed.issues);
    }
  }
  if (opts.extraTradeRows) history.trade.push(...opts.extraTradeRows);
  for (const p of [planning, sku, price, cogs, guideline, customers]) issues.push(...(p.issues || []));
  const skuIds = new Set(sku.rows.map((s) => s.id));
  for (const p of planning.rows) if (p.material && !skuIds.has(p.material)) issues.push({ level: 'error', code: 'PLAN_SKU_UNKNOWN', msg: `${p.promoId}: SKU ${p.material} not in SKU master` });
  for (const s of skuIds) if (!cogs.map.get(s)?.perEU && cogs.map.get(s)?.perEU !== 0) issues.push({ level: 'warn', code: 'COGS_MISSING', msg: `SKU ${s}: no COGS — DATA REVIEW (no other SKU's COGS is used).` });
  const fileList = [...SOURCES.map((s) => files[s.id] && `${s.id}:${files[s.id].name}:${files[s.id].buffer.byteLength}`), ...HISTORY.flatMap((h) => (hFiles[h.id] || []).map((f) => `${h.id}:${f.name}:${f.buffer.byteLength}`))].filter(Boolean);
  onProgress(92, 'Building evidence…');
  return { planning, sku, price, cogs, guideline, customers, memory, history, issues, files: fileList };
}
