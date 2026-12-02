// RD template traits (structure only; fictitious values). Guideline parsing was removed with the Promo Guideline input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { parsePlanning } from '../../src/parsers/masters.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

const open = (sheets) => openWorkbook(buildWorkbook(sheets), { inflateRaw });
const H = (labels) => labels.map((header) => ({ header: header ?? '' }));

test('V7 template formula rows (Promo_ID 0, Material 0, no SKU) are not promotions', async () => {
  const cols = H(['Promo_ID', 'Period', 'Channel', 'SKU_Selection', 'Material', 'Proposed_Discount_%', 'Baseline_Units']);
  const r = await parsePlanning(await open([{ name: '1_PROMO_PLAN', columns: cols, rows: [['A1', 'P01', 'SMI', 'X | 1', '1', 0.1, 10], [0, null, null, null, 0, 0, null], [0, null, null, null, 0, 0, null]] }]));
  assert.equal(r.rows.length, 1);
});
