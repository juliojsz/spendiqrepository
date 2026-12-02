import test from 'node:test';
import assert from 'node:assert/strict';
import { guidelineFor, decide, optimize } from '../../src/engine/policy.js';
import { assumptionSupport } from '../../src/engine/evidence.js';

const sku = { id: '990001', variant: 'Fictional Brand 01', size: 500, label: 'Fictional Brand 01 500ml' };
const rule = (depth, ch = 'SMI', product = 'Fictional Brand 01 500ml') => ({ event: 'REGULAR', kind: 'REGULAR', channel: ch, product, productKey: product.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(), depth, source: 'x' });

test('guideline: within / exceeds / no rule / ambiguous / no guideline', () => {
  const g = { rules: [rule(0.2)] };
  assert.equal(guidelineFor(g, { channel: 'SMI', sku, discount: 0.2 }).status, 'WITHIN');
  assert.equal(guidelineFor(g, { channel: 'SMI', sku, discount: 0.21 }).status, 'EXCEEDS');
  assert.equal(guidelineFor(g, { channel: 'DDR', sku, discount: 0.1 }).status, 'NO_RULE');
  assert.equal(guidelineFor({ rules: [rule(0.2), rule(0.15)] }, { channel: 'SMI', sku, discount: 0.1 }).status, 'AMBIGUOUS');
  assert.equal(guidelineFor(null, { channel: 'SMI', sku }).status, 'NO_GUIDELINE');
  assert.equal(guidelineFor(g, { channel: null, sku }).status, 'CHANNEL_UNMAPPED');
});
const ok = { econReady: true, baseReady: true, targetOk: true, spend: 1000, netGP: 200, netIroi: 0.2 };
const W = { status: 'WITHIN', depth: 0.2 };
test('decision order: data review → guideline → redesign → optimize → test → approve', () => {
  assert.equal(decide({ r: { ...ok, econReady: false }, guideline: W }).action, 'DATA REVIEW');
  assert.equal(decide({ r: { ...ok, targetOk: false }, guideline: W }).action, 'DATA REVIEW');
  assert.equal(decide({ r: ok, guideline: { status: 'EXCEEDS', reason: 'x' } }).action, 'OPTIMIZE');
  assert.equal(decide({ r: { ...ok, netIroi: -0.1, netGP: -100 }, guideline: W }).action, 'REDESIGN');
  assert.equal(decide({ r: ok, guideline: W, hurdle: 0.5 }).action, 'REDESIGN');
  assert.equal(decide({ r: { ...ok, spend: 0, netIroi: null }, guideline: W }).action, 'REDESIGN');
  assert.equal(decide({ r: ok, guideline: W, discount: 0.15, opt: { best: { d: 0.1 } }, support: { supported: true } }).action, 'OPTIMIZE');
  assert.equal(decide({ r: ok, guideline: { status: 'NO_RULE', reason: 'x' }, support: { supported: true } }).action, 'TEST');
  assert.equal(decide({ r: ok, guideline: W, support: { supported: false, reason: 'x' } }).action, 'TEST');
  assert.equal(decide({ r: ok, guideline: W, mode: 'D' }).action, 'TEST');
  assert.equal(decide({ r: ok, guideline: W, support: { supported: true, reason: 'ok' } }).action, 'APPROVE');
});
test('assumption support: no extrapolation, LOW confidence rejected, above-range rejected', () => {
  const resp = { points: [{ d: 0.1, n: 10, median: 0.3, q1: 0.28, q3: 0.32, confidence: 'HIGH' }, { d: 0.05, n: 2, median: 0.1, q1: 0.1, q3: 0.1, confidence: 'LOW' }] };
  assert.equal(assumptionSupport(resp, 0.1, 0.3).supported, true);
  assert.equal(assumptionSupport(resp, 0.1, 0.5).supported, false);
  assert.equal(assumptionSupport(resp, 0.15, 0.3).supported, false);
  assert.equal(assumptionSupport(resp, 0.05, 0.1).supported, false);
});
test('optimizer returns N.A. without evidence or guideline', () => {
  assert.equal(optimize({ resp: { points: [] }, guideline: W, baseInput: {} }).best, null);
  assert.equal(optimize({ resp: { points: [{ d: 0.1, median: 0.3, confidence: 'HIGH', n: 9 }] }, guideline: { status: 'NO_RULE' }, baseInput: {} }).best, null);
});
