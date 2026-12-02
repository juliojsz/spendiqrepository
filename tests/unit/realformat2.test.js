// RD guideline chart, template and trade-coverage traits (structure only; fictitious values).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { parseGuideline, productTokens, matchGuidelineProducts, parsePlanning } from '../../src/parsers/masters.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

const open = (sheets) => openWorkbook(buildWorkbook(sheets), { inflateRaw });
const H = (labels) => labels.map((header) => ({ header: header ?? '' }));

test('RD chart: product blocks, negative Desc Max, sell-out section inherits labels, validity note, column-A product', async () => {
  const reg = {
    name: 'Descuento Regular', columns: H(['', '', 'B&W 700ML', '', '', '', 'OLD PARR 12 750 ML', '', '']),
    rows: [
      ['Sell In Channels', 'Unidad', 'List Price', 'Promo Price', 'Desc Max', '', 'Retail Price', 'Promo Price', 'Desc Max'],
      ['VENTA DIRECTA', 'Botella', 1000, 920, -0.08, 148, 3000, null, null],
      ['DDR', 'Caja', 9000, 8280, -0.08, 148, 30000, 27000, -0.1],
      [],
      ['Sell Out Channels', 'Unidad', 'Retail Price', 'Promo Price', 'Desc Max', '', 'Retail Price', 'Promo Price', 'Desc Max'],
      ['MODERNO', 'Botella', 975, 926, -0.05, null, 3026, 2875, -0.05],
    ],
  };
  const okt = { name: 'Descuento Oktoberfest', columns: H(['*Todo mes de octubre', '', '', '', '', '']), rows: [['SMICE'], ['Sell In Channels', 'Unidad', '', 'Retail Price', 'Promo Price', 'Desc Max'], ['SMI', 'Caja', 42, 3069, 2558, -0.1667]] };
  const g = await parseGuideline(await open([reg, okt]));
  const by = (p, ch) => g.rules.filter((r) => r.product === p && r.channel === ch).map((r) => +r.depth.toFixed(4));
  assert.deepEqual(by('B&W 700ML', 'VENTA DIRECTA'), [0.08]);
  assert.deepEqual(by('B&W 700ML', 'MODERNO'), [0.05], 'sell-out section inherits the product label');
  assert.deepEqual(by('OLD PARR 12 750 ML', 'VENTA DIRECTA'), [], 'blank Desc Max = no rule (absence)');
  assert.deepEqual(by('OLD PARR 12 750 ML', 'DDR'), [0.1]);
  assert.deepEqual(by('SMICE', 'SMI'), [0.1667]);
  assert.equal(g.rules.find((r) => r.product === 'SMICE').validity, 'Todo mes de octubre');
  assert.ok(!g.rules.some((r) => /^(CAJA|BOTELLA)$/i.test(r.product)));
});
test('short product names map to SKUs; most specific label wins; size respected', () => {
  assert.deepEqual(productTokens('B&W 700ML'), { tokens: ['BLACK', 'WHITE'], size: 700 });
  const skus = [
    { id: '1', variant: 'Black & White Blended Whisky', size: 700 }, { id: '2', variant: 'Black & White Blended Whisky', size: 1000 },
    { id: '3', variant: 'Old Parr Aged 12 Years', size: 750 }, { id: '4', variant: 'Old Parr Aged 18 Years', size: 750 },
    { id: '5', variant: 'Johnnie Walker Black Label', size: 750 }, { id: '6', variant: 'Johnnie Walker Double Black', size: 750 },
    { id: '7', variant: "Buchanan's DeLuxe Aged 12 Years", size: 750 },
  ];
  const m = matchGuidelineProducts(['B&W 700ML', 'OLD PARR 12 750 ML', 'OP 18', 'JW BLACK 750ML', 'JW DOUBLE BLACK', 'BUCH 12', 'JW RUBY'], skus);
  const ids = (l) => [...m.get(l)];
  assert.deepEqual(ids('B&W 700ML'), ['1']); assert.deepEqual(ids('OLD PARR 12 750 ML'), ['3']); assert.deepEqual(ids('OP 18'), ['4']);
  assert.deepEqual(ids('JW BLACK 750ML'), ['5']); assert.deepEqual(ids('JW DOUBLE BLACK'), ['6']); assert.deepEqual(ids('BUCH 12'), ['7']); assert.deepEqual(ids('JW RUBY'), []);
});
test('V7 template formula rows (Promo_ID 0, Material 0, no SKU) are not promotions', async () => {
  const cols = H(['Promo_ID', 'Period', 'Channel', 'SKU_Selection', 'Material', 'Proposed_Discount_%', 'Baseline_Units']);
  const r = await parsePlanning(await open([{ name: '1_PROMO_PLAN', columns: cols, rows: [['A1', 'P01', 'SMI', 'X | 1', '1', 0.1, 10], [0, null, null, null, 0, 0, null], [0, null, null, null, 0, 0, null]] }]));
  assert.equal(r.rows.length, 1);
});
