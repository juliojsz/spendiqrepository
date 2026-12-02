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
    if (!best || hits > best.hits) best = { hits, idx };
  }
  const missing = required.filter((k) => !best || best.idx[k] < 0);
  throw new Error(`${context}: required column(s) not found: ${missing.map((k) => spec[k][0]).join(', ')}`);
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
