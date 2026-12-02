// Canonical keys: channel, SKU, week, dates, fiscal periods. Pure functions.

export const CANONICAL_CHANNELS = ['MODERNO', 'DDR', 'SMI', 'ON TRADE', 'VENTA DIRECTA', 'CEB (LS & WHS C/TIENDA)'];

// Dominican Republic channel rules preserved from V25 historyChannel (line 519).
const CHANNEL_ALIASES = [
  ['MODERNO BEBIDAS', 'MODERNO'], ['KAN', 'MODERNO'], ['PSMT', 'MODERNO'], ['MODERNO', 'MODERNO'],
  ['CEB', 'CEB (LS & WHS C/TIENDA)'], ['CEB (WHS S/TIENDA)', 'CEB (LS & WHS C/TIENDA)'], ['CEB (LS & WHS C/TIENDA)', 'CEB (LS & WHS C/TIENDA)'],
  ['MAYORISTA POTENCIAL', 'DDR'], ['MAYORISTA TOP', 'DDR'], ['WHS POTENCIAL', 'DDR'], ['RESTO WHS', 'DDR'], ['DDR', 'DDR'],
  ['B2B VD', 'VENTA DIRECTA'], ['VENTA DIRECTA', 'VENTA DIRECTA'],
  ['SMI', 'SMI'], ['BARECA', 'ON TRADE'], ['ON TRADE', 'ON TRADE'],
  ['FOOD SERVICES', null],
];
const CH_MAP = new Map(CHANNEL_ALIASES);

/** Canonical channel or null (unmapped → Total Market only). Exact alias match, no fuzzy matching. */
export function canonicalChannel(c) {
  const n = String(c ?? '').toUpperCase().trim().replace(/\s+/g, ' ');
  if (!n) return null;
  return CH_MAP.has(n) ? CH_MAP.get(n) : null;
}

export function cleanId(v) {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v).trim().replace(/\.0+$/, '');
}

const DAY = 86400000;
/** Parse a date: Date, ISO yyyy-mm-dd, dd/mm/yyyy (RD convention), or Excel serial. Returns UTC ms or null. */
export function parseDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isFinite(+v) ? Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()) : null;
  if (typeof v === 'number') {
    if (Math.abs(v) > 1e10) return v; // already epoch milliseconds
    if (v > 20000 && v < 80000) return Math.round((v - 25569) * DAY); // Excel 1900 serial
    return null;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/(?:^|[^\d])(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/); // dd/mm/yyyy, also inside labels such as "WC 03/07/2023"
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(Number(s));
  return null;
}
export const isoDate = (ms) => (ms == null ? null : new Date(ms).toISOString().slice(0, 10));

/** Monday-anchored week key (days since epoch of the ISO-week Monday). */
export function weekKey(v) {
  const ms = parseDate(v);
  if (ms == null) return null;
  const d = new Date(ms);
  const back = (d.getUTCDay() + 6) % 7;
  return Math.round(ms / DAY) - back;
}
export const weekToIso = (wk) => isoDate(wk * DAY);

/** Inclusive duration in days and weeks (days/7). */
export function duration(start, end) {
  const a = parseDate(start), b = parseDate(end);
  if (a == null || b == null || b < a) return { days: null, weeks: null };
  const days = Math.round((b - a) / DAY) + 1;
  return { days, weeks: days / 7 };
}

/** Fiscal year starting July: FY27 = Jul-2026..Jun-2027. Period P01 = July. */
export function fiscalOf(ms) {
  if (ms == null) return null;
  const d = new Date(ms), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const fy = y + (m >= 6 ? 1 : 0);
  const p = ((m - 6 + 12) % 12) + 1;
  return { fy: 'FY' + String(fy % 100).padStart(2, '0'), period: 'P' + String(p).padStart(2, '0') };
}

/** EU (9L equivalent) per physical case. */
export function euPerCase(bottlesPerCase, sizeMl) {
  const b = Number(bottlesPerCase), s = Number(sizeMl);
  return b > 0 && s > 0 ? (b * s) / 1000 / 9 : null;
}

export function normText(v) {
  return String(v ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}
