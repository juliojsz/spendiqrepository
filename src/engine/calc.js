// Pure scenario economics. Single source of truth for every view and export.
// All money in USD, all volume in EU (9L). Missing inputs propagate as null — never 0.
import { isNum } from '../util/num.js';

export const MODES = {
  A: 'A · Absolute (historical evidence)',
  B: 'B · Marginal vs habitual discount',
  C: 'C · Commercial assumption',
  D: 'D · Break-even only',
};

/**
 * @param i {
 *   baselineEU: total EU of the episode (counterfactual volume),
 *   discount, cfDiscount (counterfactual / habitual depth, default 0),
 *   uplift (fraction vs baseline; ignored in mode D), forward (giveback share of positive incremental),
 *   cannib (share of persistent incremental taken from target), mode,
 *   econ: { gsv, other, cogs, fundingBase } per EU,
 *   target: { valid:boolean, margin: counterfactual GP/EU of target } | null
 * }
 */
export function calc(i) {
  const mode = i.mode || 'C';
  const e = i.econ || {};
  const base = isNum(i.baselineEU) && i.baselineEU > 0 ? i.baselineEU : null;
  const d = isNum(i.discount) ? Math.max(0, i.discount) : null;
  const cf = isNum(i.cfDiscount) ? Math.max(0, i.cfDiscount) : 0;
  const f = isNum(i.forward) ? Math.min(1, Math.max(0, i.forward)) : 0;
  const c = isNum(i.cannib) ? Math.min(1, Math.max(0, i.cannib)) : 0;
  const u = mode === 'D' ? null : isNum(i.uplift) ? i.uplift : null;
  const econReady = [e.gsv, e.other, e.cogs, e.fundingBase].every(isNum) && e.fundingBase > 0;
  const fbOk = isNum(e.fundingBase) && e.fundingBase > 0;
  const m = (depth) => (econReady ? e.gsv - e.other - e.fundingBase * depth - e.cogs : null); // GP / EU at depth
  const mD = d == null ? null : m(d), mCF = m(cf);
  const targetNeeded = c > 0;
  // identity (a distinct, known target SKU) is enough for cannibalized EU; GP additionally needs its counterfactual margin
  const targetIdentified = !targetNeeded || !!(i.target?.exists ?? i.target?.valid);
  const targetOk = !targetNeeded || (i.target?.valid && isNum(i.target?.margin));
  const mT = targetNeeded ? (targetOk ? i.target.margin : null) : 0;

  const vol = base != null && u != null ? base * (1 + u) : null;
  const inc = vol != null ? vol - base : null;
  const giveback = inc != null ? Math.max(0, inc) * f : null;
  const persistent = inc != null ? inc - giveback : null;
  const cannibEU = persistent == null ? null : targetNeeded ? (targetIdentified ? Math.max(0, persistent) * c : null) : 0;
  const netEU = persistent != null && cannibEU != null && targetOk ? persistent - cannibEU : null; // N.A. while target invalid

  // spend does not depend on GSV/COGS: available whenever volume, depth and funding base exist
  const spend = vol != null && d != null && fbOk ? vol * e.fundingBase * d : null;
  const cfSpend = base != null && fbOk ? base * e.fundingBase * cf : null;

  const promoGP = vol != null && mD != null ? vol * mD : null;
  const cfGP = base != null && mCF != null ? base * mCF : null;
  const givebackGP = giveback != null && mCF != null ? giveback * mCF : null;
  const preGP = promoGP != null && cfGP != null && givebackGP != null ? promoGP - cfGP - givebackGP : null;
  const cannibGP = cannibEU != null && mT != null ? cannibEU * mT : null;
  const netGP = preGP != null && cannibGP != null ? preGP - cannibGP : null;
  const iroi = (gp) => (gp != null && spend != null && spend > 0 ? gp / spend : null);

  // reconciliation lines (promo episode)
  const gsvTotal = vol != null && econReady ? vol * e.gsv : null;
  const otherTotal = vol != null && econReady ? vol * e.other : null;
  const nsvTotal = gsvTotal != null && spend != null ? gsvTotal - otherTotal - spend : null;
  const cogsTotal = vol != null && econReady ? vol * e.cogs : null;
  const cfNsv = base != null && econReady ? base * (e.gsv - e.other - e.fundingBase * cf) : null;

  // break-even uplift: solve netGP = 0 for u > 0
  //   basic:          (m(cf) − m(d)) / m(d)                                   — no giveback, no cannibalization
  //   risk-adjusted:  (m(cf) − m(d)) / (m(d) − f·m(cf) − (1−f)·c·m_t)        — the engine's break-even
  let beUplift = null, beUpliftBasic = null, beDenominator = null;
  if (mD != null && mCF != null && d != null) beUpliftBasic = mD > 0 ? (mCF - mD) / mD : null;
  if (mD != null && mCF != null && d != null && (mT != null)) {
    beDenominator = mD - f * mCF - (1 - f) * c * mT;
    if (beDenominator > 0) beUplift = (mCF - mD) / beDenominator;
  }
  const breakEven = mD != null && mCF != null ? {
    baselineGpPerEU: mCF, promoGpPerEU: mD, discountCostPerBaselineEU: mCF - mD,
    forwardAdjPerIncEU: f * mCF, cannibAdjPerIncEU: mT != null ? (1 - f) * c * mT : null,
    netGpPerIncEU: beDenominator, basic: beUpliftBasic, riskAdjusted: beUplift,
  } : null;
  // mode B diagnostics
  const tolerableVolumeLoss = mD != null && mCF != null && mD > 0 && d != null && d < cf ? 1 - mCF / mD : null;
  const spendSaving = spend != null && cfSpend != null ? cfSpend - spend : null;

  return {
    mode, base, vol, inc, giveback, persistent, cannibEU, netEU,
    spend, cfSpend, incrementalSpend: spend != null && cfSpend != null ? spend - cfSpend : null,
    gpPerEU: mD, cfGpPerEU: mCF, targetMargin: targetNeeded ? mT : null,
    promoGP, cfGP, givebackGP, preGP, cannibGP, netGP,
    preIroi: iroi(preGP), netIroi: iroi(netGP),
    gsvTotal, otherTotal, nsvTotal, cogsTotal, cfNsv,
    incrementalNSV: nsvTotal != null && cfNsv != null ? nsvTotal - cfNsv : null,
    beUplift, beUpliftBasic, breakEven, beVolume: beUplift != null && base != null ? base * (1 + beUplift) : null,
    tolerableVolumeLoss, spendSaving,
    econReady, baseReady: base != null, upliftReady: u != null, targetOk,
    blockers: [
      !econReady && 'ECONOMICS_INCOMPLETE',
      base == null && 'BASELINE_MISSING',
      d == null && 'DEPTH_MISSING',
      u == null && mode !== 'D' && 'UPLIFT_MISSING',
      !targetOk && 'CANNIBAL_TARGET_INVALID',
    ].filter(Boolean),
  };
}

/** Independent reconciliation check: GSV − other − spend = NSV; NSV − COGS = promo GP. Returns max abs error. */
export function reconcile(r) {
  if ([r.gsvTotal, r.otherTotal, r.spend, r.nsvTotal, r.cogsTotal, r.promoGP].some((v) => v == null)) return null;
  return Math.max(Math.abs(r.gsvTotal - r.otherTotal - r.spend - r.nsvTotal), Math.abs(r.nsvTotal - r.cogsTotal - r.promoGP));
}
