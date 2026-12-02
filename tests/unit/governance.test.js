import test from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry, STATUS, portfolio } from '../../src/app/governance.js';

const ev = (action, fp = 'f1', netGP = 100, spend = 1000) => ({ decision: { action, reason: 'r' }, fingerprint: fp, result: { netGP, spend, netEU: 10 } });
const sc = (uid, extra = {}) => ({ uid, promoId: uid, origin: 'PLAN', channel: 'SMI', period: 'P01', skuId: '1', plannedSpend: 500, ...extra });

test('one approval approves exactly one row', () => {
  const g = createRegistry();
  ['A', 'B', 'C'].forEach((u) => g.upsert(sc(u), ev('APPROVE')));
  g.setStatus('B', STATUS.APPROVED);
  assert.equal(g.byStatus(STATUS.APPROVED).length, 1);
  assert.equal(g.get('A').status, STATUS.DRAFT);
});
test('approval guarded by engine decision; TEST cannot be approved', () => {
  const g = createRegistry();
  g.upsert(sc('T'), ev('TEST'));
  assert.throws(() => g.setStatus('T', STATUS.APPROVED), /Approval blocked/);
  g.setStatus('T', STATUS.TEST);
  assert.equal(g.byStatus(STATUS.APPROVED).length, 0);
  g.upsert(sc('R'), ev('REDESIGN'));
  assert.throws(() => g.setStatus('R', STATUS.TEST), /blocked/);
});
test('re-approval / edit upserts same id without duplicating', () => {
  const g = createRegistry();
  g.upsert(sc('A'), ev('APPROVE', 'f1')); g.setStatus('A', STATUS.APPROVED);
  g.upsert(sc('A', { discount: 0.12 }), ev('APPROVE', 'f2'));
  assert.equal(g.list().length, 1);
  assert.equal(g.get('A').status, STATUS.STALE); // edited after decision
  g.setStatus('A', STATUS.APPROVED);
  assert.equal(g.list().length, 1); assert.equal(g.get('A').status, STATUS.APPROVED);
});
test('lab IDs are generated once and are immutable on re-save', () => {
  const g = createRegistry();
  const uid = g.upsert({ channel: 'ON TRADE', period: 'P03', skuId: '99' }, ev('APPROVE'));
  assert.match(uid, /^SIQ-P03-ONTRAD-99-001$/);
  assert.equal(g.upsert({ uid, channel: 'ON TRADE', period: 'P03', skuId: '99' }, ev('APPROVE')), uid);
  assert.equal(g.list().length, 1);
});
test('data/assumption change invalidates decided rows (STALE); drafts untouched', () => {
  const g = createRegistry();
  g.upsert(sc('A'), ev('APPROVE', 'f1')); g.upsert(sc('B'), ev('APPROVE', 'f1')); g.setStatus('A', STATUS.APPROVED);
  const n = g.revalidate(() => ev('APPROVE', 'f9'));
  assert.equal(n, 1); assert.equal(g.get('A').status, STATUS.STALE); assert.equal(g.get('B').status, STATUS.DRAFT);
  const same = createRegistry(); same.upsert(sc('A'), ev('APPROVE', 'f1')); same.setStatus('A', STATUS.APPROVED);
  assert.equal(same.revalidate(() => ev('APPROVE', 'f1')), 0);
});
test('portfolio uses one valid universe for GP and spend; planned spend separate', () => {
  const g = createRegistry();
  g.upsert(sc('A'), ev('APPROVE', 'f', 100, 1000)); g.upsert(sc('B'), ev('APPROVE', 'f', null, 500)); g.upsert(sc('C'), ev('APPROVE', 'f', 50, 0));
  const p = portfolio(g.list());
  assert.equal(p.validN, 1); assert.equal(p.netGP, 100); assert.equal(p.modeledSpend, 1000); assert.equal(p.netIroi, 0.1); assert.equal(p.plannedSpend, 1500);
});
