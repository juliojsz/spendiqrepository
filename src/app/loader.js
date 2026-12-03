// Parses all sources (browser or Node) into the `src` structure consumed by createModel.
// Simplified architecture: 7 core inputs (+ optional Promo Memory). No Promo Guideline dependency.
import { openWorkbook } from '../xlsx/reader.js';
import { parsePlanning, parseSku, parseCustomers, parsePrice, parseCogs, parsePromoMemory } from '../parsers/masters.js';
import { parseSales, parseVolume, parseValue, parseTrade } from '../parsers/history.js';

export const SECTIONS = [
  { id: 'planning', title: 'Commercial Planning' },
  { id: 'masters', title: 'Master Data' },
  { id: 'history', title: 'Historical Evidence' },
  { id: 'learning', title: 'Continuous Learning' },
];
export const SOURCES = [
  { id: 'planning', section: 'planning', name: 'Promo Planning Template', role: '1_PROMO_PLAN — promotions per episode (V8: Volume_Unit, quantities in bottles)', required: true },
  { id: 'sku', section: 'masters', name: 'SKU Master', role: 'SKU_MASTER / SKU MAP / BW export — variant, size, Package Configuration', required: true },
  { id: 'customer', section: 'masters', name: 'Customer Channel Master', role: 'CUSTOMER_MASTER — canonical channel per customer', required: true },
  { id: 'price', section: 'masters', name: 'Price Master', role: 'PRICE_MASTER — USD per physical case, effective dates (separate file)', required: true },
  { id: 'cogs', section: 'masters', name: 'COGS Master', role: 'COGS_MASTER — USD per case or per EU (separate, confidential file)', required: true },
  { id: 'memory', section: 'learning', name: 'Promo Memory', role: 'Optional realized iROI from PromoIQ (context only, never infers uplift)', required: false },
];
// history layers: multi-file. `legacy` loaders stay available during the transition.
export const HISTORY = [
  { id: 'sales', section: 'history', name: 'Weekly Sales History', role: 'Customer × SKU × Week: Depletion Volume (physical cases) + Depletion GSV / NSV', parse: parseSales, required: true },
  { id: 'trade', section: 'history', name: 'Trade Spend History', role: 'Signed spend lines (local currency), Cases_Unique, Discount_Rate', parse: parseTrade, required: true },
  { id: 'volume', section: 'history', name: 'Weekly Depletion (legacy)', role: 'Transition only — volume without values', parse: parseVolume, legacy: true },
  { id: 'value', section: 'history', name: 'GSV / NSV (legacy)', role: 'Transition only — values without volume', parse: parseValue, legacy: true },
];

/**
 * @param files { planning:{name,buffer}, ..., history:{ sales:[], trade:[], volume:[], value:[] } }
 * @param opts { inflateRaw, onProgress(pct,label), extraTradeRows? }
 */
export async function loadSources(files, opts = {}) {
  const { inflateRaw, onProgress = () => {} } = opts;
  const missing = SOURCES.filter((s) => s.required && !files[s.id]).map((s) => s.name);
  if (missing.length) throw new Error('Missing required source(s): ' + missing.join(', '));
  const open = (f) => openWorkbook(f.buffer, inflateRaw ? { inflateRaw } : undefined);
  const wrap = async (label, f, fn) => { try { return await fn(await open(f)); } catch (e) { throw new Error(`${label} (${f.name}): ${e.message}`); } };
  const issues = [];
  onProgress(5, 'Customer master…');
  const customers = await wrap('Customer Channel Master', files.customer, parseCustomers);
  onProgress(12, 'Promo plan…');
  const planning = await wrap('Promo Planning', files.planning, parsePlanning);
  onProgress(18, 'SKU master…');
  const sku = await wrap('SKU Master', files.sku, parseSku);
  onProgress(24, 'Price master…');
  const price = await wrap('Price Master', files.price, parsePrice);
  onProgress(30, 'COGS master…');
  const cogs = await wrap('COGS Master', files.cogs, parseCogs);
  let memory = null;
  if (files.memory) {
    try { memory = await wrap('Promo Memory', files.memory, parsePromoMemory); }
    catch (e) { issues.push({ level: 'warn', code: 'MEMORY_SKIPPED', msg: 'Promo Memory skipped: ' + e.message }); }
  }
  const history = { volume: [], trade: [], value: [] };
  const hFiles = files.history || {};
  // de-duplication across files at Customer × SKU × Week (first file wins; overlaps reported, never double counted)
  const seenVol = new Map(), seenVal = new Map();
  const overlap = { volume: 0, value: 0 };
  const take = (arr, seen, kind, rows, fileName) => {
    for (const r of rows) {
      const k = r.cust + '|' + r.sku + '|' + r.wk;
      const prev = seen.get(k);
      if (prev && prev !== fileName) { overlap[kind]++; continue; }
      seen.set(k, fileName);
      arr.push(r);
    }
  };
  let step = 0;
  const total = HISTORY.reduce((s, h) => s + (hFiles[h.id]?.length || 0), 0) || 1;
  const counts = {};
  for (const h of HISTORY) {
    for (const f of hFiles[h.id] || []) {
      onProgress(36 + Math.round((54 * step++) / total), `${h.name}: ${f.name}…`);
      const parsed = await wrap(h.name, f, (wb) => h.parse(wb, f.name));
      issues.push(...parsed.issues);
      counts[h.id] = (counts[h.id] || 0) + (parsed.volume ? parsed.keys.length : parsed.rows.length);
      if (h.id === 'sales') { take(history.volume, seenVol, 'volume', parsed.volume, f.name); take(history.value, seenVal, 'value', parsed.value, f.name); }
      else if (h.id === 'volume') take(history.volume, seenVol, 'volume', parsed.rows, f.name);
      else if (h.id === 'value') take(history.value, seenVal, 'value', parsed.rows, f.name);
      else for (const r of parsed.rows) history.trade.push(r);
    }
  }
  if (overlap.volume || overlap.value) issues.push({ level: 'warn', code: 'SALES_OVERLAP', msg: `Overlapping history across files ignored (first file kept): ${overlap.volume} volume and ${overlap.value} GSV/NSV Customer × SKU × Week cells.` });
  if (!(hFiles.sales?.length) && (hFiles.volume?.length || hFiles.value?.length)) issues.push({ level: 'info', code: 'LEGACY_HISTORY', msg: 'Legacy Weekly Depletion / GSV-NSV loaders used (transition mode). Prefer the consolidated Weekly Sales History.' });
  if (!history.volume.length) issues.push({ level: 'warn', code: 'SALES_MISSING', msg: 'No Weekly Sales History loaded: no economics profiles, baselines or response evidence.' });
  if (opts.extraTradeRows) history.trade.push(...opts.extraTradeRows);
  for (const p of [planning, sku, price, cogs, customers, memory].filter(Boolean)) issues.push(...(p.issues || []));
  const skuIds = new Set(sku.rows.map((s) => s.id));
  for (const p of planning.rows) if (p.material && !skuIds.has(p.material)) issues.push({ level: 'error', code: 'PLAN_SKU_UNKNOWN', msg: `${p.promoId}: SKU ${p.material} not in SKU master` });
  for (const s of skuIds) if (!cogs.map.get(s)?.perEU && cogs.map.get(s)?.perEU !== 0 && !cogs.map.get(s)?.needsPack) issues.push({ level: 'warn', code: 'COGS_MISSING', msg: `SKU ${s}: no COGS — DATA REVIEW (no other SKU's COGS is used).` });
  const fileList = [...SOURCES.map((s) => files[s.id] && `${s.id}:${files[s.id].name}:${files[s.id].buffer.byteLength}`), ...HISTORY.flatMap((h) => (hFiles[h.id] || []).map((f) => `${h.id}:${f.name}:${f.buffer.byteLength}`))].filter(Boolean);
  onProgress(92, 'Building evidence…');
  return { planning, sku, price, cogs, customers, memory, history, historyCounts: counts, issues, files: fileList };
}
