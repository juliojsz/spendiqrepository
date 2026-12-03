// Synthetic Testing Pack V2 (golden certification datasets). Settings and expectations come from expected_golden.json,
// which generate_v2.py computes independently (plain Python, methodology formulas) — no SpendIQ code involved.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, inflateRaw } from './node-xlsx.js';
import { loadSources } from '../../src/app/loader.js';
import { createModel } from '../../src/app/model.js';

export const PACK_V2 = path.join(ROOT, 'SpendIQ_Synthetic_Testing_Pack_V2');
export const GOLDEN = JSON.parse(readFileSync(path.join(PACK_V2, 'expected_golden.json'), 'utf8'));
export const V2_FILES = {
  planning: 'Promo_Planning_V2.xlsx', sku: 'SKU_Master_V2.xlsx', customer: 'Customer_Channel_Master_V2.xlsx',
  price: 'Price_Master_V2.xlsx', cogs: 'COGS_Master_V2.xlsx', memory: 'Promo_Memory_V2.xlsx',
  history: { sales: ['Weekly_Sales_History_V2_H1.xlsx', 'Weekly_Sales_History_V2_H2.xlsx'], trade: ['Trade_Spend_V2.xlsx'] },
};
export const V2_SETTINGS = GOLDEN.settings;
const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(PACK_V2, n))) });
let cached = null;
export async function loadPackV2() {
  if (!cached) {
    const files = Object.fromEntries(Object.entries(V2_FILES).filter(([k]) => k !== 'history').map(([k, v]) => [k, f(v)]));
    files.history = Object.fromEntries(Object.entries(V2_FILES.history).map(([k, v]) => [k, v.map(f)]));
    cached = await loadSources(files, { inflateRaw });
  }
  return cached;
}
export async function modelV2(settings = {}) {
  return createModel(await loadPackV2(), { ...V2_SETTINGS, ...settings });
}
