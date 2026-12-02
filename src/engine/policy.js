// Guideline lookup, optimisation and decision rules.
import { normText } from '../domain/keys.js';
import { calc } from './calc.js';
import { isNum } from '../util/num.js';

/** Guideline status: NO_RULE | AMBIGUOUS | WITHIN | EXCEEDS | CHANNEL_UNMAPPED | NO_GUIDELINE */
export function guidelineFor(guide, { channel, sku, period, discount, mechanic }) {
  if (!guide?.rules?.length) return { status: 'NO_GUIDELINE', depth: null, reason: 'No guideline loaded' };
  if (!channel) return { status: 'CHANNEL_UNMAPPED', depth: null, reason: 'Channel not canonical' };
  const event = /ESCALON/i.test(mechanic || '') ? 'ESCALONADO' : 'REGULAR';
  const keys = new Set([normText(`${sku.variant} ${sku.size}ml`), normText(`${sku.variant} ${sku.size} ml`), normText(sku.label)].filter(Boolean));
  const matches = guide.rules.filter((r) => r.channel === channel && (r.event === event || (event === 'REGULAR' && r.kind === 'REGULAR')) &&
    (r.skuIds ? r.skuIds.has(String(sku.id)) : keys.has(r.productKey) || r.productKey.split(' ').includes(String(sku.id))) && validIn(r, period));
  if (!matches.length) return { status: 'NO_RULE', depth: null, reason: `No ${event.toLowerCase()} rule for ${sku.label} in ${channel}` };
  const depths = [...new Set(matches.map((m) => Math.round(m.depth * 1e6) / 1e6))];
  if (depths.length > 1) return { status: 'AMBIGUOUS', depth: null, reason: `Conflicting guideline depths ${depths.map((d) => (d * 100).toFixed(1) + '%').join(' / ')}`, sources: matches.map((m) => m.source) };
  const depth = depths[0];
  const status = isNum(discount) && discount > depth + 0.0005 ? 'EXCEEDS' : 'WITHIN';
  return { status, depth, event, kind: matches[0].kind, product: matches[0].product, validity: matches[0].validity || '', source: matches.map((m) => m.source).join(', '), reason: status === 'EXCEEDS' ? `Depth above ${(depth * 100).toFixed(1)}% guideline ceiling` : `Within ${(depth * 100).toFixed(1)}% ceiling` };
}
const validIn = (r, period) => !r.periods || r.periods.includes(period);

/**
 * Maximise net GP over evidenced depths only (no extrapolation), subject to guideline ceiling, hurdle and budget.
 * @returns { best:{d, uplift, netGP, netIroi}|null, candidates, reason }
 */
export function optimize({ resp, guideline, baseInput, hurdle = 0, budget = null }) {
  if (!resp?.points?.length) return { best: null, candidates: [], reason: 'N.A. — no observed response evidence' };
  if (!(guideline?.depth != null) || guideline.status === 'AMBIGUOUS') return { best: null, candidates: [], reason: 'N.A. — no valid guideline ceiling' };
  const candidates = resp.points.filter((p) => p.confidence !== 'LOW' && p.d > 0).map((p) => {
    const r = calc({ ...baseInput, mode: 'C', discount: p.d, uplift: p.median });
    return { d: p.d, uplift: p.median, n: p.n, confidence: p.confidence, netGP: r.netGP, netIroi: r.netIroi, spend: r.spend, withinGuideline: p.d <= guideline.depth + 0.0005, withinBudget: budget == null || (r.spend != null && r.spend <= budget) };
  });
  const ok = candidates.filter((c) => c.withinGuideline && c.withinBudget && c.netGP != null && c.netGP > 0 && c.netIroi != null && c.netIroi >= hurdle);
  if (!ok.length) return { best: null, candidates, reason: candidates.length ? 'N.A. — no evidenced depth clears hurdle within guideline/budget' : 'N.A. — evidence only LOW confidence' };
  ok.sort((a, b) => b.netGP - a.netGP || b.netIroi - a.netIroi);
  return { best: ok[0], candidates, reason: `Max net GP among ${ok.length} evidenced depth(s) within guideline, hurdle ${hurdle.toFixed(2)}x` };
}

/** Decision: DATA REVIEW | OPTIMIZE | REDESIGN | TEST | APPROVE — with the rule that fired. */
export function decide({ r, guideline, support, opt, discount, hurdle = 0, mode }) {
  if (!r.econReady || !r.baseReady) return { action: 'DATA REVIEW', reason: r.econReady ? 'Baseline missing.' : 'Economics incomplete (GSV, other deductions, COGS or funding base missing).' };
  if (!r.targetOk) return { action: 'DATA REVIEW', reason: 'Cannibalization > 0 without a valid target SKU with economics; net GP N.A., approval blocked.' };
  if (guideline.status === 'AMBIGUOUS' || guideline.status === 'CHANNEL_UNMAPPED') return { action: 'DATA REVIEW', reason: `Guideline ${guideline.status.toLowerCase().replace('_', ' ')}: ${guideline.reason}` };
  if (guideline.status === 'EXCEEDS') return { action: 'OPTIMIZE', reason: guideline.reason + '.' };
  if (mode === 'D') return { action: 'TEST', reason: 'Break-even only — no volume assumption; cannot be approved.' };
  if (!(r.spend > 0)) return { action: 'REDESIGN', reason: 'Zero modeled spend — not a priced promotion; iROI N.A.' };
  if (r.netGP == null) return { action: 'DATA REVIEW', reason: 'Net GP not computable.' };
  if (r.netIroi < 0) return { action: 'REDESIGN', reason: `Net iROI ${r.netIroi.toFixed(2)}x below break-even 0.00x.` };
  if (r.netIroi < hurdle) return { action: 'REDESIGN', reason: `Net iROI ${r.netIroi.toFixed(2)}x below hurdle ${hurdle.toFixed(2)}x.` };
  if (opt?.best && discount > opt.best.d + 0.005) return { action: 'OPTIMIZE', reason: `Evidence supports ${(opt.best.d * 100).toFixed(1)}% as the better economic depth.` };
  if (guideline.status !== 'WITHIN') return { action: 'TEST', reason: `No valid guideline rule (${guideline.reason}); approval requires a rule.` };
  if (!support?.supported) return { action: 'TEST', reason: `Uplift not supported by evidence: ${support?.reason || 'n/a'}.` };
  return { action: 'APPROVE', reason: `Clears hurdle ${hurdle.toFixed(2)}x, within guideline, uplift evidenced (${support.reason}).` };
}
