// Performance on 4× the synthetic history (≈225k depletion, 145k GSV/NSV, 68k trade rows) — engine only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { loadPack, PACK_SETTINGS } from '../helpers/pack.js';
import { createModel } from '../../src/app/model.js';
import { ROOT } from '../helpers/node-xlsx.js';

test('PERF-01 model build + 30 evaluations on 4× history within budget', async () => {
  const src = await loadPack();
  const x4 = (a, f) => [0, 1, 2, 3].flatMap((k) => a.map((r) => f(r, k)));
  const big = { ...src, history: {
    volume: x4(src.history.volume, (r, k) => ({ ...r, cust: r.cust + '_' + k })),
    value: x4(src.history.value, (r, k) => ({ ...r, cust: r.cust + '_' + k })),
    trade: x4(src.history.trade, (r, k) => ({ ...r, cust: r.cust + '_' + k, recordId: r.recordId + '_' + k })),
  } };
  const custs = new Map(src.customers.map);
  for (const [id, c] of src.customers.map) for (let k = 0; k < 4; k++) custs.set(id + '_' + k, c);
  big.customers = { ...src.customers, map: custs };
  const mem0 = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  const m = createModel(big, PACK_SETTINGS);
  const tBuild = performance.now() - t0;
  const t1 = performance.now();
  const evals = src.planning.rows.map((p) => m.evaluate(m.scenarioFromPlan(p)));
  const tEval = performance.now() - t1;
  const heapMB = Math.round((process.memoryUsage().heapUsed - mem0) / 1048576);
  const rows = { volume: big.history.volume.length, value: big.history.value.length, trade: big.history.trade.length };
  mkdirSync(path.join(ROOT, 'evidence/performance'), { recursive: true });
  writeFileSync(path.join(ROOT, 'evidence/performance/perf.json'), JSON.stringify({ rows, buildMs: Math.round(tBuild), evaluate30Ms: Math.round(tEval), heapDeltaMB: heapMB, node: process.version }, null, 2));
  assert.ok(tBuild < 30000, `build ${tBuild} ms`); assert.ok(tEval < 10000, `evaluate ${tEval} ms`);
  // results are invariant to replication (per-EU economics, scaled volumes): spot check
  assert.ok(Math.abs(evals[2].econ.other - 10) < 1e-9);
});
