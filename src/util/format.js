import { isNum } from './num.js';

export const NA = 'N.A.';
export function money(v, digits = 0) {
  if (!isNum(v)) return NA;
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (v < 0 ? '−$' : '$') + s;
}
export function pct(v, digits = 1) {
  return isNum(v) ? (v * 100).toFixed(digits) + '%' : NA;
}
export function mult(v) {
  return isNum(v) ? v.toFixed(2) + 'x' : NA;
}
export function int(v) {
  return isNum(v) ? Math.round(v).toLocaleString('en-US') : NA;
}
export function dec(v, d = 2) {
  return isNum(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : NA;
}
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
