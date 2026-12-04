// SpendIQ RC2 Corporate Pilot (synthetic). Expected results: SpendIQ_RC2_Corporate_Pilot_Synthetic/expected/expected_results.json (plain Python).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, inflateRaw } from './node-xlsx.js';
import { loadSources } from '../../src/app/loader.js';
import { createModel } from '../../src/app/model.js';

export const PILOT = path.join(ROOT, 'SpendIQ_RC2_Corporate_Pilot_Synthetic');
export const PILOT_IN = path.join(PILOT, 'inputs');
export const EXPECTED = JSON.parse(readFileSync(path.join(PILOT, 'expected/expected_results.json'), 'utf8'));
export const PILOT_FILES = {
  planning: 'RC2_Promo_Planning_Template.xlsx', sku: 'RC2_SKU_Master.xlsx', customer: 'RC2_Customer_Channel_Master.xlsx', price: 'RC2_Price_Master.xlsx', cogs: 'RC2_COGS_Master.xlsx', memory: 'RC2_Promo_Memory.xlsx',
  history: { sales: ['RC2_Weekly_Sales_History_FY26_H1.xlsx', 'RC2_Weekly_Sales_History_FY26_H2.xlsx'], trade: ['RC2_Trade_Spend_History.xlsx'] },
};
const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(PILOT_IN, n))) });
let cached;
export async function loadPilot() {
  if (!cached) {
    const files = Object.fromEntries(Object.entries(PILOT_FILES).filter(([k]) => k !== 'history').map(([k, v]) => [k, f(v)]));
    files.history = Object.fromEntries(Object.entries(PILOT_FILES.history).map(([k, v]) => [k, v.map(f)]));
    cached = await loadSources(files, { inflateRaw });
  }
  return cached;
}
export const pilotModel = async (s = {}) => createModel(await loadPilot(), { ...EXPECTED.settings, ...s });
