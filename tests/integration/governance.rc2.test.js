// RC2 BUG-01 (decision persistence / invalidation) and GOV-01 (mandatory override justification) with the real engine on Pack V2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { modelV2 } from '../helpers/pack_v2.js';
import { inflateRaw } from '../helpers/node-xlsx.js';
import { createRegistry, STATUS, portfolio, validateJustification } from '../../src/app/governance.js';
import { approvedPlanWorkbook } from '../../src/app/export.js';
import { openWorkbook } from '../../src/xlsx/reader.js';

const REASON = 'Defensive activity agreed with the key account in the joint business plan';
const plan = (m) => m.src.planning.rows.map((p) => m.scenarioFromPlan(p));
const counts = (g) => Object.fromEntries(Object.values(STATUS).map((s) => [s, g.byStatus(s).length]));

test('BUG-01 acceptance: override + test survive navigation-equivalent re-renders; funding 50→60 + Load & Match → both STALE; snapshots kept; explicit re-decision', async () => {
  const m50 = await modelV2({ funding: 0.5 }), m60 = await modelV2({ funding: 0.6 });
  const g = createRegistry();
  g.reconcile(plan(m50), m50.evaluate);
  assert.equal(g.list().length, 16);
  // edit P02 in the lab (uplift 45% → 40%), then authorize it as a test; approve P03 through a commercial override
  const p02 = { ...g.get('V2-P02').scenario, uplift: 0.40 };
  g.upsert(p02, m50.evaluate(p02), { edited: true });
  assert.equal(g.get('V2-P02').evaluation.decision.action, 'TEST');
  g.setStatus('V2-P02', STATUS.TEST);
  assert.equal(g.get('V2-P03').evaluation.decision.action, 'OPTIMIZE');
  g.setStatus('V2-P03', STATUS.APPROVED, { override: { reason: REASON, confirmed: true } });
  const snapP03 = g.get('V2-P03').decision, gp50 = snapP03.results.netGP;
  // re-rendering / navigation never touches decisions (pure reads)
  g.list(); g.byStatus(STATUS.APPROVED); portfolio(g.byStatus(STATUS.APPROVED));
  assert.deepEqual([g.get('V2-P02').status, g.get('V2-P03').status], [STATUS.TEST, STATUS.APPROVED]);
  // change funding share and execute Load & Match (reconcile)
  const rc = g.reconcile(plan(m60), m60.evaluate);
  assert.equal(rc.staled, 2); assert.equal(rc.archived, 0); assert.equal(rc.added, 0);
  const c = counts(g);
  assert.equal(c.APPROVED, 0); assert.equal(c.TEST_AUTHORIZED, 0); assert.equal(c.STALE, 2);
  assert.equal(portfolio(g.byStatus(STATUS.APPROVED)).netGP, null, 'approved totals exclude stale rows');
  const r3 = g.get('V2-P03');
  assert.equal(r3.decision.results.netGP, gp50, 'previous financial snapshot kept'); assert.notEqual(r3.evaluation.result.netGP, gp50, 'current economics recomputed');
  assert.equal(r3.decision.overrideReason, REASON, 'override justification kept'); assert.equal(r3.decision.recommendation.action, 'OPTIMIZE');
  assert.match(r3.staleReason, /Funding base\/EU 60\.0000 → 72\.0000; Modeled spend/);
  assert.equal(g.get('V2-P02').scenario.uplift, 0.40, 'edited scenario parameters intact'); assert.equal(g.get('V2-P02').edited, true);
  // restore 50 %: decisions are NOT automatically re-approved
  g.reconcile(plan(m50), m50.evaluate);
  assert.equal(g.get('V2-P03').status, STATUS.STALE); assert.equal(g.get('V2-P02').status, STATUS.STALE);
  // explicit re-authorization of one; the other stays STALE
  g.setStatus('V2-P02', STATUS.TEST);
  assert.equal(g.get('V2-P03').status, STATUS.STALE);
  // Load & Match again without changes: the valid decision is preserved
  const rc2 = g.reconcile(plan(m50), m50.evaluate);
  assert.equal(rc2.staled, 0); assert.equal(g.get('V2-P02').status, STATUS.TEST); assert.equal(g.get('V2-P03').status, STATUS.STALE);
  assert.ok(g.get('V2-P03').history.some((h) => h.event === 'STALE')); assert.ok(g.get('V2-P02').history.filter((h) => h.event === 'DECISION').length >= 2);
});

test('BUG-01 re-import: reordered rows keep identity; removed rows are archived with their decision; new rows are DRAFT; returning rows need re-decision', async () => {
  const m = await modelV2();
  const g = createRegistry(); const sc = plan(m);
  g.reconcile(sc, m.evaluate);
  g.setStatus('V2-P01', STATUS.APPROVED); g.setStatus('V2-P02', STATUS.TEST); g.setStatus('V2-P14', STATUS.REJECTED);
  const reordered = [...sc].reverse();
  const rc1 = g.reconcile(reordered, m.evaluate);
  assert.equal(rc1.staled, 0); assert.equal(g.get('V2-P01').status, STATUS.APPROVED); assert.equal(g.get('V2-P02').status, STATUS.TEST);
  // remove P01 and P13 (draft) from the file; add a new promotion
  const extra = { ...sc.find((x) => x.uid === 'V2-P05'), uid: 'V2-P99', promoId: 'V2-P99' };
  const rc2 = g.reconcile([...sc.filter((x) => !['V2-P01', 'V2-P13'].includes(x.uid)), extra], m.evaluate);
  assert.equal(rc2.archived, 1); assert.equal(rc2.dropped, 1); assert.equal(rc2.added, 1);
  assert.equal(g.get('V2-P01').status, STATUS.ARCHIVED); assert.equal(g.get('V2-P01').decision.status, STATUS.APPROVED); assert.equal(g.get('V2-P13'), undefined);
  assert.equal(g.get('V2-P99').status, STATUS.DRAFT);
  assert.throws(() => g.setStatus('V2-P01', STATUS.APPROVED), /archived/);
  const sheets = (await openWorkbook(approvedPlanWorkbook(g.list()), { inflateRaw }));
  assert.equal((await sheets.readSheet('Approved Plan')).length, 1, 'archived row not exported (header only)');
  // P01 returns: STALE (re-decision required), never silently approved
  const rc3 = g.reconcile(sc, m.evaluate);
  assert.equal(rc3.restored, 1); assert.equal(g.get('V2-P01').status, STATUS.STALE);
  assert.throws(() => g.reconcile([...sc, sc[0]], m.evaluate), /Duplicate promotion UID/);
});

test('GOV-01 justification rules in the decision layer (no bypass)', async () => {
  for (const bad of ['', '   ', '\n\t', 'n/a', 'TBD', 'override', 'xxxxxxxxxxxxxxxxxxxxxxxx', 'too short reason', 'aaaaaaaaaaaaaaaaaaaaaaaaaaa', 'Approved']) assert.equal(validateJustification(bad).ok, false, JSON.stringify(bad));
  assert.equal(validateJustification('   ' + REASON + '   ').value, REASON, 'trimmed');
  const m = await modelV2(), g = createRegistry();
  g.reconcile(plan(m), m.evaluate);
  const before = JSON.stringify(g.get('V2-P14').evaluation.result);
  assert.equal(g.get('V2-P14').evaluation.decision.action, 'REDESIGN');
  assert.throws(() => g.setStatus('V2-P14', STATUS.APPROVED), /commercial override/);
  assert.throws(() => g.setStatus('V2-P14', STATUS.APPROVED, { override: { reason: '', confirmed: true } }), /required/);
  assert.throws(() => g.setStatus('V2-P14', STATUS.APPROVED, { override: { reason: '    ', confirmed: true } }), /required/);
  assert.throws(() => g.setStatus('V2-P14', STATUS.APPROVED, { override: { reason: REASON } }), /confirmation/);
  assert.equal(g.get('V2-P14').status, STATUS.DRAFT, 'nothing recorded by failed attempts');
  const r = g.setStatus('V2-P14', STATUS.APPROVED, { override: { reason: REASON, confirmed: true } });
  assert.equal(r.approvalType, 'COMMERCIAL_OVERRIDE'); assert.ok(r.evaluation.result.netGP < 0, 'negative GP stays negative');
  assert.equal(JSON.stringify(r.evaluation.result), before, 'override does not modify results'); assert.equal(r.decision.recommendation.action, 'REDESIGN');
  assert.ok(r.decision.breaches.some((b) => /below break-even/.test(b)));
  // insufficient evidence override (TEST recommendation) also requires a justification
  assert.throws(() => g.setStatus('V2-P07', STATUS.APPROVED, { override: { reason: 'ok', confirmed: true } }), /placeholder|at least/);
  // STALE → a new override needs a new, explicit confirmation
  const m60 = await modelV2({ funding: 0.6 });
  g.reconcile(plan(m60), m60.evaluate);
  assert.equal(g.get('V2-P14').status, STATUS.STALE); assert.equal(g.get('V2-P14').decision.overrideReason, REASON);
  assert.throws(() => g.setStatus('V2-P14', STATUS.APPROVED, { override: { reason: REASON } }), /confirmation/);
  g.setStatus('V2-P14', STATUS.APPROVED, { override: { reason: REASON + ' — reviewed after funding change', confirmed: true } });
  assert.equal(g.get('V2-P14').status, STATUS.APPROVED);
});
