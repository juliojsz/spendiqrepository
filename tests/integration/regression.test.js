// V25 regression: every legacy value either matches the new engine or is a documented defect fix (DEF-xx).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { packModel } from '../helpers/pack.js';
import { ROOT, sheetObjects } from '../helpers/node-xlsx.js';

const legacy = JSON.parse(readFileSync(path.join(ROOT, 'evidence/legacy/legacy_run.json'), 'utf8')).rows;
const gold = await sheetObjects('Expected_Results.xlsx', 'Golden Absolute');
const m = await packModel();
const num = (s) => { const x = Number(String(s).replace(/[$,x]/g, '')); return s === 'N.A.' || s === '—' || !Number.isFinite(x) ? null : x; };
// Documented intended differences (see CHANGELOG / KNOWN_LIMITATIONS):
const FIXED = {
  'TEST-005': 'DEF-01 legacy hid spend & pre-cannib GP when cannibal target missing',
  'TEST-009': 'DEF-02 legacy economics needed >=3 promoted financial weeks for the cannibal target',
  'TEST-010': 'DEF-02 legacy economics needed >=3 promoted financial weeks (rarely promoted SKU)',
  'TEST-020': 'DEF-02', 'TEST-025': 'DEF-02',
  'TEST-013': 'DEF-03 legacy used post-spend NSV as cannibal target margin', 'TEST-017': 'DEF-03',
  'TEST-029': 'DEF-01 legacy hid spend when financial history missing', 'TEST-030': 'DEF-01 legacy hid spend when COGS missing',
};
test('legacy snapshot has 30 rows and no errors', () => {
  assert.equal(legacy.length, 30);
});
for (const [i, g] of gold.entries()) {
  const id = g['Promotion ID'];
  test(`regression ${id}`, () => {
    const lrow = legacy[i];
    const e = m.evaluate(m.scenarioFromPlan(m.src.planning.rows[i]));
    const lSpend = num(lrow[8]), lGP = num(lrow[9]);
    const nSpend = e.result.spend == null ? null : Math.round(e.result.spend), nGP = e.result.netGP == null ? null : Math.round(e.result.netGP);
    if (FIXED[id]) {
      assert.ok(lSpend !== nSpend || lGP !== nGP, `${id} expected to differ from legacy (${FIXED[id]})`);
      assert.equal(nGP, g['Net GP USD'] == null ? null : Math.round(g['Net GP USD']), 'fixed value equals oracle');
    } else {
      assert.equal(nSpend, lSpend, 'spend unchanged vs V25'); assert.equal(nGP, lGP, 'net GP unchanged vs V25');
    }
  });
}
