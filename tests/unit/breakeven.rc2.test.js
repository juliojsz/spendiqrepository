// RC2 BUG-02 — negative-uplift break-even with giveback. Fixture values are fictional and independent of production code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calc } from '../../src/engine/calc.js';

const econ = { gsv: 200, other: 30, cogs: 50, fundingBase: 100 }; // m0 (10%) = 110, m1 (5%) = 115
const base = (extra) => ({ baselineEU: 1000, discount: 0.05, cfDiscount: 0.10, forward: 0, cannib: 0, econ, mode: 'C', ...extra });
const close = (a, b, tol, msg) => assert.ok(a != null && Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const TOL_USD = 0.01;

for (const f of [0, 0.1, 0.2, 0.5]) {
  test(`BE-RC2-01 negative uplift, giveback ${f * 100}%: results and break-even independent of giveback`, () => {
    const r3 = calc(base({ uplift: -0.03, forward: f }));
    close(r3.gpPerEU, 115, 1e-9, 'proposed margin'); close(r3.cfGpPerEU, 110, 1e-9, 'counterfactual margin');
    close(r3.vol, 970, 1e-9, 'volume'); close(r3.spend, 4850, 1e-9, 'spend'); close(r3.netGP, 1550, 1e-9, 'net GP');
    close(r3.cfSpend, 10000, 1e-9, 'habitual spend'); close(r3.spendSaving, 5150, 1e-9, 'spend saving'); close(r3.netIroi, 1550 / 4850, 1e-12, 'iROI 0.319588');
    assert.equal(r3.giveback, 0, 'no giveback on a volume loss'); assert.equal(r3.cannibEU, 0);
    const r5 = calc(base({ uplift: -0.05, forward: f }));
    close(r5.vol, 950, 1e-9, 'volume'); close(r5.spend, 4750, 1e-9, 'spend'); close(r5.netGP, -750, 1e-9, 'net GP'); close(r5.netIroi, -750 / 4750, 1e-12, 'iROI −0.157895');
    close(r3.beUplift, 110 / 115 - 1, 1e-12, 'break-even −4.347826%'); assert.equal(r3.breakEven.branch, 'NEGATIVE'); assert.equal(r3.breakEven.adjustmentsApply, false);
    close(r3.tolerableVolumeLoss, -r3.beUplift, 1e-15, 'tolerable loss = − break-even');
    const atBE = calc(base({ uplift: r3.beUplift, forward: f }));
    close(atBE.netGP, 0, TOL_USD, 'engine net GP at the unrounded break-even');
    const be = calc(base({ uplift: 0.3, forward: f, mode: 'D' }));
    close(be.beUplift, r3.beUplift, 1e-15, 'mode D (feasibility table / chart) uses the same root');
  });
}
test('BE-RC2-02 positive uplift: giveback reduces GP and raises the required break-even; root reconciles', () => {
  const pos = (f, u) => calc({ baselineEU: 1000, discount: 0.20, cfDiscount: 0, uplift: u, forward: f, cannib: 0, econ, mode: 'C' }); // m1 = 100, m0 = 120
  const a = pos(0, 0.4), b = pos(0.2, 0.4);
  assert.ok(b.netGP < a.netGP, 'giveback lowers GP'); close(b.giveback, 80, 1e-9, 'giveback EU');
  close(a.beUplift, 0.2, 1e-12, 'basic 20 / 100'); close(b.beUplift, 20 / (100 - 0.2 * 120), 1e-12, 'risk-adjusted 20 / 76');
  assert.ok(b.beUplift > a.beUplift); close(b.breakEven.basic, 0.2, 1e-12, 'basic unchanged'); assert.equal(b.breakEven.branch, 'POSITIVE');
  close(pos(0.2, b.beUplift).netGP, 0, TOL_USD, 'reconciles');
});
test('BE-RC2-03 positive uplift with cannibalization reconciles at the unrounded root', () => {
  const t = { valid: true, exists: true, margin: 90 };
  const r = calc({ baselineEU: 800, discount: 0.15, cfDiscount: 0, uplift: 0.25, forward: 0.1, cannib: 0.3, econ, mode: 'C', target: t });
  close(calc({ baselineEU: 800, discount: 0.15, cfDiscount: 0, uplift: r.beUplift, forward: 0.1, cannib: 0.3, econ, mode: 'C', target: t }).netGP, 0, TOL_USD, 'residual');
});
test('BE-RC2-04 unreachable / degenerate cases give N.A. with a reason, never NaN or Infinity', () => {
  const lossy = calc({ baselineEU: 1000, discount: 0.2, cfDiscount: 0, uplift: 0.1, forward: 0.9, econ: { gsv: 200, other: 30, cogs: 50, fundingBase: 100 }, mode: 'C' });
  assert.equal(lossy.beUplift, null); assert.match(lossy.breakEven.reason, /no uplift/);
  const negCf = calc({ baselineEU: 1000, discount: 0.05, cfDiscount: 0.10, uplift: 0, econ: { gsv: 100, other: 30, cogs: 69, fundingBase: 100 }, mode: 'C' }); // m0 = −9, m1 = −4
  assert.equal(negCf.beUplift, null); assert.match(negCf.breakEven.reason, /negative/);
  const same = calc({ baselineEU: 1000, discount: 0.1, cfDiscount: 0.1, uplift: 0.1, econ, mode: 'C' });
  assert.equal(same.beUplift, 0); assert.equal(same.breakEven.branch, 'ZERO');
  const zeroBase = calc({ baselineEU: 0, discount: 0.05, cfDiscount: 0.1, uplift: 0.1, econ, mode: 'C' });
  assert.equal(zeroBase.netGP, null); close(zeroBase.beUplift, 110 / 115 - 1, 1e-12, 'ratio of margins needs no baseline');
  const zeroSpend = calc({ baselineEU: 1000, discount: 0, cfDiscount: 0, uplift: 0.1, econ, mode: 'C' });
  assert.equal(zeroSpend.spend, 0); assert.equal(zeroSpend.netIroi, null); assert.equal(zeroSpend.beUplift, 0);
  const zeroMargin = calc({ baselineEU: 1000, discount: 0.2, cfDiscount: 0, uplift: 0.1, econ: { gsv: 100, other: 30, cogs: 50, fundingBase: 100 }, mode: 'C' }); // m1 = 0
  assert.equal(zeroMargin.beUpliftBasic, null); assert.equal(zeroMargin.beUplift, null);
  for (const r of [lossy, negCf, same, zeroBase, zeroSpend, zeroMargin]) for (const v of [r.beUplift, r.beUpliftBasic, r.netIroi, r.tolerableVolumeLoss]) assert.ok(v == null || Number.isFinite(v));
});
test('BE-RC2-05 reconciliation sweep: every feasible root is a root of the engine (random synthetic grid)', () => {
  let n = 0, seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2000; i++) {
    const e = { gsv: 100 + 200 * rnd(), other: 40 * rnd(), cogs: 20 + 60 * rnd(), fundingBase: 50 + 150 * rnd() };
    const inp = { baselineEU: 10 + 5000 * rnd(), discount: 0.4 * rnd(), cfDiscount: rnd() < 0.5 ? 0 : 0.3 * rnd(), forward: 0.6 * rnd(), cannib: rnd() < 0.5 ? 0 : 0.5 * rnd(), target: { valid: true, exists: true, margin: 120 * rnd() }, econ: e, mode: 'C', uplift: 0 };
    const r = calc(inp);
    if (r.beUplift == null) continue;
    n++;
    close(calc({ ...inp, uplift: r.beUplift }).netGP, 0, TOL_USD, `case ${i}`);
  }
  assert.ok(n > 1000, 'feasible roots checked: ' + n);
});
