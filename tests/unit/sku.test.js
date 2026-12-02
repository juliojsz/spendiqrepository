// BW SKU mapping export traits: "0.75L" volume, "06X01 STANDARD" package configuration, other sheet names, total rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSizeMl, parseUnitsPerCase, parseSku } from '../../src/parsers/masters.js';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

test('size parsing: litres and millilitres', () => {
  for (const [v, ml] of [['0.75L', 750], ['1.0L', 1000], ['0.7L', 700], ['750ml', 750], ['1000 ML', 1000], ['37.5cl', 375], [750, 750], [0.75, 750], ['', null], ['n/a', null]]) assert.equal(parseSizeMl(v), ml, String(v));
});
test('units per case from Package Configuration', () => {
  for (const [v, n] of [['06X01 STANDARD', 6], ['12X01 STANDARD', 12], ['04X06', 24], ['24', 24], [12, 12], ['STANDARD', null], [null, null]]) assert.equal(parseUnitsPerCase(v), n, String(v));
});
test('BW SKU export parses from any sheet name; EU per case = bottles × ml / 9000', async () => {
  const cols = ['SKU', 'Individual Variant', 'Volume', 'Package Configuration', 'Depletion Volume'].map((header) => ({ header }));
  const b = buildWorkbook([{ name: 'Sheet1', columns: [{ header: 'x' }], rows: [] }, { name: 'BW', columns: cols, rows: [['9900801', 'Fictional Malt 15YO', '0.75L', '06X01 STANDARD', 6], ['9900802', 'Fictional Whisky', '0.75L', '12X01 STANDARD', 358], ['Grand Total', null, null, null, 364]] }]);
  const r = await parseSku(await openWorkbook(b, { inflateRaw }));
  assert.equal(r.sheet, 'BW'); assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows.map((x) => [x.id, x.size, x.bpc]), [['9900801', 750, 6], ['9900802', 750, 12]]);
  assert.equal(r.rows[0].euFactor, 0.5); assert.equal(r.rows[1].euFactor, 1);
  assert.ok(r.issues.some((i) => i.code === 'SKU_TOTAL_ROWS'));
});
