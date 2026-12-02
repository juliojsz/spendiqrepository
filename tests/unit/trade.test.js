// EDGE_CASES sheet injected into the active TRADE_SPEND parser path (README instruction).
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFile } from '../helpers/node-xlsx.js';
import { parseTradeRows, TRADE_SPEC } from '../../src/parsers/history.js';
import { locateHeader } from '../../src/parsers/headers.js';
import { reconcileTrade } from '../../src/engine/trade.js';

const wb = await openFile('Trade_Spend_Synthetic.xlsx');
const edge = await wb.readSheet('EDGE_CASES');
const active = await wb.readSheet('TRADE_SPEND');
const header = active[0];
// map EDGE_CASES columns into the active TRADE_SPEND schema
const col = (n) => header.indexOf(n);
const injected = [header, ...edge.slice(1).map((e) => { const r = new Array(header.length).fill(null); r[col('Customer_ID')] = '880001'; r[col('Internal_SKU')] = '990001'; r[col('Canonical_Channel')] = 'DDR'; r[col('Total_Trade_Spend_DOP')] = e[1]; r[col('Cases_Unique')] = e[2]; r[col('Invoice_ID')] = e[3]; r[col('Record_ID')] = e[4]; r[col('Condition_Code')] = e[0]; r[col('Invoice_Date')] = '2025-01-06'; return r; })];
const { headerRow, idx } = locateHeader(injected, TRADE_SPEC, ['spend', 'invoice']);
const parsed = parseTradeRows(injected, headerRow, idx, 'EDGE').rows;

test('reversal only: positive + signed reversal = 800 (original sign preserved)', () => {
  const r = reconcileTrade(parsed.filter((x) => ['E1', 'E2'].includes(x.recordId)), { fx: 50 });
  assert.equal(r.netDop, 800); assert.equal(r.grossPositiveDop, 1000); assert.equal(r.reversalsDop, -200);
});
test('Cases_Unique counted once per invoice = 10; repeated cases flagged none', () => {
  const r = reconcileTrade(parsed, { fx: 50 });
  assert.equal(r.uniqueCases, 10); assert.deepEqual(r.casesRepeatedInvoices, []);
});
test('duplicate Record_ID removed; legitimate second condition kept', () => {
  const r = reconcileTrade(parsed, { fx: 50 });
  assert.equal(r.duplicates.length, 1); assert.equal(r.records.length, 3);
  assert.equal(r.netDop, 900); assert.equal(r.netUsd, 18);
});
test('unmapped customer and channel conflicts separated', () => {
  const customers = new Map([['880001', { channel: 'MODERNO' }]]);
  const r = reconcileTrade(parsed, { fx: 50, customers });
  assert.equal(r.channelConflicts, 3); assert.equal(r.mappedNetDop, 0); assert.equal(r.unmappedNetDop, 900);
});
test('effective discount is spend/(cases×list price), distinct from max condition rate', () => {
  const rows = [{ recordId: 'a', invoice: 'I', sku: 'S', cust: 'C', spendDop: 500, cases: 10, rate: 0.2, wk: 1 }];
  const r = reconcileTrade(rows, { fx: 50, listPriceUsdPerCase: () => 100 });
  assert.equal(r.maxDiscountRate, 0.2); assert.equal(r.effectiveDiscount, 0.01);
});
