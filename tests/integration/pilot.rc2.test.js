// RC2 synthetic corporate pilot — engine vs the independent Python expectations (57 promotions, funding 50 % and 60 %, lab mode B).
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pilotModel, EXPECTED } from '../helpers/pack_rc2.js';
import { ROOT } from '../helpers/node-xlsx.js';
import { portfolio } from '../../src/app/governance.js';
import { weekKey } from '../../src/domain/keys.js';
import { economicsConfidence } from '../../src/engine/evidence.js';

const TOL = EXPECTED.tolerance, log = [];
const near = (a, e, label) => {
  const ok = e == null ? a == null : typeof e === 'string' ? a === e : a != null && Math.abs(a - e) <= TOL * Math.max(1, Math.abs(e));
  log.push({ label, expected: e, actual: a, pass: ok }); assert.ok(ok, `${label}: expected ${e}, got ${a}`);
};
const view = (ev) => ({ baselineEU: ev.input.baselineEU, uplift: ev.input.uplift, discount: ev.input.discount, cfDiscount: ev.input.cfDiscount, fundingBase: ev.econ.fundingBase,
  vol: ev.result.vol, spend: ev.result.spend, netGP: ev.result.netGP, netIroi: ev.result.netIroi, beUplift: ev.result.beUplift, decision: ev.decision.action });

for (const [label, funding, key] of [['50%', 0.5, 'plan50'], ['60%', 0.6, 'plan60']]) {
  test(`PILOT-01 all 57 promotions equal the independent expectations at funding ${label}`, async () => {
    const m = await pilotModel({ funding });
    assert.equal(m.src.planning.rows.length, EXPECTED.promotions);
    for (const p of m.src.planning.rows) { const v = view(m.evaluate(m.scenarioFromPlan(p))); for (const [k, e] of Object.entries(EXPECTED[key][p.promoId])) near(v[k], e, `${p.promoId} ${k} @${label}`); }
  });
}
test('PILOT-02 portfolio = Σ net GP / Σ modeled spend over the eligible universe; decision mix', async () => {
  const m = await pilotModel();
  const recs = m.src.planning.rows.map((p) => { const s = m.scenarioFromPlan(p); return { scenario: s, evaluation: m.evaluate(s) }; });
  const pf = portfolio(recs);
  near(pf.validN, EXPECTED.portfolio50.n, 'valid n'); near(pf.netGP, EXPECTED.portfolio50.netGP, 'net GP'); near(pf.modeledSpend, EXPECTED.portfolio50.spend, 'spend');
  near(pf.netIroi, EXPECTED.portfolio50.netGP / EXPECTED.portfolio50.spend, 'pooled iROI');
  const mix = {}; for (const r of recs) mix[r.evaluation.decision.action] = (mix[r.evaluation.decision.action] || 0) + 1;
  assert.deepEqual(mix, EXPECTED.decisionCounts50);
});
test('PILOT-03 lab workflow on the habitual SKU (mode B): effective counterfactual 8.7654 %, discount reduction, negative uplift, giveback', async () => {
  const m = await pilotModel();
  const p = m.src.planning.rows.find((x) => x.material === EXPECTED.habitualSku && x.period === 'P01' && Math.abs(x.discount - 0.10) < 1e-9);
  const s0 = m.scenarioFromPlan(p);
  for (const L of EXPECTED.lab) {
    const ev = m.evaluate({ ...s0, mode: 'B', cfDiscount: null, baselineEU: 100, discount: L.discount, uplift: L.uplift, forward: L.forward });
    assert.equal(ev.cf.source, 'HABITUAL_AUTO');
    near(ev.input.cfDiscount, EXPECTED.habitualDepth, 'effective counterfactual (full precision)');
    for (const k of ['vol', 'spend', 'cfSpend', 'netGP', 'netIroi', 'beUplift', 'tolerableVolumeLoss']) near(ev.result[k], L[k], `lab ${L.discount}/${L.uplift}/${L.forward} ${k}`);
    if (ev.result.beUplift != null) near(m.evaluate({ ...s0, mode: 'B', cfDiscount: null, baselineEU: 100, discount: L.discount, uplift: ev.result.beUplift, forward: L.forward }).result.netGP, 0, 'net GP at break-even');
  }
  // mode C on the same SKU uses 0 % (no promotion) and says so; mode B without any habitual history is N.A., never 0
  const c = m.evaluate({ ...s0, mode: 'C', cfDiscount: null });
  assert.equal(c.cf.source, 'SETTING'); assert.equal(c.input.cfDiscount, 0);
  const noHab = m.evaluate({ ...s0, skuId: '880005', channel: 'MODERNO', mode: 'B', cfDiscount: null });
  assert.equal(noHab.cf.source, 'UNAVAILABLE'); assert.equal(noHab.result.netGP, null); assert.equal(noHab.decision.action, 'DATA REVIEW');
});
test('PILOT-04 coverage with returns, reversals and unmatched sales; confidence classes', async () => {
  const m = await pilotModel();
  const k9 = m.ev.profiles.get('880009|MODERNO').diag, c = EXPECTED.coverageK9;
  near(k9.matchedCoverage, c.matchedCoverage, 'K9 coverage'); near(k9.coverage.eligiblePosEU, c.eligiblePosEU, 'eligible'); near(k9.coverage.returnedEU, c.returnedEU, 'returned');
  near(k9.coverage.signedNetEU, c.signedNetEU, 'signed net'); assert.ok(k9.matchedCoverage > 0 && k9.matchedCoverage < 1);
  for (const [key, lvl] of Object.entries(EXPECTED.confidence)) near(economicsConfidence(m.ev.profiles.get(key), { beforeWk: weekKey('2026-07-06') }).level, lvl, key);
  near(m.trade.duplicates.length, EXPECTED.trade.duplicates, 'duplicate trade'); near(m.trade.reversalsDop, EXPECTED.trade.reversalsDop, 'reversals'); near(m.trade.netDop, EXPECTED.trade.netDop, 'net DOP');
  const mem = m.src.memory.rows.find((r) => r.sku === EXPECTED.habitualSku);
  assert.equal(mem.measured, false); assert.equal(mem.realized, null);
});
test.after(() => { const d = path.join(ROOT, 'evidence/rc2'); mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, 'pilot_engine_comparison.json'), JSON.stringify({ comparisons: log.length, failed: log.filter((x) => !x.pass).length, log }, null, 1)); });
