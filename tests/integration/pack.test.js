// Full pipeline on the real synthetic workbooks (README settings: FX 50, funding 100%, scale 1, physical cases).
import test from 'node:test';
import assert from 'node:assert/strict';
import { packModel, loadPack } from '../helpers/pack.js';
import { sheetObjects } from '../helpers/node-xlsx.js';
import { createModel } from '../../src/app/model.js';

const TOL = 0.01; // USD
const m = await packModel();
const gold = await sheetObjects('Expected_Results.xlsx', 'Golden Absolute');
const evals = new Map(m.src.planning.rows.map((p) => [p.promoId, m.evaluate(m.scenarioFromPlan(p))]));
const near = (a, b) => (b == null ? a == null : a != null && Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b)) / 100 + TOL);

test('all sources parsed with expected row counts (manifest.json)', () => {
  const s = m.src;
  assert.equal(s.planning.rows.length, 30); assert.equal(s.sku.rows.length, 30); assert.equal(s.customers.rows.length, 100);
  assert.equal(s.price.rows.length, 30); assert.equal(s.cogs.rows.length, 29); assert.equal(s.history.volume.length, 56160);
  assert.equal(s.history.value.length, 36192); assert.equal(s.history.trade.length, 16920); assert.equal(s.memory.rows.length, 30);
  assert.equal(s.guideline.rules.length, 180);
});
for (const g of gold) {
  test(`historical engine reproduces oracle ${g['Promotion ID']}`, () => {
    const e = evals.get(g['Promotion ID']), r = e.result;
    for (const [k, exp] of [['vol', 'Expected EU'], ['spend', 'Spend USD'], ['giveback', 'Giveback EU'], ['cannibEU', 'Cannibal EU'], ['preGP', 'Pre-cannibal GP USD'], ['netGP', 'Net GP USD'], ['netIroi', 'Net iROI']])
      assert.ok(near(r[k], g[exp]), `${k}: expected ${g[exp]}, got ${r[k]}`);
    assert.equal(e.input.days, 28);
    assert.equal(r.base, 1000);
    if (e.reconError != null) assert.ok(e.reconError < 1e-6);
  });
}
test('economics derived from history equal the oracle inputs (GSV 120, other 10, COGS 60, funding 100, target GP 50)', () => {
  for (const [id, e] of evals) {
    if (['TEST-029'].includes(id)) continue;
    assert.ok(Math.abs(e.econ.gsv - 120) < 1e-9 && Math.abs(e.econ.other - 10) < 1e-9, id);
    assert.equal(e.econ.fundingBase, 100);
    if (e.target?.valid) assert.ok(Math.abs(e.target.margin - 50) < 1e-9);
  }
});
test('missing financial history → tier 4 DATA REVIEW but spend still modeled (TEST-029)', () => {
  const e = evals.get('TEST-029');
  assert.equal(e.econ.tier, 4); assert.equal(e.decision.action, 'DATA REVIEW'); assert.equal(e.result.spend, 13500); assert.equal(e.result.netGP, null);
});
test('missing COGS stays visible as DATA REVIEW, no other SKU COGS used (TEST-030)', () => {
  const e = evals.get('TEST-030');
  assert.equal(e.econ.cogs, null); assert.equal(e.decision.action, 'DATA REVIEW'); assert.equal(e.result.preGP, null);
});
test('cannibalization without target: pre-cannib GP kept, net N.A., approval blocked (TEST-005)', () => {
  const e = evals.get('TEST-005');
  assert.equal(e.result.preGP, -15000); assert.equal(e.result.netGP, null); assert.equal(e.decision.action, 'DATA REVIEW');
});
test('zero spend → iROI N.A. (TEST-001, TEST-006)', () => {
  for (const id of ['TEST-001', 'TEST-006']) { assert.equal(evals.get(id).result.spend, 0); assert.equal(evals.get(id).result.netIroi, null); }
});
test('above-guideline depth → OPTIMIZE (25% vs 20% ceiling)', () => {
  for (const id of ['TEST-010', 'TEST-015', 'TEST-020', 'TEST-025']) assert.equal(evals.get(id).decision.action, 'OPTIMIZE', id);
});
test('APPROVE only where the commercial uplift is evidenced in history and net iROI clears hurdle', () => {
  const approve = [...evals].filter(([, e]) => e.decision.action === 'APPROVE').map(([id]) => id);
  assert.deepEqual(approve, ['TEST-003', 'TEST-008', 'TEST-018', 'TEST-023']);
  for (const id of approve) { const e = evals.get(id); assert.ok(e.support.supported); assert.ok(e.result.netIroi >= 0); }
});
test('habitual discount SKU: clean baseline not identifiable, flagged as habitual (kind 1, TEST-002)', () => {
  const b = evals.get('TEST-002').history.baseline;
  assert.equal(b.habitual, true); assert.equal(b.weeklyEU, null);
});
test('baseline has no temporal leakage: future weeks cannot change it', () => {
  const p = m.src.planning.rows.find((x) => x.promoId === 'TEST-003');
  const early = m.evaluate({ ...m.scenarioFromPlan(p), start: '2025-01-06', end: '2025-02-02' });
  const src = m.src;
  const poisoned = { ...src, history: { ...src.history, volume: [...src.history.volume, ...src.history.volume.filter((v) => v.wk > 20100).map((v) => ({ ...v, qty: v.qty * 50 }))] } };
  const m2 = createModel(poisoned, m.settings);
  const late = m2.evaluate({ ...m2.scenarioFromPlan(p), start: '2025-01-06', end: '2025-02-02' });
  assert.equal(late.history.baseline.weeklyEU, early.history.baseline.weeklyEU);
  assert.deepEqual(late.history.response.points.map((x) => x.median), early.history.response.points.map((x) => x.median));
});
test('wrong GSV/NSV scale is detectable (K USD on absolute data inflates GSV/EU ×1000)', async () => {
  const k = createModel(await loadPack(), { ...m.settings, scale: 1000 });
  const e = k.evaluate(k.scenarioFromPlan(m.src.planning.rows[2]));
  assert.ok(e.econ.gsv > 100000);
  assert.equal(k.scaleCheck.status, 'SUSPECT');
  assert.equal(m.scaleCheck.status, 'OK');
});
test('FX and funding move spend/economics consistently', async () => {
  const f = createModel(await loadPack(), { ...m.settings, funding: 0.5 });
  const e = f.evaluate(f.scenarioFromPlan(m.src.planning.rows[2]));
  assert.equal(e.result.spend, 6500); assert.equal(e.econ.other, 10); // history trade spend is recorded spend, not re-scaled by funding
});
test('trade reconciliation on full file: no duplicates, all mapped, net = gross', () => {
  assert.equal(m.trade.duplicates.length, 0); assert.equal(m.trade.reversalsDop, 0); assert.equal(m.trade.unmappedNetDop, 0);
  // independent: Σ spend USD / Σ (cases × 100 USD list price)
  const recs = m.trade.records;
  const indep = recs.reduce((a, r) => a + r.spendDop / 50, 0) / recs.reduce((a, r) => a + r.cases * 100, 0);
  assert.ok(Math.abs(m.trade.effectiveDiscount - indep) < 1e-12);
  assert.ok(m.trade.effectiveDiscount < m.trade.maxDiscountRate);
});
test('performance: 30 evaluations < 2 s', () => {
  const t = performance.now();
  for (const p of m.src.planning.rows) m.evaluate(m.scenarioFromPlan(p));
  assert.ok(performance.now() - t < 2000);
});

test('blank plan baseline falls back to clean history × duration, labelled (no arbitrary value)', () => {
  const p = m.src.planning.rows.find((x) => x.promoId === 'TEST-003');
  const e = m.evaluate({ ...m.scenarioFromPlan(p), baselineEU: null });
  assert.equal(e.result.base, e.history.baseline.weeklyEU * 4);
  assert.match(e.input.baselineSource, /^Clean history/);
  const h = m.evaluate({ ...m.scenarioFromPlan(m.src.planning.rows.find((x) => x.promoId === 'TEST-002')), baselineEU: null });
  assert.equal(h.result.base, null); // habitual SKU: no clean baseline → stays N.A.
  assert.match(h.input.baselineSource, /^N\.A\./);
});

test('cannibalized SKU accepted as code, "Label | code" or exact label; specific reasons otherwise', () => {
  const p = m.scenarioFromPlan(m.src.planning.rows.find((x) => x.promoId === 'TEST-013'));
  for (const ref of ['990014', 'Fictional Brand 14 | 990014', '990014.0', 'Fictional Brand 14 1000ml'])
    assert.equal(m.evaluate({ ...p, cannibSku: ref }).target.sku?.id, '990014', ref);
  assert.match(m.evaluate({ ...p, cannibSku: '' }).target.reason, /blank/);
  assert.match(m.evaluate({ ...p, cannibSku: '123456' }).target.reason, /not found/);
  assert.match(m.evaluate({ ...p, cannibSku: '990013' }).target.reason, /equals/);
  assert.match(m.evaluate({ ...p, cannibSku: '990030' }).target.reason, /lacks COGS/);
});

test('plan Baseline_Units in physical cases are converted to EU with the SKU pack (bottles × ml / 9000)', async () => {
  const src = await loadPack();
  const row = src.planning.rows[2];
  const scaledPrice = { ...src.price, rows: src.price.rows.map((r) => (r.id === row.material ? { ...r, bpc: 12, size: 700, euFactor: (12 * 700) / 9000 } : r)) };
  const mm = createModel({ ...src, price: scaledPrice }, { ...m.settings, planUnit: 'PHYSICAL' });
  const e = mm.evaluate(mm.scenarioFromPlan(row));
  assert.ok(Math.abs(e.result.base - 1000 * 12 * 0.7 / 9) < 1e-9);
  assert.match(e.input.baselineSource, /1000 physical cases × 0\.9333 EU\/case/);
  const eu = createModel({ ...src, price: scaledPrice }, { ...m.settings, planUnit: 'EU' });
  assert.equal(eu.evaluate(eu.scenarioFromPlan(row)).result.base, 1000);
  const noPack = createModel({ ...src, price: { ...src.price, rows: src.price.rows.filter((r) => r.id !== row.material) } }, { ...m.settings, planUnit: 'PHYSICAL' });
  const n = noPack.evaluate(noPack.scenarioFromPlan(row));
  assert.equal(n.result.base, null); assert.match(n.input.baselineSource, /no pack/);
});

test('SKU mapping Package Configuration drives EU/case (priority over PRICE_MASTER) for plan cases and funding base', async () => {
  const src = await loadPack();
  const row = src.planning.rows[2];
  const sku = { ...src.sku, rows: src.sku.rows.map((s) => (s.id === row.material ? { ...s, bpc: 6, size: 750, packRaw: '06X01 STANDARD', euFactor: 0.5 } : s)) };
  const mm = createModel({ ...src, sku }, { ...m.settings, planUnit: 'PHYSICAL' });
  const e = mm.evaluate(mm.scenarioFromPlan(row));
  assert.equal(e.result.base, 500); // 1000 cases × 6 × 0.75 L / 9
  assert.equal(e.econ.fundingBase, 200); // 100 USD/case ÷ 0.5 EU/case
  assert.match(e.econ.sources.fundingBase, /SKU mapping 06X01 STANDARD/);
  assert.ok(mm.packIssues.some((i) => i.code === 'PACK_MISMATCH'));
});

test('trade coverage: weeks outside the Trade Spend window are never clean, and economics use covered weeks only', async () => {
  const src = await loadPack();
  const lastWk = Math.max(...src.history.trade.filter((r) => r.wk != null).map((r) => r.wk));
  const short = { ...src, history: { ...src.history, trade: src.history.trade.filter((r) => r.wk >= lastWk - 9 * 7) } };
  const mm = createModel(short, m.settings);
  assert.equal(mm.tradeCoverage.weeks, 10);
  assert.ok(mm.tradeCoverage.issues.some((i) => i.code === 'TRADE_COVERAGE_SHORT'));
  const e = mm.evaluate(mm.scenarioFromPlan(src.planning.rows[2]));
  assert.ok(e.history.baseline.unknownWeeks > 0);
  assert.ok(Math.abs(e.econ.other - 10) < 1e-9, 'other deductions still exact inside covered weeks');
});
