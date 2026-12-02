// Validates the pure engine against the independent oracle (Expected_Results.xlsx / Golden Absolute).
// Economics are set explicitly per README: GSV 120, other 10, COGS 60, funding base 100, cf 0, target GP 50.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calc, reconcile } from '../../src/engine/calc.js';
import { sheetObjects } from '../helpers/node-xlsx.js';

const TOL = 1e-6; // USD / EU absolute tolerance
const gold = await sheetObjects('Expected_Results.xlsx', 'Golden Absolute');
const plan = await sheetObjects('Promo_Planning_Synthetic.xlsx', '1_PROMO_PLAN');

const close = (got, exp, label) => {
  if (exp == null) return assert.equal(got, null, `${label}: expected blank (N.A.), got ${got}`);
  assert.ok(got != null && Math.abs(got - exp) <= TOL * Math.max(1, Math.abs(exp)), `${label}: expected ${exp}, got ${got}`);
};

for (const g of gold) {
  test(`oracle ${g['Promotion ID']}`, () => {
    const p = plan.find((x) => x.Promo_ID === g['Promotion ID']);
    const idx = Number(g['Promotion ID'].slice(5)) - 1;
    // synthetic pack: penultimate SKU lacks financial history, last SKU lacks COGS
    const econ = { gsv: idx === 28 ? null : 120, other: idx === 28 ? null : 10, cogs: idx === 29 ? null : 60, fundingBase: 100 };
    const target = p.Cannibalized_SKU ? { valid: true, margin: 50 } : null;
    const r = calc({ mode: 'C', baselineEU: p.Baseline_Units, discount: p['Proposed_Discount_%'], uplift: p['Expected_Uplift_%'], forward: p.Forward_Buying_Risk, cannib: p['Cannibalization_%'], cfDiscount: 0, econ, target });
    close(r.vol, g['Expected EU'], 'Expected EU');
    close(r.spend, g['Spend USD'], 'Spend USD');
    close(r.giveback, g['Giveback EU'], 'Giveback EU');
    close(r.cannibEU, g['Cannibal EU'], 'Cannibal EU');
    close(r.preGP, g['Pre-cannibal GP USD'], 'Pre-cannibal GP');
    close(r.netGP, g['Net GP USD'], 'Net GP');
    close(r.netIroi, g['Net iROI'], 'Net iROI');
    const rec = reconcile(r);
    if (rec != null) assert.ok(rec < 1e-6, 'GSV−other−spend=NSV and NSV−COGS=GP reconcile');
  });
}

test('zero spend → iROI N.A. (edge)', () => {
  const r = calc({ baselineEU: 1000, discount: 0, uplift: 0, econ: { gsv: 120, other: 10, cogs: 60, fundingBase: 100 } });
  assert.equal(r.spend, 0); assert.equal(r.netIroi, null);
});
test('missing COGS → GP N.A., not zero; spend still modeled', () => {
  const r = calc({ baselineEU: 1000, discount: 0.1, uplift: 0.2, econ: { gsv: 120, other: 10, cogs: null, fundingBase: 100 } });
  assert.equal(r.netGP, null); assert.equal(r.preGP, null); assert.equal(r.spend, 12000);
  assert.ok(r.blockers.includes('ECONOMICS_INCOMPLETE'));
});
test('cannibalization without valid target keeps pre-cannib GP, net N.A.', () => {
  const r = calc({ baselineEU: 1000, discount: 0.25, uplift: 0.4, cannib: 0.25, econ: { gsv: 120, other: 10, cogs: 60, fundingBase: 100 }, target: null });
  assert.equal(r.preGP, -15000); assert.equal(r.netGP, null); assert.equal(r.netEU, null); assert.equal(r.netIroi, null);
  assert.ok(r.preIroi != null);
});
test('break-even uplift makes net GP zero', () => {
  const i = { baselineEU: 1000, discount: 0.1, forward: 0.2, cannib: 0.3, econ: { gsv: 120, other: 10, cogs: 60, fundingBase: 100 }, target: { valid: true, margin: 40 } };
  const be = calc({ ...i, mode: 'D' }).beUplift;
  assert.ok(be > 0);
  assert.ok(Math.abs(calc({ ...i, uplift: be }).netGP) < 1e-6);
  assert.equal(calc({ ...i, mode: 'D' }).netGP, null);
});
test('counterfactual discount (mode B): compares against habitual depth, not zero', () => {
  const econ = { gsv: 120, other: 10, cogs: 60, fundingBase: 100 };
  const r = calc({ mode: 'B', baselineEU: 1000, discount: 0.05, cfDiscount: 0.10, uplift: -0.05, econ });
  // promo GP 950*45 − cf GP 1000*40 = 42750 − 40000
  assert.equal(r.netGP, 2750);
  assert.equal(r.spendSaving, 1000 * 100 * 0.1 - 950 * 100 * 0.05);
  assert.ok(Math.abs(r.tolerableVolumeLoss - (1 - 40 / 45)) < 1e-12);
});
test('duration is inclusive days/7', async () => {
  const { duration } = await import('../../src/domain/keys.js');
  assert.deepEqual(duration('2026-07-01', '2026-07-28'), { days: 28, weeks: 4 });
});
