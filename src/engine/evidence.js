// Historical evidence: weekly series, economics profiles (tiers 1/2), clean baseline (no temporal
// leakage), promo coverage, and observed response by depth with sample/dispersion/confidence.
import { median, quantile, isNum, stdev } from '../util/num.js';

const sk = (sku, ch) => sku + '|' + ch;

/**
 * Build evidence indices.
 * @param h { volume:[], value:[], trade:[] (reconciled, with .channel/.mapped) }
 * @param ctx { customers: Map, euFactor(sku)→number|null, settings:{fx, scale, caseUnit}, regimeOf(sku,wk)→id }
 */
export function buildEvidence(h, ctx) {
  const { fx, scale = 1, caseUnit = 'PHYSICAL' } = ctx.settings;
  const toEU = (sku, qty) => {
    if (caseUnit === 'EU') return qty;
    const f = ctx.euFactor(sku);
    return f > 0 ? qty * f : null;
  };
  const cellKey = (c, s, w) => c + '|' + s + '|' + w;
  // cell-level maps
  const volCell = new Map();
  // DATA-01: positive (sales) and returned (negative) EU per cell kept separately for the coverage basis; volCell stays signed (economics)
  const volPos = new Map(), volNeg = new Map(), volZero = new Map();
  let volNoFactor = 0;
  const series = new Map(); // sku|ch → Map wk → {eu, custs:Set}
  const market = new Map(); // sku → Map wk → eu
  for (const r of h.volume) {
    const eu = toEU(r.sku, r.qty);
    if (eu == null) { volNoFactor++; continue; }
    const k = cellKey(r.cust, r.sku, r.wk);
    volCell.set(k, (volCell.get(k) || 0) + eu);
    if (eu > 0) volPos.set(k, (volPos.get(k) || 0) + eu); else if (eu < 0) volNeg.set(k, (volNeg.get(k) || 0) - eu); else volZero.set(k, (volZero.get(k) || 0) + 1);
    const ch = ctx.customers.get(r.cust)?.channel;
    if (ch) {
      let s = series.get(sk(r.sku, ch));
      if (!s) series.set(sk(r.sku, ch), (s = new Map()));
      const z = s.get(r.wk) || { eu: 0, custs: new Set() };
      z.eu += eu; z.custs.add(r.cust); s.set(r.wk, z);
    }
    let mk = market.get(r.sku);
    if (!mk) market.set(r.sku, (mk = new Map()));
    mk.set(r.wk, (mk.get(r.wk) || 0) + eu);
  }
  // trade per cell (USD, recorded company spend) and promo weeks per sku|ch
  const tsCell = new Map();
  const promo = new Map(); // sku|ch → Map wk → {usd, depthW, wt, custs:Set}
  const promoMarket = new Map(); // sku → Set wk
  for (const r of h.trade) {
    if (r.wk == null || !r.sku) continue;
    const usd = fx > 0 ? r.spendDop / fx : null;
    if (usd == null) continue;
    const k = cellKey(r.cust, r.sku, r.wk);
    tsCell.set(k, (tsCell.get(k) || 0) + usd);
    if (r.spendDop > 0) {
      let pm = promoMarket.get(r.sku);
      if (!pm) promoMarket.set(r.sku, (pm = new Set()));
      pm.add(r.wk);
    }
    if (!r.mapped || !r.channel) continue;
    let p = promo.get(sk(r.sku, r.channel));
    if (!p) promo.set(sk(r.sku, r.channel), (p = new Map()));
    const z = p.get(r.wk) || { usd: 0, depthW: 0, wt: 0, custs: new Set() };
    z.usd += usd;
    if (r.spendDop > 0 && isNum(r.rate) && r.rate > 0 && r.rate <= 0.8 && r.cases > 0) { z.depthW += r.rate * r.cases; z.wt += r.cases; z.custs.add(r.cust); }
    p.set(r.wk, z);
  }
  // Trade-spend coverage: promo status (and trade spend inside NSV) is only known for weeks the trade files cover.
  let covFrom = Infinity, covTo = -Infinity;
  for (const r of h.trade) if (r.wk != null) { if (r.wk < covFrom) covFrom = r.wk; if (r.wk > covTo) covTo = r.wk; }
  const coverage = isFinite(covFrom) ? { from: covFrom, to: covTo, weeks: Math.round((covTo - covFrom) / 7) + 1 } : null;
  const covered = (wk) => !coverage || (wk >= coverage.from && wk <= coverage.to);
  // financial profiles over cells that have value + volume (F24 blanks never enter), only inside trade coverage
  const fin = new Map(); // key sku|ch or sku|* → accum
  let latestFinWeek = -Infinity, valueOutside = 0;
  for (const r of h.value) { if (!covered(r.wk)) { valueOutside++; continue; } if (r.wk > latestFinWeek) latestFinWeek = r.wk; }
  const windowStart = latestFinWeek - 52 * 7; // trailing 52 weeks of financial history
  const regimeExcl = new Map(); // key → value cells in the window excluded by a different price regime
  const keysOf = (sku, cust) => { const ch = ctx.customers.get(cust)?.channel; return [ch ? sk(sku, ch) : null, sk(sku, '*')].filter(Boolean); };
  for (const r of h.value) {
    if (r.wk <= windowStart || !covered(r.wk)) continue;
    if (ctx.regimeOf && ctx.regimeOf(r.sku, r.wk) !== ctx.regimeOf(r.sku, latestFinWeek)) { for (const key of keysOf(r.sku, r.cust)) regimeExcl.set(key, (regimeExcl.get(key) || 0) + 1); continue; } // current price regime only
    const k = cellKey(r.cust, r.sku, r.wk);
    const eu = volCell.get(k);
    if (!(eu > 0)) continue;
    const ts = tsCell.get(k) || 0;
    for (const key of keysOf(r.sku, r.cust)) {
      const a = fin.get(key) || { eu: 0, gsv: 0, nsv: 0, ts: 0, cells: 0, weeks: new Set(), first: Infinity, last: -Infinity, byWeek: new Map(), byCust: new Map() };
      a.eu += eu; a.gsv += r.gsv * scale; a.nsv += r.nsv * scale; a.ts += ts; a.cells++; a.weeks.add(r.wk);
      a.first = Math.min(a.first, r.wk); a.last = Math.max(a.last, r.wk);
      const w = a.byWeek.get(r.wk) || { eu: 0, gsv: 0, nsv: 0 }; w.eu += eu; w.gsv += r.gsv * scale; w.nsv += r.nsv * scale; a.byWeek.set(r.wk, w);
      a.byCust.set(r.cust, (a.byCust.get(r.cust) || 0) + eu);
      fin.set(key, a);
    }
  }
  // DATA-01 coverage basis: eligible universe = Customer × SKU × Week cells inside the trailing window, inside Trade Spend coverage and in the
  // current price regime (the same filters as the economics numerator). Matched = eligible cells that have a GSV/NSV record (boolean per cell,
  // so duplicate financial records can never inflate it). Ratio on POSITIVE sales EU; returns and signed net volume are reconciled separately.
  const finCount = new Map();
  for (const r of h.value) { const k = cellKey(r.cust, r.sku, r.wk); finCount.set(k, (finCount.get(k) || 0) + 1); }
  const cov = new Map();
  const covOf = (key) => { let c = cov.get(key); if (!c) cov.set(key, (c = { eligiblePosEU: 0, matchedPosEU: 0, unmatchedPosEU: 0, returnedEU: 0, signedNetEU: 0, eligibleCells: 0, matchedCells: 0, zeroVolumeCells: 0, duplicateFinancialRecords: 0, financialWithoutVolume: 0 })); return c; };
  const inWindow = (sku, wk) => wk > windowStart && wk <= latestFinWeek && covered(wk) && (!ctx.regimeOf || ctx.regimeOf(sku, wk) === ctx.regimeOf(sku, latestFinWeek));
  for (const k of new Set([...volPos.keys(), ...volNeg.keys(), ...volZero.keys()])) {
    const [cust, sku, wkS] = k.split('|'); const wk = +wkS;
    if (!inWindow(sku, wk)) continue;
    const pos = volPos.get(k) || 0, neg = volNeg.get(k) || 0, matched = finCount.has(k);
    for (const key of keysOf(sku, cust)) {
      const c = covOf(key);
      c.eligibleCells++; c.eligiblePosEU += pos; c.returnedEU += neg; c.signedNetEU += pos - neg;
      if (matched) { c.matchedCells++; c.matchedPosEU += pos; } else c.unmatchedPosEU += pos;
      if (!pos && !neg) c.zeroVolumeCells++;
      if ((finCount.get(k) || 0) > 1) c.duplicateFinancialRecords += finCount.get(k) - 1;
    }
  }
  for (const [k, n] of finCount) {
    if (volPos.has(k) || volNeg.has(k) || volZero.has(k)) continue;
    const [cust, sku, wkS] = k.split('|');
    if (!inWindow(sku, +wkS)) continue;
    for (const key of keysOf(sku, cust)) covOf(key).financialWithoutVolume += n;
  }
  const profiles = new Map();
  for (const [key, a] of fin) {
    const gsv = a.gsv / a.eu, nsv = a.nsv / a.eu, ts = a.ts / a.eu, other = (a.gsv - a.nsv - a.ts) / a.eu;
    const issues = [];
    if (!(gsv > 0)) issues.push('GSV/EU not positive');
    if (other < -1e-9) issues.push('Other deductions negative (NSV + trade spend exceeds GSV) — check scale/FX/funding');
    if (a.weeks.size < 4) issues.push('Fewer than 4 financial weeks');
    // reliability diagnostics (separate from the source tier)
    const wkGsv = [...a.byWeek.values()].filter((w) => w.eu > 0).map((w) => w.gsv / w.eu), wkNsv = [...a.byWeek.values()].filter((w) => w.eu > 0).map((w) => w.nsv / w.eu);
    const cv = (xs) => { const m = xs.reduce((x, y) => x + y, 0) / (xs.length || 1); return xs.length > 1 && m !== 0 ? stdev(xs) / Math.abs(m) : null; };
    const topCust = Math.max(...a.byCust.values());
    const diag = { eu: a.eu, weeks: a.weeks.size, customers: a.byCust.size, topCustomerShare: a.eu > 0 ? topCust / a.eu : null,
      gsvCV: cv(wkGsv), nsvCV: cv(wkNsv), lastWeek: a.last,
      // N.A. (never clipped) when there is no positive eligible volume
      matchedCoverage: cov.get(key)?.eligiblePosEU > 0 ? cov.get(key).matchedPosEU / cov.get(key).eligiblePosEU : null, coverage: cov.get(key) || null,
      regimeExcludedCells: regimeExcl.get(key) || 0, regimeShare: a.cells / (a.cells + (regimeExcl.get(key) || 0)) };
    profiles.set(key, { key, gsv, nsv, ts, other: Math.max(0, other), otherRaw: other, eu: a.eu, cells: a.cells, weeks: a.weeks.size, first: a.first, last: a.last, ready: issues.length === 0, issues, diag });
  }
  return { series, market, promo, promoMarket, profiles, latestFinWeek: isFinite(latestFinWeek) ? latestFinWeek : null, volNoFactor, coverage, covered, valueOutside };
}

export const DEFAULT_ECON_CONFIDENCE = Object.freeze({ minEU: 50, minWeeks: 8, maxTopCustomerShare: 0.6, maxGsvCV: 0.15, maxNsvCV: 0.25, maxRecencyWeeks: 26, minMatchedCoverage: 0.8, minRegimeShare: 0.9 });
/**
 * Economics RELIABILITY (separate from the source tier): an exact SKU × Channel match can still be LOW.
 * Returns { level: HIGH | MEDIUM | LOW | INSUFFICIENT, checks:[{id,label,value,threshold,pass}], failed }.
 */
export function economicsConfidence(profile, { beforeWk = null, thresholds = DEFAULT_ECON_CONFIDENCE } = {}) {
  if (!profile?.diag) return { level: 'INSUFFICIENT', checks: [], failed: ['No financial history for this SKU (economics not available)'] };
  const d = profile.diag, t = { ...DEFAULT_ECON_CONFIDENCE, ...thresholds };
  const recency = beforeWk != null && d.lastWeek != null ? (beforeWk - d.lastWeek) / 7 : null;
  const checks = [
    { id: 'eu', label: 'Historical EU', value: d.eu, threshold: `≥ ${t.minEU}`, pass: d.eu >= t.minEU },
    { id: 'weeks', label: 'Distinct weeks', value: d.weeks, threshold: `≥ ${t.minWeeks}`, pass: d.weeks >= t.minWeeks },
    { id: 'concentration', label: 'Top customer share of EU', value: d.topCustomerShare, threshold: `≤ ${t.maxTopCustomerShare}`, pass: d.topCustomerShare != null && d.topCustomerShare <= t.maxTopCustomerShare, pct: true },
    { id: 'nsvCV', label: 'NSV/EU dispersion (weekly CV)', value: d.nsvCV, threshold: `≤ ${t.maxNsvCV}`, pass: d.nsvCV != null && d.nsvCV <= t.maxNsvCV, pct: true },
    { id: 'gsvCV', label: 'GSV/EU dispersion (weekly CV)', value: d.gsvCV, threshold: `≤ ${t.maxGsvCV}`, pass: d.gsvCV != null && d.gsvCV <= t.maxGsvCV, pct: true },
    { id: 'recency', label: 'Weeks since last financial week', value: recency, threshold: `≤ ${t.maxRecencyWeeks}`, pass: recency == null || recency <= t.maxRecencyWeeks },
    { id: 'coverage', label: 'Volume with matched GSV/NSV', value: d.matchedCoverage, threshold: `≥ ${t.minMatchedCoverage}`, pass: d.matchedCoverage != null && d.matchedCoverage >= t.minMatchedCoverage, pct: true },
    { id: 'regime', label: 'Cells in the current price regime', value: d.regimeShare, threshold: `≥ ${t.minRegimeShare}`, pass: d.regimeShare >= t.minRegimeShare, pct: true },
  ];
  const failed = checks.filter((c) => !c.pass);
  const hard = failed.filter((c) => ['eu', 'weeks', 'coverage'].includes(c.id));
  const level = hard.length >= 2 ? 'INSUFFICIENT' : hard.length || failed.length >= 3 ? 'LOW' : failed.length ? 'MEDIUM' : 'HIGH';
  return { level, checks, failed: failed.map((c) => c.label) };
}

/** Economics tiers: 1 SKU×channel, 2 SKU×market (EU-weighted), 3 explicit validated proxy, 4 DATA REVIEW. */
export function economicsFor(ev, sku, channel, opts = {}) {
  const t1 = channel ? ev.profiles.get(sk(sku, channel)) : null;
  if (t1?.ready) return { tier: 1, tierLabel: 'T1 SKU×Channel', gsv: t1.gsv, other: t1.other, source: `GSV/NSV history ${sku}×${channel}, ${t1.weeks} wks, ${Math.round(t1.eu)} EU`, profile: t1 };
  const t2 = ev.profiles.get(sk(sku, '*'));
  if (t2?.ready) return { tier: 2, tierLabel: 'T2 SKU×Market', gsv: t2.gsv, other: t2.other, source: `GSV/NSV history ${sku} total market (EU-weighted), ${t2.weeks} wks`, profile: t2 };
  if (opts.proxy && opts.proxyGsv > 0 && opts.proxyOther != null)
    return { tier: 3, tierLabel: 'T3 Validated proxy', gsv: opts.proxyGsv, other: opts.proxyOther, source: opts.proxySource || 'Explicit validated proxy', profile: null };
  return { tier: 4, tierLabel: 'T4 DATA REVIEW', gsv: null, other: null, source: 'No financial history for this SKU', profile: t2 || t1 || null, issues: (t2 || t1)?.issues };
}

/**
 * Clean baseline strictly before `beforeWk` (no leakage). Clean week = has volume, no promo spend,
 * not within `postWeeks` after a promo week. Habitual promotion and clean baseline are reported separately.
 */
export function cleanBaseline(ev, sku, channel, beforeWk, { window = 26, minClean = 4, postWeeks = 1 } = {}) {
  const s = ev.series.get(sk(sku, channel));
  const p = ev.promo.get(sk(sku, channel)) || new Map();
  if (!s) return { weeklyEU: null, cleanWeeks: 0, observedWeeks: 0, promoShare: null, habitual: false, reason: 'No mapped depletion history for SKU×channel' };
  const start = beforeWk - window * 7;
  const clean = [], promoVals = [], depths = [];
  let observed = 0;
  let unknown = 0;
  for (let w = start; w < beforeWk; w += 7) {
    const z = s.get(w);
    if (!z) continue;
    if (ev.covered && !ev.covered(w)) { unknown++; continue; } // no trade data: promo status unknown, never "clean"
    observed++;
    const pz = p.get(w);
    if (pz && pz.usd > 0) { promoVals.push(z.eu); if (pz.wt) depths.push(pz.depthW / pz.wt); continue; }
    let post = false;
    for (let k = 1; k <= postWeeks; k++) if (p.get(w - 7 * k)?.usd > 0) post = true;
    if (post) continue;
    clean.push(z.eu);
  }
  const promoShare = observed ? promoVals.length / observed : null;
  const habitual = promoShare != null && promoShare > 0.5;
  const weeklyEU = clean.length >= minClean ? median(clean) : null;
  return {
    weeklyEU, cleanWeeks: clean.length, observedWeeks: observed, promoShare, habitual,
    habitualWeeklyEU: promoVals.length ? median(promoVals) : null, habitualDepth: depths.length ? median(depths) : null,
    unknownWeeks: unknown,
    reason: weeklyEU == null ? (habitual ? 'Habitual promotion: fewer than 4 clean weeks — clean baseline not identifiable' : `Only ${clean.length} clean weeks (<${minClean})${unknown ? `; ${unknown} weeks outside Trade Spend coverage (promo status unknown)` : ''}`) : null,
  };
}

/** Observed response by depth bucket (2.5 pp), each promo week vs its own prior clean baseline. */
export function observedResponse(ev, sku, channel, beforeWk, { regimeOf } = {}) {
  const s = ev.series.get(sk(sku, channel));
  const p = ev.promo.get(sk(sku, channel));
  if (!s || !p) return { points: [], weeks: 0, excludedRegime: 0, noBaseline: 0, note: 'No promoted weeks for SKU×channel' };
  const currentRegime = regimeOf ? regimeOf(sku, beforeWk) : null;
  const buckets = new Map();
  let excludedRegime = 0, noBaseline = 0, weeks = 0;
  for (const [w, z] of p) {
    if (w >= beforeWk || !(z.usd > 0) || !z.wt) continue;
    const vol = s.get(w);
    if (!vol) continue;
    if (regimeOf && regimeOf(sku, w) !== currentRegime) { excludedRegime++; continue; }
    const b = cleanBaseline(ev, sku, channel, w, { window: 26 });
    if (b.weeklyEU == null) { noBaseline++; continue; }
    const depth = Math.round((z.depthW / z.wt) / 0.025) * 0.025;
    const u = vol.eu / b.weeklyEU - 1;
    weeks++;
    const bk = buckets.get(depth) || { d: depth, uplifts: [], custs: new Set(), weeks: [] };
    bk.uplifts.push(u); bk.weeks.push(w); z.custs.forEach((c) => bk.custs.add(c));
    buckets.set(depth, bk);
  }
  const points = [...buckets.values()].sort((a, b) => a.d - b.d).map((bk) => {
    const q1 = quantile(bk.uplifts, 0.25), q3 = quantile(bk.uplifts, 0.75), iqr = q3 - q1;
    const kept = bk.uplifts.filter((u) => u >= q1 - 1.5 * iqr - 1e-12 && u <= q3 + 1.5 * iqr + 1e-12);
    const n = kept.length;
    const conf = n >= 8 && iqr <= 0.25 ? 'HIGH' : n >= 4 ? 'MEDIUM' : 'LOW';
    return { d: bk.d, n, outliers: bk.uplifts.length - n, customers: bk.custs.size, median: median(kept), q1, q3, iqr, confidence: conf, first: Math.min(...bk.weeks), last: Math.max(...bk.weeks) };
  });
  return { points, weeks, excludedRegime, noBaseline, note: points.length ? null : noBaseline ? 'Promo weeks exist but no clean prior baseline (habitual discount)' : 'No usable promoted weeks' };
}

/** Is a commercial uplift assumption supported by observed evidence at that depth? (no extrapolation) */
export function assumptionSupport(resp, depth, uplift) {
  if (!isNum(depth) || !isNum(uplift)) return { supported: false, reason: 'Uplift or depth missing' };
  const pt = resp.points.find((p) => Math.abs(p.d - depth) < 0.0125);
  if (!pt) return { supported: false, reason: `No observed promoted weeks at ${(depth * 100).toFixed(1)}% depth — assumption not evidenced` };
  if (pt.confidence === 'LOW') return { supported: false, point: pt, reason: `Only ${pt.n} observations at this depth (LOW confidence)` };
  const ceiling = Math.max(pt.q3, pt.median + 0.05);
  if (uplift > ceiling + 1e-9) return { supported: false, point: pt, reason: `Assumed uplift ${(uplift * 100).toFixed(1)}% exceeds observed upper range ${(ceiling * 100).toFixed(1)}%` };
  return { supported: true, point: pt, reason: `Within observed range (median ${(pt.median * 100).toFixed(1)}%, n=${pt.n}, ${pt.confidence})` };
}
