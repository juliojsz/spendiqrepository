// Economics confidence, break-even explainability, formatting integrity and portfolio separation (synthetic).
import test from 'node:test';
import assert from 'node:assert/strict';
import { economicsConfidence } from '../../src/engine/evidence.js';
import { calc } from '../../src/engine/calc.js';
import { decide } from '../../src/engine/policy.js';
import { portfolio } from '../../src/app/governance.js';
import { money, pct, mult, int, eu } from '../../src/util/format.js';

const diag = (o) => ({ diag: { eu: 3000, weeks: 52, customers: 12, topCustomerShare: 0.2, gsvCV: 0.02, nsvCV: 0.05, lastWeek: 1000, matchedCoverage: 1, regimeShare: 1, ...o } });
test('CONF-01 exact match with strong history → HIGH; reliability is independent of the source tier', () => {
  assert.equal(economicsConfidence(diag({}), { beforeWk: 1007 }).level, 'HIGH');
});
test('CONF-02 exact match but thin, concentrated, dispersed or stale history is NOT high confidence', () => {
  assert.equal(economicsConfidence(diag({ topCustomerShare: 0.9 }), { beforeWk: 1007 }).level, 'MEDIUM');
  assert.equal(economicsConfidence(diag({ topCustomerShare: 0.9, nsvCV: 0.6, gsvCV: 0.4 }), { beforeWk: 1007 }).level, 'LOW');
  assert.equal(economicsConfidence(diag({ weeks: 3 }), { beforeWk: 1007 }).level, 'LOW');
  assert.equal(economicsConfidence(diag({ weeks: 3, eu: 10 }), { beforeWk: 1007 }).level, 'INSUFFICIENT');
  assert.equal(economicsConfidence(diag({}), { beforeWk: 1000 + 7 * 60 }).failed.includes('Weeks since last financial week'), true);
  assert.equal(economicsConfidence(null).level, 'INSUFFICIENT');
});
test('CONF-03 thresholds are configurable', () => {
  assert.equal(economicsConfidence(diag({}), { beforeWk: 1007, thresholds: { minWeeks: 60 } }).level, 'LOW');
});
test('CONF-04 low-confidence economics never yield an automated APPROVE (capped at TEST)', () => {
  const r = { econReady: true, baseReady: true, targetOk: true, spend: 1000, netGP: 200, netIroi: 0.2 };
  assert.equal(decide({ r, support: { supported: true, reason: 'ok' } }).action, 'APPROVE');
  const d = decide({ r, support: { supported: true, reason: 'ok' }, econConfidence: { level: 'LOW', failed: ['Distinct weeks'] } });
  assert.equal(d.action, 'TEST'); assert.match(d.reason, /Economics confidence LOW/);
});
const econ = { gsv: 120, other: 10, cogs: 60, fundingBase: 100 };
test('BE-01 basic and risk-adjusted break-even; the engine net GP at the displayed break-even is zero', () => {
  const i = { baselineEU: 1000, discount: 0.1, forward: 0.2, cannib: 0.25, econ, target: { valid: true, margin: 40 } };
  const r = calc({ ...i, mode: 'D' }), b = r.breakEven;
  assert.equal(b.baselineGpPerEU, 50); assert.equal(b.promoGpPerEU, 40); assert.equal(b.discountCostPerBaselineEU, 10);
  assert.ok(Math.abs(b.basic - 0.25) < 1e-12);
  assert.ok(Math.abs(b.netGpPerIncEU - (40 - 0.2 * 50 - 0.8 * 0.25 * 40)) < 1e-12);
  assert.ok(Math.abs(b.riskAdjusted - 10 / b.netGpPerIncEU) < 1e-12);
  assert.equal(b.riskAdjusted, r.beUplift);
  assert.ok(Math.abs(calc({ ...i, mode: 'C', uplift: r.beUplift }).netGP) < 1e-9);
});
test('BE-02 habitual counterfactual break-even (negative when depth < habitual) and no break-even when promo GP/EU ≤ 0', () => {
  assert.ok(calc({ baselineEU: 1000, discount: 0.05, cfDiscount: 0.1, econ, mode: 'D' }).beUplift < 0);
  const none = calc({ baselineEU: 1000, discount: 0.6, econ, mode: 'D' });
  assert.equal(none.beUplift, null); assert.ok(none.breakEven.promoGpPerEU < 0);
});
test('FMT-01 no negative zero; cents when whole dollars would hide the value; fractional EU for small volumes', () => {
  assert.equal(money(-0.004), '$0'); assert.equal(money(-0.3), '−$0.30'); assert.equal(money(0.4), '$0.40'); assert.equal(money(12.5), '$12.50');
  assert.equal(money(13000), '$13,000'); assert.equal(money(-1500), '−$1,500');
  assert.equal(pct(-0.00001), '0.0%'); assert.equal(mult(-0.001), '0.00x'); assert.equal(int(-0.4), '0');
  assert.equal(eu(0.4), '0.40'); assert.equal(eu(8.333), '8.33'); assert.equal(eu(108.65), '109'); assert.equal(eu(0), '0'); assert.equal(eu(-0.001), '0');
});
const rec = (gp, spend, cf, eu, planned) => ({ scenario: { plannedSpend: planned }, evaluation: { input: { cfDiscount: cf }, result: { netGP: gp, spend, netEU: eu } } });
test('PORT-01 absolute and marginal outcomes are not pooled into one iROI; one universe for GP, spend and EU', () => {
  const all = [rec(100, 1000, 0, 10, 900), rec(50, 200, 0.1, 5, 300), rec(null, 500, 0, 3, 100), rec(0, 0, 0, 7, 50)];
  const p = portfolio(all);
  assert.equal(p.validN, 2); assert.equal(p.comparable, false); assert.equal(p.netIroi, null);
  assert.equal(p.absolute.netIroi, 0.1); assert.equal(p.marginal.netIroi, 0.25);
  assert.equal(p.incEU, 15, 'net EU over the same eligible universe (not all rows)');
  assert.equal(p.plannedSpendValid, 1200);
  const abs = portfolio([rec(100, 1000, 0, 10, 900)]);
  assert.equal(abs.comparable, true); assert.equal(abs.netIroi, 0.1);
});
