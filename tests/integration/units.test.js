// P0 input-unit contract on the extended synthetic UNIT fixture (5 pack configurations, plan V8 in bottles).
// Expected values come from tests/fixtures/units/expected_units.json, computed independently in Python.
// Also writes the before/after reconciliation (bottles read as cases vs bottles → EU) to evidence/units/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT, inflateRaw } from '../helpers/node-xlsx.js';
import { loadSources } from '../../src/app/loader.js';
import { createModel } from '../../src/app/model.js';
import { portfolio, createRegistry } from '../../src/app/governance.js';

const D = path.join(ROOT, 'tests/fixtures/units');
const f = (n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(D, n))) });
const exp = JSON.parse(readFileSync(path.join(D, 'expected_units.json'), 'utf8'));
const masters = () => ({ planning: f('Units_Promo_Plan_V8.xlsx'), sku: f('Units_SKU_Mapping.xlsx'), cogs: f('Units_COGS_Master.xlsx'), price: f('Units_Price_Master.xlsx'), customer: f('Units_Customer_Master.xlsx') });
const src = await loadSources({ ...masters(), history: { sales: [f('Units_Weekly_Sales_History.xlsx')], trade: [f('Units_Trade_Spend.xlsx')] } }, { inflateRaw });
export const legacySrc = await loadSources({ ...masters(), history: { volume: [f('Units_Weekly_Depletion.xlsx')], value: [f('Units_GSV_NSV.xlsx')], trade: [f('Units_Trade_Spend.xlsx')] } }, { inflateRaw });
const SETTINGS = { fx: exp.fx, scale: exp.scale, funding: 1, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE' };
const after = createModel(src, SETTINGS);
// "before" = the defect: plan bottles interpreted as physical cases (no Volume_Unit, import unit = cases)
const before = createModel({ ...src, planning: { ...src.planning, rows: src.planning.rows.map((r) => ({ ...r, volumeUnit: null, volumeUnitRaw: '' })) } }, { ...SETTINGS, planUnit: 'PHYSICAL' });
const near = (a, b, tol = 1e-6) => a != null && b != null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test('UNITS-FIX-01 plan V8 declares Volume_Unit = Bottles on every row; no import-unit setting needed', () => {
  assert.equal(src.planning.rows.length, 5);
  assert.ok(src.planning.rows.every((r) => r.volumeUnit === 'BOTTLES'));
});
for (const e of exp.rows) {
  test(`UNITS-FIX ${e.promoId} (${e.size_ml} ml × ${e.bottles_per_case}) matches the independent oracle`, () => {
    const p = src.planning.rows.find((r) => r.promoId === e.promoId);
    const ev = after.evaluate(after.scenarioFromPlan(p)), r = ev.result;
    assert.ok(near(r.base, e.baseline_eu), `baseline ${r.base} vs ${e.baseline_eu}`);
    assert.ok(near(r.vol, e.expected_eu), `expected ${r.vol} vs ${e.expected_eu}`);
    assert.ok(near(ev.econ.fundingBase, e.funding_base_per_eu), 'funding base: USD/case ÷ EU/case');
    assert.ok(near(ev.econ.cogs, e.cogs_per_eu), 'COGS: USD/case ÷ EU/case (no EU_Per_Case column)');
    assert.ok(near(ev.econ.gsv, e.gsv_per_eu) && near(ev.econ.other, e.other_per_eu), 'GSV / other deductions per EU from history in physical cases');
    assert.ok(near(r.spend, e.modeled_spend_usd), `spend ${r.spend} vs ${e.modeled_spend_usd}`);
    assert.ok(near(r.netGP, e.net_gp_usd, 1e-6), `net GP ${r.netGP} vs ${e.net_gp_usd}`);
    assert.ok(near(r.spend, ev.input.plannedSpend), 'modeled spend reconciles with commercial planned spend once units are right');
    assert.equal(r.giveback, 0, 'qualitative Forward_Buying_Risk is not a giveback rate');
    assert.match(ev.input.baselineSource, /bottles × [\d,]+ ml ÷ 9000/);
    const b = before.evaluate(before.scenarioFromPlan({ ...p, volumeUnit: null, volumeUnitRaw: '' }));
    assert.ok(near(b.result.base, e.baseline_eu_if_read_as_cases), 'defect reproduced only when bottles are declared as cases');
  });
}
test('UNITS-FIX-REC before/after reconciliation over the same eligible universe', () => {
  const reg = (m, mut) => { const g = createRegistry(); for (const p of src.planning.rows) { const s = m.scenarioFromPlan(mut(p)); g.upsert(s, m.evaluate(s)); } return g.list(); };
  const A = reg(after, (p) => p), B = reg(before, (p) => ({ ...p, volumeUnit: null, volumeUnitRaw: '' }));
  const pa = portfolio(A), pb = portfolio(B);
  assert.equal(pa.validN, 5); assert.equal(pb.validN, 5);
  assert.ok(near(pa.modeledSpend, pa.plannedSpendValid), 'after: Σ modeled spend = Σ planned spend (same universe)');
  const rows = exp.rows.map((e) => {
    const a = A.find((x) => x.promoId === e.promoId).evaluation.result, b = B.find((x) => x.promoId === e.promoId).evaluation.result;
    return { promoId: e.promoId, pack: `${e.bottles_per_case} × ${e.size_ml} ml`, baselineBottles: e.baseline_bottles,
      before: { baselineEU: b.base, expectedEU: b.vol, modeledSpend: b.spend, netGP: b.netGP, netIroi: b.netIroi },
      after: { baselineEU: a.base, expectedEU: a.vol, modeledSpend: a.spend, netGP: a.netGP, netIroi: a.netIroi },
      plannedSpend: e.planned_spend_usd, inflation: b.base / a.base };
  });
  const tot = { before: { modeledSpend: pb.modeledSpend, netGP: pb.netGP, netIroi: pb.netIroi }, after: { modeledSpend: pa.modeledSpend, netGP: pa.netGP, netIroi: pa.netIroi }, plannedSpend: pa.plannedSpendValid, universe: pa.validN };
  mkdirSync(path.join(ROOT, 'evidence/units'), { recursive: true });
  writeFileSync(path.join(ROOT, 'evidence/units/before_after.json'), JSON.stringify({ fixture: 'tests/fixtures/units (synthetic)', settings: SETTINGS, rows, totals: tot }, null, 2));
  const $ = (x) => (x == null ? 'N.A.' : (x < 0 ? '−' : '') + '$' + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 0 }));
  const e2 = (x) => (x == null ? 'N.A.' : x.toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const md = [`# Before / after reconciliation — P0 input-unit fix (synthetic UNIT fixture)`, '',
    `*Before:* plan \`Baseline_Units\` (bottles) interpreted as physical cases. *After:* bottles → EU = bottles × ml / 9000. FX ${exp.fx}, scale ×${exp.scale}, funding 100 %, same eligible universe (${pa.validN}/5 rows).`, '',
    '| Promotion | Pack | Baseline (bottles) | Baseline EU before | Baseline EU after | Inflation | Modeled spend before | Modeled spend after | Planned spend | Net GP before | Net GP after |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...rows.map((r) => `| ${r.promoId} | ${r.pack} | ${r.baselineBottles.toLocaleString('en-US')} | ${e2(r.before.baselineEU)} | ${e2(r.after.baselineEU)} | ${r.inflation.toFixed(2)}× | ${$(r.before.modeledSpend)} | ${$(r.after.modeledSpend)} | ${$(r.plannedSpend)} | ${$(r.before.netGP)} | ${$(r.after.netGP)} |`),
    `| **Total** | | | | | | **${$(tot.before.modeledSpend)}** | **${$(tot.after.modeledSpend)}** | **${$(tot.plannedSpend)}** | **${$(tot.before.netGP)}** | **${$(tot.after.netGP)}** |`, '',
    `Net iROI before ${tot.before.netIroi?.toFixed(3)}x → after ${tot.after.netIroi?.toFixed(3)}x. Financial formulas unchanged; only the input unit normalization changed. After the fix, Σ modeled spend equals Σ commercial planned spend on the same universe.`].join('\n');
  writeFileSync(path.join(ROOT, 'evidence/units/before_after.md'), md + '\n');
});

test('SPEND-REC-01 planned vs modeled spend bridge: sequential effects sum exactly; funding and discount explained; nothing forced', () => {
  const p = src.planning.rows[0];
  const half = createModel(src, { ...SETTINGS, funding: 0.5 });
  const s = { ...half.scenarioFromPlan(p), discount: 0.12 };
  const ev = half.evaluate(s), b = ev.spendBridge;
  assert.ok(Math.abs(b.residualCheck) < 1e-9, 'planned + Σ effects = modeled');
  assert.ok(Math.abs(b.planned - p.plannedSpend) < 1e-9 && Math.abs(b.modeled - ev.result.spend) < 1e-9);
  const fund = b.steps.find((x) => /Funding/.test(x.k)), disc = b.steps.find((x) => /Discount/.test(x.k)), price = b.steps.find((x) => /^Price/.test(x.k));
  assert.ok(Math.abs(fund.v + b.planned * 0.5) < 1e-6, 'funding 50 % halves the commercial estimate');
  assert.ok(disc.v > 0, 'deeper scenario discount increases spend');
  assert.ok(Math.abs(price.v) < 1e-6, 'template price per bottle = distributor price → no price effect');
  assert.notEqual(Math.round(b.modeled), Math.round(b.planned));
});
