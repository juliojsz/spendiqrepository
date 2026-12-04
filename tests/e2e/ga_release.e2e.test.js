// GA final regression — governance sequence of the GA mandate §9 (20 steps) executed OFFLINE in Chromium on the built application,
// with the security evidence of §18: network log (CDP), console log, browser storage, new-session behaviour, screenshots.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, DIST, rowsOf, EVIDENCE } from '../helpers/browser.js';
import { sheetObjects } from '../helpers/node-xlsx.js';
import { PILOT_IN, PILOT_FILES, EXPECTED } from '../helpers/pack_rc2.js';

const OUT = path.join(EVIDENCE, 'ga');
const OVR = 'PIL-003', TST = 'PIL-008';
const REASON = 'Synthetic GA regression: defensive activity agreed with the key account';
const ev = { steps: [], network: [], console: [], pageErrors: [] };
let browser, ctx, page, cdp;
const step = (n, what, data = {}) => ev.steps.push({ step: n, what, ...data });
const shot = (n) => page.screenshot({ path: path.join(OUT, `ga_${n}.png`) });
const st = (u) => page.evaluate((x) => { const r = window.SpendIQ.state.reg.get(x); return { status: r.status, decision: r.decision, scenario: r.scenario, reason: r.overrideReason, history: r.history.length }; }, u);
const statuses = () => page.evaluate(() => Object.fromEntries(window.SpendIQ.state.reg.list().map((r) => [r.uid, r.status])));
const setRange = (sel, v) => page.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
async function loadMatch() {
  await page.click('[data-page=data]'); await page.$eval('#loadStatus', (e) => { e.textContent = 'x'; });
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  return page.textContent('#loadStatus');
}
async function setFunding(v) { await page.click('[data-page=data]'); await page.fill('#setFunding', String(v)); await page.dispatchEvent('#setFunding', 'change'); }

before(async () => {
  mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch();
  ctx = await browser.newContext({ offline: true, acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  await ctx.route('**/*', (r) => (/^(file|data|blob):/.test(r.request().url()) ? r.continue() : (ev.network.push({ blocked: r.request().url() }), r.abort())));
  page = await ctx.newPage();
  cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent', (e) => ev.network.push({ scheme: e.request.url.split(':')[0], url: e.request.url.slice(0, 60) }));
  page.on('console', (m) => ev.console.push({ type: m.type(), text: m.text().slice(0, 200) }));
  page.on('pageerror', (e) => ev.pageErrors.push(e.message));
  await page.goto(DIST);
});
after(async () => {
  ev.environment = { browser: 'Chromium ' + browser.version(), os: process.platform, node: process.version, offline: true };
  writeFileSync(path.join(OUT, 'ga_release_e2e_evidence.json'), JSON.stringify(ev, null, 1));
  await browser.close();
});

test('GA-SEC-01 startup offline: application renders, version shown, no external request', async () => {
  assert.equal(await page.evaluate(() => window.SpendIQ.version), 'SpendIQ 1.0.0');
  assert.match(await page.textContent('.brand'), /SpendIQ 1\.0/);
  // navigator.onLine stays true for file:// pages in Chromium; probe actively instead: an outbound request must fail (CSP + offline context)
  const probe = await page.evaluate(async () => { try { await fetch('https://example.invalid/'); return 'reached'; } catch (e) { return 'blocked'; } });
  assert.equal(probe, 'blocked');
  await shot('01_startup_offline');
});

test('GA-GOV-01 [steps 1-6] load the synthetic pilot; override + test on two promotions; navigation; unchanged Load & Match keeps both decisions', async () => {
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(PILOT_FILES)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, path.join(PILOT_IN, v));
  for (const [k, list] of Object.entries(PILOT_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PILOT_IN, f)));
  await page.fill('#setFx', '58'); await page.fill('#setFunding', '50'); await page.selectOption('#setScale', '1000'); await page.selectOption('#setForwardMode', 'QUALITATIVE');
  assert.match(await loadMatch(), /complete/); assert.equal((await rowsOf(page)).length, 57);
  await shot('02_ingestion_simulation'); step(1, 'pilot loaded offline', { rows: 57 });
  // override: cancel first (nothing recorded), then a valid justification + confirmation
  await page.click(`#resultsTable tr[data-uid="${OVR}"] [data-act=approve]`);
  await page.click('#ovCancel'); assert.equal((await st(OVR)).status, 'DRAFT');
  await page.click(`#resultsTable tr[data-uid="${OVR}"] [data-act=approve]`);
  await page.fill('#ovReason', REASON); await page.check('#ovConfirmChk'); await page.click('#ovConfirm');
  assert.equal((await st(OVR)).status, 'APPROVED'); step(2, 'commercial override', { uid: OVR });
  // edit the second promotion in the lab (uplift 20 % → 18 %, giveback 10 %) and authorize it as a test
  await page.click(`#resultsTable tr[data-uid="${TST}"] [data-act=plan]`);
  await setRange('#labUplift', 18); await setRange('#labForward', 10);
  await page.click('#labTest');
  const t = await st(TST);
  assert.equal(t.status, 'TEST_AUTHORIZED'); assert.equal(t.scenario.uplift, 0.18); assert.equal(t.scenario.forward, 0.1); step(3, 'edited + test authorized', { uid: TST });
  for (const p of ['results', 'plan', 'decision', 'data', 'results', 'decision']) await page.click(`[data-page=${p}]`);
  step(4, 'navigated all workspaces');
  await shot('03_decisions_recorded');
  const before_ = await statuses();
  await loadMatch(); step(5, 'Load & Match without changes');
  assert.deepEqual(await statuses(), before_); assert.equal((await st(OVR)).status, 'APPROVED'); assert.equal((await st(TST)).status, 'TEST_AUTHORIZED');
  step(6, 'both decisions still valid');
});

test('GA-GOV-02 [steps 7-13] funding 50 % → 60 % + Load & Match: both STALE, nothing disappears, snapshots / justification / edits kept', async () => {
  const snapO = (await st(OVR)).decision.results, n0 = await page.evaluate(() => window.SpendIQ.state.reg.list().length);
  await setFunding(60); step(7, 'funding 60 %');
  await loadMatch(); step(8, 'Load & Match');
  const o = await st(OVR), t = await st(TST);
  assert.equal(o.status, 'STALE'); assert.equal(t.status, 'STALE'); step(9, 'both STALE');
  assert.equal(await page.evaluate(() => window.SpendIQ.state.reg.list().length), n0); assert.equal((await rowsOf(page)).length, 57);
  await page.click('[data-page=decision]');
  for (const u of [OVR, TST]) assert.ok(await page.$(`#decisionList tr[data-uid="${u}"]`), u + ' still listed');
  step(10, 'no decision disappeared', { registry: n0 });
  assert.deepEqual(o.decision.results, snapO);
  await page.click(`#decisionList tr[data-uid="${OVR}"] [data-act=details]`);
  const det = await page.textContent('#dtBody');
  assert.match(det, /Invalidation reason/); assert.ok(det.includes(REASON)); assert.match(det, /At decision/);
  await shot('04_stale_detail'); await page.click('#dtClose');
  step(11, 'original snapshot accessible'); step(12, 'justification accessible');
  assert.equal(t.scenario.uplift, 0.18); assert.equal(t.scenario.forward, 0.1); step(13, 'edited parameters intact');
});

test('GA-GOV-03 [steps 14-17] restore 50 %: no automatic re-approval; explicit re-authorization of one; the other stays STALE', async () => {
  await setFunding(50); await loadMatch(); step(14, 'funding restored to 50 %');
  assert.equal((await st(OVR)).status, 'STALE'); assert.equal((await st(TST)).status, 'STALE'); step(15, 'no automatic re-approval');
  await page.click('[data-page=results]');
  await page.click(`#resultsTable tr[data-uid="${TST}"] [data-act=test]`);
  assert.equal((await st(TST)).status, 'TEST_AUTHORIZED'); step(16, 'explicit re-authorization', { uid: TST });
  assert.equal((await st(OVR)).status, 'STALE'); step(17, 'other remains STALE', { uid: OVR });
});

test('GA-GOV-04 [steps 18-20] sorting / filtering keep decisions on the right UID; Approved Plan export verified', async () => {
  const before_ = await statuses();
  await page.click('th[data-sort=netGP]'); await page.click('th[data-sort=iroi]');
  await page.selectOption('#fltChannel', 'MODERNO'); await page.fill('#fltSearch', 'Aurora'); await page.dispatchEvent('#fltSearch', 'input');
  await shot('05_sorted_filtered'); step(18, 'sorted and filtered');
  await page.click('#resultsTable tr[data-uid="PIL-001"] [data-act=approve]');
  const after_ = await statuses();
  assert.deepEqual(Object.keys(after_).filter((k) => after_[k] !== before_[k]), ['PIL-001']);
  await page.click('#fltReset');
  assert.equal((await rowsOf(page)).length, 57); step(19, 'decisions stay on the intended UID', { approved: 'PIL-001' });
  await page.click('[data-page=decision]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  const f = path.join(OUT, 'SpendIQ_1.0.0_Approved_Plan_GA_regression.xlsx'); await dl.saveAs(f);
  const rows = await sheetObjects(f, 'Approved Plan'), test_ = await sheetObjects(f, 'Test Authorized (NOT APPROVED)');
  assert.deepEqual(rows.map((r) => r['Promotion ID']), ['PIL-001']); assert.deepEqual(test_.map((r) => r['Promotion ID']), [TST]);
  assert.ok(!rows.some((r) => r['Promotion ID'] === OVR), 'STALE excluded');
  const e = EXPECTED.plan50['PIL-001'];
  assert.ok(Math.abs(rows[0]['Approved Spend'] - e.spend) < 1e-6 && Math.abs(rows[0]['Expected GP'] - e.netGP) < 1e-6);
  assert.equal(rows[0]['Engine Version'], 'SpendIQ 1.0.0'); assert.equal(rows[0]['Contract Version'], 'SPENDIQ-PROMOIQ-APPROVED-PLAN v3');
  await shot('06_decision_home_export'); step(20, 'export verified', { approved: rows.length, test: test_.length });
});

test('GA-SEC-02 network, console and storage: only file:/blob: requests, no console errors, nothing persisted; a reload starts a new empty session', async () => {
  const leaving = ev.network.filter((n) => n.blocked || !['file', 'blob', 'data'].includes(n.scheme));
  assert.deepEqual(leaving, [], 'no request leaves the machine');
  // the only expected console errors are the CSP refusals of the deliberate probe in GA-SEC-01 (evidence that the CSP blocks outbound calls)
  ev.cspBlockedProbe = ev.console.filter((c) => c.type === 'error' && c.text.includes('example.invalid'));
  assert.equal(ev.cspBlockedProbe.length >= 1, true);
  assert.deepEqual(ev.pageErrors, []); assert.deepEqual(ev.console.filter((c) => c.type === 'error' && !c.text.includes('example.invalid')), []);
  const storage = await page.evaluate(async () => ({ local: localStorage.length, session: sessionStorage.length, idb: (await (indexedDB.databases?.() ?? Promise.resolve([]))).length, cookies: document.cookie }));
  assert.deepEqual(storage, { local: 0, session: 0, idb: 0, cookies: '' }); ev.storage = storage;
  assert.deepEqual(await ctx.cookies(), []);
  await page.reload();
  const fresh = await page.evaluate(() => ({ rows: window.SpendIQ.state.reg.list().length, model: !!window.SpendIQ.state.model }));
  assert.deepEqual(fresh, { rows: 0, model: false }, 'closing / reloading discards the session (documented)'); ev.newSession = fresh;
  await shot('07_new_session_after_reload');
  ev.requestSchemes = [...new Set(ev.network.map((n) => n.scheme))];
});

test('GA-TPL-01 synthetic examples in the delivered template layout: real Load & Match in the browser (new session, offline)', async () => {
  const DIR = path.join(path.dirname(PILOT_IN), '..', 'input_templates');
  const man = JSON.parse((await import('node:fs')).readFileSync(path.join(DIR, 'templates_manifest.json'), 'utf8')).filter((x) => x.startsWith('examples/'));
  const pick = (n) => man.filter((x) => x.includes(`_${n}_`)).map((x) => path.join(DIR, x));
  await page.click('[data-page=data]');
  for (const [k, n] of [['planning', '01'], ['sku', '02'], ['customer', '03'], ['price', '04'], ['cogs', '05'], ['memory', '08']]) await page.setInputFiles(`input[data-src=${k}]`, pick(n)[0]);
  await page.setInputFiles('input[data-hist=sales]', pick('06')); await page.setInputFiles('input[data-hist=trade]', pick('07'));
  await page.fill('#setFx', '58'); await page.fill('#setFunding', '50'); await page.selectOption('#setScale', '1000'); await page.selectOption('#setForwardMode', 'QUALITATIVE');
  assert.match(await loadMatch(), /complete/);
  assert.equal((await rowsOf(page)).length, 57);
  const pf = await page.evaluate(() => { let gp = 0, sp = 0; for (const r of window.SpendIQ.state.reg.list()) if (r.evaluation.result.netGP != null && r.evaluation.result.spend > 0) { gp += r.evaluation.result.netGP; sp += r.evaluation.result.spend; } return { gp, sp }; });
  assert.ok(Math.abs(pf.gp - EXPECTED.portfolio50.netGP) < 1e-6 && Math.abs(pf.sp - EXPECTED.portfolio50.spend) < 1e-6);
  await shot('08_templates_load_and_match');
});
