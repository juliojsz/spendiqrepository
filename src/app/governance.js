// Governance registry: immutable IDs, per-row status, upsert, stale invalidation.
// Statuses are distinct: a TEST_AUTHORIZED row is never counted or exported as APPROVED.

export const APPROVAL_TYPE_LABEL = { COMPLIANT: 'Compliant', COMMERCIAL_OVERRIDE: 'Commercial override' };
export const STATUS = { DRAFT: 'DRAFT', TEST: 'TEST_AUTHORIZED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', STALE: 'STALE' };
/** Policy rules a scenario does not meet (shown before a commercial override and exported with it). */
export function policyBreaches(ev) {
  const out = [], r = ev.result, g = ev.guideline, d = ev.decision;
  const pctS = (x) => (x * 100).toFixed(1) + '%';
  if (g?.status === 'EXCEEDS') out.push(`Depth ${pctS(ev.input.discount)} above guideline ceiling ${pctS(g.depth)}`);
  if (g && ['NO_RULE', 'NO_GUIDELINE'].includes(g.status)) out.push('No guideline rule for this channel × SKU');
  if (r?.netIroi != null && r.netIroi < 0) out.push(`Net iROI ${r.netIroi.toFixed(2)}x below break-even 0.00x`);
  else if (r?.spend === 0) out.push('Zero modeled spend');
  if (ev.opt?.best && ev.input.discount > ev.opt.best.d + 0.005) out.push(`Depth above evidenced optimum ${pctS(ev.opt.best.d)}`);
  if (ev.support && !ev.support.supported && ev.input.mode !== 'A') out.push(`Uplift not evidenced: ${ev.support.reason}`);
  if (ev.input.mode === 'D') out.push('Break-even mode: no volume assumption');
  if (!out.length && d.action !== 'APPROVE') out.push(`${d.action}: ${d.reason}`);
  return out;
}

export const STATUS_LABEL = { DRAFT: 'Draft', TEST_AUTHORIZED: 'Test Authorized', APPROVED: 'Approved', REJECTED: 'Rejected', STALE: 'Stale' };

export function createRegistry() {
  const rows = new Map(); // uid → record
  let seq = 0;

  function newLabId(s) {
    seq += 1;
    const ch = String(s.channel || 'NA').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
    return `SIQ-${s.period || 'PNA'}-${ch}-${s.skuId || 'NA'}-${String(seq).padStart(3, '0')}`;
  }

  /** Insert or update the scenario for `uid` (creates a LAB id if absent). Returns the uid. Never duplicates. */
  function upsert(scenario, evaluation) {
    const uid = scenario.uid || newLabId(scenario);
    const prev = rows.get(uid);
    const rec = {
      uid, promoId: scenario.promoId || uid, origin: scenario.origin || 'LAB', scenario: { ...scenario, uid }, evaluation,
      status: prev?.status ?? STATUS.DRAFT, history: prev?.history ?? [], fingerprint: evaluation.fingerprint,
      decidedFingerprint: prev?.decidedFingerprint ?? null, decidedAt: prev?.decidedAt ?? null,
      approvalType: prev?.approvalType ?? null, breaches: prev?.breaches ?? [], overrideReason: prev?.overrideReason ?? '',
    };
    // an edit to an approved/test-authorized row invalidates the decision until re-decided
    if (prev && [STATUS.APPROVED, STATUS.TEST].includes(prev.status) && prev.decidedFingerprint !== evaluation.fingerprint) {
      rec.status = STATUS.STALE;
      rec.history = [...rec.history, { status: STATUS.STALE, at: new Date().toISOString(), why: 'Scenario edited after decision' }];
    }
    rows.set(uid, rec);
    return uid;
  }

  /**
   * Set the status of ONE row.
   * APPROVED: compliant when the engine decision is APPROVE; any other decision except DATA REVIEW can be approved
   * as a COMMERCIAL OVERRIDE (explicit `override` option) — the breaches are recorded and exported (visibility, not a block).
   * DATA REVIEW is never approvable: the economics are incomplete, so there is no result to decide on.
   */
  function setStatus(uid, status, { now = new Date(), override = null } = {}) {
    const rec = rows.get(uid);
    if (!rec) throw new Error('Unknown promotion ' + uid);
    const action = rec.evaluation.decision.action;
    if (status === STATUS.APPROVED) {
      if (action === 'DATA REVIEW') throw new Error(`Approval blocked for ${uid}: DATA REVIEW — ${rec.evaluation.decision.reason}`);
      if (action !== 'APPROVE' && !override) throw new Error(`${uid} does not meet policy (${action}: ${rec.evaluation.decision.reason}); approve it as a commercial override.`);
    }
    if (status === STATUS.TEST && action !== 'TEST' && action !== 'APPROVE') throw new Error(`Test authorization blocked for ${uid}: decision ${action}.`);
    rec.status = status;
    if (status === STATUS.APPROVED) {
      rec.approvalType = action === 'APPROVE' ? 'COMPLIANT' : 'COMMERCIAL_OVERRIDE';
      rec.breaches = action === 'APPROVE' ? [] : policyBreaches(rec.evaluation);
      rec.overrideReason = action === 'APPROVE' ? '' : String(override?.reason || '').trim();
    } else { rec.approvalType = null; rec.breaches = []; rec.overrideReason = ''; }
    rec.decidedFingerprint = [STATUS.APPROVED, STATUS.TEST, STATUS.REJECTED].includes(status) ? rec.fingerprint : null;
    rec.decidedAt = status === STATUS.DRAFT ? null : now.toISOString();
    rec.history = [...rec.history, { status, at: now.toISOString(), ...(rec.approvalType === 'COMMERCIAL_OVERRIDE' ? { override: true, breaches: rec.breaches, reason: rec.overrideReason } : {}) }];
    return rec;
  }

  /** Re-evaluate every row (after data/settings change); decided rows whose fingerprint changed become STALE. */
  function revalidate(evaluateFn) {
    let staled = 0;
    for (const rec of rows.values()) {
      rec.evaluation = evaluateFn(rec.scenario);
      rec.fingerprint = rec.evaluation.fingerprint;
      if ([STATUS.APPROVED, STATUS.TEST].includes(rec.status) && rec.decidedFingerprint !== rec.fingerprint) {
        rec.status = STATUS.STALE; staled++;
        rec.history = [...rec.history, { status: STATUS.STALE, at: new Date().toISOString(), why: 'Data or assumptions changed' }];
      }
    }
    return staled;
  }

  return {
    rows, upsert, setStatus, revalidate,
    get: (uid) => rows.get(uid),
    list: () => [...rows.values()],
    byStatus: (st) => [...rows.values()].filter((r) => r.status === st),
    remove: (uid) => rows.delete(uid),
    clearAll: () => { rows.clear(); seq = 0; },
  };
}

/** Portfolio KPIs: one consistent valid universe for Σ net GP / Σ modeled spend; planned spend separate. */
export function portfolio(records) {
  const valid = records.filter((r) => r.evaluation.result.netGP != null && r.evaluation.result.spend != null && r.evaluation.result.spend > 0);
  const gp = valid.reduce((s, r) => s + r.evaluation.result.netGP, 0);
  const spend = valid.reduce((s, r) => s + r.evaluation.result.spend, 0);
  const planned = records.reduce((s, r) => s + (r.scenario.plannedSpend ?? 0), 0);
  const plannedKnown = records.filter((r) => r.scenario.plannedSpend != null).length;
  const plannedValidKnown = valid.filter((r) => r.scenario.plannedSpend != null);
  const plannedSpendValid = plannedValidKnown.length ? plannedValidKnown.reduce((s, r) => s + r.scenario.plannedSpend, 0) : null;
  return { plannedSpendValid, plannedValidKnown: plannedValidKnown.length, n: records.length, validN: valid.length, netGP: valid.length ? gp : null, modeledSpend: valid.length ? spend : null, netIroi: spend > 0 ? gp / spend : null, plannedSpend: plannedKnown ? planned : null, plannedKnown,
    incEU: records.reduce((s, r) => s + (r.evaluation.result.netEU ?? 0), 0), incEUKnown: records.filter((r) => r.evaluation.result.netEU != null).length };
}
