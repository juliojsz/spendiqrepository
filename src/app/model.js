// Session model: builds all indices once per load/settings change and evaluates scenarios.
// evaluate() is the ONLY producer of financial results; every view and export consumes its output.
import { calc, reconcile } from '../engine/calc.js';
import { reconcileTrade } from '../engine/trade.js';
import { buildEvidence, economicsFor, cleanBaseline, observedResponse, assumptionSupport } from '../engine/evidence.js';
import { guidelineFor, optimize, decide } from '../engine/policy.js';
import { matchGuidelineProducts } from '../parsers/masters.js';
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
  budget: null,
});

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
  const listPriceUsdPerCase = (sku, wk) => {
    const p = priceAt(sku, wk * 86400000);
    if (!p || !(p.distributor > 0)) return null;
    const usd = p.currency === 'USD' ? p.distributor : settings.fx > 0 ? p.distributor / settings.fx : null;
    return p.unit === 'EU' ? (p.euFactor ? usd * p.euFactor : null) : usd;
  };
  // guideline product labels (short names in the RD chart) → SKU ids, most specific label wins
  const glMatch = matchGuidelineProducts([...new Set((src.guideline?.rules || []).map((r) => r.product))], [...skuMap.values()]);
  const guide = src.guideline ? { ...src.guideline, rules: src.guideline.rules.map((r) => ({ ...r, skuIds: glMatch.get(r.product) })) } : null;
  const guidelineIssues = [...glMatch].filter(([, ids]) => !ids.size).map(([l]) => ({ level: 'warn', code: 'GUIDELINE_PRODUCT_UNMATCHED', msg: `Guideline product "${l}" matched no SKU in the SKU mapping.` }));
  const guidelineMap = [...glMatch].filter(([, ids]) => ids.size).map(([l, ids]) => `${l} → ${[...ids].join(', ')}`);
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
    if (!p) return { value: null, source: 'No effective price row', price: null };
    if (!(p.distributor > 0) || !(p.euFactor > 0)) return { value: null, source: 'Distributor list price or pack (bottles × size) missing', price: p };
    const usdCase = p.currency === 'USD' ? p.distributor : settings.fx > 0 ? p.distributor / settings.fx : null;
    const perEU = p.unit === 'EU' ? usdCase : usdCase / p.euFactor;
    return { value: perEU * settings.funding, source: `Distributor list price ${p.distributor} ${p.currency}/${p.unit} ÷ ${p.euFactor.toFixed(3)} EU/case [${p.packSource}] × funding ${(settings.funding * 100).toFixed(0)}% (PRICE_MASTER row ${p.sourceRow})`, price: p };
  }

  function econBundle(sku, channel, ms) {
    const s = skuMap.get(sku);
    const p = priceAt(sku, ms);
    const proxy = settings.allowProxy && p?.gsvList > 0 && p.euFactor > 0 && isNum(settings.proxyOtherPerEU)
      ? { proxy: true, proxyGsv: (p.currency === 'USD' ? p.gsvList : p.gsvList / settings.fx) / p.euFactor, proxyOther: settings.proxyOtherPerEU, proxySource: 'Validated proxy: Diageo GSV list price / EU + user-validated other deductions' } : {};
    const e = economicsFor(ev, sku, channel, proxy);
    const cogsRec = src.cogs.map.get(sku); // never another SKU's COGS
    const fb = fundingBaseFor(sku, ms);
    const packEU = euFactor(sku);
    const cogs = cogsRec?.perEU ?? (cogsRec?.needsPack ? perCaseToPerEU(cogsRec.perCase, packEU) : null);
    const cogsLineage = cogsRec?.perEU != null ? `COGS_MASTER row ${cogsRec.sourceRow}: ${cogsRec.perEU} USD/EU` : cogsRec?.needsPack ? (cogs != null ? `COGS_MASTER row ${cogsRec.sourceRow}: ${cogsRec.perCase} USD/case ÷ ${packEU.toFixed(4)} EU/case = ${cogs.toFixed(4)} USD/EU` : `COGS ${cogsRec.perCase} USD/case but SKU pack missing`) : 'Missing in COGS_MASTER';
    let tier = e.tier, tierLabel = e.tierLabel;
    if (cogs == null || fb.value == null) { tier = 4; tierLabel = 'T4 DATA REVIEW'; }
    return { sku: s, gsv: e.gsv, other: e.other, cogs, fundingBase: fb.value, tier, tierLabel, econTier: e.tier,
      sources: { gsv: e.source, other: e.source, cogs: cogsLineage, fundingBase: fb.source },
      profile: e.profile, issues: [...(e.issues || []), cogs == null ? 'COGS missing' : null, fb.value == null ? fb.source : null].filter(Boolean) };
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
    const cf = mode === 'B' ? (isNum(s.cfDiscount) ? s.cfDiscount : hb.habitualDepth ?? 0) : mode === 'A' || mode === 'C' ? (isNum(s.cfDiscount) ? s.cfDiscount : settings.cfDiscount) : 0;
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
    const baseInput = { mode, baselineEU, discount: s.discount, cfDiscount: cf, uplift, forward: s.forward, cannib: s.cannib, econ, target };
    const r = calc(baseInput);
    const guideline = guidelineFor(guide, { channel: s.channel, sku: sku || { id: s.skuId, label: s.skuId }, period: s.period, discount: s.discount, mechanic: s.mechanic });
    const opt = optimize({ resp, guideline, baseInput, hurdle: settings.hurdle, budget: settings.budget });
    const support = mode === 'A' ? { supported: uplift != null, reason: upliftSource } : assumptionSupport(resp, s.discount, uplift);
    const decision = decide({ r, guideline, support, opt, discount: s.discount, hurdle: settings.hurdle, mode });
    const memory = (src.memory?.rows || []).filter((m) => m.sku === s.skuId && m.channel === s.channel);
    return {
      input: { ...s, weeks, days: dur.days, mode, cfDiscount: cf, uplift, baselineEU, baselineSource },
      sku, econ, target, result: r, reconError: reconcile(r), guideline, history: { baseline: hb, historyBaselineEU, response: resp },
      upliftSource, support, opt, decision, memory,
      fingerprint: stableHash({ dataVersion, settingsVersion, s: { ...s, uid: undefined, status: undefined } }),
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
    const unit = p.volumeUnit || settings.planUnit || null;
    const unitSource = p.volumeUnit ? `Volume_Unit "${p.volumeUnitRaw}"` : settings.planUnit ? 'import-unit setting' : 'no unit declared';
    const pack = packOf(p.material);
    if (pack.sizeMl == null && p.packMl > 0) pack.sizeMl = p.packMl;
    const conv = volumeToEU(p.baselineQty, unit, { sizeMl: pack.sizeMl, bottlesPerCase: pack.bpc });
    const promoConv = volumeToEU(p.promoQty, unit, { sizeMl: pack.sizeMl, bottlesPerCase: pack.bpc });
    const baselineConversionError = p.baselineQty != null && conv.eu == null ? `Baseline_Units ${p.baselineQty}: ${conv.error || 'cannot convert'}` : null;
    // giveback rate: explicit Giveback_% column; Forward_Buying_Risk is qualitative unless the legacy "numeric risk = rate" setting is on
    const legacyRate = settings.forwardMode === 'RATE' ? fraction(p.forwardRaw) : null;
    const forward = p.givebackRate ?? legacyRate ?? 0;
    return {
      uid: p.uid, promoId: p.promoId, origin: 'PLAN', market: p.market, fy: p.fy, period: p.period, channel: p.channel, channelRaw: p.channelRaw,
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
      if (!(pr?.gsvList > 0) || !(pr.euFactor > 0)) continue;
      const listPerEU = (pr.currency === 'USD' ? pr.gsvList : pr.gsvList / settings.fx) / pr.euFactor;
      ratios.push(p.gsv / listPerEU);
    }
    if (!ratios.length) return { status: 'UNCHECKED', median: null, msg: 'No GSV list price to validate the GSV/NSV scale.' };
    const med = ratios.sort((a, b) => a - b)[ratios.length >> 1];
    const ok = med > 0.2 && med < 5;
    return { status: ok ? 'OK' : 'SUSPECT', median: med, msg: ok ? `History GSV/EU ≈ ${med.toFixed(2)}× GSV list price/EU — scale ×${settings.scale} consistent.` : `History GSV/EU is ${med.toFixed(1)}× the GSV list price/EU — check the GSV/NSV scale (×${settings.scale}) and FX.` };
  })();

  return { settings, src, skuMap, packOf, tradeCoverage, packIssues, guidelineIssues, guidelineMap, guide, trade, ev, evaluate, resolveSku, scaleCheck, scenarioFromPlan, dataVersion, settingsVersion, historyEndWk, priceAt, fundingBaseFor, regimeOf };
}
