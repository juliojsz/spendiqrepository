// Header discovery with explicit alias lists. Exact (normalised) matching only.

export const hnorm = (s) => String(s ?? '').toUpperCase().replace(/[%]/g, ' PCT ').replace(/[^A-Z0-9]+/g, '');

/**
 * spec: { key: [aliases...] }, required: keys that must exist.
 * Scans the first `scan` rows for a row satisfying all required keys.
 * Returns { headerRow, idx: {key: colIndex|-1} } or throws a descriptive error.
 */
export function locateHeader(rows, spec, required, { scan = 30, context = 'sheet' } = {}) {
  let best = null;
  for (let r = 0; r < Math.min(scan, rows.length); r++) {
    const row = rows[r] || [];
    const norm = row.map(hnorm);
    const idx = {};
    let hits = 0;
    for (const [k, aliases] of Object.entries(spec)) {
      const set = aliases.map(hnorm);
      idx[k] = norm.findIndex((h) => h && set.includes(h));
      if (idx[k] >= 0) hits++;
    }
    const ok = required.every((k) => idx[k] >= 0);
    if (ok) return { headerRow: r, idx };
    if (!best || hits > best.hits) best = { hits, idx, r, row };
  }
  const missing = required.filter((k) => !best || best.idx[k] < 0);
  const seen = best?.row ? best.row.filter((v) => v != null && String(v).trim() !== '').slice(0, 25).map((v) => String(v).trim()) : [];
  const err = new Error(`${context}: required column(s) not found: ${missing.map((k) => `${spec[k][0]} (accepted: ${spec[k].join(' / ')})`).join('; ')}.` +
    (seen.length ? ` Closest header row ${best.r + 1} contains: ${seen.join(' | ')}` : ''));
  err.headerMissing = true;
  throw err;
}

/** Try preferred sheets first, then every other sheet, until a header row with all required columns is found. */
export async function locateInWorkbook(wb, preferred, pattern, spec, required, opts = {}) {
  const first = [...preferred.map((p) => wb.sheetNames.find((n) => n.toUpperCase().trim() === p.toUpperCase())), ...wb.sheetNames.filter((n) => pattern && pattern.test(n.toUpperCase()))].filter(Boolean);
  const order = [...new Set([...first, ...wb.sheetNames])];
  let firstErr = null;
  for (const sheet of order) {
    const rows = await wb.readSheet(sheet);
    try { return { sheet, rows, ...locateHeader(rows, spec, required, { scan: 60, ...opts, context: `sheet "${sheet}"` }) }; }
    catch (e) { if (!e.headerMissing) throw e; if (!firstErr) firstErr = e; }
  }
  throw new Error(firstErr.message + (order.length > 1 ? ` (searched ${order.length} sheets: ${order.join(', ')})` : ''));
}

export function pickSheet(names, preferred, { pattern } = {}) {
  const up = names.map((n) => n.toUpperCase().trim());
  for (const p of preferred) {
    const i = up.indexOf(p.toUpperCase());
    if (i >= 0) return names[i];
  }
  if (pattern) { const i = up.findIndex((n) => pattern.test(n)); if (i >= 0) return names[i]; }
  return null;
}

export const cell = (row, i) => (i >= 0 ? row[i] ?? null : null);
