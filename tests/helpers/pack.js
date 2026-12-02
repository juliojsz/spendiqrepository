import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PACK, inflateRaw } from './node-xlsx.js';
import { loadSources } from '../../src/app/loader.js';
import { createModel } from '../../src/app/model.js';

export const PACK_FILES = {
  planning: 'Promo_Planning_Synthetic.xlsx', sku: 'SKU_Master_Synthetic.xlsx', cogs: 'COGS_Master_Synthetic.xlsx', price: 'Price_Master_Synthetic.xlsx',
  guideline: 'Promo_Guideline_Synthetic.xlsx', customer: 'Customer_Channel_Master_Synthetic.xlsx', memory: 'Promo_Memory_Synthetic.xlsx',
  history: { volume: ['Weekly_Depletions_Synthetic.xlsx'], trade: ['Trade_Spend_Synthetic.xlsx'], value: ['GSV_NSV_Synthetic.xlsx'] },
};
// README settings for the synthetic pack
export const PACK_SETTINGS = { fx: 50, funding: 1, scale: 1, caseUnit: 'PHYSICAL', planUnit: 'EU', forwardMode: 'RATE' }; // synthetic pack: Baseline_Units are EU (9 L packs), numeric giveback
const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(PACK, n))) });
let cached = null;
export async function loadPack(extra = {}) {
  if (!cached || extra.fresh) {
    const files = Object.fromEntries(Object.entries(PACK_FILES).filter(([k]) => k !== 'history').map(([k, v]) => [k, f(v)]));
    files.history = Object.fromEntries(Object.entries(PACK_FILES.history).map(([k, v]) => [k, v.map(f)]));
    cached = await loadSources(files, { inflateRaw });
  }
  return cached;
}
export async function packModel(settings = {}) {
  return createModel(await loadPack(), { ...PACK_SETTINGS, ...settings });
}
