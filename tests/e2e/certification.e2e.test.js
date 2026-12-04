// RELEASE CERTIFICATION — Phase 3 (functional) on the built dist/SpendIQ.html with Chromium and Synthetic Testing Pack V2.
// Every displayed/registered number is compared with the independent Python golden (expected_golden.json).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, openApp, rowsOf, EVIDENCE } from '../helpers/browser.js';
import { ROOT, sheetObjects } from '../helpers/node-xlsx.js';
import { PACK_V2, V2_FILES, GOLDEN } from '../helpers/pack_v2.js';

let browser, page, errors;
const OUT = path.join(EVIDENCE, 'certification');
const TOL = 1e-6;
const near = (a, b) => (b == null ? a == null : a != null && Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b)));
const reg = (fn) => page.evaluate(fn);
const rec = (uid) => page.evaluate((u) => { const r = window.SpendIQ.state.reg.get(u); return { status: r.status, type: r.approvalType, breaches: r.breaches, reason: r.overrideReason, action: r.evaluation.decision.action, netGP: r.evaluation.result.netGP, spend: r.evaluation.result.spend }; }, uid);
const goto = (p) => page.click(`[data-page=${p}]`);
const setRange = (sel, v) => page.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const setVal = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };
const labEv = () => page.evaluate(() => { const e = window.SpendIQ.state.lab.ev; return { uplift: e.input.uplift, cf: e.input.cfDiscount, base: e.input.baselineEU, netGP: e.result.netGP, spend: e.result.spend, be: e.result.beUplift, action: e.decision.action, mode: e.input.mode }; });
const metrics = {};

before(async () => { mkdirSync(OUT, { recursive: true }); browser = await chromium.launch(); ({ page, errors } = await openApp(browser)); });
after(async () => { writeFileSync(path.join(OUT, 'e2e_metrics.json'), JSON.stringify({ ...metrics, consoleErrors: errors }, null, 2)); await browser.close(); });

test('CERT-E2E-01 imports: V2 pack (7 core inputs, 2 Weekly Sales History files, Promo Memory) with production-style settings', async () => {
  await goto('data');
  for (const [k, v] of Object.entries(V2_FILES)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, path.join(PACK_V2, v));
  for (const [k, list] of Object.entries(V2_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PACK_V2, f)));
  await page.fill('#setFx', String(GOLDEN.settings.fx)); await page.fill('#setFunding', '100');
  await page.selectOption('#setScale', '1000'); await page.selectOption('#setCaseUnit', 'PHYSICAL');
  await page.selectOption('#setPlanUnit', ''); await page.selectOption('#setForwardMode', 'QUALITATIVE');
  const t0 = Date.now();
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  metrics.loadMs = Date.now() - t0;
  assert.match(await page.textContent('#loadStatus'), /complete/, await page.textContent('#loadStatus'));
  assert.equal((await rowsOf(page)).length, 16);
  assert.match(await page.textContent('#issues'), /SALES_OVERLAP/);
  assert.match(await page.textContent('#issues'), /VOLUME_UNIT_UNKNOWN/);
  assert.deepEqual(errors, []);
});

test('CERT-E2E-02 every plan row in the app equals the golden oracle (spend, net GP, iROI, break-even, decision)', async () => {
  const vals = await reg(() => window.SpendIQ.state.reg.list().map((r) => ({ id: r.promoId, base: r.evaluation.input.baselineEU, spend: r.evaluation.result.spend, netGP: r.evaluation.result.netGP, iroi: r.evaluation.result.netIroi, be: r.evaluation.result.beUplift, action: r.evaluation.decision.action })));
  const rows = await rowsOf(page);
  for (const [id, g] of Object.entries(GOLDEN.plan)) {
    const v = vals.find((x) => x.id === id);
    for (const [k, gk] of [['base', 'baselineEU'], ['spend', 'spend'], ['netGP', 'netGP'], ['iroi', 'netIroi'], ['be', 'beUplift']]) assert.ok(near(v[k], g[gk]), `${id} ${k}: ${v[k]} vs ${g[gk]}`);
    assert.equal(v.action, g.decision, id);
    const row = rows.find((r) => r.uid === id);
    assert.ok(row.cells.includes(g.decision), `${id} shows ${g.decision}`);
    if (g.netGP == null) assert.ok(row.cells.includes('N.A.'), `${id} shows N.A.`);
  }
  await page.screenshot({ path: path.join(OUT, 'cert_01_results_v2.png'), fullPage: true });
});

test('CERT-E2E-03 navigation across the four workspaces renders without errors', async () => {
  for (const p of ['results', 'plan', 'decision', 'data', 'results']) {
    await goto(p);
    assert.equal(await page.$eval(`section#${p}`, (s) => s.classList.contains('active')), true, p);
  }
  assert.deepEqual(errors, []);
});

test('CERT-E2E-04 individual approval (compliant) approves exactly one row; DATA REVIEW rows cannot be approved', async () => {
  await page.click('#resultsTable tr[data-uid="V2-P01"] [data-act=approve]');
  const r = await rec('V2-P01');
  assert.equal(r.status, 'APPROVED'); assert.equal(r.type, 'COMPLIANT');
  assert.equal(await reg(() => window.SpendIQ.state.reg.byStatus('APPROVED').length), 1);
  for (const [id, g] of Object.entries(GOLDEN.plan)) if (g.decision === 'DATA REVIEW')
    assert.ok(await page.$eval(`#resultsTable tr[data-uid="${id}"] [data-act=approve]`, (b) => b.disabled), `${id} approve disabled`);
});

test('CERT-E2E-05 commercial override (OPTIMIZE row) records breaches and rationale; cancel leaves the row untouched', async () => {
  await page.click('#resultsTable tr[data-uid="V2-P14"] [data-act=approve]');
  assert.match(await page.textContent('#ovBody'), /below break-even/);
  await page.click('#ovCancel');
  assert.equal((await rec('V2-P14')).status, 'DRAFT');
  await page.click('#resultsTable tr[data-uid="V2-P03"] [data-act=approve]');
  assert.match(await page.textContent('#ovBody'), /evidenced optimum/);
  await page.fill('#ovReason', 'Synthetic certification: account-level price point');
  await page.check('#ovConfirmChk'); await page.click('#ovConfirm');
  const r = await rec('V2-P03');
  assert.equal(r.status, 'APPROVED'); assert.equal(r.type, 'COMMERCIAL_OVERRIDE'); assert.ok(r.breaches.some((b) => /optimum/.test(b)));
});

test('CERT-E2E-06 controlled test authorization (TEST row) is never counted as approved', async () => {
  await page.click('#resultsTable tr[data-uid="V2-P02"] [data-act=test]');
  assert.equal((await rec('V2-P02')).status, 'TEST_AUTHORIZED');
  assert.ok(await page.$eval('#resultsTable tr[data-uid="V2-P14"] [data-act=test]', (b) => b.disabled), 'REDESIGN row cannot be test-authorized');
  assert.equal(await reg(() => window.SpendIQ.state.reg.byStatus('APPROVED').length), 2);
});

test('CERT-E2E-07 rejection and reset', async () => {
  await page.click('#resultsTable tr[data-uid="V2-P14"] [data-act=reject]');
  assert.equal((await rec('V2-P14')).status, 'REJECTED');
  await page.click('#resultsTable tr[data-uid="V2-P13"] [data-act=reject]');
  await page.click('#resultsTable tr[data-uid="V2-P13"] [data-act=reset]');
  assert.equal((await rec('V2-P13')).status, 'DRAFT');
});

test('CERT-E2E-08 scenario creation in the lab, modes A / B / C / D, against the golden modes', async () => {
  await goto('plan');
  const mode = (id, m, d) => GOLDEN.modes.find((x) => x.promoId === id && x.mode === m && Math.abs(x.discount - d) < 1e-9).expect;
  await page.selectOption('#labChannel', 'MODERNO'); await page.selectOption('#labPeriod', 'P01'); await page.selectOption('#labSku', '770001');
  assert.match(await page.textContent('#labBadge'), /New scenario/);
  await setVal('#labStart', '2026-07-06'); await setVal('#labEnd', '2026-08-02');
  await setVal('#labBase', 120);
  await page.selectOption('#labMode', 'A'); await page.dispatchEvent('#labMode', 'change');
  await setRange('#labDiscount', 15);
  let e = await labEv(), g = mode('V2-P01', 'A', 0.15);
  assert.ok(near(e.uplift, g.uplift) && near(e.netGP, g.netGP) && near(e.spend, g.spend), `A@15 ${JSON.stringify(e)}`); assert.equal(e.action, g.decision);
  await setRange('#labDiscount', 20);
  e = await labEv(); g = mode('V2-P01', 'A', 0.2);
  assert.equal(e.uplift, null, 'no fabricated evidence at 20%'); assert.equal(e.netGP, null); assert.equal(e.action, 'DATA REVIEW');
  assert.ok(await page.$eval('#labApprove', (b) => b.disabled), 'mode A without evidence cannot be approved');
  await page.selectOption('#labMode', 'D'); await page.dispatchEvent('#labMode', 'change'); await setRange('#labDiscount', 15);
  e = await labEv(); g = mode('V2-P01', 'D', 0.15);
  assert.ok(near(e.be, g.beUplift)); assert.equal(e.netGP, null); assert.equal(e.action, 'TEST');
  await page.selectOption('#labMode', 'C'); await page.dispatchEvent('#labMode', 'change'); await setRange('#labUplift', 30);
  e = await labEv(); g = mode('V2-P01', 'C', 0.15);
  assert.ok(near(e.netGP, g.netGP)); assert.equal(e.action, g.decision);
  await page.click('#labSave');
  const lab = await reg(() => window.SpendIQ.state.reg.list().filter((r) => r.origin === 'LAB').map((r) => [r.uid, r.status]));
  assert.equal(lab.length, 1); assert.match(lab[0][0], /^SIQ-P01-MODERN-770001-\d{3}$/); assert.equal(lab[0][1], 'DRAFT');
  // mode B on the habitual SKU: counterfactual = detected habitual depth
  await page.selectOption('#labChannel', 'DDR'); await page.selectOption('#labSku', '770006');
  await setVal('#labStart', '2026-07-06'); await setVal('#labEnd', '2026-08-02'); await setVal('#labBase', 100);
  await page.selectOption('#labMode', 'B'); await page.dispatchEvent('#labMode', 'change');
  await setRange('#labDiscount', 10); await setRange('#labUplift', 15);
  e = await labEv(); g = mode('V2-P09', 'B', 0.1);
  assert.ok(near(e.cf, g.cfDiscount) && near(e.netGP, g.netGP) && near(e.spend, g.spend), `B ${JSON.stringify(e)}`); assert.equal(e.action, g.decision);
  await page.screenshot({ path: path.join(OUT, 'cert_02_lab_mode_b_habitual.png'), fullPage: true });
});

test('CERT-E2E-09 editing an approved row → STALE; re-approval upserts the same ID', async () => {
  await goto('results');
  const n0 = await reg(() => window.SpendIQ.state.reg.list().length);
  await page.click('#resultsTable tr[data-uid="V2-P01"] [data-act=plan]');
  assert.match(await page.textContent('#labBadge'), /V2-P01/);
  assert.ok(near(await reg(() => window.SpendIQ.state.lab.ev.input.plannedSpend), GOLDEN.planned['V2-P01']), 'planned spend preserved in the lab');
  await setRange('#labUplift', 28);
  await page.click('#labSave');
  assert.equal((await rec('V2-P01')).status, 'STALE');
  await setRange('#labUplift', 30);
  await page.click('#labApprove');
  assert.equal((await rec('V2-P01')).status, 'APPROVED');
  assert.equal(await reg(() => window.SpendIQ.state.reg.list().length), n0, 'no duplicate');
});

test('CERT-E2E-10 stale approval invalidation on assumption change; export blocked until re-decided', async () => {
  await goto('data');
  await setVal('#setFunding', 60);
  const st = await reg(() => Object.fromEntries(window.SpendIQ.state.reg.list().map((r) => [r.uid, r.status])));
  assert.equal(st['V2-P01'], 'STALE'); assert.equal(st['V2-P03'], 'STALE'); assert.equal(st['V2-P02'], 'STALE');
  assert.equal(st['V2-P14'], 'REJECTED', 'rejected rows stay rejected');
  const v = await reg(() => window.SpendIQ.state.reg.get('V2-P01').evaluation.result.netGP);
  assert.ok(near(v, GOLDEN.plan_funding60['V2-P01'].netGP), 'funding 60% recomputed to golden');
  await goto('decision');
  assert.ok(await page.$eval('#exportPlan', (b) => b.disabled));
  await goto('data'); await setVal('#setFunding', 100);
  await goto('results');
  await page.click('#resultsTable tr[data-uid="V2-P01"] [data-act=approve]');
  await page.click('#resultsTable tr[data-uid="V2-P03"] [data-act=approve]');
  await page.fill('#ovReason', 'Re-approved after assumption review'); await page.check('#ovConfirmChk'); await page.click('#ovConfirm');
  await page.click('#resultsTable tr[data-uid="V2-P02"] [data-act=test]');
  assert.deepEqual(await reg(() => window.SpendIQ.state.reg.byStatus('APPROVED').map((r) => r.uid).sort()), ['V2-P01', 'V2-P03']);
});

test('CERT-E2E-11 Decision Home: KPIs over the approved universe, lists by status, override visible', async () => {
  await goto('decision');
  const k = await page.textContent('#decisionKpis');
  const gp = GOLDEN.plan['V2-P01'].netGP + GOLDEN.plan['V2-P03'].netGP, sp = GOLDEN.plan['V2-P01'].spend + GOLDEN.plan['V2-P03'].spend;
  assert.ok(k.includes('$' + Math.round(sp).toLocaleString('en-US')), 'approved spend ' + k);
  assert.ok(k.includes((gp / sp).toFixed(2) + 'x'), 'approved iROI');
  assert.match(k, /1 commercial override/);
  const list = await page.textContent('#decisionList');
  for (const t of ['Approved', 'Test Authorized', 'Rejected']) assert.ok(list.includes(t), t);
  await page.click('#decisionList tr[data-uid="V2-P03"] [data-act=details]');
  assert.match(await page.textContent('#dtBody'), /Re-approved after assumption review/); // RC2 UX-03: justification in the detail dialog
  await page.click('#dtClose');
  await page.screenshot({ path: path.join(OUT, 'cert_03_decision_home_v2.png'), fullPage: true });
});

test('CERT-E2E-12 XLSX export: Approved Plan sheet only APPROVED rows, golden values, test sheet separate', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  const f = path.join(OUT, 'SpendIQ_Approved_Plan_V2.xlsx');
  await dl.saveAs(f);
  copyFileSync(f, path.join(ROOT, 'tests/fixtures/Approved_Plan_V2.xlsx'));
  const rows = await sheetObjects(f, 'Approved Plan');
  assert.deepEqual(rows.map((r) => r['Promotion ID']).sort(), ['V2-P01', 'V2-P03']);
  for (const r of rows) {
    const g = GOLDEN.plan[r['Promotion ID']];
    assert.ok(Math.abs(r['Approved Spend'] - g.spend) < 0.01 && Math.abs(r['Expected GP'] - g.netGP) < 0.01, r['Promotion ID']);
    assert.equal(r['Approved Discount %'], g.discount);
  }
  assert.equal(rows.find((r) => r['Promotion ID'] === 'V2-P03')['Approval Type'], 'COMMERCIAL OVERRIDE');
  const t = await sheetObjects(f, 'Test Authorized (NOT APPROVED)');
  assert.deepEqual(t.map((r) => r['Promotion ID']), ['V2-P02']);
});

test('CERT-E2E-13 no console or page errors across the certification session', () => { assert.deepEqual(errors, []); });
