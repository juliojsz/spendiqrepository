// Browser E2E on the built dist/SpendIQ.html with Chromium (Playwright) and the synthetic pack.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, openApp, loadPackInUi, rowsOf, EVIDENCE } from '../helpers/browser.js';
import { ROOT, PACK } from '../helpers/node-xlsx.js';
import { sheetObjects } from '../helpers/node-xlsx.js';

let browser, page, errors;
const metrics = {};
const shot = (name) => page.screenshot({ path: path.join(EVIDENCE, 'screenshots', name + '.png'), fullPage: true });
const statusOf = (uid) => page.$eval(`#resultsTable tr[data-uid="${uid}"] .st`, (e) => e.textContent.trim());
const approvedCount = () => page.evaluate(() => window.SpendIQ.state.reg.byStatus('APPROVED').length);
const rowCount = () => page.evaluate(() => window.SpendIQ.state.reg.list().length);
async function goto(p) { await page.click(`[data-page=${p}]`); }

before(async () => {
  browser = await chromium.launch();
  ({ page, errors } = await openApp(browser));
});
after(async () => {
  writeFileSync(path.join(EVIDENCE, 'e2e', 'metrics.json'), JSON.stringify({ ...metrics, consoleErrors: errors }, null, 2));
  await browser.close();
});

test('E2E-01 load error handling: missing required sources reported inline, no crash', async () => {
  await goto('data');
  await page.click('#loadBtn');
  assert.match(await page.textContent('#loadStatus'), /Missing required/);
  await page.setInputFiles('input[data-src=planning]', { name: 'broken.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a workbook') });
  for (const [k, f] of [['sku', 'SKU_Master_Synthetic'], ['cogs', 'COGS_Master_Synthetic'], ['price', 'Price_Master_Synthetic'], ['customer', 'Customer_Channel_Master_Synthetic']]) await page.setInputFiles(`input[data-src=${k}]`, path.join(PACK, f + '.xlsx'));
  await page.click('#loadBtn');
  await page.waitForFunction(() => /failed/i.test(document.querySelector('#loadStatus').textContent));
  assert.match(await page.textContent('#issues'), /Promo Planning.*broken\.xlsx.*Not a valid \.xlsx/);
  assert.equal(errors.filter((e) => e.startsWith('pageerror')).length, 0);
  errors.length = 0; // the expected console.error from the failed load is not a defect
});

test('E2E-02 Load & Match with the synthetic pack; 30 rows; no console errors', async () => {
  const ms = await loadPackInUi(page);
  metrics.loadMs = ms;
  metrics.heapMB = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  assert.match(await page.textContent('#loadStatus'), /complete/);
  assert.equal((await rowsOf(page)).length, 30);
  assert.deepEqual(errors, []);
  assert.ok(ms < 30000, `load took ${ms} ms`);
});

test('E2E-03 displayed values reconcile with the independent oracle', async () => {
  const gold = await sheetObjects('Expected_Results.xlsx', 'Golden Absolute');
  const vals = await page.evaluate(() => window.SpendIQ.state.reg.list().map((r) => ({ id: r.promoId, spend: r.evaluation.result.spend, net: r.evaluation.result.netGP, roi: r.evaluation.result.netIroi })));
  for (const g of gold) {
    const v = vals.find((x) => x.id === g['Promotion ID']);
    assert.ok(g['Spend USD'] == null ? v.spend == null : Math.abs(v.spend - g['Spend USD']) < 0.01, `${v.id} spend`);
    assert.ok(g['Net GP USD'] == null ? v.net == null : Math.abs(v.net - g['Net GP USD']) < 0.01, `${v.id} net GP`);
    assert.ok(g['Net iROI'] == null ? v.roi == null : Math.abs(v.roi - g['Net iROI']) < 1e-9, `${v.id} iROI`);
  }
  const row30 = (await rowsOf(page)).find((r) => r.uid === 'TEST-030');
  assert.ok(row30, 'missing-COGS SKU remains visible');
  assert.ok(row30.cells.includes('DATA REVIEW'));
  assert.ok((await rowsOf(page)).find((r) => r.uid === 'TEST-001').cells.includes('N.A.'), 'zero-spend iROI N.A.');
  await shot('01_simulation_results');
});

test('E2E-04 single-row approval approves exactly one row', async () => {
  await goto('results');
  await page.click('#resultsTable tr[data-uid="TEST-003"] [data-act=approve]');
  assert.equal(await approvedCount(), 1);
  assert.equal(await statusOf('TEST-003'), 'Approved');
  assert.equal(await statusOf('TEST-008'), 'Draft');
  assert.equal(await page.$eval('#resultsTable tr[data-uid="TEST-002"] [data-act=approve]', (b) => [b.disabled, b.textContent]).then((x) => x.join('|')), 'false|Override', 'REDESIGN row offers a commercial override');
  assert.ok(await page.$eval('#resultsTable tr[data-uid="TEST-005"] [data-act=approve]', (b) => b.disabled), 'DATA REVIEW row cannot be approved');
});

test('E2E-05 open in Plan, slider edit → STALE, re-approve upserts same ID (no duplicate)', async () => {
  const before = await rowCount();
  await page.click('#resultsTable tr[data-uid="TEST-003"] [data-act=plan]');
  assert.match(await page.textContent('#labBadge'), /TEST-003/);
  await page.$eval('#labUplift', (e) => { e.value = 28; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#labSave');
  assert.equal(await page.evaluate(() => window.SpendIQ.state.reg.get('TEST-003').status), 'STALE');
  await page.click('#labApprove');
  assert.equal(await page.evaluate(() => window.SpendIQ.state.reg.get('TEST-003').status), 'APPROVED');
  await page.click('#labApprove');
  assert.equal(await rowCount(), before, 're-approval does not duplicate');
  assert.equal(await approvedCount(), 1);
  await shot('02_plan_a_promotion');
});

test('E2E-06 scenario persists across navigation', async () => {
  const v = await page.inputValue('#labUplift');
  await goto('decision'); await goto('results'); await goto('plan');
  assert.equal(await page.inputValue('#labUplift'), v);
  assert.match(await page.textContent('#labBadge'), /TEST-003/);
});

test('E2E-07 context change (SKU) detaches and resets baseline from clean history; Clear has no arbitrary baseline', async () => {
  await page.selectOption('#labSku', '990008');
  assert.match(await page.textContent('#labBadge'), /New scenario/);
  const base = await page.inputValue('#labBase');
  const expected = await page.evaluate(() => { const S = window.SpendIQ.state; return S.lab.ev.history.historyBaselineEU; });
  assert.ok(base === '' ? expected == null : Math.abs(Number(base) - expected) < 0.01);
  await page.selectOption('#labChannel', 'MODERNO'); // 990002-style habitual? keep generic: blank when no clean history
  await page.click('#labClear');
  const after = await page.evaluate(() => ({ v: document.querySelector('#labBase').value, h: window.SpendIQ.state.lab.ev.history.historyBaselineEU }));
  assert.ok(after.v === '' ? after.h == null : Math.abs(Number(after.v) - after.h) < 0.01);
  assert.equal(await page.inputValue('#labDiscount'), '0');
  assert.equal(await approvedCount(), 1, 'Clear does not touch approved rows');
});

test('E2E-08 new lab scenario: TEST decision → authorize test (never counted as approved)', async () => {
  await page.selectOption('#labChannel', 'SMI'); await page.selectOption('#labSku', '990003'); await page.selectOption('#labPeriod', 'P01');
  await page.fill('#labBase', '1000'); await page.dispatchEvent('#labBase', 'change');
  await page.$eval('#labDiscount', (e) => { e.value = 5; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#labUplift', (e) => { e.value = 30; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.match(await page.textContent('#labDecision'), /TEST/);
  assert.match(await page.textContent('#labApprove'), /commercial override/, 'TEST is only approvable as a commercial override');
  await page.click('#labTest');
  const labs = await page.evaluate(() => window.SpendIQ.state.reg.list().filter((r) => r.origin === 'LAB').map((r) => [r.uid, r.status]));
  assert.equal(labs.length, 1); assert.match(labs[0][0], /^SIQ-P01-SMI-990003-\d{3}$/); assert.equal(labs[0][1], 'TEST_AUTHORIZED');
  assert.equal(await approvedCount(), 1);
});

test('E2E-09 approve remaining evidenced rows individually; Decision Home KPIs use one universe', async () => {
  await goto('results');
  for (const id of ['TEST-008', 'TEST-018', 'TEST-023']) await page.click(`#resultsTable tr[data-uid="${id}"] [data-act=approve]`);
  assert.equal(await approvedCount(), 4);
  await goto('decision');
  const k = await page.textContent('#decisionKpis');
  const exp = await page.evaluate(() => { const a = window.SpendIQ.state.reg.byStatus('APPROVED'); const gp = a.reduce((s, r) => s + r.evaluation.result.netGP, 0), sp = a.reduce((s, r) => s + r.evaluation.result.spend, 0); return { gp, sp, roi: gp / sp }; });
  assert.ok(k.includes('$' + Math.round(exp.sp).toLocaleString('en-US')), 'approved modeled spend shown');
  assert.ok(k.includes(exp.roi.toFixed(2) + 'x'));
  await shot('03_decision_home');
});

let exported;
test('E2E-10 export Approved Plan XLSX (download)', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  exported = path.join(EVIDENCE, 'e2e', 'SpendIQ_Approved_Plan_e2e.xlsx');
  await dl.saveAs(exported);
  copyFileSync(exported, path.join(ROOT, 'tests/fixtures/Approved_Plan_test.xlsx'));
  assert.match(dl.suggestedFilename(), /^SpendIQ_Approved_Plan_\d{4}-\d{2}-\d{2}\.xlsx$/);
  assert.ok(readFileSync(exported).length > 2000);
  const wb = await sheetObjects(exported, 'Approved Plan');
  assert.equal(wb.length, 4);
  assert.ok(wb.every((r) => r['Approval Status'] === 'APPROVED'));
  assert.ok(!wb.some((r) => /^SIQ-/.test(r['Promotion ID'])), 'test-authorized lab row not in Approved Plan');
});

test('E2E-11 chart export SVG and PNG 2x/4x', async () => {
  await goto('plan');
  for (const kind of ['svg', '2', '4']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-export="labWaterfall:${kind}"]`)]);
    const p = path.join(EVIDENCE, 'e2e', dl.suggestedFilename());
    await dl.saveAs(p);
    const b = readFileSync(p);
    if (kind === 'svg') assert.match(b.toString(), /^<svg/);
    else { assert.equal(b.subarray(1, 4).toString(), 'PNG'); assert.equal(b.readUInt32BE(16), 900 * Number(kind)); }
  }
});

test('E2E-12 assumption change marks decided rows STALE; export disabled until re-approval', async () => {
  await goto('data');
  await page.fill('#setFx', '55'); await page.dispatchEvent('#setFx', 'change');
  // FX changes trade-spend USD → other deductions → results; decided rows must be re-decided
  const st = await page.evaluate(() => window.SpendIQ.state.reg.list().map((r) => r.status));
  assert.equal(st.filter((s) => s === 'APPROVED').length, 0);
  assert.equal(st.filter((s) => s === 'STALE').length, 5);
  await goto('decision');
  assert.ok(await page.$eval('#exportPlan', (b) => b.disabled));
  await goto('data');
  await page.fill('#setFx', '50'); await page.dispatchEvent('#setFx', 'change');
  await shot('04_data_settings');
});

test('E2E-13 closed loop: real PromoIQ V26.2 parser reads the SpendIQ export', { skip: existsSync(path.join(ROOT, 'reference/PromoIQ_V26_2.html')) ? false : 'NOT RUN: reference/PromoIQ_V26_2.html not present' }, async () => {
  const p2 = await browser.newPage();
  const perr = [];
  p2.on('pageerror', (e) => perr.push(e.message));
  await p2.goto('file://' + path.join(ROOT, 'reference/PromoIQ_V26_2.html'));
  await p2.waitForTimeout(500);
  // PromoIQ V26.2 throws in renderResults on initial page load, before any file (pre-existing, not modified — see KNOWN_LIMITATIONS)
  const preexisting = perr.splice(0);
  metrics.promoiqPreexistingErrors = preexisting;
  await p2.setInputFiles('#planFile', exported);
  await p2.waitForFunction(() => document.querySelector('#scopePanel')?.style.display === 'block', null, { timeout: 30000 });
  const out = await p2.evaluate(() => ({ promos: document.querySelector('#scopePromos').textContent, status: document.querySelector('#scopeStatus').textContent, detail: document.querySelector('#scopeDetail').textContent,
    plan: typeof APPROVED_PLAN !== 'undefined' ? APPROVED_PLAN : null, validation: typeof PLAN_VALIDATION !== 'undefined' ? PLAN_VALIDATION : null }));
  writeFileSync(path.join(EVIDENCE, 'e2e', 'promoiq_closed_loop.json'), JSON.stringify(out, null, 2));
  await p2.screenshot({ path: path.join(EVIDENCE, 'screenshots', '05_promoiq_scope_from_spendiq_export.png'), fullPage: false });
  assert.equal(out.promos, '4');
  assert.deepEqual(perr, [], 'loading the SpendIQ export adds no PromoIQ errors');
  assert.ok(out.plan, 'PromoIQ APPROVED_PLAN global readable');
  const t3 = out.plan.find((r) => r.promotion_id === 'TEST-003');
  assert.equal(t3.approved_discount, 10, 'PromoIQ reads fraction 0.10 as 10 percent points');
  // compare field-by-field with what SpendIQ wrote (TEST-003 was re-approved at 28% uplift in E2E-05)
  const src = (await sheetObjects(exported, 'Approved Plan')).find((r) => r['Promotion ID'] === 'TEST-003');
  assert.equal(t3.approved_spend, src['Approved Spend']); assert.equal(t3.expected_eu, src['Expected EU']); assert.equal(t3.expected_incremental_eu, src['Expected Incremental EU']);
  assert.equal(t3.expected_gp, src['Expected GP']); assert.equal(t3.expected_iroi, src['Expected iROI']); assert.equal(t3.expected_uplift, src['Expected Uplift %']);
  assert.equal(src['Approved Spend'], 12800);
  assert.equal(t3.period, 'P01'); assert.equal(t3.sku, '990003'); assert.equal(t3.approval_status, 'APPROVED'); assert.equal(t3.guideline_max, null, 'no guideline in contract v3');
  assert.deepEqual(out.validation.missing_fields, []); assert.deepEqual(out.validation.missing_forecast_fields, []); assert.equal(out.validation.duplicate_ids, 0);
  await p2.close();
});

test('E2E-15 commercial override: cancel leaves the row untouched; confirm approves with breaches visible and exported', async () => {
  await goto('results');
  await page.click('#resultsTable tr[data-uid="TEST-004"] [data-act=approve]');
  assert.equal(await page.$eval('#overrideModal', (m) => m.hidden), false);
  assert.match(await page.textContent('#ovBody'), /below break-even/);
  await page.click('#ovCancel');
  assert.equal(await page.evaluate(() => window.SpendIQ.state.reg.get('TEST-004').status), 'DRAFT');
  await page.click('#resultsTable tr[data-uid="TEST-002"] [data-act=approve]');
  await page.fill('#ovReason', 'Defensive price point agreed with the account');
  await page.check('#ovConfirmChk'); await page.click('#ovConfirm');
  const rec = await page.evaluate(() => { const r = window.SpendIQ.state.reg.get('TEST-002'); return { status: r.status, type: r.approvalType, breaches: r.breaches, reason: r.overrideReason }; });
  assert.equal(rec.status, 'APPROVED'); assert.equal(rec.type, 'COMMERCIAL_OVERRIDE'); assert.equal(rec.reason, 'Defensive price point agreed with the account');
  assert.ok(rec.breaches.some((b) => /below break-even/.test(b)));
  assert.match(await page.textContent('#resultsTable tr[data-uid="TEST-002"]'), /override/);
  await goto('decision');
  assert.match(await page.textContent('#decisionKpis'), /1 commercial override/);
  await page.click('#decisionList tr[data-uid="TEST-002"] [data-act=details]');
  assert.match(await page.textContent('#dtBody'), /Defensive price point agreed/); // RC2 UX-03: justification in the detail dialog
  await page.click('#dtClose');
  await page.screenshot({ path: path.join(EVIDENCE, 'screenshots', '06_decision_home_commercial_override.png'), fullPage: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  const f = path.join(EVIDENCE, 'e2e', 'SpendIQ_Approved_Plan_override.xlsx');
  await dl.saveAs(f);
  const row = (await sheetObjects(f, 'Approved Plan')).find((r) => r['Promotion ID'] === 'TEST-002');
  assert.equal(row['Approval Status'], 'APPROVED'); assert.equal(row['Approval Type'], 'COMMERCIAL OVERRIDE');
  assert.match(row['Policy Breaches'], /below break-even/); assert.equal(row['Override Reason'], 'Defensive price point agreed with the account');
});

test('E2E-14 no console errors across the session', () => {
  assert.deepEqual(errors, []);
});
