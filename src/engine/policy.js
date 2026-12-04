// Decision Policy, optimisation and economic recommendation.
// The Promo Guideline is no longer an input: restrictions come from OPTIONAL, configurable policy parameters.
// The output is an ECONOMIC RECOMMENDATION; commercial authorization (approve / override) lives in governance.
import { calc } from './calc.js';
import { isNum } from '../util/num.js';

/**
 * Decision Policy (all optional):
 *  maxDiscount     — cap on depth (fraction); null = no cap
 *  hurdle          — net iROI hurdle (break-even is always 0.00x)
 *  requireEvidence — commercial uplift must be supported by observed history to be recommended (else TEST)
 *  budget          — modeled-spend cap used by the optimizer
 */
export const DEFAULT_POLICY = Object.freeze({ maxDiscount: null, hurdle: 0, requireEvidence: true, budget: null });

/** Policy check for one depth: NONE (no cap) | WITHIN | EXCEEDS. */
export function policyFor(policy, discount) {
  const cap = isNum(policy?.maxDiscount) ? policy.maxDiscount : null;
  if (cap == null) return { status: 'NONE', maxDiscount: null, reason: 'No maximum discount configured' };
  const exceeds = isNum(discount) && discount > cap + 0.0005;
  return { status: exceeds ? 'EXCEEDS' : 'WITHIN', maxDiscount: cap, reason: exceeds ? `Depth above policy maximum ${(cap * 100).toFixed(1)}%` : `Within policy maximum ${(cap * 100).toFixed(1)}%` };
}

/**
 * Maximise net GP over evidenced depths only (no extrapolation), subject to the optional policy cap, hurdle and budget.
 * @returns { best:{d, uplift, netGP, netIroi}|null, candidates, reason }
 */
export function optimize({ resp, policy = DEFAULT_POLICY, baseInput }) {
  const hurdle = policy.hurdle ?? 0, budget = policy.budget ?? null, cap = isNum(policy.maxDiscount) ? policy.maxDiscount : null;
  if (!resp?.points?.length) return { best: null, candidates: [], reason: 'N.A. — no observed response evidence' };
  const candidates = resp.points.filter((p) => p.confidence !== 'LOW' && p.d > 0).map((p) => {
    const r = calc({ ...baseInput, mode: 'C', discount: p.d, uplift: p.median });
    return { d: p.d, uplift: p.median, n: p.n, confidence: p.confidence, netGP: r.netGP, netIroi: r.netIroi, spend: r.spend, withinPolicy: cap == null || p.d <= cap + 0.0005, withinBudget: budget == null || (r.spend != null && r.spend <= budget) };
  });
  const ok = candidates.filter((c) => c.withinPolicy && c.withinBudget && c.netGP != null && c.netGP > 0 && c.netIroi != null && c.netIroi >= hurdle);
  if (!ok.length) return { best: null, candidates, reason: candidates.length ? 'N.A. — no evidenced depth clears the hurdle within policy / budget' : 'N.A. — evidence only LOW confidence' };
  ok.sort((a, b) => b.netGP - a.netGP || b.netIroi - a.netIroi);
  return { best: ok[0], candidates, reason: `Max net GP among ${ok.length} evidenced depth(s), hurdle ${hurdle.toFixed(2)}x${cap != null ? `, cap ${(cap * 100).toFixed(1)}%` : ''}` };
}

/**
 * Economic recommendation: DATA REVIEW | OPTIMIZE | REDESIGN | TEST | APPROVE — with the rule that fired.
 * DATA REVIEW only for missing economics / baseline / cannibal target / depth / volume assumption — never for a missing guideline.
 */
export function decide({ r, support, opt, discount, policy = DEFAULT_POLICY, mode, econConfidence = null }) {
  const hurdle = policy.hurdle ?? 0;
  if (!r.econReady || !r.baseReady) return { action: 'DATA REVIEW', reason: r.econReady ? 'Baseline missing.' : 'Economics incomplete (GSV, other deductions, COGS or funding base missing).' };
  if (!r.targetOk) return { action: 'DATA REVIEW', reason: 'Cannibalization > 0 without a valid target SKU with economics; net GP N.A.' };
  if (r.blockers?.includes('COUNTERFACTUAL_MISSING')) return { action: 'DATA REVIEW', reason: 'Mode B: no habitual discount detected for this SKU × channel — enter the counterfactual discount explicitly (never assumed 0).' };
  if (mode === 'D') return { action: 'TEST', reason: 'Break-even only — no volume assumption.' };
  // a scenario without depth or volume assumption has NO result (N.A.) — it is not a zero-spend promotion and must not be approvable
  if (r.blockers?.includes('DEPTH_MISSING')) return { action: 'DATA REVIEW', reason: 'Discount depth missing; modeled spend and net GP N.A.' };
  if (r.blockers?.includes('UPLIFT_MISSING')) return { action: 'DATA REVIEW', reason: mode === 'A' ? 'Mode A: no observed historical response at this depth (not fabricated) — net GP N.A.; use mode C (commercial assumption) or D (break-even).' : 'Uplift missing (Expected_Uplift_% / Expected_Promo_Units blank); net GP N.A.' };
  if (!(r.spend > 0)) return { action: 'REDESIGN', reason: 'Zero modeled spend — not a priced promotion; iROI N.A.' };
  if (r.netGP == null) return { action: 'DATA REVIEW', reason: 'Net GP not computable.' };
  if (r.netIroi < 0) return { action: 'REDESIGN', reason: `Net iROI ${r.netIroi.toFixed(2)}x below break-even 0.00x.` };
  if (r.netIroi < hurdle) return { action: 'REDESIGN', reason: `Net iROI ${r.netIroi.toFixed(2)}x below hurdle ${hurdle.toFixed(2)}x.` };
  const pol = policyFor(policy, discount);
  if (pol.status === 'EXCEEDS') return { action: 'OPTIMIZE', reason: pol.reason + '.' };
  if (opt?.best && discount > opt.best.d + 0.005) return { action: 'OPTIMIZE', reason: `Evidence supports ${(opt.best.d * 100).toFixed(1)}% as the better economic depth.` };
  if (policy.requireEvidence !== false && !support?.supported) return { action: 'TEST', reason: `Uplift not supported by evidence: ${support?.reason || 'n/a'}.` };
  // low-reliability economics can never drive an unconditional automated APPROVE
  if (econConfidence && ['LOW', 'INSUFFICIENT'].includes(econConfidence.level)) return { action: 'TEST', reason: `Economics confidence ${econConfidence.level} (${econConfidence.failed.join('; ')}) — not an automated approval.` };
  return { action: 'APPROVE', reason: `Clears hurdle ${hurdle.toFixed(2)}x${policy.requireEvidence !== false ? `, uplift evidenced (${support?.reason})` : ''}.` };
}
