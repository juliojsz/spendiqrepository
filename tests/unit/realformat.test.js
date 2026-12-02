// Real RD BW export traits (structure only, fictional values): pivot filter block above a header on row 8,
// "WC dd/mm/yyyy" week labels, a second numeric "Calendar Week", empty shared strings, phonetic runs, total rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { zipStore } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { parseVolume } from '../../src/parsers/history.js';
import { weekKey } from '../../src/domain/keys.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

const strings = ['', 'Country Name', 'Fictional Country', 'Fiscal Period Name', 'Calendar Week', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume', 'FY24 P01', 'WC 03/07/2023', 'BAR', 'Fictional Bar', 'Fictional Whisky', '0.7L', 'Grand Total'];
const si = strings.map((t, i) => (i === 0 ? '<si/>' : i === 3 ? `<si><t>${t}</t><rPh sb="0" eb="1"><t>X</t></rPh></si>` : `<si><t>${t}</t></si>`)).join('');
const c = (ref, s) => `<c r="${ref}" t="s"><v>${s}</v></c>`, n = (ref, v) => `<c r="${ref}"><v>${v}</v></c>`;
const rows = [
  `<row r="2">${c('A2', 1)}${c('B2', 2)}</row>`,
  `<row r="8">${c('A8', 3)}${c('B8', 4)}${c('C8', 4)}${c('D8', 5)}${c('E8', 6)}${c('F8', 7)}${c('G8', 8)}${c('H8', 9)}${c('I8', 10)}${c('J8', 11)}</row>`,
  `<row r="9">${c('A9', 12)}${c('B9', 13)}${n('C9', 28)}${c('D9', 14)}${n('E9', 9100001)}${c('F9', 15)}${n('G9', 9900701)}${c('H9', 16)}${c('I9', 17)}${n('J9', 0)}</row>`,
  `<row r="10"><c r="A10" t="s"><v>0</v></c>${n('E10', 9100002)}${n('G10', 9900702)}${c('I10', 17)}${n('J10', 10)}</row>`,
  `<row r="11">${c('A11', 18)}${n('J11', 10)}</row>`,
];
const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join('')}</sheetData></worksheet>`;
const bytes = zipStore([
  { name: 'xl/workbook.xml', data: '<workbook xmlns:r="r"><sheets><sheet name="BW" sheetId="1" r:id="rId1"/></sheets></workbook>' },
  { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
  { name: 'xl/sharedStrings.xml', data: `<sst>${si}</sst>` },
  { name: 'xl/worksheets/sheet1.xml', data: sheet },
]);

test('empty <si/> keeps shared-string indices; phonetic text excluded', async () => {
  const wb = await openWorkbook(bytes, { inflateRaw });
  const r = await wb.readSheet('BW');
  assert.equal(r[7][0], 'Fiscal Period Name'); assert.equal(r[7][9], 'Depletion Volume'); assert.equal(r[1][0], 'Country Name');
});
test('BW-style export parses: header row 8, "WC dd/mm/yyyy" week, carried labels, total row skipped', async () => {
  const { rows: out, issues } = await parseVolume(await openWorkbook(bytes, { inflateRaw }), 'bw.xlsx');
  assert.equal(out.length, 2);
  assert.equal(out[0].wk, weekKey('2023-07-03')); assert.equal(out[0].cust, '9100001'); assert.equal(out[0].sku, '9900701'); assert.equal(out[0].qty, 0);
  assert.equal(out[1].wk, weekKey('2023-07-03')); assert.equal(out[1].period, 'FY24 P01'); assert.equal(out[1].qty, 10);
  assert.ok(issues.some((i) => i.code === 'VOLUME_TOTAL_ROWS'));
});
test('week label variants', () => {
  assert.equal(weekKey('WC 03/07/2023'), weekKey('2023-07-03'));
  assert.equal(weekKey('28'), null);
});
