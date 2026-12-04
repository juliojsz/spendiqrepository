// RC2 — Approved Plan Contract v3 regression: field list / order / types unchanged vs RC1, exclusion rules, precision, governance fields,
// formula-injection safety, valid workbook structure. Writes evidence/rc2/contract_v3_validation.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import path from 'node:path';
import { ROOT, inflateRaw } from '../helpers/node-xlsx.js';
import { APPROVED_COLUMNS, approvedPlanWorkbook, CONTRACT_VERSION, ENGINE_VERSION } from '../../src/app/export.js';
import { createRegistry, STATUS } from '../../src/app/governance.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { pilotModel } from '../helpers/pack_rc2.js';

const RC1 = JSON.parse(readFileSync(path.join(ROOT, 'tests/fixtures/contract_v3_columns_rc1.json'), 'utf8')).columns;
const report = { contract: CONTRACT_VERSION, engine: ENGINE_VERSION, checks: [] };
const ok = (name, pass, detail = '') => { report.checks.push({ name, pass: !!pass, detail }); assert.ok(pass, `${name} ${detail}`); };
/** Raw sheet XML of an xlsx (stored or deflated entries). */
function sheetXml(bytes) {
  const u8 = Buffer.from(bytes), out = {};
  for (let i = 0; i + 30 < u8.length;) {
    if (u8.readUInt32LE(i) !== 0x04034b50) break;
    const method = u8.readUInt16LE(i + 8), csize = u8.readUInt32LE(i + 18), nlen = u8.readUInt16LE(i + 26), xlen = u8.readUInt16LE(i + 28);
    const name = u8.subarray(i + 30, i + 30 + nlen).toString(), data = u8.subarray(i + 30 + nlen + xlen, i + 30 + nlen + xlen + csize);
    out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    i += 30 + nlen + xlen + csize;
  }
  return out;
}

test('CONTRACT-01 v3 field list, order and types identical to RC1', () => {
  const now = APPROVED_COLUMNS.map(([header, type]) => ({ header, type }));
  ok('same number of fields', now.length === RC1.length, `${now.length} vs ${RC1.length}`);
  ok('same headers, order and types', JSON.stringify(now) === JSON.stringify(RC1));
});

test('CONTRACT-02 approved universe, exclusions, precision, governance fields, formula injection, structure', async () => {
  const m = await pilotModel(), g = createRegistry();
  g.reconcile(m.src.planning.rows.map((p) => m.scenarioFromPlan(p)), m.evaluate);
  const injected = '=HYPERLINK("http://example.invalid","x") +1 -2 @SUM(A1) commercial rationale for the account';
  g.setStatus('PIL-001', STATUS.APPROVED);
  g.setStatus('PIL-003', STATUS.APPROVED, { override: { reason: injected, confirmed: true } });
  g.setStatus('PIL-008', STATUS.TEST); g.setStatus('PIL-014', STATUS.REJECTED);
  g.setStatus('PIL-019', STATUS.APPROVED); // will become STALE
  // habitual SKU in mode B (effective counterfactual 8.7654 %), approved as an override
  const hab = { ...g.get('PIL-010').scenario, mode: 'B', cfDiscount: null, discount: 0.05, uplift: 0.10 };
  g.upsert(hab, m.evaluate(hab), { edited: true });
  g.setStatus('PIL-010', STATUS.APPROVED, { override: { reason: 'Discount reduction trial agreed with the distributor', confirmed: true } });
  const m60 = await pilotModel({ funding: 0.6 });
  g.get('PIL-019').scenario = { ...g.get('PIL-019').scenario }; g.revalidate((s) => (s.uid === 'PIL-019' ? m60.evaluate(s) : m.evaluate(s)));
  ok('PIL-019 stale', g.get('PIL-019').status === STATUS.STALE);
  const bytes = approvedPlanWorkbook(g.list());
  const wb = await openWorkbook(bytes, { inflateRaw });
  ok('sheet names', JSON.stringify(wb.sheetNames) === JSON.stringify(['Approved Plan', 'Test Authorized (NOT APPROVED)', 'Read Me']), wb.sheetNames.join('|'));
  ok('sheet names valid for Excel', wb.sheetNames.every((n) => n.length <= 31 && !/[[\]:*?/\\]/.test(n)));
  const rows = await wb.readSheet('Approved Plan'), [head, ...body] = rows;
  const obj = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? null])));
  ok('only APPROVED rows', JSON.stringify(obj.map((r) => r['Promotion ID']).sort()) === JSON.stringify(['PIL-001', 'PIL-003', 'PIL-010']), obj.map((r) => r['Promotion ID']).join(','));
  ok('TEST / STALE / REJECTED / DRAFT excluded', !obj.some((r) => ['PIL-008', 'PIL-019', 'PIL-014', 'PIL-002'].includes(r['Promotion ID'])));
  const t = await wb.readSheet('Test Authorized (NOT APPROVED)');
  ok('test sheet holds only TEST AUTHORIZED', t.length === 2 && t[1][0] === 'PIL-008');
  for (const r of obj) {
    const rec = g.get(r['Promotion ID']), ev = rec.evaluation;
    ok(`${r['Promotion ID']} spend full precision`, r['Approved Spend'] === ev.result.spend);
    ok(`${r['Promotion ID']} GP full precision`, r['Expected GP'] === ev.result.netGP);
    ok(`${r['Promotion ID']} iROI`, r['Expected iROI'] === ev.result.netIroi);
    ok(`${r['Promotion ID']} counterfactual`, (r['Counterfactual Discount %'] ?? 0) === ev.input.cfDiscount);
    ok(`${r['Promotion ID']} recommendation preserved`, r['Economic Recommendation'] === rec.decision.recommendation.action);
    ok(`${r['Promotion ID']} versions`, r['Engine Version'] === ENGINE_VERSION && r['Contract Version'] === CONTRACT_VERSION);
    ok(`${r['Promotion ID']} approval timestamp`, typeof r['Approval Timestamp'] === 'string' && r['Approval Timestamp'] === rec.decidedAt);
  }
  const h = obj.find((r) => r['Promotion ID'] === 'PIL-010');
  ok('effective habitual counterfactual exported exactly (8.7654 %)', Math.abs(h['Counterfactual Discount %'] - 0.087654) < 1e-12, String(h['Counterfactual Discount %']));
  ok('signed (negative) break-even exported', h['Break-even Uplift %'] < 0, String(h['Break-even Uplift %']));
  const o = obj.find((r) => r['Promotion ID'] === 'PIL-003');
  ok('override justification exported verbatim', o['Override Reason'] === injected); ok('approval type', o['Approval Type'] === 'COMMERCIAL OVERRIDE');
  const xml = sheetXml(bytes);
  const sheets = Object.entries(xml).filter(([n]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  ok('no formula cells anywhere (user text can never execute)', sheets.every(([, x]) => !/<f[ >]/.test(x)));
  ok('workbook parts present', ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml'].every((k) => k in xml));
  const pf = (() => { const a = g.byStatus(STATUS.APPROVED); const gp = a.reduce((s, r) => s + r.evaluation.result.netGP, 0), sp = a.reduce((s, r) => s + r.evaluation.result.spend, 0); return gp / sp; })();
  const egp = obj.reduce((s, r) => s + r['Expected GP'], 0), esp = obj.reduce((s, r) => s + r['Approved Spend'], 0);
  ok('approved KPI iROI = Σ GP / Σ spend of the exported rows (not an average of row iROIs)', Math.abs(pf - egp / esp) < 1e-12);
  writeFileSync(path.join(ROOT, 'tests/fixtures/Approved_Plan_RC2_contract.xlsx'), Buffer.from(bytes));
});
test.after(() => { const d = path.join(ROOT, 'evidence/rc2'); mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, 'contract_v3_validation.json'), JSON.stringify(report, null, 1)); });
