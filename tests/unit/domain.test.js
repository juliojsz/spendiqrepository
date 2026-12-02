import test from 'node:test';
import assert from 'node:assert/strict';
import { num, fraction, stableHash } from '../../src/util/num.js';
import { parseDate, weekKey, isoDate, duration, canonicalChannel, euPerCase, fiscalOf } from '../../src/domain/keys.js';

test('num keeps missing as null, never 0', () => {
  assert.equal(num(''), null); assert.equal(num(null), null); assert.equal(num('N.A.'), null); assert.equal(num('1,234.5'), 1234.5); assert.equal(num(0), 0);
});
test('fraction preserves sign and disambiguates percent points (V25 rate() defect)', () => {
  assert.equal(fraction(-15), -0.15); assert.equal(fraction(-0.1), -0.1); assert.equal(fraction('12%'), 0.12);
  assert.equal(fraction(1.2), 1.2); assert.equal(fraction(150), 1.5); assert.equal(fraction(''), null); assert.equal(fraction(0), 0);
});
test('dates: ISO, dd/mm/yyyy (RD), Excel serial, epoch ms', () => {
  assert.equal(isoDate(parseDate('2026-07-01')), '2026-07-01');
  assert.equal(isoDate(parseDate('03/07/2023')), '2023-07-03');
  assert.equal(isoDate(parseDate(45110)), '2023-07-03');
  assert.equal(isoDate(parseDate(Date.UTC(2023, 6, 3))), '2023-07-03');
  assert.equal(parseDate('garbage'), null);
});
test('weekKey anchors to Monday regardless of input format', () => {
  const k = weekKey('2023-07-03');
  assert.equal(weekKey('05/07/2023'), k); assert.equal(weekKey('2023-07-09'), k); assert.equal(weekKey(45110), k); assert.equal(weekKey('2023-07-10'), k + 7);
});
test('inclusive duration days/7', () => {
  assert.deepEqual(duration('2026-07-01', '2026-07-28'), { days: 28, weeks: 4 });
  assert.deepEqual(duration('2026-07-01', '2026-07-01'), { days: 1, weeks: 1 / 7 });
  assert.deepEqual(duration('2026-07-02', '2026-07-01'), { days: null, weeks: null });
});
test('RD channel rules preserved; unmapped → null (Total Market only)', () => {
  assert.equal(canonicalChannel('Kan'), 'MODERNO'); assert.equal(canonicalChannel('B2B VD'), 'VENTA DIRECTA'); assert.equal(canonicalChannel('Bareca'), 'ON TRADE');
  assert.equal(canonicalChannel('Mayorista Top'), 'DDR'); assert.equal(canonicalChannel('CEB'), 'CEB (LS & WHS C/TIENDA)');
  assert.equal(canonicalChannel('Food Services'), null); assert.equal(canonicalChannel('Unknown'), null);
});
test('EU per case = bottles × ml / 9000', () => {
  assert.equal(euPerCase(12, 750), 1); assert.equal(euPerCase(6, 750), 0.5); assert.equal(euPerCase(null, 750), null);
});
test('fiscal year July start', () => { assert.deepEqual(fiscalOf(Date.UTC(2026, 6, 1)), { fy: 'FY27', period: 'P01' }); assert.deepEqual(fiscalOf(Date.UTC(2027, 5, 30)), { fy: 'FY27', period: 'P12' }); });
test('stableHash deterministic and key-order independent', () => { assert.equal(stableHash({ a: 1, b: 2 }), stableHash({ b: 2, a: 1 })); assert.notEqual(stableHash({ a: 1 }), stableHash({ a: 2 })); });
