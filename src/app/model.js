// Session model: builds all indices once per load/settings change and evaluates scenarios.
// evaluate() is the ONLY producer of financial results; every view and export consumes its output.
import { calc, reconcile } from '../engine/calc.js';
import { reconcileTrade } from '../engine/trade.js';
import { buildEvidence, economicsFor, economicsConfidence, cleanBaseline, observedResponse, assumptionSupport } from '../engine/evidence.js';
import { optimize, decide, policyFor } from '../engine/policy.js';
import { weekKey, parseDate, duration } from '../domain/keys.js';
import { stableHash, isNum, fraction } from '../util/num.js';
import { volumeToEU, perBottleToPerEU, perCaseToPerEU } from '../domain/units.js';

export const DEFAULT_SETTINGS = Object.freeze({
  fx: 60.5,            // DOP per USD (historical assumption, adjustable)
  funding: 1,          // share of the discount funded by the company (applies to modeled spend)
  scale: 1000,         // GSV/NSV input scale: 1000 = K USD (RD default), 1 = absolute USD
  caseUnit: 'PHYSICAL',// depletion quantity unit: PHYSICAL cases (converted to EU 9L via pack) or EU
  planUnit: '',        // plan import unit when the template has no Volume_Unit column: BOTTLES | PHYSICAL | EU — must be set explicitly
  forwardMode: 'QUALITATIVE', // Forward_Buying_Risk: QUALITATIVE (V8 contract, no giveback) | RATE (legacy / synthetic pack: numeric giveback rate)
  hurdle: 0,           // approval hurdle on net iROI (break-even is 0.00x; hurdle is separate)
  cfDiscount: 0,       // default counterfactual discount for modes A/C
  allowProxy: false,   // tier-3 proxy (GSV list price) only when explicitly validated
  proxyOtherPerEU: null,
  budget: null,         // Decision Policy: optimizer modeled-spend cap (optional)
  maxDiscount: null,    // Decision Policy: maximum discount depth (optional; replaces the Promo Guideline ceiling)
  econConfidence: null,  // economics reliability thresholds (null = DEFAULT_ECON_CONFIDENCE)
  requireEvidence: true, // Decision Policy: commercial uplift must be evidenced to be recommended (APPROVE) — else TEST
});

const sig = (v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(10)) : v ?? null);
/** Hash of what a decision is based on: scenario inputs (effective), per-EU economics, key results and the recommendation. */
export function decisionFingerprint({ s, mode, cf, cfSource, uplift, baselineEU, econ, target, r, decision, policyCheck }) {
  return stableHash({
    k: [s.skuId, s.channel, s.period, s.start, s.end, mode, s.cannibSku || null],
    i: [s.discount, cf, cfSource, uplift, baselineEU, s.forward ?? 0, s.cannib ?? 0].map(sig),
    e: [econ.gsv, econ.other, econ.cogs, econ.fundingBase, target?.margin].map(sig),
    r: [r.vol, r.spend, r.cfSpend, r.netGP, r.netIroi, r.beUplift, r.netEU].map(sig),
    d: [decision.action, policyCheck.status, policyCheck.maxDiscount],
  });
}

export function createModel(src, settingsIn = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...settingsIn };
  const skuMap = new Map(src.sku.rows.map((s) => [s.id, s]));
  const priceBySku = new Map();
  for (const p of src.price.rows) {
    if (!priceBySku.has(p.id)) priceBySku.set(p.id, []);
    priceBySku.get(p.id).push({ ...p });
  }
  const packIssues = [];
  for (const [id, list] of priceBySku) {
    const k = skuMap.get(id);
    for (const p of list) {
      if (k?.euFactor > 0) {
        if (p.euFactor > 0 && Math.abs(p.euFactor - k.euFactor) > 1e-9) packIssues.push({ level: 'warn', code: 'PACK_MISMATCH', msg: `SKU ${id}: SKU mapping pack (${k.packRaw || k.bpc} × ${k.size} ml) differs from PRICE_MASTER (${p.bpc} × ${p.size} ml); SKU mapping used.` });
        p.euFactor = k.euFactor; p.packSource = `SKU mapping ${k.packRaw || k.bpc + ' bottles'} × ${k.size} ml`;
      } else if (p.euFactor > 0) p.packSource = `PRICE_MASTER ${p.bpc} × ${p.size} ml`;
    }
  }
  for (const list of priceBySku.values()) list.sort((a, b) => (a.from ?? -Infinity) - (b.from ?? -Infinity));
  const priceAt = (sku, ms) => {
    const list = priceBySku.get(sku) || [];
    const hits = list.filter((p) => (p.from == null || p.from <= ms) && (p.to == null || p.to >= ms) && (p.channel === 'ALL'));
    return hits.length ? hits[hits.length - 1] : null;
  };
  const regimeOf = (sku, wk) => { const p = priceAt(sku, wk * 86400000); return p ? p.sourceRow : null; };
  // EU per physical case: SKU mapping pack (Package Configuration × size) first, PRICE_MASTER pack as fallback
  const euFactor = (sku) => {
    const k = skuMap.get(sku)?.euFactor;
    if (k > 0) return k;
    const p = (priceBySku.get(sku) || []).find((x) => x.euFactor > 0);
    return p ? p.euFactor : null;
  };
  // a PRICE_MASTER amount (distributor or GSV list) → USD per EU, honouring currency and Price_Unit (CASE | EU)
  const usdPerEU = (p, amount) => {
    if (!(amount > 0)) return null;
    const usd = p.currency === 'USD' ? amount : settings.fx > 0 ? amount / settings.fx : null;
    if (usd == null) return null;
    return p.unit === 'EU' ? usd : p.euFactor > 0 ? usd / p.euFactor : null;
  };
  const listPriceUsdPerCase = (sku, wk) => {
    const p = priceAt(sku, wk * 86400000);
    if (!p || !(p.distributor > 0)) return null;
    const usd = p.currency === 'USD' ? p.distributor : settings.fx > 0 ? p.distributor / settings.fx : null;
    return p.unit === 'EU' ? (p.euFactor ? usd * p.euFactor : null) : usd;
  };
  const trade = reconcileTrade(src.history.trade, { fx: settings.fx, customers: src.customers.map, skus: new Set(skuMap.keys()), listPriceUsdPerCase });
  const ev = buildEvidence({ volume: src.history.volume, value: src.history.value, trade: trade.records }, { customers: src.customers.map, euFactor, settings, regimeOf });
  const iso = (w) => new Date(w * 86400000).toISOString().slice(0, 10);
  const unknownSkuSpend = new Map();
  for (const r of trade.records) if (r.spendDop > 0 && r.sku && !skuMap.has(r.sku)) unknownSkuSpend.set(r.sku, (unknownSkuSpend.get(r.sku) || 0) + r.spendDop);
  const unknownSkuDop = [...unknownSkuSpend.values()].reduce((a, b) => a + b, 0);
  const skuIssues = unknownSkuSpend.size ? [{ level: 'warn', code: 'TRADE_SKU_NOT_IN_MAPPING', msg: `${unknownSkuSpend.size} Trade Spend SKU(s) are not in the SKU mapping (${(100 * unknownSkuDop / (trade.grossPositiveDop || 1)).toFixed(1)}% of gross spend), treated as unmapped: ${[...unknownSkuSpend.keys()].slice(0, 15).join(', ')}${unknownSkuSpend.size > 15 ? '…' : ''}` }] : [];
  const tradeCoverage = ev.coverage ? { ...ev.coverage, fromIso: iso(ev.coverage.from), toIso: iso(ev.coverage.to), issues: [...skuIssues,
    { level: 'info', code: 'TRADE_COVERAGE', msg: `Trade Spend covers ${iso(ev.coverage.from)} → ${iso(ev.coverage.to)} (${ev.coverage.weeks} weeks). Economics (other deductions) and clean-baseline / response evidence use only these weeks; ${ev.valueOutside} GSV/NSV rows outside coverage are excluded.` },
    ...(ev.coverage.weeks < 26 ? [{ level: 'warn', code: 'TRADE_COVERAGE_SHORT', msg: `Only ${ev.coverage.weeks} weeks of Trade Spend: clean baselines and response curves will be sparse. Load more periods of Trade Spend history to strengthen evidence.` }] : []) ] }
    : { issues: [...skuIssues, { level: 'warn', code: 'TRADE_COVERAGE_NONE', msg: 'No Trade Spend loaded: other deductions include promotional spend and no week can be confirmed as clean.' }] };
  const historyEndWk = Math.max(ev.latestFinWeek ?? -Infinity, ...[...ev.market.values()].map((m) => Math.max(...m.keys())));

  const dataVersion = stableHash({ files: src.files, counts: { plan: src.planning.rows.length, vol: src.history.volume.length, val: src.history.value.length, ts: src.history.trade.length } });
  const settingsVersion = stableHash(settings);

  /** Resolve a SKU reference: exact id, "Label | code", a known code token, or a unique exact label. */
  const labelIndex = new Map();
  for (const x of skuMap.values()) for (const k of [x.label, x.variant].filter(Boolean)) { const n = k.toUpperCase().replace(/[^A-Z0-9]/g, ''); labelIndex.set(n, labelIndex.has(n) ? null : x); }
  function resolveSku(v) {
    const raw = String(v ?? '').trim().replace(/\.0+$/, '');
    if (!raw) return null;
    if (skuMap.has(raw)) return skuMap.get(raw);
    const code = raw.match(/\|\s*(\d+)(?:\.0+)?\s*$/)?.[1];
    if (code && skuMap.has(code)) return skuMap.get(code);
    const tokens = (raw.match(/\d{4,}/g) || []).filter((t) => skuMap.has(t));
    if (tokens.length === 1) return skuMap.get(tokens[0]);
    return labelIndex.get(raw.toUpperCase().replace(/[^A-Z0-9]/g, '')) || null;
  }

  function fundingBaseFor(sku, ms) {
    const p = priceAt(sku, ms);
    if (!p) {
      const rows = priceBySku.get(sku) || [];
      return rows.length
        ? { value: null, reason: 'PRICE_NOT_EFFECTIVE', source: `PRICE_MASTER has ${rows.length} row(s) for SKU ${sku} but none effective on ${new Date(ms).toISOString().slice(0, 10)} (Effective_From / Effective_To)`, price: null }
        : { value: null, reason: 'PRICE_NO_RECORD', source: `No PRICE_MASTER record for SKU ${sku}`, price: null };
    }
    if (!(p.distributor > 0) || !(p.euFactor > 0)) return { value: null, source: 'Distributor list price or pack (bottles × size) missing', price: p };
    const usdCase = p.currency === 'USD' ? p.distributor : settings.fx > 0 ? p.distributor / settings.fx : null;
    const perEU = p.unit === 'EU' ? usdCase : usdCase / p.euFactor;
    return { value: perEU * settings.funding, source: `Distributor list price ${p.distributor} ${p.currency}/${p.unit} ÷ ${p.euFactor.toFixed(3)} EU/case [${p.packSource}] × funding ${(settings.funding * 100).toFixed(0)}% (PRICE_MASTER row ${p.sourceRow})`, price: p };
  }

  function econBundle(sku, channel, ms) {
    const s = skuMap.get(sku);
    const p = priceAt(sku, ms);
    const proxy = settings.allowProxy && p && usdPerEU(p, p.gsvList) != null && isNum(settings.proxyOtherPerEU)
      ? { proxy: true, proxyGsv: usdPerEU(p, p.gsvList), proxyOther: settings.proxyOtherPerEU, proxySource: 'Validated proxy: Diageo GSV list price / EU + user-validated other deductions' } : {};
    const e = economicsFor(ev, sku, channel, proxy);
    const cogsRec = src.cogs.map.get(sku); // never another SKU's COGS
    const fb = fundingBaseFor(sku, ms);
    const packEU = euFactor(sku);
    const cogs = cogsRec?.perEU ?? (cogsRec?.needsPack ? perCaseToPerEU(cogsRec.perCase, packEU) : null);
    const cogsLineage = cogsRec?.perEU != null ? `COGS_MASTER row ${cogsRec.sourceRow}: ${cogsRec.perEU} USD/EU` : cogsRec?.needsPack ? (cogs != null ? `COGS_MASTER row ${cogsRec.sourceRow}: ${cogsRec.perCase} USD/case ÷ ${packEU.toFixed(4)} EU/case = ${cogs.toFixed(4)} USD/EU` : `COGS ${cogsRec.perCase} USD/case but SKU pack missing`) : 'Missing in COGS_MASTER';
    let tier = e.tier, tierLabel = e.tierLabel;
    if (cogs == null || fb.value == null) { tier = 4; tierLabel = 'T4 DATA REVIEW'; }
    const reasons = [];
    if (e.tier === 4) reasons.push(e.profile ? { code: 'SALES_PROFILE_NOT_READY', category: 'Insufficient history', detail: (e.issues || []).join('; ') } : { code: 'SALES_NO_RECORD', category: 'Missing record', detail: `No Weekly Sales History GSV/NSV for SKU ${sku}` });
    if (cogs == null) reasons.push(cogsRec?.needsPack ? { code: 'COGS_PACK_MISSING', category: 'Failed mapping', detail: 'COGS per case but SKU pack missing' } : { code: 'COGS_NO_RECORD', category: 'Missing record', detail: `No COGS_MASTER record for SKU ${sku}` });
    if (fb.value == null) reasons.push(fb.reason === 'PRICE_NOT_EFFECTIVE' ? { code: 'PRICE_NOT_EFFECTIVE', category: 'Missing effective date', detail: fb.source } : fb.reason === 'PRICE_NO_RECORD' ? { code: 'PRICE_NO_RECORD', category: 'Missing record', detail: fb.source } : { code: 'PRICE_PACK_MISSING', category: 'Failed mapping', detail: fb.source });
    return { sku: s, gsv: e.gsv, other: e.other, cogs, fundingBase: fb.value, tier, tierLabel, econTier: e.tier, reasons,
      sources: { gsv: e.source, other: e.source, cogs: cogsLineage, fundingBase: fb.source },
      profile: e.profile, issues: [...(e.issues || []), cogs == null ? 'COGS missing' : null, fb.value == null ? fb.source : null].filter(Boolean) };
  }

  /**
   * Planned vs modeled spend: sequential substitution from the commercial estimate to the engine's modeled spend.
   * planned → implied (plan volume × plan price × plan depth) → funding share → volume → price → discount → modeled.
   * The residual (planned − implied) carries currency / spend-basis differences. Nothing is forced to match.
   */
  function spendReconciliation(s, r, econ, skuRec) {
    const planned = s.plannedSpend, modeled = r.spend;
    if (!isNum(planned) || !isNum(modeled)) return null;
    const F = settings.funding, Pm = isNum(econ.fundingBase) && F > 0 ? econ.fundingBase / F : null; // list price per EU before funding share
    const Vm = r.vol, dm = s.discount;
    const Vp = isNum(s.promoEU) ? s.promoEU : isNum(s.planBaselineEU) && isNum(s.planUplift) ? s.planBaselineEU * (1 + s.planUplift) : Vm;
    const dp = isNum(s.planDiscount) ? s.planDiscount : dm;
    const Pp = isNum(s.planPricesPerEU?.regular) ? s.planPricesPerEU.regular : null;
    if (![Vm, dm, Pm].every(isNum)) return null;
    const steps = [];
    const priceKnown = Pp != null;
    const implied = (priceKnown ? Pp : Pm) * Vp * dp;
    steps.push({ k: priceKnown ? 'Currency / spend basis / other (planned − plan volume × plan price × plan depth)' : 'Price, currency and other (no template price: planned − plan volume × master price × plan depth)', v: implied - planned });
    let cur = implied;
    const step = (k, next) => { steps.push({ k, v: next - cur }); cur = next; };
    step(`Funding share ${(F * 100).toFixed(0)}%`, cur * F);
    step('Volume (modeled EU vs plan EU)', cur * (Vp ? Vm / Vp : 1));
    if (priceKnown) step('Price (distributor list price per EU vs template regular price per EU)', cur * (Pp ? Pm / Pp : 1));
    step('Discount depth (scenario vs plan)', cur * (dp ? dm / dp : 1));
    return { planned, modeled, gap: modeled - planned, steps, residualCheck: planned + steps.reduce((a, b) => a + b.v, 0) - modeled, priceKnown };
  }

  /** Full evaluation of one scenario. */
  function evaluate(s) {
    const startMs = parseDate(s.start);
    const ms = startMs ?? (isFinite(historyEndWk) ? (historyEndWk + 7) * 86400000 : Date.now());
    const beforeWk = weekKey(ms);
    const dur = duration(s.start, s.end);
    const weeks = s.weeks ?? dur.weeks;
    const sku = skuMap.get(s.skuId) || null;
    const econ = sku ? econBundle(s.skuId, s.channel, ms) : { tier: 4, tierLabel: 'T4 DATA REVIEW', sources: {}, issues: ['SKU not in SKU master'] };
    let target = null;
    if (s.cannib > 0) {
      const raw = String(s.cannibSku ?? '').trim();
      const tSku = raw ? resolveSku(raw) : null;
      if (!raw) target = { exists: false, valid: false, margin: null, reason: 'Cannibalization_% > 0 but Cannibalized_SKU is blank' };
      else if (!tSku) target = { exists: false, valid: false, margin: null, reason: `Cannibalized_SKU "${raw}" not found in SKU master` };
      else if (tSku.id === s.skuId) target = { exists: false, valid: false, margin: null, reason: 'Cannibalized_SKU equals the promoted SKU' };
      else {
        const te = econBundle(tSku.id, s.channel, ms);
        const margin = [te.gsv, te.other, te.cogs].every(isNum) ? te.gsv - te.other - te.cogs : null; // counterfactual (undiscounted) target GP/EU
        target = { exists: true, valid: margin != null, margin, sku: tSku, tierLabel: te.tierLabel,
          reason: margin != null ? null : `Target ${tSku.id} lacks ${[te.gsv == null && 'GSV/NSV history', te.cogs == null && 'COGS'].filter(Boolean).join(' and ') || 'economics'}` };
      }
    }
    const hb = sku && s.channel ? cleanBaseline(ev, s.skuId, s.channel, beforeWk) : { weeklyEU: null, reason: 'SKU or channel unmapped' };
    const historyBaselineEU = hb.weeklyEU != null && isNum(weeks) ? hb.weeklyEU * weeks : null;
    const resp = sku && s.channel ? observedResponse(ev, s.skuId, s.channel, beforeWk, { regimeOf }) : { points: [], note: 'SKU or channel unmapped' };
    const mode = s.mode || 'C';
    // UX-01: the EFFECTIVE counterfactual discount and its source (never a silent 0 in mode B)
    const userCf = isNum(s.cfDiscount) ? s.cfDiscount : null;
    const cfInfo = { detected: hb.habitualDepth ?? null, habitual: !!hb.habitual, promoShare: hb.promoShare ?? null, observedWeeks: hb.observedWeeks ?? 0, user: userCf };
    if (mode === 'B') Object.assign(cfInfo, userCf != null ? { effective: userCf, source: 'USER', label: 'User-entered counterfactual (manual override)' }
      : hb.habitualDepth != null ? { effective: hb.habitualDepth, source: 'HABITUAL_AUTO', label: `Detected habitual discount (automatic): median depth of ${hb.observedWeeks ? Math.round((hb.promoShare || 0) * hb.observedWeeks) : 0} promoted of ${hb.observedWeeks} observed weeks${hb.habitual ? ' — habitual promotion' : ''}` }
      : { effective: null, source: 'UNAVAILABLE', label: 'No habitual discount detected for this SKU × channel — enter the counterfactual discount explicitly' });
    else if (mode === 'A' || mode === 'C') Object.assign(cfInfo, userCf != null ? { effective: userCf, source: 'USER', label: 'User-entered counterfactual (manual override)' }
      : { effective: settings.cfDiscount, source: 'SETTING', label: settings.cfDiscount > 0 ? 'Default counterfactual discount (Data & Settings)' : 'No promotion (absolute comparison, 0%)' });
    else Object.assign(cfInfo, { effective: 0, source: 'NONE', label: 'Break-even only: absolute comparison vs no promotion (0%)' });
    const cf = cfInfo.effective ?? 0;
    let uplift = s.uplift, upliftSource = 'Commercial assumption';
    if (mode === 'A') {
      const pt = resp.points.find((p) => Math.abs(p.d - s.discount) < 0.0125 && p.confidence !== 'LOW');
      uplift = pt ? pt.median : null;
      upliftSource = pt ? `Observed median at ${(pt.d * 100).toFixed(1)}% (n=${pt.n}, ${pt.confidence})` : 'No evidence at this depth (N.A.)';
    }
    if (mode === 'D') upliftSource = 'Not used (break-even only)';
    // commercial baseline (episode total, normalized to EU exactly once in scenarioFromPlan) wins. A failed unit conversion is
    // N.A. — never replaced by history. A blank plan baseline falls back to the clean history baseline × duration (labelled).
    // Duration is applied ONLY to the weekly history baseline, never to a plan episode total.
    const planBase = isNum(s.baselineEU) && s.baselineEU > 0;
    const baselineEU = planBase ? s.baselineEU : s.baselineConversionError ? null : historyBaselineEU;
    const baselineSource = planBase ? (s.baselineLineage || `Commercial plan / lab input: ${s.baselineEU} EU`)
      : s.baselineConversionError ? `N.A. — ${s.baselineConversionError}`
      : historyBaselineEU != null ? `Clean history ${Math.round(hb.weeklyEU)} EU/wk × ${weeks?.toFixed(2)} wks (no plan baseline)` : `N.A. — ${hb.reason || 'no clean history'}`;
    const baseInput = { mode, baselineEU, discount: s.discount, cfDiscount: cf, cfMissing: cfInfo.source === 'UNAVAILABLE', uplift, forward: s.forward, cannib: s.cannib, econ, target };
    const r = calc(baseInput);
    const policy = { maxDiscount: settings.maxDiscount, hurdle: settings.hurdle, requireEvidence: settings.requireEvidence, budget: settings.budget };
    const policyCheck = policyFor(policy, s.discount);
    const opt = optimize({ resp, policy, baseInput });
    const support = mode === 'A' ? { supported: uplift != null, reason: upliftSource } : assumptionSupport(resp, s.discount, uplift);
    const econConfidence = economicsConfidence(econ.profile, { beforeWk, thresholds: settings.econConfidence });
    const decision = decide({ r, support, opt, discount: s.discount, policy, mode, econConfidence });
    // financial feasibility (NOT a demand prediction): break-even uplift by depth, absolute and habitual counterfactuals
    const habitualDepth = mode === 'B' ? cf : hb.habitualDepth ?? (isNum(s.cfDiscount) && s.cfDiscount > 0 ? s.cfDiscount : null);
    const maxD = Math.max(0.4, (s.discount || 0) + 0.1);
    const sensitivity = { rows: [], habitualDepth, currentUplift: uplift, currentDepth: s.discount };
    for (let k = 0; k <= Math.round(maxD / 0.025); k++) {
      const d = k * 0.025;
      const abs = calc({ ...baseInput, mode: 'D', discount: d, cfDiscount: 0 });
      const hab = habitualDepth != null ? calc({ ...baseInput, mode: 'D', discount: d, cfDiscount: habitualDepth }) : null;
      sensitivity.rows.push({ d, beAbsolute: abs.beUplift, beHabitual: hab ? hab.beUplift : null });
    }
    sensitivity.current = { beAbsolute: calc({ ...baseInput, mode: 'D', cfDiscount: 0 }).beUplift, beHabitual: habitualDepth != null ? calc({ ...baseInput, mode: 'D', cfDiscount: habitualDepth }).beUplift : null, beEngine: r.beUplift };
    sensitivity.current.gapPP = isNum(uplift) && isNum(r.beUplift) ? (uplift - r.beUplift) * 100 : null;
    const spendBridge = spendReconciliation(s, r, econ, sku);
    const memory = (src.memory?.rows || []).filter((m) => m.sku === s.skuId && m.channel === s.channel);
    return {
      input: { ...s, weeks, days: dur.days, mode, cfDiscount: cf, uplift, baselineEU, baselineSource },
      sku, econ, target, result: r, reconError: reconcile(r), policy: policyCheck, history: { baseline: hb, historyBaselineEU, response: resp },
      upliftSource, support, opt, decision, memory, econConfidence, sensitivity, spendBridge,
      cf: cfInfo,
      // BUG-01: decision fingerprint = decision-relevant inputs, economics and results only (unchanged inputs → unchanged fingerprint)
      fingerprint: decisionFingerprint({ s, mode, cf, cfSource: cfInfo.source, uplift, baselineEU, econ, target, r, decision, policyCheck }),
      dataFingerprint: stableHash({ dataVersion, settingsVersion, s: { ...s, uid: undefined, status: undefined } }),
    };
  }

  /** Pack of a SKU: size (ml) and bottles per case, SKU mapping first, PRICE_MASTER fallback. */
  function packOf(sku) {
    const k = skuMap.get(sku), pr = (priceBySku.get(sku) || []).find((x) => x.size > 0 || x.bpc > 0);
    const sizeMl = k?.size || pr?.size || null;
    const bpc = k?.bpc || pr?.bpc || (euFactor(sku) > 0 && sizeMl ? (euFactor(sku) * 9000) / sizeMl : null);
    return { sizeMl, bpc, euPerCase: euFactor(sku) };
  }

  /**
   * Plan row → scenario. Plan quantities are EPISODE TOTALS in the declared unit (Volume_Unit column, else the explicit
   * import-unit setting; there is no silent default). Normalized to EU exactly once here; raw values are preserved.
   */
  function scenarioFromPlan(p) {
    // an explicit but unrecognised Volume_Unit is an error for that row — never replaced by the import-unit setting
    const unknownUnit = !p.volumeUnit && String(p.volumeUnitRaw ?? '').trim() !== '';
    const unit = unknownUnit ? null : p.volumeUnit || settings.planUnit || null;
    const unitSource = p.volumeUnit ? `Volume_Unit "${p.volumeUnitRaw}"` : unknownUnit ? `unrecognised Volume_Unit "${p.volumeUnitRaw}"` : settings.planUnit ? 'import-unit setting' : 'no unit declared';
    const pack = packOf(p.material);
    if (pack.sizeMl == null && p.packMl > 0) pack.sizeMl = p.packMl;
    const conv = volumeToEU(p.baselineQty, unit, { sizeMl: pack.sizeMl, bottlesPerCase: pack.bpc });
    const promoConv = volumeToEU(p.promoQty, unit, { sizeMl: pack.sizeMl, bottlesPerCase: pack.bpc });
    const baselineConversionError = p.baselineQty != null && conv.eu == null ? `Baseline_Units ${p.baselineQty}: ${unknownUnit ? `Volume_Unit "${p.volumeUnitRaw}" not recognised (use BOTTLES, CASES or EU)` : conv.error || 'cannot convert'}` : null;
    // giveback rate: explicit Giveback_% column; Forward_Buying_Risk is qualitative unless the legacy "numeric risk = rate" setting is on
    const legacyRate = settings.forwardMode === 'RATE' ? fraction(p.forwardRaw) : null;
    const forward = p.givebackRate ?? legacyRate ?? 0;
    return {
      planDiscount: p.discount, planUplift: p.uplift,
      uid: p.uid, promoId: p.promoId, origin: 'PLAN', brand: p.brand || '', market: p.market, fy: p.fy, period: p.period, channel: p.channel, channelRaw: p.channelRaw,
      skuId: p.material, start: p.start, end: p.end, discount: p.discount, uplift: p.uplift,
      baselineEU: conv.eu, planBaselineEU: conv.eu, baselineRaw: p.baselineQty, baselineUnit: unit, baselineConversionError,
      baselineLineage: conv.eu != null ? `Commercial plan Baseline_Units (episode total): ${conv.lineage} · unit from ${unitSource}` : null,
      promoRaw: p.promoQty, promoEU: promoConv.eu, promoLineage: p.promoQty != null ? promoConv.lineage : null,
      planPricesPerEU: { regular: perBottleToPerEU(p.regularPriceUnit, pack.sizeMl), promo: perBottleToPerEU(p.promoPriceUnit, pack.sizeMl), nsv: perBottleToPerEU(p.nsvPerUnit, pack.sizeMl), cogs: perBottleToPerEU(p.cogsPerUnit, pack.sizeMl) },
      forward, forwardRisk: p.forwardRaw, forwardSource: p.givebackRate != null ? 'Giveback_% column' : legacyRate != null ? 'Forward_Buying_Risk read as numeric rate (legacy setting)' : 'Not provided (Forward_Buying_Risk is qualitative)',
      cannib: p.cannib, cannibSku: p.cannibSku, plannedSpend: p.plannedSpend, mechanic: p.mechanic, mode: 'C', cfDiscount: null,
    };
  }

  // Scale / FX sanity: historical GSV/EU vs PRICE_MASTER GSV list price / EU (explicit, non-blocking warning)
  const scaleCheck = (() => {
    const ratios = [];
    for (const [key, p] of ev.profiles) {
      if (!key.endsWith('|*')) continue;
      const sku = key.slice(0, -2), pr = priceAt(sku, (ev.latestFinWeek ?? 0) * 86400000);
      const listPerEU = pr ? usdPerEU(pr, pr.gsvList) : null;
      if (!(listPerEU > 0)) continue;
      ratios.push(p.gsv / listPerEU);
    }
    if (!ratios.length) return { status: 'UNCHECKED', median: null, msg: 'No GSV list price to validate the GSV/NSV scale.' };
    const med = ratios.sort((a, b) => a - b)[ratios.length >> 1];
    const ok = med > 0.2 && med < 5;
    return { status: ok ? 'OK' : 'SUSPECT', median: med, msg: ok ? `History GSV/EU ≈ ${med.toFixed(2)}× GSV list price/EU — scale ×${settings.scale} consistent.` : `History GSV/EU is ${med.toFixed(1)}× the GSV list price/EU — check the GSV/NSV scale (×${settings.scale}) and FX.` };
  })();

  return { settings, src, skuMap, packOf, tradeCoverage, packIssues, trade, ev, evaluate, resolveSku, scaleCheck, scenarioFromPlan, dataVersion, settingsVersion, historyEndWk, priceAt, fundingBaseFor, regimeOf };
}
