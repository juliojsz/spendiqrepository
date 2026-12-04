// RC2 DATA-01 — volume coverage with matched GSV/NSV: same universe in numerator and denominator, positive-volume basis, no clipping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbook } from '../../src/xlsx/writer.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { parseSales, parseValue } from '../../src/parsers/history.js';
import { buildEvidence, economicsConfidence } from '../../src/engine/evidence.js';
import { inflateRaw } from '../helpers/node-xlsx.js';

const customers = new Map([['C1', { channel: 'SMI' }], ['C2', { channel: 'SMI' }], ['C3', { channel: 'SMI' }]]);
const ctx = { customers, euFactor: () => 1, settings: { fx: 50, scale: 1, caseUnit: 'PHYSICAL' } };
const wkDate = (i) => new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10);
const HEAD = ['Calendar Week', 'Point Of Purchase Code', 'SKU', 'Depletion Volume', 'Depletion GSV', 'Depletion NSV'];
const wb = (rows) => openWorkbook(buildWorkbook([{ name: 'Weekly Sales History', columns: HEAD.map((header) => ({ header })), rows }]), { inflateRaw });

test('DATA-01 synthetic acceptance: 100 matched + 20 unmatched positive EU + 10 returned → 83.3333 %; signed net 110 EU', async () => {
  const sales = await parseSales(await wb([
    [wkDate(3), 'C1', 'S1', 60, 600, 540], [wkDate(4), 'C1', 'S1', 40, 400, 360], // matched positive sales: 100 EU
    [wkDate(1), 'C2', 'S1', 20, null, null],                                       // positive sales with missing GSV/NSV: unmatched
    [wkDate(2), 'C3', 'S1', -10, null, null],                                      // return transaction (negative, no financials)
    [wkDate(2), 'C2', 'S1', 0, null, null],                                        // zero-volume record
  ]), 'cov.xlsx');
  const ev = buildEvidence({ volume: sales.volume, value: sales.value, trade: [] }, ctx);
  const d = ev.profiles.get('S1|SMI').diag, c = d.coverage;
  assert.ok(Math.abs(d.matchedCoverage - 100 / 120) < 1e-12, String(d.matchedCoverage));
  assert.equal(c.eligiblePosEU, 120); assert.equal(c.matchedPosEU, 100); assert.equal(c.unmatchedPosEU, 20); assert.equal(c.returnedEU, 10);
  assert.equal(c.signedNetEU, 110, 'signed net volume reconciles separately'); assert.equal(c.zeroVolumeCells, 1);
  assert.ok(d.matchedCoverage >= 0 && d.matchedCoverage <= 1, 'valid without clipping');
});
test('DATA-01 duplicate financial records are counted as duplicates, never as extra matched volume', async () => {
  const sales = await parseSales(await wb([[wkDate(1), 'C1', 'S1', 100, 1000, 900], [wkDate(0), 'C2', 'S1', 20, null, null]]), 'a.xlsx');
  // legacy GSV/NSV file with the same financial row twice (not merged by the legacy parser)
  const H2 = ['Calendar Week', 'Point Of Purchase Code', 'SKU', 'Depletion GSV', 'Depletion NSV'];
  const val = await parseValue(await openWorkbook(buildWorkbook([{ name: 'GSV NSV', columns: H2.map((header) => ({ header })), rows: [[wkDate(1), 'C1', 'S1', 1000, 900], [wkDate(1), 'C1', 'S1', 1000, 900]] }]), { inflateRaw }), 'v.xlsx');
  const ev = buildEvidence({ volume: sales.volume, value: val.rows, trade: [] }, ctx);
  const d = ev.profiles.get('S1|SMI').diag;
  assert.ok(Math.abs(d.matchedCoverage - 100 / 120) < 1e-12, `RC1 produced 200/120 here: ${d.matchedCoverage}`);
  assert.equal(d.coverage.duplicateFinancialRecords, 1);
});
test('DATA-01 a return-only cell never pushes coverage above 100 % (RC1: 143 %)', async () => {
  const sales = await parseSales(await wb([[wkDate(2), 'C1', 'S1', 100, 1000, 900], [wkDate(1), 'C2', 'S1', -30, null, null]]), 'r.xlsx');
  const d = buildEvidence({ volume: sales.volume, value: sales.value, trade: [] }, ctx).profiles.get('S1|SMI').diag;
  assert.equal(d.matchedCoverage, 1); assert.equal(d.coverage.returnedEU, 30); assert.equal(d.coverage.signedNetEU, 70);
});
test('DATA-01 no positive eligible volume → coverage N.A. and the confidence check fails (never imputed)', () => {
  const profile = { diag: { eu: 100, weeks: 10, topCustomerShare: 0.3, gsvCV: 0, nsvCV: 0, lastWeek: 0, matchedCoverage: null, regimeShare: 1 } };
  const c = economicsConfidence(profile, { beforeWk: 7 });
  assert.equal(c.checks.find((x) => x.id === 'coverage').pass, false); assert.ok(c.failed.includes('Volume with matched GSV/NSV'));
});
