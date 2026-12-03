// SpendIQ UI controller. All numbers shown come from model.evaluate() results held in the registry or lab.
import { SOURCES, HISTORY, SECTIONS, loadSources } from '../app/loader.js';
import { createModel, DEFAULT_SETTINGS } from '../app/model.js';
import { createRegistry, STATUS, STATUS_LABEL, APPROVAL_TYPE_LABEL, policyBreaches, portfolio } from '../app/governance.js';
import { approvedPlanWorkbook, ENGINE_VERSION } from '../app/export.js';
import { calc } from '../engine/calc.js';
import { CANONICAL_CHANNELS } from '../domain/keys.js';
import { UNIT_LABEL } from '../domain/units.js';
import { money, pct, mult, int, eu, dec, esc, NA } from '../util/format.js';
import { isNum } from '../util/num.js';
import { responseChart, waterfallChart, exportSvg, exportPng, download } from './charts.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const S = { files: {}, history: { sales: [], trade: [], volume: [], value: [] }, src: null, model: null, reg: createRegistry(), lab: { uid: null, originUid: null, ev: null }, lastExport: null };
window.SpendIQ = { state: S, version: ENGINE_VERSION };

const TITLES = { results: 'Simulation Results', plan: 'Plan a Promotion', decision: 'Decision Home', data: 'Data & Settings' };
function show(page) {
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === page));
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $('#pageTitle').textContent = TITLES[page];
  if (page === 'plan') renderLab();
  if (page === 'decision') renderDecision();
}

// ------------------------------------------------------------------ data & settings
function renderSources() {
  const card = (s, i) => `<div class="src" id="src-${s.id}"><div class="n">${String(i + 1).padStart(2, '0')}</div><div><span class="tag">${s.required ? 'Required' : 'Optional'}</span><b>${esc(s.name)}</b><div class="role">${esc(s.role)}</div><div class="files" id="file-${s.id}">No file selected</div></div><label class="pick">Choose<input type="file" accept=".xlsx" data-src="${s.id}"></label></div>`;
  const hcard = (h, i) => `<div class="src" id="hsrc-${h.id}"><div class="n">${h.legacy ? 'L' : 'H'}${i + 1}</div><div><span class="tag">${h.legacy ? 'Legacy · transition' : 'Required · multi-file'}</span><b>${esc(h.name)}</b><div class="role">${esc(h.role)}</div><div class="files" id="hfiles-${h.id}">No files</div></div><label class="pick">+ Add<input type="file" accept=".xlsx" multiple data-hist="${h.id}"></label></div>`;
  let n = 0;
  for (const sec of SECTIONS) {
    const src = SOURCES.filter((s) => s.section === sec.id).map((s) => card(s, n++));
    const hist = HISTORY.filter((h) => h.section === sec.id && !h.legacy).map((h, i) => hcard(h, i));
    $('#sec-' + sec.id).innerHTML = [...src, ...hist].join('');
  }
  $('#sec-legacy').innerHTML = HISTORY.filter((h) => h.legacy).map((h, i) => hcard(h, i)).join('');
  $$('input[data-src]').forEach((inp) => inp.addEventListener('change', () => {
    const f = inp.files[0];
    S.files[inp.dataset.src] = f || undefined;
    $('#file-' + inp.dataset.src).textContent = f ? f.name : 'No file selected';
    $('#src-' + inp.dataset.src).classList.toggle('ready', !!f);
  }));
  $$('input[data-hist]').forEach((inp) => inp.addEventListener('change', () => {
    const id = inp.dataset.hist;
    for (const f of inp.files) if (!S.history[id].some((x) => x.name === f.name && x.size === f.size)) S.history[id].push(f);
    inp.value = '';
    renderHistoryFiles(id);
  }));
}
function renderHistoryFiles(id) {
  const list = S.history[id];
  $('#hfiles-' + id).innerHTML = list.length ? list.map((f, i) => `${esc(f.name)} <a href="#" data-rmhist="${id}:${i}">remove</a>`).join('<br>') : 'No files';
  $('#hsrc-' + id).classList.toggle('ready', list.length > 0);
}
function readSettings() {
  const n = (id) => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };
  return {
    fx: n('#setFx') ?? DEFAULT_SETTINGS.fx, funding: (n('#setFunding') ?? 100) / 100, scale: Number($('#setScale').value), caseUnit: $('#setCaseUnit').value, planUnit: $('#setPlanUnit').value, forwardMode: $('#setForwardMode').value,
    hurdle: n('#setHurdle') ?? 0, cfDiscount: (n('#setCf') ?? 0) / 100, budget: n('#setBudget'),
    maxDiscount: n('#setMaxDiscount') == null ? null : n('#setMaxDiscount') / 100, requireEvidence: $('#setRequireEvidence').checked, allowProxy: $('#setProxy').checked, proxyOtherPerEU: n('#setProxyOther'),
  };
}
function setProgress(p, label) { $('#progressBar').style.width = p + '%'; if (label) $('#loadStatus').textContent = label; }
const buf = async (f) => ({ name: f.name, buffer: new Uint8Array(await f.arrayBuffer()) });

async function loadAll() {
  const missing = SOURCES.filter((s) => s.required && !S.files[s.id]).map((s) => s.name);
  if (missing.length) { setProgress(0, 'Missing required: ' + missing.join(', ')); $('#loadStatus').classList.add('neg'); return; }
  $('#loadStatus').classList.remove('neg');
  $('#loadBtn').disabled = true;
  const t0 = performance.now();
  try {
    const files = {};
    for (const s of SOURCES) if (S.files[s.id]) files[s.id] = await buf(S.files[s.id]);
    files.history = {};
    for (const h of HISTORY) files.history[h.id] = await Promise.all(S.history[h.id].map(buf));
    const src = await loadSources(files, { onProgress: setProgress });
    const undeclared = src.planning.rows.filter((r) => !String(r.volumeUnitRaw ?? '').trim()).length; // blank unit only; an unrecognised unit is a row error (DATA REVIEW), never defaulted
    if (undeclared && !readSettings().planUnit) throw new Error(`Promo plan: ${undeclared} row(s) have no Volume_Unit column/value. Select "Plan volume unit" (Bottles, Physical cases or EU) in Assumptions before Load & Match — SpendIQ never assumes the unit.`);
    await new Promise((r) => setTimeout(r, 0));
    const model = createModel(src, readSettings());
    S.src = src; S.model = model;
    S.reg.clearAll();
    for (const p of src.planning.rows) { const sc = model.scenarioFromPlan(p); S.reg.upsert(sc, model.evaluate(sc)); }
    S.lab = { uid: null, originUid: null, ev: null };
    setupLabOptions();
    S.loadMs = Math.round(performance.now() - t0);
    setProgress(100, `Load & Match complete in ${(S.loadMs / 1000).toFixed(1)} s`);
    renderHealth(); renderAll(); show('results');
  } catch (e) {
    console.error(e);
    setProgress(100, 'Load failed: ' + e.message);
    $('#loadStatus').classList.add('neg');
    $('#issuesCard').hidden = false;
    $('#issues').innerHTML = `<div class="issue error">${esc(e.message)}</div>`;
  } finally { $('#loadBtn').disabled = false; }
}
function applySettings() {
  if (!S.model) return;
  S.model = createModel(S.src, readSettings());
  // plan rows not edited by hand pick up unit-dependent plan fields (e.g. Baseline_Units cases → EU)
  const planById = new Map(S.src.planning.rows.map((p) => [p.uid, p]));
  for (const rec of S.reg.list()) {
    const p = rec.origin === 'PLAN' && planById.get(rec.uid);
    if (!p || rec.scenario.baselineEU !== rec.scenario.planBaselineEU) continue;
    const f = S.model.scenarioFromPlan(p);
    for (const k of ['baselineEU', 'planBaselineEU', 'baselineRaw', 'baselineUnit', 'baselineConversionError', 'baselineLineage', 'promoRaw', 'promoEU', 'promoLineage', 'forward', 'forwardRisk', 'forwardSource', 'planPricesPerEU']) rec.scenario[k] = f[k];
  }
  const staled = S.reg.revalidate(S.model.evaluate);
  renderHealth(); renderAll();
  $('#loadStatus').textContent = `Assumptions applied · ${staled} decided row(s) marked STALE`;
}
function renderHealth() {
  const m = S.model, src = S.src, t = m.trade, st = m.settings;
  $('#scope').classList.add('on');
  $('#scope').textContent = `${src.planning.rows.length} planned promotions · FX ${st.fx} · funding ${(st.funding * 100).toFixed(0)}% · scale ×${st.scale} · hurdle ${st.hurdle.toFixed(2)}x`;
  $('#dataHealth').innerHTML = `<b>Session loaded.</b> ${src.planning.rows.length} promotions · ${src.sku.rows.length} SKUs · ${src.customers.rows.length} mapped customers · ${int(src.history.volume.length)} depletion · ${int(src.history.value.length)} GSV/NSV · ${int(src.history.trade.length)} trade lines · ${m.ev.profiles.size} economics profiles · data ${m.dataVersion}`;
  $('#dataHealth').innerHTML += `<div class="${m.scaleCheck.status === 'SUSPECT' ? 'neg' : 'muted'} small" id="scaleCheck"><b>Scale check ${m.scaleCheck.status}:</b> ${esc(m.scaleCheck.msg)}</div>`;
  $('#reconCard').hidden = false;
  $('#tradeRecon').innerHTML = `<table class="grid"><tbody>
    <tr><td>Gross positive spend</td><td class="r">${dec(t.grossPositiveDop)} DOP</td></tr><tr><td>Reversals (original sign)</td><td class="r">${dec(t.reversalsDop)} DOP</td></tr>
    <tr><td>Net spend</td><td class="r">${dec(t.netDop)} DOP = ${money(t.netUsd)} at FX ${st.fx}</td></tr><tr><td>Mapped / unmapped net</td><td class="r">${dec(t.mappedNetDop)} / ${dec(t.unmappedNetDop)} DOP</td></tr>
    <tr><td>Duplicate lines removed</td><td class="r">${t.duplicates.length}</td></tr><tr><td>Channel conflicts (excluded from channel)</td><td class="r">${t.channelConflicts}</td></tr>
    <tr><td>Trade Spend coverage</td><td class="r">${m.tradeCoverage.fromIso ? `${m.tradeCoverage.fromIso} → ${m.tradeCoverage.toIso} (${m.tradeCoverage.weeks} wks)` : 'none'}</td></tr>
    <tr><td>Cases_Unique total</td><td class="r">${dec(t.uniqueCases)}</td></tr><tr><td>Max condition rate vs effective discount</td><td class="r">${pct(t.maxDiscountRate)} vs ${pct(t.effectiveDiscount)}</td></tr></tbody></table>`;
  const issues = [...src.issues, ...(m.packIssues || []), ...(m.tradeCoverage?.issues || [])];
  $('#issuesCard').hidden = !issues.length;
  $('#issues').innerHTML = issues.slice(0, 200).map((i) => `<div class="issue ${i.level}">[${esc(i.code)}] ${esc(i.msg)}</div>`).join('') + (issues.length > 200 ? `<div class="muted small">…${issues.length - 200} more</div>` : '');
}

// ------------------------------------------------------------------ KPI helper
function kpi(label, value, sub, det, cls = '') {
  const d = det ? `<details><summary>source · formula</summary>${Object.entries(det).filter(([, v]) => v).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join('')}</details>` : '';
  return `<div class="kpi"><small>${esc(label)}</small><strong class="${cls}">${value}</strong><em>${esc(sub || '')}</em>${d}</div>`;
}
const sign = (v) => (isNum(v) ? (v < 0 ? 'neg' : v > 0 ? 'pos' : '') : '');
const pill = (a) => `<span class="pill ${a.toLowerCase().replace(' ', '-')}">${a}</span>`;

// ------------------------------------------------------------------ results
function renderAll() { renderResults(); renderDecision(); if ($('#plan').classList.contains('active')) renderLab(); }
function renderResults() {
  const list = S.reg.list().filter((r) => r.origin === 'PLAN' || r.status !== STATUS.DRAFT);
  $('#resultsEmpty').hidden = !!S.model;
  const fd = $('#fltDecision').value, fs = $('#fltStatus').value;
  const decs = [...new Set(list.map((r) => r.evaluation.decision.action))];
  $('#fltDecision').innerHTML = '<option value="">All</option>' + decs.map((d) => `<option ${d === fd ? 'selected' : ''}>${d}</option>`).join('');
  $('#fltStatus').innerHTML = '<option value="">All</option>' + Object.values(STATUS).map((s) => `<option value="${s}" ${s === fs ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('');
  const shown = list.filter((r) => (!fd || r.evaluation.decision.action === fd) && (!fs || r.status === fs));
  const pf = portfolio(list);
  const approved = list.filter((r) => r.status === STATUS.APPROVED).length;
  $('#resultsKpis').innerHTML = S.model ? [
    kpi('Commercial planned spend', money(pf.plannedSpendValid), `same universe ${pf.validN}/${pf.n} · all rows ${money(pf.plannedSpend)}`, { Source: 'Planned_Trade_Spend (1_PROMO_PLAN), absolute USD', Universe: 'Same eligible rows as modeled spend and net GP', Gap: pf.plannedSpendValid != null && pf.modeledSpend != null ? `Modeled − planned = ${money(pf.modeledSpend - pf.plannedSpendValid)}` : null }),
    kpi('Modeled spend', money(pf.modeledSpend), `valid universe ${pf.validN}/${pf.n}`, { Formula: 'Σ Expected EU × funding base/EU × depth', Universe: 'rows with net GP and spend > 0', Unit: 'USD' }),
    kpi('Net incremental GP', money(pf.netGP), `valid universe ${pf.validN}/${pf.n}`, { Formula: 'Σ (promo GP − counterfactual GP − giveback GP − cannibalization GP)', Unit: 'USD' }, sign(pf.netGP)),
    pf.comparable
      ? kpi('Portfolio net iROI', mult(pf.netIroi), 'Σ net GP / Σ modeled spend (same universe)', { 'Break-even': '0.00x', Hurdle: `${S.model.settings.hurdle.toFixed(2)}x` }, sign(pf.netIroi))
      : kpi('Net iROI · absolute | marginal', `${mult(pf.absolute.netIroi)} | ${mult(pf.marginal.netIroi)}`, `${pf.absolute.n} absolute · ${pf.marginal.n} vs habitual discount — not pooled`, { Why: 'Absolute and habitual-discount (marginal) scenarios use different counterfactuals; a pooled iROI would mix non-comparable denominators.' }),
    kpi('Approved', `${approved} / ${list.length}`, `${list.filter((r) => r.status === STATUS.TEST).length} test-authorized · ${list.filter((r) => r.status === STATUS.STALE).length} stale`),
  ].join('') : '';
  renderDiagnostics(list);
  $('#resultsCount').textContent = S.model ? `${shown.length} of ${list.length} rows` : '';
  $('#resultsTable tbody').innerHTML = shown.map((rec) => {
    const e = rec.evaluation, r = e.result, a = e.decision.action;
    return `<tr data-uid="${esc(rec.uid)}"><td><b>${esc(rec.promoId)}</b>${rec.origin === 'LAB' ? ' <span class="muted small">lab</span>' : ''}</td><td>${esc(rec.scenario.period)}</td><td>${esc(rec.scenario.channel || rec.scenario.channelRaw || NA)}</td><td class="sku" title="SKU ${esc(rec.scenario.skuId)}">${esc(e.sku?.label || rec.scenario.skuId)}${e.sku ? ` <span class="muted small">${esc(rec.scenario.skuId)}</span>` : ''}</td>
      <td class="r">${pct(rec.scenario.discount)}</td><td class="r" title="${esc(e.opt.reason)}">${pct(e.opt.best?.d)}</td>
      <td class="r">${eu(r.base)}</td><td class="r">${eu(r.vol)}</td><td class="r ${sign(r.netEU)}">${eu(r.netEU)}</td><td class="r">${money(rec.scenario.plannedSpend)}</td><td class="r">${money(r.spend)}</td>${spendGapCell(rec.scenario.plannedSpend, r.spend)}<td class="r">${pct(e.input.uplift)}</td><td class="r">${pct(r.beUplift)}</td>${upliftGapCell(e.input.uplift, r.beUplift)}<td class="r ${sign(r.netGP)}">${money(r.netGP)}</td><td class="r ${sign(r.netIroi)}">${mult(r.netIroi)}</td>
      <td title="${esc(e.econ.sources?.gsv || '')}">${esc(e.econ.tierLabel)}</td><td title="${esc(e.decision.reason)}">${pill(a)}</td><td><span class="st ${rec.status}">${STATUS_LABEL[rec.status]}</span>${rec.approvalType === 'COMMERCIAL_OVERRIDE' && rec.status === STATUS.APPROVED ? '<span class="tag-override" title="' + esc((rec.breaches || []).join(' · ')) + '">override</span>' : ''}</td>
      <td><button class="btn xs" data-act="plan">Plan</button> <button class="btn xs ${a === 'APPROVE' ? 'dark' : 'override'}" data-act="approve" ${a === 'DATA REVIEW' || rec.status === STATUS.APPROVED ? 'disabled' : ''} title="${a === 'APPROVE' ? 'Meets policy' : a === 'DATA REVIEW' ? 'Economics incomplete — cannot be approved' : 'Approve as commercial override (policy breaches recorded)'}">${a === 'APPROVE' || a === 'DATA REVIEW' ? 'Approve' : 'Override'}</button> <button class="btn xs" data-act="test" ${!['TEST', 'APPROVE'].includes(a) || rec.status === STATUS.TEST ? 'disabled' : ''}>Test</button> <button class="btn xs" data-act="reject" ${rec.status === STATUS.REJECTED ? 'disabled' : ''}>Reject</button> <button class="btn xs alt" data-act="reset" ${rec.status === STATUS.DRAFT ? 'disabled' : ''}>Reset</button></td></tr>`;
  }).join('');
}
/** Why rows are N.A.: counts per cause (no figures), so real-data gaps can be diagnosed without sharing data. */
function renderDiagnostics(list) {
  const el = $('#resultsDiag');
  if (!S.model) { el.hidden = true; return; }
  // causes per promotion, classified: Missing record · Failed mapping · Missing effective date · Insufficient history · Plan input · Low confidence
  const causes = new Map();
  const add = (category, cause, rec) => {
    const k = category + '|' + cause;
    if (!causes.has(k)) causes.set(k, { category, cause, recs: new Set() });
    causes.get(k).recs.add(rec);
  };
  for (const rec of list) {
    const e = rec.evaluation, r = e.result, x = e.econ;
    if (!e.sku) add('Failed mapping', `SKU ${rec.scenario.skuId} not in SKU master`, rec);
    if (!rec.scenario.channel) add('Failed mapping', `Channel "${rec.scenario.channelRaw || ''}" not mapped to a canonical channel`, rec);
    for (const reason of x.reasons || []) add(reason.category, reason.detail.replace(/SKU \d+/g, 'SKU').replace(/on \d{4}-\d{2}-\d{2}/, 'on the promotion date'), rec);
    if (!isNum(r.base)) add('Plan input', `Baseline missing (${e.input.baselineSource})`, rec);
    if (!isNum(e.input.uplift) && e.input.mode !== 'D') add('Plan input', 'Uplift missing (Expected_Uplift_% / Expected_Promo_Units blank)', rec);
    if (!r.targetOk) add('Plan input', `Cannibalization > 0: ${e.target?.reason || 'target invalid'}`, rec);
    if (r.spend === 0) add('Not a priced promotion', 'Zero discount: no modeled spend, so outside the iROI universe (economics available)', rec);
    if (['LOW', 'INSUFFICIENT'].includes(e.econConfidence?.level) && x.tier !== 4) add('Low confidence', `Economics reliability ${e.econConfidence.level}: ${e.econConfidence.failed.join('; ')}`, rec);
  }
  const full = list.filter((r) => r.evaluation.result.netGP != null && r.evaluation.result.spend > 0);
  const sumPlanned = (rs) => rs.reduce((a, r) => a + (r.scenario.plannedSpend ?? 0), 0);
  const skusAll = new Set(list.map((r) => r.scenario.skuId)), skusFull = new Set(full.map((r) => r.scenario.skuId));
  const chAll = new Set(list.map((r) => r.scenario.channel || r.scenario.channelRaw)), chFull = new Set(full.map((r) => r.scenario.channel));
  el.hidden = false;
  const order = ['Missing record', 'Failed mapping', 'Missing effective date', 'Insufficient history', 'Plan input', 'Low confidence', 'Not a priced promotion'];
  const rows = [...causes.values()].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || b.recs.size - a.recs.size);
  el.innerHTML = `<div class="section-title">Data readiness</div>
    <div class="kpis" style="margin-bottom:8px">
      <div class="kpi"><small>Promotions with full economics</small><strong>${full.length} / ${list.length}</strong></div>
      <div class="kpi"><small>Planned spend covered</small><strong>${money(sumPlanned(full))}</strong><em>of ${money(sumPlanned(list))}</em></div>
      <div class="kpi"><small>SKUs covered</small><strong>${skusFull.size} / ${skusAll.size}</strong></div>
      <div class="kpi"><small>Channels covered</small><strong>${chFull.size} / ${chAll.size}</strong></div>
    </div>` + (rows.length ? `<table class="grid"><thead><tr><th>Category</th><th>Cause</th><th class="r">Promotions</th><th class="r">Planned spend</th><th>SKUs</th><th>Channels</th></tr></thead><tbody>${rows.map((c) => {
      const rs = [...c.recs];
      return `<tr><td><b>${esc(c.category)}</b></td><td style="white-space:normal;max-width:520px">${esc(c.cause)}</td><td class="r">${rs.length}</td><td class="r">${money(sumPlanned(rs))}</td><td class="small">${esc([...new Set(rs.map((r) => r.scenario.skuId))].slice(0, 8).join(', '))}</td><td class="small">${esc([...new Set(rs.map((r) => r.scenario.channel || r.scenario.channelRaw))].join(', '))}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="muted small">No data gaps for the promotions in view.</div>');
}
/** Modeled vs commercial planned spend: absolute gap and % of planned (amber when |gap| > 20 %). */
function spendGapCell(planned, modeled) {
  if (!isNum(planned) || !isNum(modeled)) return '<td class="r">N.A.</td>';
  const gap = modeled - planned, rel = planned ? gap / planned : null;
  const cls = rel != null && Math.abs(rel) > 0.2 ? 'gap-warn' : '';
  return `<td class="r ${cls}" title="Modeled ${money(modeled)} − planned ${money(planned)}">${money(gap)} <span class="muted small">${rel == null ? '' : (rel >= 0 ? '+' : '') + (rel * 100).toFixed(0) + '%'}</span></td>`;
}
/** Plan uplift − break-even uplift in percentage points (negative = uplift short of break-even). */
function upliftGapCell(uplift, be) {
  if (!isNum(uplift) || !isNum(be)) return '<td class="r">N.A.</td>';
  const pp = (uplift - be) * 100;
  return `<td class="r ${pp < 0 ? 'neg' : 'pos'}">${pp >= 0 ? '+' : ''}${pp.toFixed(1)} pp</td>`;
}
function rowAction(uid, act) {
  try {
    if (act === 'plan') return openInLab(uid);
    if (act === 'approve') return approveWithPolicy(uid, () => renderAll());
    const st = { test: STATUS.TEST, reject: STATUS.REJECTED, reset: STATUS.DRAFT }[act];
    S.reg.setStatus(uid, st);
    renderAll();
  } catch (e) { toast(e.message); }
}
/** Approve one row: compliant rows directly; non-compliant rows (except DATA REVIEW) through the commercial-override dialog. */
function approveWithPolicy(uid, done) {
  const rec = S.reg.get(uid), action = rec.evaluation.decision.action;
  if (action === 'APPROVE' || action === 'DATA REVIEW') { S.reg.setStatus(uid, STATUS.APPROVED); done?.(); return; } // DATA REVIEW throws with its reason
  const breaches = policyBreaches(rec.evaluation);
  $('#ovTitle').textContent = `Approve ${rec.promoId} as commercial override?`;
  $('#ovBody').innerHTML = `<p>This promotion does not meet SpendIQ policy (engine decision <b>${esc(action)}</b>). Approving is a commercial decision; the breaches below are recorded and exported with the plan for RGM / PromoIQ visibility.</p><ul>${breaches.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`;
  $('#ovReason').value = rec.overrideReason || '';
  const modal = $('#overrideModal');
  modal.hidden = false;
  $('#ovReason').focus();
  const close = () => { modal.hidden = true; $('#ovConfirm').onclick = null; $('#ovCancel').onclick = null; };
  $('#ovCancel').onclick = close;
  $('#ovConfirm').onclick = () => {
    try { S.reg.setStatus(uid, STATUS.APPROVED, { override: { reason: $('#ovReason').value } }); close(); done?.(); }
    catch (e) { close(); toast(e.message); }
  };
}
function toast(msg) { $('#loadStatus').textContent = msg; const m = $('#labMsg'); if (m) m.textContent = msg; console.info(msg); }

// ------------------------------------------------------------------ decision home
function renderDecision() {
  const all = S.reg.list();
  const approved = all.filter((r) => r.status === STATUS.APPROVED);
  const pf = portfolio(approved);
  $('#exportPlan').disabled = !approved.length;
  $('#decisionKpis').innerHTML = [
    kpi('Approved promotions', String(approved.length), `of ${all.length} evaluated · ${approved.filter((r) => r.approvalType === 'COMMERCIAL_OVERRIDE').length} commercial override(s)`, { Override: 'Approved by Commercial outside SpendIQ policy (negative result, above policy maximum or not evidenced); breaches exported with the plan' }),
    kpi('Approved modeled spend', money(pf.modeledSpend), `valid universe ${pf.validN}/${pf.n}`, { Universe: 'APPROVED rows with net GP and spend > 0 (same as GP)', Unit: 'USD' }),
    kpi('Approved net GP', money(pf.netGP), 'same universe as spend', { Formula: 'Σ net incremental GP' }, sign(pf.netGP)),
    pf.comparable ? kpi('Approved net iROI', mult(pf.netIroi), 'Σ net GP / Σ modeled spend', null, sign(pf.netIroi))
      : kpi('Approved net iROI · absolute | marginal', `${mult(pf.absolute.netIroi)} | ${mult(pf.marginal.netIroi)}`, `${pf.absolute.n} absolute · ${pf.marginal.n} vs habitual — not pooled`),
    kpi('Commercial planned spend', money(pf.plannedSpendValid), `same universe as modeled spend · all approved ${money(pf.plannedSpend)}`),
    kpi('Net incremental EU', eu(pf.incEU), `same universe as GP · ${pf.incEUKnown}/${pf.validN} rows`),
  ].join('');
  const groups = [STATUS.APPROVED, STATUS.TEST, STATUS.STALE, STATUS.REJECTED].map((st) => {
    const rows = all.filter((r) => r.status === st);
    return `<div class="status-group"><h4><span class="st ${st}">${STATUS_LABEL[st]}</span> · ${rows.length}</h4>${rows.length ? `<table class="grid"><thead><tr><th>Promotion</th><th>Period</th><th>Channel</th><th>SKU</th><th class="r">Depth</th><th class="r">Modeled spend</th><th class="r">Net GP</th><th class="r">Net iROI</th><th>Decided</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr data-uid="${esc(r.uid)}"><td>${esc(r.promoId)}${r.approvalType === 'COMMERCIAL_OVERRIDE' && r.status === STATUS.APPROVED ? `<span class="tag-override" title="${esc((r.breaches || []).join(' · '))}">override</span><div class="muted small" style="white-space:normal;max-width:340px">${esc((r.breaches || []).join(' · '))}${r.overrideReason ? ' — “' + esc(r.overrideReason) + '”' : ''}</div>` : ''}</td><td>${esc(r.scenario.period)}</td><td>${esc(r.scenario.channel)}</td><td class="sku">${esc(r.evaluation.sku?.label || r.scenario.skuId)} <span class="muted small">${esc(r.scenario.skuId)}</span></td><td class="r">${pct(r.scenario.discount)}</td><td class="r">${money(r.evaluation.result.spend)}</td><td class="r ${sign(r.evaluation.result.netGP)}">${money(r.evaluation.result.netGP)}</td><td class="r">${mult(r.evaluation.result.netIroi)}</td><td class="small">${esc((r.decidedAt || '').replace('T', ' ').slice(0, 16))}</td><td><button class="btn xs" data-act="plan">Open</button> <button class="btn xs alt" data-act="reset">Reset</button></td></tr>`).join('')}</tbody></table>` : '<div class="muted small">None</div>'}</div>`;
  }).join('');
  $('#decisionList').innerHTML = groups;
}
function exportPlan() {
  const bytes = approvedPlanWorkbook(S.reg.list());
  S.lastExport = bytes;
  const n = S.reg.byStatus(STATUS.APPROVED).length;
  download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `SpendIQ_Approved_Plan_${new Date().toISOString().slice(0, 10)}.xlsx`);
  $('#exportStatus').textContent = `Exported ${n} approved promotion(s)${S.reg.byStatus(STATUS.TEST).length ? ' · test-authorized rows on a separate NOT APPROVED sheet' : ''}.`;
}

// ------------------------------------------------------------------ lab
function setupLabOptions() {
  const m = S.model;
  const chans = [...new Set([...CANONICAL_CHANNELS, ...m.src.planning.rows.map((p) => p.channel).filter(Boolean)])];
  $('#labChannel').innerHTML = chans.map((c) => `<option>${esc(c)}</option>`).join('');
  const periods = [...new Set(m.src.planning.rows.map((p) => p.period).filter(Boolean)), ...Array.from({ length: 12 }, (_, i) => 'P' + String(i + 1).padStart(2, '0'))];
  $('#labPeriod').innerHTML = [...new Set(periods)].sort().map((p) => `<option>${esc(p)}</option>`).join('');
  const skus = [...m.skuMap.values()];
  $('#labSku').innerHTML = [...skus].sort((a, b) => a.label.localeCompare(b.label)).map((s) => `<option value="${esc(s.id)}">${esc(s.label)} · ${esc(s.id)}</option>`).join('');
  $('#labCannibSku').innerHTML = '<option value="">None</option>' + [...skus].sort((a, b) => a.label.localeCompare(b.label)).map((s) => `<option value="${esc(s.id)}">${esc(s.label)} · ${esc(s.id)}</option>`).join('');
  const first = m.src.planning.rows[0];
  if (first) openScenario(m.scenarioFromPlan(first), null);
}
const periodDates = (period) => {
  const rows = (S.model?.src.planning.rows || []).filter((p) => p.period === period && p.start && p.end);
  return rows.length ? { start: rows.map((r) => r.start).sort()[0], end: rows.map((r) => r.end).sort().slice(-1)[0] } : { start: '', end: '' };
};
function openScenario(sc, uid) {
  S.lab.uid = uid; S.lab.originUid = uid;
  $('#labChannel').value = sc.channel || ''; $('#labPeriod').value = sc.period || ''; $('#labSku').value = sc.skuId || '';
  $('#labStart').value = sc.start || ''; $('#labEnd').value = sc.end || '';
  $('#labBase').value = isNum(sc.baselineEU) ? sc.baselineEU : '';
  $('#labMode').value = sc.mode || 'C'; $('#labCf').value = isNum(sc.cfDiscount) ? +(sc.cfDiscount * 100).toFixed(4) : '';
  $('#labDiscount').value = (sc.discount ?? 0) * 100; $('#labUplift').value = (sc.uplift ?? 0) * 100;
  $('#labForward').value = (sc.forward ?? 0) * 100; $('#labCannib').value = (sc.cannib ?? 0) * 100; $('#labCannibSku').value = (sc.cannibSku && S.model?.resolveSku(sc.cannibSku)?.id) || sc.cannibSku || '';
  S.lab.meta = { promoId: sc.promoId, origin: sc.origin, market: sc.market, fy: sc.fy, plannedSpend: sc.plannedSpend, mechanic: sc.mechanic, channelRaw: sc.channelRaw, planDiscount: sc.planDiscount, planUplift: sc.planUplift, promoEU: sc.promoEU,
    planBaselineEU: sc.planBaselineEU, baselineLineage: sc.baselineLineage, baselineRaw: sc.baselineRaw, baselineUnit: sc.baselineUnit, forwardRisk: sc.forwardRisk, forwardSource: sc.forwardSource, planPricesPerEU: sc.planPricesPerEU, promoLineage: sc.promoLineage };
  S.lab.context = ctxKey();
}
function openInLab(uid) {
  const rec = S.reg.get(uid);
  openScenario(rec.scenario, uid);
  show('plan');
}
const ctxKey = () => [$('#labChannel').value, $('#labPeriod').value, $('#labSku').value].join('|');
function labScenario() {
  const n = (id) => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };
  const meta = S.lab.meta || {};
  return {
    uid: S.lab.uid, promoId: S.lab.uid ? meta.promoId : null, origin: S.lab.uid ? meta.origin : 'LAB', market: meta.market || '', fy: meta.fy || '',
    channel: $('#labChannel').value, period: $('#labPeriod').value, skuId: $('#labSku').value, start: $('#labStart').value || null, end: $('#labEnd').value || null,
    baselineEU: n('#labBase'), mode: $('#labMode').value, cfDiscount: $('#labCf').value === '' ? null : n('#labCf') / 100,
    discount: n('#labDiscount') / 100, uplift: n('#labUplift') / 100, forward: n('#labForward') / 100, cannib: n('#labCannib') / 100, cannibSku: $('#labCannibSku').value,
    plannedSpend: S.lab.uid ? meta.plannedSpend ?? null : null, mechanic: meta.mechanic || 'Discount', channelRaw: meta.channelRaw,
    // plan lineage survives only while the lab baseline still equals the converted plan baseline
    ...(S.lab.uid && meta.baselineLineage && Math.abs((n('#labBase') ?? NaN) - meta.planBaselineEU) < 1e-6
      ? { baselineLineage: meta.baselineLineage, baselineRaw: meta.baselineRaw, baselineUnit: meta.baselineUnit, planBaselineEU: meta.planBaselineEU, promoLineage: meta.promoLineage } : {}),
    forwardRisk: meta.forwardRisk, forwardSource: meta.forwardSource, planPricesPerEU: meta.planPricesPerEU,
    ...(S.lab.uid ? { planDiscount: meta.planDiscount, planUplift: meta.planUplift, promoEU: meta.promoEU } : {}),
  };
}
/** Context change (SKU / channel / period) detaches from the origin row and resets baseline from history (or blank). */
function onContextChange(e) {
  if (!S.model) return;
  if (e?.target?.id === 'labPeriod') { const d = periodDates($('#labPeriod').value); $('#labStart').value = d.start; $('#labEnd').value = d.end; }
  if (ctxKey() !== S.lab.context) {
    S.lab.uid = null; S.lab.meta = { origin: 'LAB', mechanic: 'Discount' }; S.lab.context = ctxKey();
    $('#labBase').value = '';
    const probe = S.model.evaluate(labScenario());
    $('#labBase').value = isNum(probe.history.historyBaselineEU) ? Math.round(probe.history.historyBaselineEU * 100) / 100 : '';
    $('#labMsg').textContent = isNum(probe.history.historyBaselineEU) ? 'New context: baseline reset to the clean historical baseline × duration.' : `New context: no clean historical baseline (${probe.history.baseline.reason || 'n/a'}) — enter baseline EU.`;
  }
  renderLab();
}
function clearLab() {
  S.lab.uid = null; S.lab.meta = { origin: 'LAB', mechanic: 'Discount' };
  $('#labDiscount').value = 0; $('#labUplift').value = 0; $('#labForward').value = 0; $('#labCannib').value = 0; $('#labCannibSku').value = ''; $('#labMode').value = 'C'; $('#labCf').value = '';
  $('#labBase').value = '';
  const probe = S.model ? S.model.evaluate(labScenario()) : null;
  $('#labBase').value = isNum(probe?.history.historyBaselineEU) ? Math.round(probe.history.historyBaselineEU * 100) / 100 : '';
  $('#labMsg').textContent = 'Cleared. Baseline ' + ($('#labBase').value ? 'set from clean history.' : 'left blank (no clean history) — no arbitrary value.');
  renderLab();
}
function labDecide(status) {
  if (!S.model) return;
  const sc = labScenario();
  const ev = S.model.evaluate(sc);
  try {
    if (status === STATUS.APPROVED && ev.decision.action === 'DATA REVIEW') throw new Error(`Approval blocked: DATA REVIEW — ${ev.decision.reason}`);
    if (status === STATUS.TEST && !['TEST', 'APPROVE'].includes(ev.decision.action)) throw new Error(`Test authorization blocked: ${ev.decision.action} — ${ev.decision.reason}`);
    const uid = S.reg.upsert(sc, ev);
    S.lab.uid = uid;
    S.lab.meta = { ...S.lab.meta, promoId: S.reg.get(uid).promoId, origin: S.reg.get(uid).origin };
    const after = () => { const r = S.reg.get(uid); $('#labMsg').textContent = `${r.promoId}: ${STATUS_LABEL[r.status]}${r.approvalType === 'COMMERCIAL_OVERRIDE' && r.status === STATUS.APPROVED ? ' (commercial override)' : ''}`; renderAll(); renderLab(); };
    if (status === STATUS.APPROVED) return approveWithPolicy(uid, after);
    if (status) S.reg.setStatus(uid, status);
    after();
  } catch (e) { $('#labMsg').textContent = e.message; }
}
function renderLab() {
  if (!S.model) { $('#labBanner').innerHTML = '<div class="banner">Load data in Data &amp; Settings first.</div>'; return; }
  const sc = labScenario();
  const e = S.model.evaluate(sc);
  S.lab.ev = e;
  const r = e.result, econ = e.econ;
  $('#labDiscountVal').textContent = pct(sc.discount); $('#labUpliftVal').textContent = sc.mode === 'D' ? 'not used' : sc.mode === 'A' ? `evidence: ${pct(e.input.uplift)}` : pct(sc.uplift);
  $('#labForwardVal').textContent = pct(sc.forward); $('#labCannibVal').textContent = pct(sc.cannib);
  const rec = sc.uid ? S.reg.get(sc.uid) : null;
  $('#labBadge').textContent = rec ? `${rec.promoId} · ${STATUS_LABEL[rec.status]}` : 'New scenario (unsaved)';
  $('#labBanner').innerHTML = rec && rec.status !== STATUS.DRAFT && rec.decidedFingerprint !== e.fingerprint ? `<div class="banner">Editing ${esc(rec.promoId)} — saving or deciding replaces the existing row (no duplicate). Current edits differ from the ${STATUS_LABEL[rec.status]} version.</div>` : '';
  const prov = (formula, extra = {}) => ({ Formula: formula, Tier: econ.tierLabel, Period: `${sc.start || NA} → ${sc.end || NA} (${dec(e.input.weeks)} wks)`, Mode: sc.mode, ...extra });
  $('#labKpis').innerHTML = [
    kpi('Expected EU', eu(r.vol), `baseline ${eu(r.base)} · uplift ${pct(e.input.uplift)}`, prov('Baseline EU × (1 + uplift)', { Unit: 'EU 9L', 'Baseline source': e.input.baselineSource, 'Plan expected units': sc.promoLineage || null, 'Uplift source': e.upliftSource, 'Time basis': 'Episode total (no duration multiplication on plan quantities)' })),
    kpi('Modeled spend', money(r.spend), `planned ${money(sc.plannedSpend)}`, prov('Expected EU × funding base/EU × depth', { Source: econ.sources?.fundingBase, Unit: 'USD' })),
    kpi('Net incremental GP', money(r.netGP), `pre-cannibalization ${money(r.preGP)}`, prov('Promo GP − counterfactual GP − giveback GP − cannibalization GP', { Unit: 'USD', Limitation: r.targetOk ? null : 'Cannibal target invalid: net N.A.' }), sign(r.netGP)),
    kpi('Net iROI', mult(r.netIroi), `pre-cannib ${mult(r.preIroi)} · break-even 0.00x · hurdle ${S.model.settings.hurdle.toFixed(2)}x`, prov('Net GP / modeled spend (N.A. if spend = 0)'), sign(r.netIroi)),
    kpi('Break-even uplift', pct(r.beUplift), `volume ${eu(r.beVolume)} EU`, prov('Uplift at which net GP = 0, incl. giveback and cannibalization')),
    sc.mode === 'B' ? kpi('Spend saving vs habitual', money(r.spendSaving), `tolerable volume loss ${pct(r.tolerableVolumeLoss)}`, prov('Habitual spend − scenario spend; tolerable loss = 1 − GP/EU(habitual) / GP/EU(new)')) :
      kpi('Net incremental EU', eu(r.netEU), `giveback ${eu(r.giveback)} · cannibalized ${eu(r.cannibEU)}`, prov('Incremental − giveback − cannibalized', { Unit: 'EU 9L' })),
  ].join('');
  $('#labDecision').innerHTML = `${pill(e.decision.action)} ${esc(e.decision.reason)}<div class="small muted">Recommended depth: ${e.opt.best ? pct(e.opt.best.d) + ' — ' : ''}${esc(e.opt.reason)}</div>`;
  const m = (label, v, sub) => `<div class="master"><span>${label}</span><b>${v}</b><small>${esc(sub || '')}</small></div>`;
  $('#labMasters').innerHTML = [
    m('GSV / EU', money(econ.gsv, 2), econ.sources?.gsv), m('Other deductions / EU', money(econ.other, 2), 'GSV − NSV − trade spend, per EU, same history'),
    m('COGS / EU', money(econ.cogs, 2), econ.sources?.cogs), m('Funding base / EU', money(econ.fundingBase, 2), econ.sources?.fundingBase),
    m('Decision Policy', e.policy.maxDiscount != null ? `max ${pct(e.policy.maxDiscount)}` : 'No cap', `${e.policy.reason} · hurdle ${S.model.settings.hurdle.toFixed(2)}x · evidence ${S.model.settings.requireEvidence ? 'required' : 'optional'}`),
    m('Clean history baseline', e.history.baseline.weeklyEU != null ? eu(e.history.baseline.weeklyEU) + ' EU/wk' : NA, e.history.baseline.weeklyEU != null ? `${e.history.baseline.cleanWeeks} clean of ${e.history.baseline.observedWeeks} wks · promo share ${pct(e.history.baseline.promoShare)}` : e.history.baseline.reason),
    sc.baselineRaw != null ? m('Plan volume (raw → EU)', `${int(sc.baselineRaw)} ${esc(UNIT_LABEL[sc.baselineUnit] || '?')}`, sc.baselineLineage || sc.baselineConversionError || '') : '',
    sc.planPricesPerEU?.nsv != null ? m('Template NSV / EU (info)', money(sc.planPricesPerEU.nsv, 2), `NSV_per_Unit per bottle × 9000 / ml; engine uses history NSV ${money(econ.gsv != null ? econ.gsv - econ.other : null, 2)}`) : '',
    sc.forwardRisk ? m('Forward buying risk', esc(sc.forwardRisk), sc.forwardSource || '') : '',
    m('Habitual promotion', e.history.baseline.habitual ? 'YES' : 'No', e.history.baseline.habitualDepth != null ? `habitual depth ${pct(e.history.baseline.habitualDepth)}` : ''),
    m('Cannibal target margin', sc.cannib > 0 ? money(e.target?.margin, 2) : '—', sc.cannib > 0 ? (e.target?.valid ? `${e.target.sku.id} counterfactual GP/EU (${e.target.tierLabel})` : `INVALID — ${e.target?.reason || ''} — net N.A.`) : 'no cannibalization'),
    e.memory.length ? m('Promo Memory (context only)', mult(e.memory[0].realized), e.memory[0].measured === false ? `${e.memory[0].fy} ${e.memory[0].period}: economics not measured by PromoIQ (confidence N.A.)${isNum(e.memory[0].netIncEU) ? ` · measured net incremental ${eu(e.memory[0].netIncEU)} EU` : ''}; never used to infer uplift` : `realized iROI ${e.memory[0].fy} ${e.memory[0].period}; never used to infer uplift`) : '',
  ].join('');
  const resp = e.history.response;
  const beLine = [];
  for (let d = 0; d <= Math.max(0.4, (sc.discount || 0) * 1.3) + 1e-9; d += 0.0025) beLine.push({ d, be: calc({ ...baseOf(e, sc), mode: 'D', discount: d }).beUplift });
  const habLine = e.sensitivity.habitualDepth != null ? e.sensitivity.rows.map((x) => ({ d: x.d, be: x.beHabitual })) : [];
  responseChart($('#labResponse'), { points: resp.points, beLine, beLineHabitual: habLine, habitualDepth: e.sensitivity.habitualDepth, current: { d: sc.discount, uplift: e.input.uplift, be: r.beUplift }, policyMax: e.policy.maxDiscount, recommended: e.opt.best?.d });
  renderBreakEven(e, sc); renderConfidence(e); renderFeasibility(e, sc); renderSpendRec(e);
  $('#labEvidence').innerHTML = resp.points.length ? `<table class="grid"><thead><tr><th class="r">Depth</th><th class="r">n weeks</th><th class="r">Customers</th><th class="r">Median uplift</th><th class="r">IQR</th><th class="r">Outliers</th><th>Confidence</th><th>Window</th></tr></thead><tbody>${resp.points.map((p) => `<tr><td class="r">${pct(p.d)}</td><td class="r">${p.n}</td><td class="r">${p.customers}</td><td class="r">${pct(p.median)}</td><td class="r">${pct(p.q1)} – ${pct(p.q3)}</td><td class="r">${p.outliers}</td><td>${p.confidence}</td><td class="small">${new Date(p.first * 864e5).toISOString().slice(0, 10)} → ${new Date(p.last * 864e5).toISOString().slice(0, 10)}</td></tr>`).join('')}</tbody></table><div class="muted small">Evidence support: ${esc(e.support?.reason || '')}. Associations, not causal estimates; no extrapolation beyond observed depths. ${resp.excludedRegime ? resp.excludedRegime + ' weeks excluded (other price regime). ' : ''}${resp.noBaseline ? resp.noBaseline + ' promo weeks without clean prior baseline.' : ''}</div>` : `<div class="muted small">${esc(resp.note || 'No evidence')}</div>`;
  const resid = waterfallChart($('#labWaterfall'), r);
  $('#labRecon').innerHTML = r.gsvTotal != null && r.nsvTotal != null ? `GSV ${money(r.gsvTotal)} − other deductions ${money(r.otherTotal)} − spend ${money(r.spend)} = NSV ${money(r.nsvTotal)}; NSV − COGS ${money(r.cogsTotal)} = promo GP ${money(r.promoGP)}. Reconciliation error ${dec(e.reconError, 6)}${resid != null ? ` · bridge residual ${dec(resid, 6)}` : ''}.` : 'Reconciliation N.A. — economics incomplete.';
  $('#labApprove').disabled = e.decision.action === 'DATA REVIEW';
  $('#labApprove').textContent = e.decision.action === 'APPROVE' || e.decision.action === 'DATA REVIEW' ? 'Approve' : 'Approve (commercial override)';
  $('#labApprove').className = 'btn ' + (e.decision.action === 'APPROVE' ? 'dark' : 'override');
  $('#labTest').disabled = !['TEST', 'APPROVE'].includes(e.decision.action);
}

// ------------------------------------------------------------------ lab explainability panels
function renderBreakEven(e, sc) {
  const b = e.result.breakEven, r = e.result;
  if (!b) { $('#labBreakEven').innerHTML = '<div class="muted">N.A. — economics incomplete (break-even needs GSV, other deductions, COGS and funding base).</div>'; return; }
  const cf = e.input.cfDiscount || 0, f = sc.forward || 0, c = sc.cannib || 0;
  const row = (k, v, formula) => `<tr><td>${esc(k)}</td><td>${v}</td><td class="muted" style="text-align:left;white-space:normal">${esc(formula)}</td></tr>`;
  // proof: the engine's net GP at the displayed break-even is zero
  const check = isNum(r.beUplift) ? calc({ ...baseOf(e, sc), mode: 'C', discount: sc.discount, uplift: r.beUplift }).netGP : null;
  $('#labBreakEven').innerHTML = `<table class="mini"><tbody>
    ${row('Baseline GP / EU (counterfactual)', money(b.baselineGpPerEU, 2), `GSV − other − funding base × ${pct(cf)} − COGS`)}
    ${row('Promotional GP / EU', money(b.promoGpPerEU, 2), `GSV − other − funding base × ${pct(sc.discount)} − COGS`)}
    ${row('Discount cost per baseline EU', money(b.discountCostPerBaselineEU, 2), 'baseline GP/EU − promo GP/EU (paid on volume sold anyway)')}
    ${row('Forward-buying adjustment / incremental EU', money(b.forwardAdjPerIncEU, 2), `giveback ${pct(f)} × baseline GP/EU`)}
    ${row('Cannibalization adjustment / incremental EU', b.cannibAdjPerIncEU == null ? 'N.A.' : money(b.cannibAdjPerIncEU, 2), `(1 − ${pct(f)}) × ${pct(c)} × target GP/EU`)}
    ${row('Net GP per incremental EU', b.netGpPerIncEU == null ? 'N.A.' : money(b.netGpPerIncEU, 2), 'promo GP/EU − forward adj − cannibalization adj')}
    <tr class="cur">${'<td>Basic break-even uplift</td><td>' + pct(b.basic) + '</td><td class="muted" style="text-align:left">discount cost ÷ promo GP/EU</td>'}</tr>
    <tr class="cur">${'<td>Risk-adjusted break-even uplift</td><td>' + pct(b.riskAdjusted) + '</td><td class="muted" style="text-align:left">discount cost ÷ net GP per incremental EU (engine value)</td>'}</tr>
  </tbody></table><div class="note-box">Reconciliation: engine break-even ${pct(r.beUplift)} · net GP recomputed by the engine at that uplift = ${check == null ? 'N.A.' : money(Math.abs(check) < 0.005 ? 0 : check, 2)}${b.netGpPerIncEU != null && b.netGpPerIncEU <= 0 ? ' · no break-even exists: each incremental EU loses money after adjustments' : ''}</div>`;
}
function renderConfidence(e) {
  const c = e.econConfidence;
  const v = (x) => (x.value == null ? 'N.A.' : x.pct ? pct(x.value) : x.id === 'eu' ? eu(x.value) : dec(x.value, x.id === 'recency' ? 1 : 0));
  $('#labConfidence').innerHTML = `<div>Source tier <b>${esc(e.econ.tierLabel)}</b> · reliability <span class="lvl ${c.level}">${c.level}</span></div>` +
    (c.checks.length ? `<table class="mini" style="margin-top:6px"><thead><tr><th>Check</th><th>Value</th><th>Threshold</th><th></th></tr></thead><tbody>${c.checks.map((x) => `<tr><td>${esc(x.label)}</td><td>${v(x)}</td><td>${esc(x.threshold)}</td><td>${x.pass ? '✓' : '<b class="neg">✗</b>'}</td></tr>`).join('')}</tbody></table>` : '') +
    `<div class="note-box">${c.level === 'LOW' || c.level === 'INSUFFICIENT' ? 'Low-reliability economics never produce an automated APPROVE (recommendation capped at TEST). Values are shown as measured; nothing is imputed.' : 'Exact-match economics are still checked for volume, weeks, concentration, dispersion, recency, coverage and price regime.'}</div>`;
}
function renderFeasibility(e, sc) {
  const sv = e.sensitivity, hasHab = sv.habitualDepth != null;
  const near = (d) => Math.abs(d - (sc.discount ?? -1)) < 0.0126;
  const rows = sv.rows.filter((x) => x.d > 0 && x.d <= Math.max(0.4, (sc.discount || 0) + 0.05) + 1e-9);
  const gap = sv.current.gapPP;
  $('#labFeasibility').innerHTML = `<div>Current assumption <b>${pct(sv.currentUplift)}</b> at <b>${pct(sc.discount)}</b> · break-even <b>${pct(sv.current.beEngine)}</b> · gap <b class="${gap == null ? '' : gap < 0 ? 'neg' : 'pos'}">${gap == null ? 'N.A.' : (gap >= 0 ? '+' : '') + gap.toFixed(1) + ' pp'}</b></div>
    <table class="mini" style="margin-top:6px"><thead><tr><th>Depth</th><th>Required uplift (vs no promo)</th>${hasHab ? `<th>Required uplift (vs habitual ${pct(sv.habitualDepth)})</th>` : ''}<th>Gap vs assumption (vs no promo)</th></tr></thead><tbody>${rows.map((x) => `<tr class="${near(x.d) ? 'cur' : ''}"><td>${pct(x.d)}</td><td>${pct(x.beAbsolute)}</td>${hasHab ? `<td>${pct(x.beHabitual)}</td>` : ''}<td>${isNum(sv.currentUplift) && isNum(x.beAbsolute) ? ((sv.currentUplift - x.beAbsolute) * 100 >= 0 ? '+' : '') + ((sv.currentUplift - x.beAbsolute) * 100).toFixed(1) + ' pp' : 'N.A.'}</td></tr>`).join('')}</tbody></table>
    <div class="note-box"><b>Financial feasibility, not predicted demand.</b> Each row is the uplift the promotion would need to break even at that depth (giveback and cannibalization included). ${e.history.response.points.length ? 'Observed response evidence is shown in the chart below.' : 'No observed promotional response is available for this SKU × channel, so no response curve is drawn or assumed.'}${hasHab ? ' The habitual column compares against the usual discount instead of no promotion.' : ''}</div>`;
}
function renderSpendRec(e) {
  const b = e.spendBridge;
  if (!b) { $('#labSpendRec').innerHTML = `<div class="muted">${e.input.plannedSpend == null ? 'No commercial planned spend on this scenario (new lab scenario or blank Planned_Trade_Spend).' : 'Modeled spend not available (economics incomplete).'}</div>`; return; }
  $('#labSpendRec').innerHTML = `<table class="mini"><tbody><tr class="cur"><td>Commercial planned spend</td><td>${money(b.planned)}</td></tr>${b.steps.map((x) => `<tr><td style="white-space:normal">${esc(x.k)}</td><td class="${x.v < 0 ? 'neg' : x.v > 0 ? 'pos' : ''}">${x.v >= 0 ? '+' : ''}${money(x.v)}</td></tr>`).join('')}<tr class="cur"><td>Modeled spend (engine)</td><td>${money(b.modeled)}</td></tr></tbody></table>
    <div class="note-box">Gap ${money(b.gap)} explained step by step (sequential substitution); closing residual ${money(Math.abs(b.residualCheck) < 0.005 ? 0 : b.residualCheck, 2)}. ${b.priceKnown ? 'Plan price = template Regular_Price_Unit per bottle → per EU.' : 'No template price: price and currency effects are combined in the first line.'} Planned and modeled spend are not forced to match.</div>`;
}
const baseOf = (e, sc) => ({ baselineEU: sc.baselineEU, cfDiscount: e.input.cfDiscount, forward: sc.forward, cannib: sc.cannib, econ: e.econ, target: e.target });

// ------------------------------------------------------------------ wiring
function wire() {
  $$('#nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.page)));
  document.addEventListener('click', (ev) => {
    const g = ev.target.closest('[data-goto]');
    if (g) { ev.preventDefault(); show(g.dataset.goto); return; }
    const rm = ev.target.closest('[data-rmhist]');
    if (rm) { ev.preventDefault(); const [id, i] = rm.dataset.rmhist.split(':'); S.history[id].splice(+i, 1); renderHistoryFiles(id); return; }
    const act = ev.target.closest('[data-act]');
    if (act) { const uid = act.closest('tr').dataset.uid; rowAction(uid, act.dataset.act); }
    const ct = ev.target.closest('[data-export]');
    if (ct) { const [id, kind] = ct.dataset.export.split(':'); const el = $('#' + id); kind === 'svg' ? exportSvg(el, id) : exportPng(el, id, Number(kind)); }
  });
  $$('.chart-tools').forEach((t) => { const id = t.dataset.chart; t.innerHTML = `<button class="btn xs" data-export="${id}:svg">SVG</button><button class="btn xs" data-export="${id}:2">PNG 2x</button><button class="btn xs" data-export="${id}:4">PNG 4x</button>`; });
  $('#loadBtn').addEventListener('click', loadAll);
  $('#exportPlan').addEventListener('click', exportPlan);
  ['#fltDecision', '#fltStatus'].forEach((s) => $(s).addEventListener('change', renderResults));
  ['#setFx', '#setFunding', '#setScale', '#setCaseUnit', '#setPlanUnit', '#setForwardMode', '#setHurdle', '#setCf', '#setBudget', '#setProxy', '#setProxyOther', '#setMaxDiscount', '#setRequireEvidence'].forEach((s) => $(s).addEventListener('change', applySettings));
  ['#labChannel', '#labPeriod', '#labSku'].forEach((s) => $(s).addEventListener('change', onContextChange));
  ['#labStart', '#labEnd', '#labBase', '#labMode', '#labCf', '#labCannibSku'].forEach((s) => $(s).addEventListener('change', renderLab));
  ['#labDiscount', '#labUplift', '#labForward', '#labCannib'].forEach((s) => $(s).addEventListener('input', renderLab));
  $('#labApprove').addEventListener('click', () => labDecide(STATUS.APPROVED));
  $('#labTest').addEventListener('click', () => labDecide(STATUS.TEST));
  $('#labSave').addEventListener('click', () => labDecide(null));
  $('#labClear').addEventListener('click', clearLab);
  renderSources();
  renderResults();
}
wire();
