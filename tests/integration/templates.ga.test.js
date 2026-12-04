// GA — input templates and synthetic examples are compatible with the frozen importers (no parser was changed for them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, inflateRaw } from '../helpers/node-xlsx.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { locateHeader } from '../../src/parsers/headers.js';
import { loadSources } from '../../src/app/loader.js';
import { createModel } from '../../src/app/model.js';
import { EXPECTED } from '../helpers/pack_rc2.js';

const DIR = path.join(ROOT, 'input_templates');
const DICT = JSON.parse(readFileSync(path.join(ROOT, 'evidence/ga/input_dictionary.json'), 'utf8'));
const SHEET = { planning: '1_PROMO_PLAN', sku: 'SKU_MASTER', customer: 'CUSTOMER_MASTER', price: 'PRICE_MASTER', cogs: 'COGS_MASTER', sales: 'Weekly Sales History', trade: 'TRADE_SPEND', memory: 'Promo Memory' };
const NUM = { planning: '01', sku: '02', customer: '03', price: '04', cogs: '05', sales: '06', trade: '07', memory: '08' };
const require_ = (sub, n) => { const f = (JSON.parse(readFileSync(path.join(DIR, 'templates_manifest.json'), 'utf8'))).filter((x) => x.startsWith(sub + '/') && x.includes(`_${n}_`)); assert.ok(f.length, `${sub} ${n}`); return f.map((x) => x.slice(sub.length + 1)); };
const file = (sub, id) => require_(sub, NUM[id]).map((n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(DIR, sub, n))) }));
const set = (sub) => { const fl = Object.fromEntries(['planning', 'sku', 'customer', 'price', 'cogs', 'memory'].map((k) => [k, file(sub, k)[0]])); fl.history = { sales: file(sub, 'sales'), trade: file(sub, 'trade') }; return fl; };

test('TPL-01 every blank template: the data sheet is first, its header is row 1, and EVERY documented column is recognized by the importer', async () => {
  assert.ok(existsSync(path.join(DIR, 'SpendIQ_1.0_Input_Data_Dictionary.xlsx')));
  for (const inp of DICT.inputs) {
    const [f] = file('blank', inp.id), wb = await openWorkbook(f.buffer, { inflateRaw });
    assert.equal(wb.sheetNames[0], SHEET[inp.id], inp.id); assert.ok(wb.sheetNames.includes('Instrucciones'));
    const rows = await wb.readSheet(wb.sheetNames[0]);
    const spec = Object.fromEntries(inp.fields.map((x) => [x.key, x.aliases]));
    const { headerRow, idx } = locateHeader(rows, spec, inp.fields.filter((x) => x.requiredByParser).map((x) => x.key));
    assert.equal(headerRow, 0, inp.id);
    for (const x of inp.fields) assert.ok(idx[x.key] >= 0, `${inp.id}.${x.key} recognized`);
    assert.equal(rows.length, 1, 'blank: header only');
  }
});
test('TPL-02 the blank template set imports without error (0 promotions)', async () => {
  const src = await loadSources(set('blank'), { inflateRaw });
  assert.equal(src.planning.rows.length, 0); assert.equal(src.sku.rows.length, 0);
  assert.ok(!src.issues.some((i) => i.level === 'error'), JSON.stringify(src.issues.filter((i) => i.level === 'error')));
});
test('TPL-03 the populated synthetic examples (template layout, with instruction sheets) reproduce the 57 independent pilot expectations exactly', async () => {
  const src = await loadSources(set('examples'), { inflateRaw });
  assert.equal(src.planning.rows.length, 57); assert.equal(src.historyCounts.sales > 0, true); assert.ok(src.memory.rows.length === 2);
  const m = createModel(src, EXPECTED.settings);
  for (const p of src.planning.rows) {
    const ev = m.evaluate(m.scenarioFromPlan(p)), e = EXPECTED.plan50[p.promoId];
    const v = { baselineEU: ev.input.baselineEU, spend: ev.result.spend, netGP: ev.result.netGP, netIroi: ev.result.netIroi, beUplift: ev.result.beUplift, decision: ev.decision.action, fundingBase: ev.econ.fundingBase };
    for (const [k, x] of Object.entries(v)) assert.ok(typeof e[k] === 'string' ? x === e[k] : e[k] == null ? x == null : Math.abs(x - e[k]) <= 1e-6 * Math.max(1, Math.abs(e[k])), `${p.promoId} ${k}: ${x} vs ${e[k]}`);
  }
});
