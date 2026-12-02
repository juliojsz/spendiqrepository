// Weekly Sales History parser: OLAP headers, Customer × SKU × Week grain, pivot splits merged, blanks kept missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { parseSales } from '../../src/parsers/history.js';
import { weekKey } from '../../src/domain/keys.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

const H = ['Fiscal Year Name', 'Fiscal Period Name', 'Calendar Week', 'Calendar Week Number', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume', 'Depletion GSV', 'Depletion NSV'];
const open = (rows) => openWorkbook(buildWorkbook([{ name: 'BW', columns: H.map((header) => ({ header })), rows }]), { inflateRaw });

test('SALES-01 OLAP headers; volume and value emitted from one row; GSV/NSV blanks stay missing (volume-only)', async () => {
  const r = await parseSales(await open([
    ['FY25', 'FY25 P01', 'WC 01/07/2024', 27, 'BAR', '7001', 'Bar', '9901', 'Fictional', '0.7L', 2, 0.25, 0.12],
    ['FY24', 'FY24 P01', 'WC 03/07/2023', 27, 'BAR', '7001', 'Bar', '9901', 'Fictional', '0.7L', 3, null, null],
  ]), 'f.xlsx');
  assert.equal(r.volume.length, 2); assert.equal(r.value.length, 1);
  assert.equal(r.value[0].wk, weekKey('2024-07-01')); assert.equal(r.value[0].gsv, 0.25);
  assert.ok(r.issues.some((i) => i.code === 'SALES_VALUE_BLANK'));
});
test('SALES-02 repeated Customer × SKU × Week rows in one file are summed once (pivot split), totals ignored', async () => {
  const r = await parseSales(await open([
    ['FY25', 'FY25 P01', 'WC 01/07/2024', 27, 'BAR', '7001', 'Bar', '9901', 'Fictional', '0.7L', 2, 0.2, 0.1],
    ['FY25', 'FY25 P01', 'WC 01/07/2024', 27, 'BAR', '7001', 'Bar', '9901', 'Fictional', '0.7L', 1, 0.1, 0.05],
    ['Grand Total', null, null, null, null, null, null, null, null, null, 3, 0.3, 0.15],
  ]), 'f.xlsx');
  assert.equal(r.volume.length, 1); assert.equal(r.volume[0].qty, 3);
  assert.ok(Math.abs(r.value[0].gsv - 0.3) < 1e-12 && Math.abs(r.value[0].nsv - 0.15) < 1e-12);
  assert.ok(r.issues.some((i) => i.code === 'SALES_ROWS_MERGED')); assert.ok(r.issues.some((i) => i.code === 'SALES_TOTAL_ROWS'));
});
test('SALES-03 missing value columns produce a diagnostic error listing accepted names', async () => {
  const wb = await openWorkbook(buildWorkbook([{ name: 'BW', columns: ['Calendar Week', 'Point Of Purchase Code', 'SKU', 'Depletion Volume'].map((header) => ({ header })), rows: [['WC 01/07/2024', '1', '2', 3]] }]), { inflateRaw });
  await assert.rejects(() => parseSales(wb, 'x.xlsx'), /Depletion GSV.*accepted/);
});
