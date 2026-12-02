// Architecture equivalence: legacy history (Weekly Depletion + GSV/NSV files) vs consolidated Weekly Sales History
// must produce identical evidence and financial results. Also: duplicate files are never double counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadPack, PACK_SETTINGS, PACK_FILES } from '../helpers/pack.js';
import { ROOT, PACK, inflateRaw } from '../helpers/node-xlsx.js';
import { loadSources } from '../../src/app/loader.js';
import { createModel } from '../../src/app/model.js';
import { legacySrc } from './units.test.js';

const FIELDS = ['base', 'vol', 'spend', 'giveback', 'cannibEU', 'promoGP', 'cfGP', 'preGP', 'netGP', 'netIroi', 'gsvTotal', 'nsvTotal', 'incrementalNSV', 'beUplift'];
const same = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)));
function compareModels(mA, mB, label) {
  assert.equal(mA.ev.profiles.size, mB.ev.profiles.size, `${label}: profiles`);
  for (const [k, p] of mA.ev.profiles) { const q = mB.ev.profiles.get(k); assert.ok(q && same(p.gsv, q.gsv) && same(p.other, q.other) && p.weeks === q.weeks, `${label}: profile ${k}`); }
  for (const p of mA.src.planning.rows) {
    const a = mA.evaluate(mA.scenarioFromPlan(p)), b = mB.evaluate(mB.scenarioFromPlan(p));
    for (const f of FIELDS) assert.ok(same(a.result[f], b.result[f]), `${label} ${p.promoId} ${f}: ${a.result[f]} vs ${b.result[f]}`);
    assert.equal(a.decision.action, b.decision.action, `${label} ${p.promoId} decision`);
    assert.equal(a.history.baseline.weeklyEU, b.history.baseline.weeklyEU, `${label} ${p.promoId} clean baseline`);
    assert.deepEqual(a.history.response.points.map((x) => [x.d, x.n, x.median]), b.history.response.points.map((x) => [x.d, x.n, x.median]), `${label} ${p.promoId} response`);
  }
}

test('ARCH-EQ-01 synthetic pack: consolidated Weekly Sales History ≡ legacy depletion + GSV/NSV (30 promotions, all financial fields)', async () => {
  const sales = await loadPack(), legacy = await loadPack({ legacy: true });
  assert.equal(sales.history.volume.length, legacy.history.volume.length);
  assert.equal(sales.history.value.length, legacy.history.value.length);
  compareModels(createModel(sales, PACK_SETTINGS), createModel(legacy, PACK_SETTINGS), 'pack');
});
test('ARCH-EQ-02 unit fixture (5 packs, bottles plan): consolidated ≡ legacy', async () => {
  const D = path.join(ROOT, 'tests/fixtures/units');
  const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(D, n))) });
  const sales = await loadSources({ planning: f('Units_Promo_Plan_V8.xlsx'), sku: f('Units_SKU_Mapping.xlsx'), cogs: f('Units_COGS_Master.xlsx'), price: f('Units_Price_Master.xlsx'), customer: f('Units_Customer_Master.xlsx'), history: { sales: [f('Units_Weekly_Sales_History.xlsx')], trade: [f('Units_Trade_Spend.xlsx')] } }, { inflateRaw });
  const S = { fx: 60, scale: 1, funding: 1, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE' };
  compareModels(createModel(sales, S), createModel(legacySrc, S), 'units');
});
test('ARCH-EQ-03 the same sales file loaded twice is not double counted (overlap reported)', async () => {
  const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(PACK, n))) });
  const files = Object.fromEntries(Object.entries(PACK_FILES).filter(([k]) => k !== 'history').map(([k, v]) => [k, f(v)]));
  const twice = await loadSources({ ...files, history: { sales: [f(PACK_FILES.history.sales[0]), { ...f(PACK_FILES.history.sales[0]), name: 'copy_of_sales.xlsx' }], trade: [f('Trade_Spend_Synthetic.xlsx')] } }, { inflateRaw });
  const once = await loadPack();
  assert.equal(twice.history.volume.length, once.history.volume.length);
  assert.equal(twice.history.value.length, once.history.value.length);
  assert.ok(twice.issues.some((i) => i.code === 'SALES_OVERLAP'));
  const m1 = createModel(twice, PACK_SETTINGS), m2 = createModel(once, PACK_SETTINGS);
  const p = once.planning.rows[2];
  assert.equal(m1.evaluate(m1.scenarioFromPlan(p)).result.netGP, m2.evaluate(m2.scenarioFromPlan(p)).result.netGP);
});
test('ARCH-EQ-04 sales and legacy loaded together: legacy overlap is ignored, not added', async () => {
  const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(PACK, n))) });
  const files = Object.fromEntries(Object.entries(PACK_FILES).filter(([k]) => k !== 'history').map(([k, v]) => [k, f(v)]));
  const both = await loadSources({ ...files, history: { sales: [f('Weekly_Sales_History_Synthetic.xlsx')], volume: [f('Weekly_Depletions_Synthetic.xlsx')], value: [f('GSV_NSV_Synthetic.xlsx')], trade: [f('Trade_Spend_Synthetic.xlsx')] } }, { inflateRaw });
  const once = await loadPack();
  assert.equal(both.history.volume.length, once.history.volume.length);
  assert.equal(both.history.value.length, once.history.value.length);
});
test('ARCH-EQ-05 the application runs without any Promo Guideline input', async () => {
  const src = await loadPack();
  assert.equal(src.guideline, undefined);
  const m = createModel(src, PACK_SETTINGS);
  for (const p of src.planning.rows) { const e = m.evaluate(m.scenarioFromPlan(p)); assert.ok(!('guideline' in e)); assert.ok(!/guideline/i.test(e.decision.reason)); }
});
