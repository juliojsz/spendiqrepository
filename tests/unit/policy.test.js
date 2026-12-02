import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, optimize, policyFor, DEFAULT_POLICY } from '../../src/engine/policy.js';
import { assumptionSupport } from '../../src/engine/evidence.js';

test('Decision Policy: no cap by default; optional maximum discount', () => {
  assert.equal(policyFor(DEFAULT_POLICY, 0.4).status, 'NONE');
  assert.equal(policyFor({ maxDiscount: 0.2 }, 0.2).status, 'WITHIN');
  assert.equal(policyFor({ maxDiscount: 0.2 }, 0.21).status, 'EXCEEDS');
});
const ok = { econReady: true, baseReady: true, targetOk: true, spend: 1000, netGP: 200, netIroi: 0.2 };
test('economic recommendation order: data review → test(D) → redesign → policy/optimum → evidence → approve', () => {
  assert.equal(decide({ r: { ...ok, econReady: false } }).action, 'DATA REVIEW');
  assert.equal(decide({ r: { ...ok, targetOk: false } }).action, 'DATA REVIEW');
  assert.equal(decide({ r: ok, mode: 'D' }).action, 'TEST');
  assert.equal(decide({ r: { ...ok, netIroi: -0.1, netGP: -100 } }).action, 'REDESIGN');
  assert.equal(decide({ r: ok, policy: { hurdle: 0.5 } }).action, 'REDESIGN');
  assert.equal(decide({ r: { ...ok, spend: 0, netIroi: null } }).action, 'REDESIGN');
  assert.equal(decide({ r: ok, discount: 0.25, policy: { maxDiscount: 0.2 }, support: { supported: true } }).action, 'OPTIMIZE');
  assert.equal(decide({ r: ok, discount: 0.15, opt: { best: { d: 0.1 } }, support: { supported: true } }).action, 'OPTIMIZE');
  assert.equal(decide({ r: ok, support: { supported: false, reason: 'x' } }).action, 'TEST');
  assert.equal(decide({ r: ok, support: { supported: false, reason: 'x' }, policy: { requireEvidence: false } }).action, 'APPROVE');
  assert.equal(decide({ r: ok, support: { supported: true, reason: 'ok' } }).action, 'APPROVE');
});
test('no guideline anywhere: a missing guideline can never produce DATA REVIEW or TEST', () => {
  const d = decide({ r: ok, support: { supported: true, reason: 'ok' }, discount: 0.4 });
  assert.equal(d.action, 'APPROVE'); assert.ok(!/guideline/i.test(d.reason));
});
test('assumption support: no extrapolation, LOW confidence rejected, above-range rejected', () => {
  const resp = { points: [{ d: 0.1, n: 10, median: 0.3, q1: 0.28, q3: 0.32, confidence: 'HIGH' }, { d: 0.05, n: 2, median: 0.1, q1: 0.1, q3: 0.1, confidence: 'LOW' }] };
  assert.equal(assumptionSupport(resp, 0.1, 0.3).supported, true);
  assert.equal(assumptionSupport(resp, 0.1, 0.5).supported, false);
  assert.equal(assumptionSupport(resp, 0.15, 0.3).supported, false);
  assert.equal(assumptionSupport(resp, 0.05, 0.1).supported, false);
});
test('optimizer: N.A. without evidence; optional cap and budget respected', () => {
  assert.equal(optimize({ resp: { points: [] }, baseInput: {} }).best, null);
  const base = { baselineEU: 1000, econ: { gsv: 120, other: 10, cogs: 60, fundingBase: 100 } };
  const resp = { points: [{ d: 0.1, median: 0.3, confidence: 'HIGH', n: 9 }, { d: 0.05, median: 0.2, confidence: 'HIGH', n: 9 }] };
  assert.equal(optimize({ resp, baseInput: base }).best.d, 0.05);
  assert.equal(optimize({ resp, baseInput: base, policy: { maxDiscount: 0.04 } }).best, null);
});
