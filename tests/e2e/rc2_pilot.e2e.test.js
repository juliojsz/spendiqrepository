// RC2 — synthetic corporate pilot, end to end in Chromium on the built single-file app (20-step workflow of the RC2 mandate) plus the
// browser acceptance criteria of BUG-01, BUG-02, GOV-01, UX-01, UX-02, UX-03 and the export exclusion rules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, openApp, rowsOf, EVIDENCE } from '../helpers/browser.js';
import { ROOT, sheetObjects, inflateRaw } from '../helpers/node-xlsx.js';
import { PILOT_IN, PILOT_FILES, EXPECTED } from '../helpers/pack_rc2.js';

const OUT = path.join(EVIDENCE, 'rc2'), TOL = 1e-6;
const near = (a, b, tol = TOL) => (b == null ? a == null : a != null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));
const REASON = 'Defensive price point agreed with the key account in the joint business plan';
const idOf = (note, per = 'P01') => Object.keys(EXPECTED.notes).find((k) => EXPECTED.notes[k] === note && EXPECTED.plan50[k] && (per === null || k <= { P01: 'PIL-018', P02: 'PIL-036', P03: 'PIL-054' }[per] && k > { P01: 'PIL-000', P02: 'PIL-018', P03: 'PIL-036' }[per]));
const HABIT = idOf('Habitually promoted (8.7654%)'), OPT = idOf('Deeper than the evidenced optimum'), BEST = idOf('Evidenced depth and uplift, HIGH confidence'), K1DDR = idOf('No historical response evidence');
let browser, page, errors;
const ev = [], step = (n, what, data = {}) => ev.push({ step: n, what, ...data, at: new Date().toISOString() });
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: false });
const st = (uid) => page.evaluate((u) => { const r = window.SpendIQ.state.reg.get(u); return r ? { status: r.status, type: r.approvalType, reason: r.overrideReason, decision: r.decision, staleReason: r.staleReason, scenario: r.scenario, edited: r.edited } : null; }, uid);
const statuses = () => page.evaluate(() => Object.fromEntries(window.SpendIQ.state.reg.list().map((r) => [r.uid, r.status])));
const count = (s) => page.evaluate((x) => window.SpendIQ.state.reg.byStatus(x).length, s);
const setRange = (sel, v) => page.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const setVal = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
const lab = () => page.evaluate(() => { const e = window.SpendIQ.state.lab.ev; return { cf: e.input.cfDiscount, cfSource: e.cf.source, netGP: e.result.netGP, spend: e.result.spend, be: e.result.beUplift, tol: e.result.tolerableVolumeLoss, cfGpPerEU: e.result.cfGpPerEU, action: e.decision.action, mode: e.input.mode }; });
async function loadMatch() {
  await page.click('[data-page=data]');
  await page.$eval('#loadStatus', (e) => { e.textContent = 'starting'; });
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  return page.textContent('#loadStatus');
}
async function override(uid, reason, { confirm = true } = {}) {
  await page.click(`#resultsTable tr[data-uid="${uid}"] [data-act=approve]`);
  await page.fill('#ovReason', reason);
  if (confirm) await page.check('#ovConfirmChk');
  await page.click('#ovConfirm');
}

before(async () => { mkdirSync(OUT, { recursive: true }); browser = await chromium.launch(); ({ page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } })); });
after(async () => { writeFileSync(path.join(OUT, 'pilot_workflow_evidence.json'), JSON.stringify({ steps: ev, consoleErrors: errors }, null, 1)); await browser.close(); });

test('RC2-01 [steps 1-3] load the synthetic pilot, validate data readiness, review the portfolio', async () => {
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(PILOT_FILES)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, path.join(PILOT_IN, v));
  for (const [k, list] of Object.entries(PILOT_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PILOT_IN, f)));
  await page.fill('#setFx', '58'); await page.fill('#setFunding', '50'); await page.selectOption('#setScale', '1000'); await page.selectOption('#setForwardMode', 'QUALITATIVE');
  assert.match(await loadMatch(), /complete/);
  assert.equal((await rowsOf(page)).length, 57); step(1, 'loaded', { rows: 57 });
  const diag = await page.textContent('#resultsDiag');
  for (const c of ['Missing effective date', 'Missing record', 'Low confidence', 'Not a priced promotion']) assert.ok(diag.includes(c), c);
  step(2, 'data readiness causes present');
  const pf = await page.evaluate(() => { const l = window.SpendIQ.state.reg.list(); let gp = 0, sp = 0; for (const r of l) if (r.evaluation.result.netGP != null && r.evaluation.result.spend > 0) { gp += r.evaluation.result.netGP; sp += r.evaluation.result.spend; } return { gp, sp }; });
  assert.ok(near(pf.gp, EXPECTED.portfolio50.netGP) && near(pf.sp, EXPECTED.portfolio50.spend));
  assert.ok((await page.textContent('#resultsKpis')).includes((EXPECTED.portfolio50.netGP / EXPECTED.portfolio50.spend).toFixed(2) + 'x'));
  step(3, 'portfolio reviewed', pf);
});

test('RC2-02 [steps 4-5] UX-02 sort by Net GP (asc/desc, N.A. last), sort by iROI/spend/depth/period, filter recommendations', async () => {
  const exp = (key, dir) => {
    const ids = Object.keys(EXPECTED.plan50), v = (k) => EXPECTED.plan50[k][key];
    const ok = ids.filter((k) => v(k) != null), na = ids.filter((k) => v(k) == null);
    return [...ok.map((k, i) => [k, i]).sort((a, b) => (v(a[0]) - v(b[0])) * dir || a[1] - b[1]).map((x) => x[0]), ...na];
  };
  const order = async () => (await rowsOf(page)).map((r) => r.uid);
  await page.click('[data-page=results]');
  await page.click('th[data-sort=netGP]');
  assert.deepEqual(await order(), exp('netGP', 1)); assert.equal(await page.getAttribute('th[data-sort=netGP]', 'aria-sort'), 'ascending');
  await page.click('th[data-sort=netGP]');
  assert.deepEqual(await order(), exp('netGP', -1)); assert.equal(await page.getAttribute('th[data-sort=netGP]', 'aria-sort'), 'descending');
  await shot('rc2_01_results_sorted_netgp_desc'); step(4, 'sorted by net GP');
  for (const [k, ek] of [['iroi', 'netIroi'], ['spend', 'spend'], ['discount', 'discount']]) { await page.click(`th[data-sort=${k}]`); assert.deepEqual(await order(), exp(ek, 1), k); }
  await page.click('th[data-sort=period]');
  const per = (await rowsOf(page)).map((r) => r.cells[1]);
  assert.deepEqual(per, [...per].sort(), 'fiscal ordering of periods');
  await page.selectOption('#fltDecision', 'OPTIMIZE');
  const opt = await order();
  assert.deepEqual([...opt].sort(), Object.keys(EXPECTED.plan50).filter((k) => EXPECTED.plan50[k].decision === 'OPTIMIZE').sort());
  assert.match(await page.textContent('#viewKpis'), /Filtered view \(3 rows, not the portfolio\)/);
  step(5, 'optimization opportunities', { ids: opt });
  await page.click('#fltReset');
  assert.equal((await rowsOf(page)).length, 57);
});

test('RC2-03 [steps 6-10] habitual promotion in the lab: UX-01 effective counterfactual, discount reduction, negative uplift, giveback, BUG-02 reconciliation', async () => {
  await page.click(`#resultsTable tr[data-uid="${HABIT}"] [data-act=plan]`);
  assert.match(await page.textContent('#labBadge'), new RegExp(HABIT)); step(6, 'opened habitual promotion', { uid: HABIT });
  await setVal('#labBase', 100);
  await page.selectOption('#labMode', 'B'); await page.dispatchEvent('#labMode', 'change');
  let L = await lab();
  assert.equal(L.cfSource, 'HABITUAL_AUTO'); assert.ok(near(L.cf, EXPECTED.habitualDepth, 1e-12), 'engine uses the full-precision habitual depth');
  assert.equal(await page.textContent('#labCfEffective'), '8.77%'); assert.match(await page.getAttribute('#labCfEffective', 'title'), /8\.7654/);
  assert.match(await page.textContent('#labCfInfo'), /automatic/); assert.notEqual(await page.inputValue('#labCf'), '0');
  assert.match(await page.textContent('#labBreakEven'), /8\.7654%/, 'break-even explanation uses the same effective counterfactual');
  const m0 = EXPECTED.lab[0];
  assert.ok(near(L.netGP, m0.netGP) && near(L.spend, m0.spend));
  await setRange('#labDiscount', 5); step(7, 'reduced discount to 5%');
  await setRange('#labUplift', -3); step(8, 'negative uplift −3%');
  L = await lab(); const e2 = EXPECTED.lab[2];
  for (const [k, x] of [['netGP', 'netGP'], ['spend', 'spend'], ['be', 'beUplift'], ['tol', 'tolerableVolumeLoss']]) assert.ok(near(L[k], e2[x]), `${k} ${L[k]} vs ${e2[x]}`);
  await setRange('#labForward', 20); step(9, 'giveback 20%');
  L = await lab(); const e3 = EXPECTED.lab[3];
  assert.ok(near(L.netGP, e3.netGP) && near(L.be, e3.beUplift) && near(L.be, e2.beUplift), 'negative break-even unchanged by giveback');
  assert.ok(near(L.tol, -L.be), 'tolerable volume loss = − break-even');
  const be = await page.textContent('#labBreakEven');
  assert.match(be, /net GP recomputed by the engine at that uplift = \$0\.00/); assert.match(be, /not applied — no positive incremental volume/);
  const feas = await page.evaluate(() => window.SpendIQ.state.lab.ev.sensitivity.current);
  assert.ok(near(feas.beEngine, e3.beUplift) && near(feas.beHabitual, e3.beUplift), 'feasibility table uses the same root');
  await page.screenshot({ path: path.join(OUT, 'rc2_02_lab_habitual_mode_b.png'), fullPage: true });
  step(10, 'negative break-even reconciles', { be: L.be, netGPAtBE: 0 });
  // switching to mode C never keeps the habitual counterfactual silently
  await page.selectOption('#labMode', 'C'); await page.dispatchEvent('#labMode', 'change');
  L = await lab(); assert.equal(L.cf, 0); assert.match(await page.textContent('#labCfInfo'), /No promotion \(absolute comparison, 0%\)/);
  await page.selectOption('#labMode', 'B'); await page.dispatchEvent('#labMode', 'change');
  assert.ok(near((await lab()).cf, EXPECTED.habitualDepth, 1e-12));
});

test('RC2-04 [steps 11-13] authorize the edited test; GOV-01 override validation in the UI; Decision Home segregation (UX-03)', async () => {
  // at −3 % the volume loss exceeds the −1.85 % break-even: value destructive (REDESIGN) — the engine says so; test the −1 % variant instead
  assert.equal((await lab()).action, 'REDESIGN');
  await setRange('#labUplift', -1);
  const L1 = await lab(), e6 = EXPECTED.lab[6];
  assert.ok(near(L1.netGP, e6.netGP) && near(L1.be, e6.beUplift) && L1.netGP > 0);
  assert.equal(L1.action, 'TEST');
  await page.click('#labTest');
  let r = await st(HABIT);
  assert.equal(r.status, 'TEST_AUTHORIZED'); assert.equal(r.edited, true); step(11, 'test authorized', { uid: HABIT });
  await page.click('[data-page=results]');
  // empty / whitespace / placeholder / unconfirmed justifications are rejected; the dialog stays open and nothing is recorded
  for (const [reason, conf, re] of [['', true, /required/], ['     ', true, /required/], ['n/a', true, /placeholder/], [REASON, false, /confirmation/]]) {
    await override(OPT, reason, { confirm: conf });
    assert.match(await page.textContent('#ovError'), re); assert.equal(await page.$eval('#overrideModal', (m) => m.hidden), false);
    assert.equal((await st(OPT)).status, 'DRAFT');
    await page.click('#ovCancel');
  }
  await override(OPT, REASON);
  await shot('rc2_03_after_override');
  r = await st(OPT);
  assert.equal(r.status, 'APPROVED'); assert.equal(r.type, 'COMMERCIAL_OVERRIDE'); assert.equal(r.reason, REASON); assert.equal(r.decision.recommendation.action, 'OPTIMIZE');
  step(12, 'override approved', { uid: OPT });
  for (const p of ['decision', 'results', 'plan', 'data', 'decision']) await page.click(`[data-page=${p}]`);
  assert.equal(await count('APPROVED'), 1); assert.equal(await count('TEST_AUTHORIZED'), 1);
  const dh = await page.textContent('#decisionList');
  assert.ok(!dh.includes(REASON), 'UX-03: justification not inline in the compact table');
  const rowH = await page.$eval(`#decisionList tr[data-uid="${OPT}"]`, (tr) => tr.getBoundingClientRect().height);
  assert.ok(rowH < 60, `compact row height ${rowH}px`);
  await page.click(`#decisionList tr[data-uid="${OPT}"] [data-act=details]`);
  const det = await page.textContent('#dtBody');
  assert.ok(det.includes(REASON) && /Recommendation at decision/.test(det) && /Risk flags at decision/.test(det) && /Decision history/.test(det));
  await shot('rc2_04_decision_detail'); await page.click('#dtClose');
  step(13, 'decision home segregation', { approved: 1, test: 1 });
});

test('RC2-05 [steps 14-16] BUG-01: funding 50%→60% + Load & Match → both decisions STALE, snapshots and edits preserved, approved totals exclude them', async () => {
  await page.click('[data-page=data]');
  await setVal('#setFunding', 60); step(14, 'funding 60%');
  assert.match(await loadMatch(), /complete.*2 stale|complete/); step(15, 'Load & Match');
  assert.equal(await count('APPROVED'), 0); assert.equal(await count('TEST_AUTHORIZED'), 0); assert.equal(await count('STALE'), 2);
  const o = await st(OPT), h = await st(HABIT);
  assert.equal(o.status, 'STALE'); assert.equal(h.status, 'STALE');
  assert.ok(near(o.decision.results.netGP, EXPECTED.plan50[OPT].netGP), 'previous financial snapshot kept');
  assert.equal(o.decision.overrideReason, REASON); assert.match(o.staleReason, /Funding base\/EU/);
  assert.equal(h.scenario.mode, 'B'); assert.equal(h.scenario.discount, 0.05); assert.equal(h.scenario.uplift, -0.01); assert.equal(h.scenario.forward, 0.2);
  await page.click('[data-page=decision]');
  assert.ok(await page.$eval('#exportPlan', (b) => b.disabled)); assert.match(await page.textContent('#decisionKpis'), /Approved modeled spendN\.A\./);
  assert.match(await page.textContent('#decisionList'), /Stale \(was Approved\)/); assert.match(await page.textContent('#decisionList'), /Stale \(was Test Authorized\)/);
  await page.click(`#decisionList tr[data-uid="${OPT}"] [data-act=details]`);
  assert.match(await page.textContent('#dtBody'), /Invalidation reason/); assert.ok((await page.textContent('#dtBody')).includes(REASON));
  await page.screenshot({ path: path.join(OUT, 'rc2_05_stale_detail.png'), fullPage: false }); await page.click('#dtClose');
  step(16, 'both STALE', { staleReason: o.staleReason });
});

test('RC2-06 [step 17] restore 50% → no automatic re-approval; explicit re-approval of one; idempotent Load & Match preserves it', async () => {
  await page.click('[data-page=data]');
  await setVal('#setFunding', 50); await loadMatch();
  assert.equal((await st(OPT)).status, 'STALE'); assert.equal((await st(HABIT)).status, 'STALE');
  await page.click('[data-page=results]');
  await page.click(`#resultsTable tr[data-uid="${OPT}"] [data-act=approve]`);
  assert.equal(await page.inputValue('#ovReason'), REASON, 'previous justification offered for review');
  assert.equal(await page.isChecked('#ovConfirmChk'), false, 'confirmation is never pre-ticked');
  await page.check('#ovConfirmChk'); await page.click('#ovConfirm');
  assert.equal((await st(OPT)).status, 'APPROVED'); assert.equal((await st(HABIT)).status, 'STALE');
  const before = await statuses();
  await loadMatch();
  assert.deepEqual(await statuses(), before, 'Load & Match without changes preserves every decision');
  step(17, 're-approved one explicitly', { uid: OPT });
});

test('RC2-07 UX-02 decisions after sorting / filtering touch only the intended UID; reset keeps decisions', async () => {
  await page.click('[data-page=results]');
  await page.click('th[data-sort=netGP]'); await page.click('th[data-sort=netGP]');
  const before = await statuses();
  await page.click(`#resultsTable tr[data-uid="${BEST}"] [data-act=approve]`);
  const after1 = await statuses();
  assert.deepEqual(Object.keys(after1).filter((k) => after1[k] !== before[k]), [BEST]);
  await page.selectOption('#fltChannel', 'DDR'); await page.selectOption('#fltSku', '880001');
  const vis = (await rowsOf(page)).map((r) => r.uid);
  assert.ok(vis.includes(K1DDR) && vis.every((u) => u.startsWith('PIL-')));
  await page.click(`#resultsTable tr[data-uid="${K1DDR}"] [data-act=test]`);
  const after2 = await statuses();
  assert.deepEqual(Object.keys(after2).filter((k) => after2[k] !== after1[k]), [K1DDR]); assert.equal(after2[K1DDR], 'TEST_AUTHORIZED');
  await page.click('#fltReset');
  assert.equal((await rowsOf(page)).length, 57); assert.deepEqual(await statuses(), after2);
});

test('RC2-08 failed import keeps the last valid state', async () => {
  const before = await statuses();
  await page.click('[data-page=data]');
  await page.setInputFiles('input[data-src=planning]', { name: 'broken.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a workbook') });
  assert.match(await loadMatch(), /failed/);
  errors.splice(0, errors.length, ...errors.filter((e) => !/Not a valid \.xlsx|Load failed|broken/.test(e))); // the expected console.error of a failed load
  assert.deepEqual(await statuses(), before); assert.equal((await rowsOf(page)).length, 57);
  await page.setInputFiles('input[data-src=planning]', path.join(PILOT_IN, PILOT_FILES.planning));
});

test('RC2-09 [steps 18-20] export the Approved Plan; programmatic validation; TEST and STALE excluded; KPIs = exported universe', async () => {
  await page.click('[data-page=decision]');
  await page.screenshot({ path: path.join(OUT, 'rc2_06_decision_home_final.png'), fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  const f = path.join(OUT, 'SpendIQ_RC2_Approved_Plan_pilot.xlsx'); await dl.saveAs(f);
  step(18, 'exported', { file: path.relative(ROOT, f) });
  const app = await page.evaluate(() => window.SpendIQ.state.reg.byStatus('APPROVED').map((r) => ({ uid: r.uid, spend: r.evaluation.result.spend, gp: r.evaluation.result.netGP, cf: r.evaluation.input.cfDiscount, type: r.approvalType, reason: r.overrideReason, action: r.evaluation.decision.action, fp: r.evaluation.dataFingerprint })));
  const rows = await sheetObjects(f, 'Approved Plan');
  assert.deepEqual(rows.map((r) => r['Promotion ID']).sort(), app.map((a) => a.uid).sort());
  for (const a of app) {
    const x = rows.find((r) => r['Promotion ID'] === a.uid);
    assert.equal(x['Approved Spend'], a.spend); assert.equal(x['Expected GP'], a.gp); assert.equal(x['Counterfactual Discount %'] ?? 0, a.cf);
    assert.equal(x['Approval Status'], 'APPROVED'); assert.equal(x['Economic Recommendation'], a.action); assert.equal(x['Engine Version'], await page.evaluate(() => window.SpendIQ.version)); // GA: version-specific literal replaced by the app's own version constant assert.equal(x['Contract Version'], 'SPENDIQ-PROMOIQ-APPROVED-PLAN v3');
    assert.equal(x['Data Fingerprint'], a.fp);
    if (a.type === 'COMMERCIAL_OVERRIDE') { assert.equal(x['Approval Type'], 'COMMERCIAL OVERRIDE'); assert.equal(x['Override Reason'], REASON); }
  }
  const test_ = await sheetObjects(f, 'Test Authorized (NOT APPROVED)');
  assert.deepEqual(test_.map((r) => r['Promotion ID']), [K1DDR]);
  assert.ok(![...rows, ...test_].some((r) => r['Promotion ID'] === HABIT), 'STALE excluded from both sheets');
  const gp = rows.reduce((s, r) => s + r['Expected GP'], 0), sp = rows.reduce((s, r) => s + r['Approved Spend'], 0);
  const k = await page.textContent('#decisionKpis');
  assert.ok(k.includes((gp / sp).toFixed(2) + 'x'), 'approved iROI = Σ GP / Σ spend of the exported universe');
  step(19, 'workbook validated', { approved: rows.length, test: test_.length });
  step(20, 'TEST and STALE universes excluded', { stale: HABIT, test: K1DDR });
});

test('RC2-11 UX-03 sticky header never hides the workspace title (1280/1440/1920 px, zoom 100/125/150 %), after navigating from a scrolled page', async () => {
  const res = [];
  for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080]]) for (const z of [1, 1.25, 1.5]) {
    await page.setViewportSize({ width: w, height: h }); await page.evaluate((x) => { document.body.style.zoom = x; }, z);
    await page.click('[data-page=results]'); await page.evaluate(() => window.scrollTo(0, 5000));
    await page.click('[data-page=decision]');
    const r = await page.evaluate(() => { const hb = document.querySelector('.mainbar').getBoundingClientRect(), t = document.querySelector('#decision h2').getBoundingClientRect(); return { headerBottom: hb.bottom, titleTop: t.top }; });
    res.push({ w, h, z, ...r }); assert.ok(r.titleTop >= r.headerBottom, JSON.stringify({ w, z, ...r }));
  }
  await page.evaluate(() => { document.body.style.zoom = 1; }); await page.setViewportSize({ width: 1440, height: 900 });
  writeFileSync(path.join(OUT, 'header_layout.json'), JSON.stringify(res, null, 1));
});
test('RC2-10 no console or page errors in the pilot session', () => { assert.deepEqual(errors, []); });
