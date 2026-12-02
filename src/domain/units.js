// Input unit contract and conversions. Every normalization of volume or per-unit money goes through here,
// returns the raw value, the normalized value and a human-readable lineage string (shown in Source / Formula).
import { isNum } from '../util/num.js';

export const VOLUME_UNITS = { BOTTLES: 'BOTTLES', PHYSICAL: 'PHYSICAL', EU: 'EU' };
export const UNIT_LABEL = { BOTTLES: 'bottles', PHYSICAL: 'physical cases', EU: 'EU (9L)' };

/** Normalize a declared unit ("Bottles", "Botellas", "Units", "Cases", "Cajas", "EU", "9L") → BOTTLES | PHYSICAL | EU | null. */
export function parseVolumeUnit(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (!s) return null;
  if (/^(EU|9L|9 ?LT|NINE|EQUIVALENT)/.test(s)) return VOLUME_UNITS.EU;
  if (/^(BOT|BTL|UNIT|UNIDAD|BOTELLA)/.test(s)) return VOLUME_UNITS.BOTTLES;
  if (/^(CASE|CAJA|CS|PHYS|FISIC|FÍSIC)/.test(s)) return VOLUME_UNITS.PHYSICAL;
  return null;
}

const fmt = (x, d = 4) => (isNum(x) ? Number(x.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d }) : 'N.A.');

/**
 * Volume → EU (9-litre equivalent).
 *   bottles: EU = bottles × size_ml / 9000
 *   cases:   EU = cases × bottles_per_case × size_ml / 9000
 *   EU:      unchanged
 */
export function volumeToEU(qty, unit, { sizeMl, bottlesPerCase } = {}) {
  if (!isNum(qty)) return { eu: null, raw: qty, unit, lineage: 'N.A. — quantity missing' };
  if (unit === VOLUME_UNITS.EU) return { eu: qty, raw: qty, unit, lineage: `${fmt(qty)} EU (input already EU)` };
  if (unit === VOLUME_UNITS.BOTTLES) {
    if (!(sizeMl > 0)) return { eu: null, raw: qty, unit, error: 'bottle size (ml) missing', lineage: `N.A. — ${fmt(qty)} bottles but bottle size missing` };
    const eu = (qty * sizeMl) / 9000;
    return { eu, raw: qty, unit, lineage: `${fmt(qty)} bottles × ${fmt(sizeMl)} ml ÷ 9000 = ${fmt(eu)} EU` };
  }
  if (unit === VOLUME_UNITS.PHYSICAL) {
    if (!(sizeMl > 0) || !(bottlesPerCase > 0)) return { eu: null, raw: qty, unit, error: 'pack (bottles per case × ml) missing', lineage: `N.A. — ${fmt(qty)} cases but pack missing` };
    const eu = (qty * bottlesPerCase * sizeMl) / 9000;
    return { eu, raw: qty, unit, lineage: `${fmt(qty)} cases × ${fmt(bottlesPerCase)} bottles × ${fmt(sizeMl)} ml ÷ 9000 = ${fmt(eu)} EU` };
  }
  return { eu: null, raw: qty, unit, error: 'volume unit not specified', lineage: `N.A. — ${fmt(qty)} in an unspecified unit (set Volume_Unit or the import unit)` };
}

/** USD per bottle → USD per EU: × 9000 / size_ml. */
export function perBottleToPerEU(x, sizeMl) {
  return isNum(x) && sizeMl > 0 ? (x * 9000) / sizeMl : null;
}
/** USD per physical case → USD per EU: ÷ EU per case. */
export function perCaseToPerEU(x, euPerCase) {
  return isNum(x) && euPerCase > 0 ? x / euPerCase : null;
}
