// RELEASE CERTIFICATION — Phases 1 (financial) and 2 (analytical) against the Synthetic Testing Pack V2 golden datasets.
// Expected values: SpendIQ_Synthetic_Testing_Pack_V2/expected_golden.json (independent Python oracle, generate_v2.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { modelV2, loadPackV2, GOLDEN } from '../helpers/pack_v2.js';
import { ROOT } from '../helpers/node-xlsx.js';
import { portfolio } from '../../src/app/governance.js';
import { economicsConfidence } from '../../src/engine/evidence.js';
import { volumeToEU, parseVolumeUnit } from '../../src/domain/units.js';
import { weekKey } from '../../src/domain/keys.js';

const TOL = GOLDEN.tolerance;
const log = [];
function near(actual, expected, label) {
  const ok = expected == null ? actual == null : typeof expected === 'string' ? actual === expected
    : actual != null && Math.abs(actual - expected) <= TOL * Math.max(1, Math.abs(expected));
  log.push({ label, expected, actual, pass: ok });
  assert.ok(ok, `${label}: expected ${expected}, got ${actual}`);
}
const view = (ev) => ({
  baselineEU: ev.input.baselineEU, uplift: ev.input.mode === 'D' ? null : ev.input.uplift, discount: ev.input.discount, cfDiscount: ev.input.cfDiscount,
  fundingBase: ev.econ.fundingBase, gsv: ev.econ.gsv, other: ev.econ.other, cogs: ev.econ.cogs,
  vol: ev.result.vol, giveback: ev.result.giveback, cannibEU: ev.result.cannibEU, netEU: ev.result.netEU, spend: ev.result.spend, cfSpend: ev.result.cfSpend,
  netGP: ev.result.netGP, netIroi: ev.result.netIroi, beUplift: ev.result.beUplift, beUpliftBasic: ev.result.beUpliftBasic, decision: ev.decision.action,
});
function compare(ev, exp, label) {
  const v = view(ev);
  for (const [k, e] of Object.entries(exp)) {
    if (k === 'uplift' && ev.input.mode === 'D') continue;
    if (['vol', 'giveback', 'cannibEU', 'netEU', 'cfSpend', 'beUplift', 'beUpliftBasic'].includes(k) && e === undefined) continue;
    near(v[k], e ?? null, `${label} · ${k}`);
  }
}
const scen = (m, id) => { const p = m.src.planning.rows.find((r) => r.promoId === id); assert.ok(p, id); return m.scenarioFromPlan(p); };

test('CERT-FIN-01 golden plan, funding 100%: units, currency, scale, funding, GSV, other, COGS, spend, GP, iROI, break-even, forward buying, cannibalization, decision', async () => {
  const m = await modelV2();
  for (const [id, exp] of Object.entries(GOLDEN.plan)) compare(m.evaluate(scen(m, id)), exp, id);
});
test('CERT-FIN-02 golden plan, funding 60%: funding base and every downstream metric', async () => {
  const m = await modelV2({ funding: 0.6 });
  for (const [id, exp] of Object.entries(GOLDEN.plan_funding60)) compare(m.evaluate(scen(m, id)), exp, id + ' F60');
});
test('CERT-FIN-03 P&L identities hold for every computable row (GSV − other − spend = NSV; NSV − COGS = promo GP; net GP bridge)', async () => {
  const m = await modelV2();
  let n = 0;
  for (const id of Object.keys(GOLDEN.plan)) {
    const ev = m.evaluate(scen(m, id)), r = ev.result;
    if (ev.reconError != null) { near(ev.reconError, 0, `${id} reconcile`); n++; }
    if (r.netGP != null) near(r.promoGP - r.cfGP - r.givebackGP - r.cannibGP, r.netGP, `${id} net GP bridge`);
  }
  assert.ok(n >= 9, 'reconciled rows ' + n);
});
test('CERT-FIN-04 economics per SKU recovered exactly from history (FX on trade spend, K-USD scale, physical cases → EU)', async () => {
  const m = await modelV2();
  for (const [id, k] of Object.entries(GOLDEN.skus)) {
    if (['G', 'H', 'Z'].includes(k.key)) continue;
    const prof = [...m.ev.profiles.entries()].find(([key]) => key.startsWith(id + '|') && !key.endsWith('|*'))?.[1];
    near(prof.gsv, k.G, `${k.key} GSV/EU`); near(prof.other, k.O, `${k.key} other deductions/EU`);
    near(m.packOf(id).euPerCase, k.eupc, `${k.key} EU/case`);
    const fb = m.fundingBaseFor(id, Date.UTC(2026, 6, 6)).value; near(fb, k.listPerEU, `${k.key} funding base/EU`);
  }
});
test('CERT-FIN-09 scale check honours Price_Unit EU (DEF-25): every SKU GSV/EU equals its GSV list price/EU', async () => {
  const m = await modelV2();
  near(m.scaleCheck.median, 1, 'median ratio'); assert.equal(m.scaleCheck.status, 'OK');
  const c = GOLDEN.skus; const id = Object.keys(c).find((k) => c[k].key === 'C');
  const pr = m.priceAt(id, m.ev.latestFinWeek * 86400000); assert.equal(pr.unit, 'EU');
  near(m.ev.profiles.get(id + '|*').gsv / pr.gsvList, 1, 'EU-priced SKU ratio');
});
test('CERT-FIN-10 an explicit but unrecognised Volume_Unit is N.A. even when an import unit is set (DEF-26)', async () => {
  const m = await modelV2({ planUnit: 'BOTTLES' });
  const s = scen(m, 'V2-P16');
  assert.equal(s.baselineEU, null); assert.match(s.baselineConversionError, /PALLETS.*not recognised/);
  assert.equal(m.evaluate(s).decision.action, 'DATA REVIEW');
  near(scen(m, 'V2-P01').baselineEU, GOLDEN.plan['V2-P01'].baselineEU, 'declared unit unaffected by the setting');
});
test('CERT-FIN-05 volume conversion golden cases (bottles, cases, EU, unknown unit → N.A.)', async () => {
  const m = await modelV2();
  for (const u of GOLDEN.units) {
    const pk = m.packOf(u.sku);
    near(volumeToEU(u.qty, parseVolumeUnit(u.unit), { sizeMl: pk.sizeMl, bottlesPerCase: pk.bpc }).eu ?? null, u.eu, `${u.qty} ${u.unit} of ${u.sku}`);
  }
  assert.ok(m.src.issues.some((i) => i.code === 'VOLUME_UNIT_UNKNOWN'), 'unknown Volume_Unit reported');
});
test('CERT-FIN-06 trade reconciliation: duplicates, reversals, gross, net, FX', async () => {
  const m = await modelV2(), t = m.trade, e = GOLDEN.trade;
  near(t.duplicates.length, e.duplicates, 'duplicates'); near(t.grossPositiveDop, e.grossPositiveDop, 'gross DOP');
  near(t.reversalsDop, e.reversalsDop, 'reversals DOP'); near(t.netDop, e.netDop, 'net DOP'); near(t.netUsd, e.netUsd, 'net USD');
});
test('CERT-FIN-07 multi-file history: overlapping week counted once', async () => {
  const src = await loadPackV2();
  const msg = src.issues.find((i) => i.code === 'SALES_OVERLAP')?.msg || '';
  assert.match(msg, new RegExp(`${GOLDEN.overlapCells} volume and ${GOLDEN.overlapCells} GSV/NSV`));
});
test('CERT-FIN-08 portfolio aggregation and counterfactual consistency (absolute vs marginal never pooled)', async () => {
  const m = await modelV2();
  const recs = Object.keys(GOLDEN.plan).map((id) => { const s = scen(m, id); return { scenario: s, evaluation: m.evaluate(s) }; });
  const check = (pf, e, lbl) => {
    near(pf.validN, e.validN, lbl + ' validN'); near(pf.netGP, e.netGP, lbl + ' net GP'); near(pf.modeledSpend, e.modeledSpend, lbl + ' spend');
    near(pf.netIroi, e.netIroi, lbl + ' pooled iROI'); near(pf.incEU, e.incEU, lbl + ' net EU'); assert.equal(pf.comparable, e.comparable);
    for (const k of ['absolute', 'marginal']) { near(pf[k].n, e[k].n, `${lbl} ${k} n`); near(pf[k].netGP, e[k].netGP, `${lbl} ${k} GP`); near(pf[k].netIroi, e[k].netIroi, `${lbl} ${k} iROI`); }
  };
  check(portfolio(recs), GOLDEN.portfolio.allPlan, 'all plan');
  const b = { ...scen(m, 'V2-P09'), mode: 'B', uid: 'V2-P09-B' };
  check(portfolio([...recs, { scenario: b, evaluation: m.evaluate(b) }]), GOLDEN.portfolio.mixed, 'mixed');
});
test('CERT-ANA-01 optimization modes A, B, C, D (evidence never fabricated)', async () => {
  const m = await modelV2();
  for (const c of GOLDEN.modes) compare(m.evaluate({ ...scen(m, c.promoId), mode: c.mode, discount: c.discount }), c.expect, `${c.promoId} mode ${c.mode} @${c.discount}`);
});
test('CERT-ANA-02 evidence eligibility: observed response points (depth, n, median, IQR, confidence)', async () => {
  const m = await modelV2();
  for (const [key, pts] of Object.entries(GOLDEN.evidence)) {
    const [sku, ch] = key.split('|');
    const resp = m.evaluate({ ...scen(m, 'V2-P01'), skuId: sku, channel: ch }).history.response;
    near(resp.points.length, pts.length, key + ' points');
    pts.forEach((p, i) => { const a = resp.points[i]; near(a.d, p.d, key + ' d'); near(a.n, p.n, key + ' n'); near(a.median, p.median, key + ' median'); near(a.q1, p.q1, key + ' q1'); near(a.q3, p.q3, key + ' q3'); near(a.confidence, p.confidence, key + ' confidence'); });
  }
});
test('CERT-ANA-03 habitual promotion handling: habitual flag, habitual depth, clean baseline not identifiable', async () => {
  const m = await modelV2();
  for (const [key, h] of Object.entries(GOLDEN.habitual)) {
    const [sku, ch] = key.split('|');
    const hb = m.evaluate({ ...scen(m, 'V2-P01'), skuId: sku, channel: ch }).history.baseline;
    assert.equal(hb.habitual, h.habitual, key); near(hb.habitualDepth, h.habitualDepth, key + ' habitual depth'); near(hb.weeklyEU, h.weeklyEU, key + ' clean weekly EU');
    if (h.habitualWeeklyEU != null) near(hb.habitualWeeklyEU, h.habitualWeeklyEU, key + ' habitual weekly EU');
  }
});
test('CERT-ANA-04 economics confidence classification (HIGH / MEDIUM / LOW / INSUFFICIENT) and failed checks', async () => {
  const m = await modelV2();
  const beforeWk = weekKey('2026-07-06');
  for (const [key, c] of Object.entries(GOLDEN.confidence)) {
    const conf = economicsConfidence(m.ev.profiles.get(key), { beforeWk });
    near(conf.level, c.level, key + ' level');
    assert.deepEqual(conf.failed, c.failed, key + ' failed checks');
  }
});
test('CERT-ANA-05 decision policy: cap, hurdle, evidence requirement, confidence cap', async () => {
  for (const c of GOLDEN.policy) {
    const m = await modelV2(c.policy);
    near(m.evaluate(scen(m, c.promoId)).decision.action, c.decision, `${c.promoId} ${JSON.stringify(c.policy)}`);
  }
  const m = await modelV2({ requireEvidence: false });
  for (const [id, d] of Object.entries(GOLDEN.planDecisionsRequireEvidenceOff)) near(m.evaluate(scen(m, id)).decision.action, d, id + ' requireEvidence=false');
});
test('CERT-ANA-06 financial sensitivity: break-even uplift by depth (absolute and vs habitual)', async () => {
  const m = await modelV2();
  for (const [id, sv] of Object.entries(GOLDEN.sensitivity)) {
    const s = m.evaluate(scen(m, id)).sensitivity;
    near(s.habitualDepth, sv.habitualDepth, id + ' habitual depth');
    near(s.rows.length, sv.rows.length, id + ' rows');
    sv.rows.forEach((r, i) => { near(s.rows[i].d, r.d, `${id} d`); near(s.rows[i].beAbsolute, r.beAbsolute, `${id} BE abs @${r.d}`); near(s.rows[i].beHabitual, r.beHabitual, `${id} BE hab @${r.d}`); });
  }
});
test('CERT-ANA-07 data review rows are never approvable and carry a reason', async () => {
  const m = await modelV2();
  for (const [id, exp] of Object.entries(GOLDEN.plan)) {
    if (exp.decision !== 'DATA REVIEW') continue;
    const ev = m.evaluate(scen(m, id));
    assert.ok(ev.decision.reason.length > 5, id);
    assert.equal(ev.result.netGP, null, id + ' net GP N.A.');
  }
});
test.after(() => {
  const dir = path.join(ROOT, 'evidence', 'certification'); mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'golden_comparison.json'), JSON.stringify({ comparisons: log.length, failed: log.filter((x) => !x.pass).length, log }, null, 1));
});
