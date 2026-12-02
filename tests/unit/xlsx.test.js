import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

test('writer → reader round trip keeps types, blanks and special characters', async () => {
  const bytes = buildWorkbook([{ name: 'Approved Plan', columns: [{ header: 'ID', type: 'text' }, { header: 'Discount %', type: 'pct' }, { header: 'GP', type: 'money' }, { header: 'Note', type: 'text' }], rows: [['A&B <1>', 0.1, -1500.5, null], ['X', null, 0, 'ñ "q"']] }]);
  const wb = await openWorkbook(bytes, { inflateRaw });
  assert.deepEqual(wb.sheetNames, ['Approved Plan']);
  const rows = await wb.readSheet('Approved Plan');
  assert.deepEqual(rows[0], ['ID', 'Discount %', 'GP', 'Note']);
  assert.deepEqual(rows[1].slice(0, 3), ['A&B <1>', 0.1, -1500.5]);
  assert.equal(rows[1][3] ?? null, null);
  assert.deepEqual(rows[2], ['X', null, 0, 'ñ "q"']);
});
test('reader rejects non-xlsx input with a clear error', async () => {
  await assert.rejects(() => openWorkbook(new TextEncoder().encode('not a zip'), { inflateRaw }), /Not a valid \.xlsx/);
});
