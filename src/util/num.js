// Null-preserving numeric helpers. Missing values stay null — never silently 0.

/** Parse a number; returns null for blank / non-numeric. Accepts "1,234.5", "12%" (→ 12, not scaled). */
export function num(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return null;
  const s = String(v).trim().replace(/,/g, '').replace(/%$/, '').trim();
  if (s === '' || s === '-' || /^n\.?a\.?$/i.test(s)) return null;
  const x = Number(s);
  return Number.isFinite(x) ? x : null;
}

/**
 * Normalise a percentage-like input to a fraction, preserving sign.
 * Rules (explicit, documented in FINANCIAL_METHODOLOGY.md):
 *  - "12%" string → 0.12
 *  - number with |x| > 1.5 → treated as percent points (15 → 0.15, -10 → -0.10)
 *  - otherwise a fraction (0.15 → 0.15, -0.1 → -0.1, 1.2 → 1.2 i.e. +120 %)
 * Returns null when blank.
 */
export function fraction(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string' && v.trim().endsWith('%')) {
    const x = num(v);
    return x == null ? null : x / 100;
  }
  const x = num(v);
  if (x == null) return null;
  return Math.abs(x) > 1.5 ? x / 100 : x;
}

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export function median(a) {
  const v = a.filter(isNum).sort((x, y) => x - y);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export function quantile(a, q) {
  const v = a.filter(isNum).sort((x, y) => x - y);
  if (!v.length) return null;
  const pos = (v.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}
export function stdev(a) {
  const v = a.filter(isNum);
  if (v.length < 2) return null;
  const m = sum(v) / v.length;
  return Math.sqrt(sum(v.map((x) => (x - m) ** 2)) / (v.length - 1));
}
/** Safe division: null if either side missing or denominator 0. */
export function div(a, b) {
  return isNum(a) && isNum(b) && b !== 0 ? a / b : null;
}
/** Null-propagating arithmetic: returns null if any operand is null. */
export function nz(...xs) {
  return xs.every(isNum);
}

export function stableHash(obj) {
  const s = typeof obj === 'string' ? obj : JSON.stringify(obj, Object.keys(flatKeys(obj)).sort());
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function flatKeys(o, acc = {}) {
  if (o && typeof o === 'object') for (const k of Object.keys(o)) { acc[k] = 1; flatKeys(o[k], acc); }
  return acc;
}
