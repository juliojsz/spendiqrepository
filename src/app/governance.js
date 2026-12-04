// Governance registry: stable promotion identity, per-row commercial decision state SEPARATE from the recomputed simulation,
// auditable decision history (in-session only), STALE invalidation, controlled reconciliation on Load & Match.
// Statuses are distinct: a TEST_AUTHORIZED row is never counted or exported as APPROVED. Nothing here is persisted to disk.
import { ENGINE_VERSION, CONTRACT_VERSION } from './version.js';

export const APPROVAL_TYPE_LABEL = { COMPLIANT: 'Compliant', COMMERCIAL_OVERRIDE: 'Commercial override' };
export const STATUS = { DRAFT: 'DRAFT', TEST: 'TEST_AUTHORIZED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', STALE: 'STALE', ARCHIVED: 'ARCHIVED' };
export const STATUS_LABEL = { DRAFT: 'Draft', TEST_AUTHORIZED: 'Test Authorized', APPROVED: 'Approved', REJECTED: 'Rejected', STALE: 'Stale', ARCHIVED: 'Archived (not in plan)' };
const DECIDED = [STATUS.APPROVED, STATUS.TEST];

/** Policy rules a scenario does not meet (shown before a commercial override and exported with it). */
export function policyBreaches(ev) {
  const out = [], r = ev.result, pol = ev.policy, d = ev.decision;
  const pctS = (x) => (x * 100).toFixed(1) + '%';
  if (pol?.status === 'EXCEEDS') out.push(`Depth ${pctS(ev.input.discount)} above policy maximum ${pctS(pol.maxDiscount)}`);
  if (r?.netIroi != null && r.netIroi < 0) out.push(`Net iROI ${r.netIroi.toFixed(2)}x below break-even 0.00x`);
  else if (r?.spend === 0) out.push('Zero modeled spend');
  if (ev.opt?.best && ev.input.discount > ev.opt.best.d + 0.005) out.push(`Depth above evidenced optimum ${pctS(ev.opt.best.d)}`);
  if (ev.support && !ev.support.supported && ev.input.mode !== 'A') out.push(`Uplift not evidenced: ${ev.support.reason}`);
  if (ev.econConfidence && ['LOW', 'INSUFFICIENT'].includes(ev.econConfidence.level)) out.push(`Economics confidence ${ev.econConfidence.level}`);
  if (ev.input.mode === 'D') out.push('Break-even mode: no volume assumption');
  if (!out.length && d.action !== 'APPROVE') out.push(`${d.action}: ${d.reason}`);
  return out;
}

// ------------------------------------------------------------------ GOV-01: commercial override justification
export const JUSTIFICATION_MIN_LENGTH = 20;
const PLACEHOLDERS = /^(n\/?a|na|none|nil|null|tbd|tba|todo|test|testing|xxx+|ok|okay|yes|no|approved?|override|commercial override|reason|justification|placeholder|see above|as discussed|per manager|asdf\w*|qwerty|lorem ipsum.*|\.+|-+|_+)$/i;
/** Returns { ok, reason, value } — trimmed, non-empty, not a placeholder, ≥ JUSTIFICATION_MIN_LENGTH characters, ≥ 3 words, not one repeated character. */
export function validateJustification(raw) {
  const value = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!value) return { ok: false, value, reason: 'A commercial justification is required for an override.' };
  if (PLACEHOLDERS.test(value) || /^(.)\1*$/.test(value.replace(/\s/g, ''))) return { ok: false, value, reason: 'The justification looks like a placeholder; describe the commercial rationale.' };
  if (value.length < JUSTIFICATION_MIN_LENGTH) return { ok: false, value, reason: `The justification must have at least ${JUSTIFICATION_MIN_LENGTH} characters (${value.length} entered).` };
  if (value.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length < 3) return { ok: false, value, reason: 'The justification must contain at least 3 words.' };
  return { ok: true, value, reason: null };
}

// ------------------------------------------------------------------ decision snapshot (what was decided, on what basis)
export function snapshotOf(evaluation, scenario) {
  const e = evaluation, r = e.result || {}, i = e.input || {};
  return {
    scenario: { mode: i.mode, discount: i.discount, cfDiscount: i.cfDiscount, cfSource: e.cf?.source ?? null, baselineEU: i.baselineEU, uplift: i.uplift, forward: scenario.forward ?? 0, cannib: scenario.cannib ?? 0, cannibSku: scenario.cannibSku || null,
      skuId: scenario.skuId, channel: scenario.channel, period: scenario.period, start: scenario.start, end: scenario.end },
    results: { vol: r.vol, netEU: r.netEU, spend: r.spend, cfSpend: r.cfSpend, netGP: r.netGP, netIroi: r.netIroi, beUplift: r.beUplift },
    economics: { gsv: e.econ?.gsv ?? null, other: e.econ?.other ?? null, cogs: e.econ?.cogs ?? null, fundingBase: e.econ?.fundingBase ?? null, tier: e.econ?.tierLabel ?? null,
      confidence: e.econConfidence?.level ?? null, sources: { ...(e.econ?.sources || {}) } },
    recommendation: { action: e.decision?.action, reason: e.decision?.reason },
    fingerprint: e.fingerprint, engineVersion: ENGINE_VERSION, contractVersion: CONTRACT_VERSION,
  };
}
const fmtV = (k, v) => (v == null ? 'N.A.' : typeof v !== 'number' ? String(v) : /discount|uplift|forward|cannib/i.test(k) ? (v * 100).toFixed(4) + '%' : Math.abs(v) >= 100 ? v.toFixed(2) : v.toPrecision(6));
const same = (a, b) => (a == null && b == null) || (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b);
/** Human-readable reason why a decided scenario is no longer valid (differences between the decision snapshot and the new evaluation). */
export function staleDiff(snap, evaluation, scenario) {
  if (!snap) return 'Decision basis changed';
  const now = snapshotOf(evaluation, scenario), out = [];
  const lab = { discount: 'Discount', cfDiscount: 'Counterfactual discount', baselineEU: 'Baseline EU', uplift: 'Uplift', forward: 'Giveback', cannib: 'Cannibalization', mode: 'Mode', cannibSku: 'Cannibalized SKU', start: 'Start', end: 'End',
    fundingBase: 'Funding base/EU', gsv: 'GSV/EU', other: 'Other deductions/EU', cogs: 'COGS/EU', spend: 'Modeled spend', netGP: 'Net GP', netIroi: 'Net iROI', beUplift: 'Break-even uplift', action: 'Recommendation' };
  for (const grp of ['scenario', 'economics', 'results', 'recommendation']) for (const [k, label] of Object.entries(lab)) {
    if (!(k in (snap[grp] || {}))) continue;
    if (!same(snap[grp][k], now[grp][k])) out.push(`${label} ${fmtV(k, snap[grp][k])} → ${fmtV(k, now[grp][k])}`);
  }
  return out.length ? out.join('; ') : 'Decision basis changed (fingerprint)';
}

export function createRegistry() {
  const rows = new Map(); // uid → record (insertion order is the plan order; never used as identity)
  let seq = 0;
  const nowIso = (d) => (d || new Date()).toISOString();

  function newLabId(s) {
    let uid;
    do {
      seq += 1;
      const ch = String(s.channel || 'NA').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
      uid = `SIQ-${s.period || 'PNA'}-${ch}-${s.skuId || 'NA'}-${String(seq).padStart(3, '0')}`;
    } while (rows.has(uid));
    return uid;
  }
  const stale = (rec, why, at) => {
    rec.status = STATUS.STALE; rec.staleReason = why; rec.staleAt = nowIso(at);
    rec.history = [...rec.history, { event: 'STALE', status: STATUS.STALE, at: rec.staleAt, why, fingerprint: rec.fingerprint }];
  };

  /** Insert or update the scenario for `uid` (creates a LAB id if absent). Never duplicates. `edited` marks user edits of a plan row. */
  function upsert(scenario, evaluation, { edited = false, now } = {}) {
    const uid = scenario.uid || newLabId(scenario);
    const prev = rows.get(uid);
    const rec = prev || { uid, promoId: scenario.promoId || uid, origin: scenario.origin || 'LAB', status: STATUS.DRAFT, history: [], decision: null, decidedFingerprint: null, decidedAt: null,
      approvalType: null, breaches: [], overrideReason: '', staleReason: null, staleAt: null, edited: false };
    rec.scenario = { ...scenario, uid };
    rec.evaluation = evaluation; rec.fingerprint = evaluation.fingerprint;
    if (edited) rec.edited = true;
    if (!prev) { rec.history.push({ event: 'CREATED', status: STATUS.DRAFT, at: nowIso(now) }); rows.set(uid, rec); }
    // an edit to an approved/test-authorized row invalidates the decision until re-decided
    if (prev && DECIDED.includes(prev.status) && prev.decidedFingerprint !== evaluation.fingerprint) stale(rec, 'Scenario edited after decision: ' + staleDiff(rec.decision, evaluation, rec.scenario), now);
    return uid;
  }

  /**
   * Set the status of ONE row (identified only by its stable uid).
   * APPROVED: compliant when the engine recommendation is APPROVE; any other recommendation except DATA REVIEW can be approved as a
   * COMMERCIAL OVERRIDE, which requires { override: { reason, confirmed: true } } with a valid justification (GOV-01). The engine's
   * recommendation and results are never altered by an override; they are snapshotted with the decision.
   */
  function setStatus(uid, status, { now = new Date(), override = null } = {}) {
    const rec = rows.get(uid);
    if (!rec) throw new Error('Unknown promotion ' + uid);
    if (rec.status === STATUS.ARCHIVED) throw new Error(`${rec.promoId} is archived (not in the current planning file); it cannot be decided.`);
    const action = rec.evaluation.decision.action;
    let reason = '';
    if (status === STATUS.APPROVED) {
      if (action === 'DATA REVIEW') throw new Error(`Approval blocked for ${uid}: DATA REVIEW — ${rec.evaluation.decision.reason}`);
      if (action !== 'APPROVE') {
        if (!override) throw new Error(`${uid} does not meet policy (${action}: ${rec.evaluation.decision.reason}); approve it as a commercial override.`);
        const v = validateJustification(override.reason);
        if (!v.ok) throw new Error(`Override not recorded for ${rec.promoId}: ${v.reason}`);
        if (override.confirmed !== true) throw new Error(`Override not recorded for ${rec.promoId}: explicit confirmation is required.`);
        reason = v.value;
      }
    }
    if (status === STATUS.TEST && action !== 'TEST' && action !== 'APPROVE') throw new Error(`Test authorization blocked for ${uid}: decision ${action}.`);
    const prevStatus = rec.status;
    rec.status = status; rec.staleReason = status === STATUS.STALE ? rec.staleReason : null;
    if (status === STATUS.APPROVED) {
      rec.approvalType = action === 'APPROVE' ? 'COMPLIANT' : 'COMMERCIAL_OVERRIDE';
      rec.breaches = action === 'APPROVE' ? [] : policyBreaches(rec.evaluation);
      rec.overrideReason = reason;
    } else if (status !== STATUS.STALE) { rec.approvalType = null; rec.breaches = []; rec.overrideReason = ''; }
    const decided = [STATUS.APPROVED, STATUS.TEST, STATUS.REJECTED].includes(status);
    rec.decidedFingerprint = decided ? rec.fingerprint : null;
    rec.decidedAt = status === STATUS.DRAFT ? null : now.toISOString();
    if (decided) rec.decision = { status, at: rec.decidedAt, approvalType: rec.approvalType, breaches: [...rec.breaches], overrideReason: rec.overrideReason, previousStatus: prevStatus, ...snapshotOf(rec.evaluation, rec.scenario) };
    rec.history = [...rec.history, { event: 'DECISION', status, previousStatus: prevStatus, at: now.toISOString(), recommendation: action, fingerprint: rec.fingerprint,
      ...(rec.approvalType === 'COMMERCIAL_OVERRIDE' && status === STATUS.APPROVED ? { override: true, breaches: rec.breaches, reason: rec.overrideReason } : {}) }];
    return rec;
  }

  /** Re-evaluate every live row (after a settings change); decided rows whose decision fingerprint changed become STALE. */
  function revalidate(evaluateFn, { now } = {}) {
    let staled = 0;
    for (const rec of rows.values()) {
      if (rec.status === STATUS.ARCHIVED) continue;
      rec.evaluation = evaluateFn(rec.scenario);
      rec.fingerprint = rec.evaluation.fingerprint;
      if (DECIDED.includes(rec.status) && rec.decidedFingerprint !== rec.fingerprint) { stale(rec, staleDiff(rec.decision, rec.evaluation, rec.scenario), now); staled++; }
    }
    return staled;
  }

  /**
   * Load & Match reconciliation (BUG-01): never an unconditional reset.
   *  - plan rows matched by stable uid: user-edited scenarios are kept (flag planChanged when the plan row differs), others take the new plan row;
   *    every row is recomputed; APPROVED / TEST rows whose decision fingerprint changed become STALE with the reason; snapshots are kept.
   *  - plan rows missing from the new file: decided rows → ARCHIVED (decision kept, excluded everywhere); untouched drafts are dropped.
   *  - archived rows that reappear return as STALE (re-decision required), never as approved.
   *  - new plan rows → DRAFT; LAB rows are recomputed like any other row.
   * @param planScenarios scenarios from the new planning file (uid must be unique) · evaluateFn the single engine
   */
  function reconcile(planScenarios, evaluateFn, { now } = {}) {
    const out = { kept: 0, staled: 0, archived: 0, restored: 0, added: 0, dropped: 0, planChanged: 0 };
    const incoming = new Map();
    for (const s of planScenarios) { if (incoming.has(s.uid)) throw new Error(`Duplicate promotion UID ${s.uid} in the planning file`); incoming.set(s.uid, s); }
    const scenarioKey = (s) => JSON.stringify(['skuId', 'channel', 'period', 'start', 'end', 'discount', 'uplift', 'baselineEU', 'forward', 'cannib', 'cannibSku', 'mode', 'cfDiscount'].map((k) => s?.[k] ?? null));
    for (const rec of [...rows.values()]) {
      if (rec.origin !== 'PLAN') continue;
      const s = incoming.get(rec.uid);
      if (!s) {
        if (rec.status === STATUS.DRAFT && !rec.edited && !rec.decision) { rows.delete(rec.uid); out.dropped++; continue; }
        if (rec.status !== STATUS.ARCHIVED) {
          rec.archivedFrom = rec.status; rec.status = STATUS.ARCHIVED; rec.staleReason = 'Promotion not in the latest planning file'; rec.staleAt = nowIso(now);
          rec.history = [...rec.history, { event: 'ARCHIVED', status: STATUS.ARCHIVED, previousStatus: rec.archivedFrom, at: rec.staleAt, why: rec.staleReason }];
          out.archived++;
        }
        continue;
      }
      if (rec.edited) { rec.planChanged = scenarioKey(rec.planScenario) !== scenarioKey(s); if (rec.planChanged) out.planChanged++; }
      else rec.scenario = { ...s };
      rec.planScenario = { ...s };
      rec.promoId = s.promoId || rec.promoId;
      rec.evaluation = evaluateFn(rec.scenario); rec.fingerprint = rec.evaluation.fingerprint;
      if (rec.status === STATUS.ARCHIVED) {
        rec.status = rec.decision ? STATUS.STALE : STATUS.DRAFT; rec.staleReason = rec.decision ? 'Promotion returned to the planning file after being archived — re-decision required' : null;
        rec.history = [...rec.history, { event: 'RESTORED', status: rec.status, at: nowIso(now), why: rec.staleReason }];
        out.restored++;
      } else if (DECIDED.includes(rec.status) && rec.decidedFingerprint !== rec.fingerprint) { stale(rec, staleDiff(rec.decision, rec.evaluation, rec.scenario), now); out.staled++; }
      else out.kept++;
      incoming.delete(rec.uid);
    }
    for (const rec of rows.values()) if (rec.origin !== 'PLAN' && rec.status !== STATUS.ARCHIVED) {
      rec.evaluation = evaluateFn(rec.scenario); rec.fingerprint = rec.evaluation.fingerprint;
      if (DECIDED.includes(rec.status) && rec.decidedFingerprint !== rec.fingerprint) { stale(rec, staleDiff(rec.decision, rec.evaluation, rec.scenario), now); out.staled++; }
    }
    for (const s of incoming.values()) { upsert(s, evaluateFn(s), { now }); rows.get(s.uid).planScenario = { ...s }; out.added++; }
    return out;
  }

  return {
    rows, upsert, setStatus, revalidate, reconcile,
    get: (uid) => rows.get(uid),
    list: () => [...rows.values()],
    live: () => [...rows.values()].filter((r) => r.status !== STATUS.ARCHIVED),
    byStatus: (st) => [...rows.values()].filter((r) => r.status === st),
    remove: (uid) => rows.delete(uid),
    clearAll: () => { rows.clear(); seq = 0; },
  };
}

/**
 * Portfolio KPIs over ONE eligible universe (rows with net GP and modeled spend > 0) for GP, spend, iROI and net EU.
 * Absolute (counterfactual discount 0) and marginal (counterfactual = habitual discount > 0) scenarios have different
 * iROI denominators (total vs. incremental framing): they are reported separately and NOT pooled into one iROI.
 * iROI is always Σ net GP / Σ modeled spend (never an average of row iROIs).
 */
export function portfolio(records) {
  const valid = records.filter((r) => r.evaluation.result.netGP != null && r.evaluation.result.spend != null && r.evaluation.result.spend > 0);
  const isMarginal = (r) => (r.evaluation.input?.cfDiscount || 0) > 0;
  const agg = (rows) => {
    const gp = rows.reduce((s, r) => s + r.evaluation.result.netGP, 0), spend = rows.reduce((s, r) => s + r.evaluation.result.spend, 0);
    const eu = rows.filter((r) => r.evaluation.result.netEU != null);
    const planned = rows.filter((r) => r.scenario.plannedSpend != null);
    return { n: rows.length, netGP: rows.length ? gp : null, modeledSpend: rows.length ? spend : null, netIroi: spend > 0 ? gp / spend : null,
      netEU: eu.length ? eu.reduce((s, r) => s + r.evaluation.result.netEU, 0) : null, plannedSpend: planned.length ? planned.reduce((s, r) => s + r.scenario.plannedSpend, 0) : null };
  };
  const absolute = agg(valid.filter((r) => !isMarginal(r))), marginal = agg(valid.filter(isMarginal)), all = agg(valid);
  const comparable = marginal.n === 0 || absolute.n === 0;
  const planned = records.reduce((s, r) => s + (r.scenario.plannedSpend ?? 0), 0);
  const plannedKnown = records.filter((r) => r.scenario.plannedSpend != null).length;
  return {
    n: records.length, validN: valid.length, absolute, marginal, comparable,
    netGP: all.netGP, modeledSpend: all.modeledSpend,
    netIroi: comparable ? all.netIroi : null, // pooled iROI only when all rows share the same framing
    plannedSpendValid: all.plannedSpend, plannedValidKnown: valid.filter((r) => r.scenario.plannedSpend != null).length,
    plannedSpend: plannedKnown ? planned : null, plannedKnown,
    incEU: all.netEU, incEUKnown: valid.filter((r) => r.evaluation.result.netEU != null).length, // same eligible universe as GP
  };
}
