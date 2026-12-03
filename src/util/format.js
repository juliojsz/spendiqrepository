import { isNum } from './num.js';

export const NA = 'N.A.';
/** Round to `digits`, then drop the sign of a result that rounds to zero (no "−$0", "-0.0%", "-0.00x"). */
function signed(v, digits) {
  const f = 10 ** digits, r = Math.round(Math.abs(v) * f) / f;
  return { neg: v < 0 && r !== 0, abs: r };
}
/**
 * USD. Whole dollars by default; cents when |v| < 100 and rounding to whole dollars would change the value
 * (so $0.40 is not shown as $0). An explicit `digits` overrides.
 */
export function money(v, digits) {
  if (!isNum(v)) return NA;
  const d = digits ?? (Math.abs(v) < 100 && Math.abs(v - Math.round(v)) >= 0.005 ? 2 : 0);
  const { neg, abs } = signed(v, d);
  return (neg ? '−$' : '$') + abs.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function pct(v, digits = 1) {
  if (!isNum(v)) return NA;
  const { neg, abs } = signed(v * 100, digits);
  return (neg ? '-' : '') + abs.toFixed(digits) + '%';
}
export function mult(v) {
  if (!isNum(v)) return NA;
  const { neg, abs } = signed(v, 2);
  return (neg ? '-' : '') + abs.toFixed(2) + 'x';
}
export function int(v) {
  if (!isNum(v)) return NA;
  const { neg, abs } = signed(v, 0);
  return (neg ? '-' : '') + abs.toLocaleString('en-US');
}
/** Volume in EU: two decimals below 100 EU when the value is fractional (low-volume promotions stay visible), whole EU otherwise. */
export function eu(v) {
  if (!isNum(v)) return NA;
  const d = Math.abs(v) < 100 && Math.abs(v - Math.round(v)) >= 0.005 ? 2 : 0;
  const { neg, abs } = signed(v, d);
  return (neg ? '-' : '') + abs.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function dec(v, d = 2) {
  if (!isNum(v)) return NA;
  const { neg, abs } = signed(v, d);
  return (neg ? '-' : '') + abs.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
