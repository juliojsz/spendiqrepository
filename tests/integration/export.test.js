import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { packModel } from '../helpers/pack.js';
import { inflateRaw, ROOT } from '../helpers/node-xlsx.js';
import { createRegistry, STATUS } from '../../src/app/governance.js';
import { approvedPlanWorkbook, APPROVED_COLUMNS } from '../../src/app/export.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { parseSku, parsePlanning } from '../../src/parsers/masters.js';

const m = await packModel();
const reg = createRegistry();
for (const p of m.src.planning.rows) { const s = m.scenarioFromPlan(p); reg.upsert(s, m.evaluate(s)); }
for (const id of ['TEST-003', 'TEST-008', 'TEST-018', 'TEST-023']) reg.setStatus(id, STATUS.APPROVED, { now: new Date('2026-12-02T10:00:00Z') });
// lab scenario: 5% depth on 990003/SMI has no observed evidence → TEST (authorizable, not approvable)
const lab = { ...m.scenarioFromPlan(m.src.planning.rows[2]), uid: null, promoId: null, origin: 'LAB', discount: 0.05, uplift: 0.3, plannedSpend: null };
const labEval = m.evaluate(lab);
assert.equal(labEval.decision.action, 'TEST');
const testUid = reg.upsert(lab, labEval);
reg.setStatus(testUid, STATUS.TEST);
const bytes = approvedPlanWorkbook(reg.list(), new Date('2026-12-02T10:00:00Z'));
mkdirSync(path.join(ROOT, 'evidence/integration'), { recursive: true });
writeFileSync(path.join(ROOT, 'evidence/integration/SpendIQ_Approved_Plan_synthetic.xlsx'), bytes);

test('export contains only APPROVED rows on "Approved Plan"; test rows on separate sheet', async () => {
  const wb = await openWorkbook(bytes, { inflateRaw });
  assert.equal(wb.sheetNames[0], 'Approved Plan');
  const rows = await wb.readSheet('Approved Plan');
  assert.deepEqual(rows[0], APPROVED_COLUMNS.map((c) => c[0]));
  assert.equal(rows.length - 1, 4);
  const h = rows[0], st = h.indexOf('Approval Status');
  assert.ok(rows.slice(1).every((r) => r[st] === 'APPROVED'));
  const t = await wb.readSheet('Test Authorized (NOT APPROVED)');
  assert.equal(t.length - 1, 1); assert.equal(t[1][st], 'TEST AUTHORIZED');
});
test('typed numeric cells: percentages are fractions, money numeric, blanks for N.A.', async () => {
  const wb = await openWorkbook(bytes, { inflateRaw });
  const rows = await wb.readSheet('Approved Plan');
  const h = rows[0], r = rows.find((x) => x[0] === 'TEST-003');
  const v = (n) => r[h.indexOf(n)];
  assert.equal(v('Approved Discount %'), 0.1); assert.equal(v('Expected Uplift %'), 0.3); assert.equal(v('Approved Spend'), 13000);
  assert.equal(v('Expected GP'), 2000); assert.ok(Math.abs(v('Expected iROI') - 2000 / 13000) < 1e-12); assert.equal(v('Expected EU'), 1300);
  assert.equal(v('Start Date'), '2026-07-01'); assert.equal(v('Duration Days'), 28); assert.equal(v('Approval Date'), '2026-12-02');
  assert.equal(v('Size'), 750);
});
test('SKU MAP alternative path parses (no SKU_MASTER sheet)', async () => {
  const b = buildWorkbook([{ name: 'SKU MAP', columns: [{ header: 'SKU' }, { header: 'Individual Variant' }, { header: 'Volume' }], rows: [['990001', 'Fictional Brand 01', '500ml'], ['990002', 'Fictional Brand 02', '1000ml']] }]);
  const r = await parseSku(await openWorkbook(b, { inflateRaw }));
  assert.equal(r.mode, 'SKU_MAP'); assert.deepEqual(r.rows.map((x) => x.size), [500, 1000]);
});
test('duplicate Promo_ID and blank baseline are reported, baseline stays null (not 0)', async () => {
  const cols = ['Promo_ID', 'Period', 'Channel', 'SKU_Selection', 'Proposed_Discount_%', 'Baseline_Units'].map((header) => ({ header }));
  const b = buildWorkbook([{ name: '1_PROMO_PLAN', columns: cols, rows: [['X1', 'P01', 'SMI', 'B | 990001', 0.1, null], ['X1', 'P01', 'SMI', 'B | 990001', 0.1, 500]] }]);
  const r = await parsePlanning(await openWorkbook(b, { inflateRaw }));
  assert.equal(r.rows[0].baselineQty, null); assert.equal(r.rows[1].uid, 'X1#3');
  assert.ok(r.issues.some((i) => i.code === 'DUPLICATE_PROMO_ID'));
});
