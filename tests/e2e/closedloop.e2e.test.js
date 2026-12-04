// RELEASE CERTIFICATION — Phase 4 (closed loop) with the unmodified reference PromoIQ V26.2 and synthetic fixtures only.
// SpendIQ Approved Plan (V2) → PromoIQ ingestion → PromoIQ measurement on synthetic actuals → Promo Memory export → SpendIQ ingestion.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, openApp, EVIDENCE } from '../helpers/browser.js';
import { ROOT, inflateRaw, sheetObjects } from '../helpers/node-xlsx.js';
import { PACK_V2, V2_FILES, GOLDEN, modelV2 } from '../helpers/pack_v2.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { parsePromoMemory } from '../../src/parsers/masters.js';

const OUT = path.join(EVIDENCE, 'certification');
// reference/PromoIQ_V26_2.html is a user-supplied, unmodified file that is NOT distributed in RC2 packages: without it these tests are NOT RUN (skipped), never PASS
const PIQ = path.join(ROOT, 'reference/PromoIQ_V26_2.html'), SKIP = existsSync(PIQ) ? false : 'NOT RUN: reference/PromoIQ_V26_2.html not present';
const ACT = path.join(PACK_V2, 'promoiq_actuals');
const PLAN = path.join(ROOT, 'tests/fixtures/Approved_Plan_V2.xlsx');
const MEMORY = path.join(OUT, 'PromoIQ_Promo_Memory_from_V2.xlsx');
const truth = JSON.parse(readFileSync(path.join(ACT, 'expected_actuals.json'), 'utf8'));
let browser, piq, piqErrors = [];
const report = { truth };

before(async () => {
  mkdirSync(OUT, { recursive: true });
  if (SKIP) return;
  browser = await chromium.launch();
  piq = await browser.newPage({ acceptDownloads: true });
  piq.on('pageerror', (e) => piqErrors.push(e.message));
  piq.on('dialog', (d) => { piqErrors.push('dialog: ' + d.message()); d.dismiss(); });
  await piq.goto('file://' + path.join(ROOT, 'reference/PromoIQ_V26_2.html'));
  await piq.waitForTimeout(400);
  report.promoiqPreexistingErrors = piqErrors.splice(0); // PromoIQ V26.2 throws once on open (own defect, documented)
});
after(async () => { if (SKIP) return; writeFileSync(path.join(OUT, 'closed_loop.json'), JSON.stringify(report, null, 1)); await browser.close(); });

test('CL-01 PromoIQ ingests the actual SpendIQ V2 Approved Plan export (contract v3)', { skip: SKIP }, async () => {
  await piq.setInputFiles('#planFile', PLAN);
  await piq.waitForFunction(() => document.querySelector('#scopePanel')?.style.display === 'block', null, { timeout: 30000 });
  const out = await piq.evaluate(() => ({ plan: APPROVED_PLAN, validation: PLAN_VALIDATION, status: document.querySelector('#scopeStatus').textContent }));
  report.ingestion = out;
  const src = await sheetObjects(PLAN, 'Approved Plan');
  assert.equal(out.plan.length, src.length); assert.equal(out.status, 'READY');
  for (const r of out.plan) {
    const g = GOLDEN.plan[r.promotion_id], s = src.find((x) => x['Promotion ID'] === r.promotion_id);
    assert.equal(r.approved_discount, g.discount * 100, 'fraction → percentage points');
    assert.equal(r.approved_spend, s['Approved Spend']); assert.equal(r.expected_gp, s['Expected GP']); assert.equal(r.expected_iroi, s['Expected iROI']);
    assert.ok(Math.abs(r.approved_spend - g.spend) < 0.01);
  }
  assert.deepEqual(out.validation.missing_fields, []); assert.equal(out.validation.duplicate_ids, 0);
  assert.deepEqual(piqErrors, []);
});

test('CL-02 PromoIQ measurement on synthetic actuals: spend exact, baseline and incremental volume vs designed truth', { skip: SKIP }, async () => {
  for (const [id, f] of [['#promoFile', 'PromoIQ_Trade_Spend_Actuals.xlsx'], ['#histFile', 'PromoIQ_Weekly_Depletion_Actuals.xlsx'], ['#mappingFile', 'PromoIQ_Product_Master.xlsx'],
    ['#priceFile', 'PromoIQ_Price_List.xlsx'], ['#cogsFile', 'PromoIQ_COGS.xlsx'], ['#valueFile', 'PromoIQ_GSV_NSV_Actuals.xlsx']]) await piq.setInputFiles(id, path.join(ACT, f));
  await piq.click('#loadBtn');
  await piq.waitForFunction(() => /complete|error|fail/i.test(document.querySelector('#progressText')?.textContent || ''), null, { timeout: 120000 });
  const m = await piq.evaluate(() => {
    const L = learningRowsV26();
    const act = WEEKLY.filter((w) => w.activated);
    const ep = EPISODES.map((e) => ({ economics_ready: e.economics_ready, economics_coverage: e.economics_coverage, persistent_economics_ready: e.persistent_economics_ready }));
    const post = WEEKLY.filter((w) => !w.activated && w.week_start >= new Date('2026-08-03') && w.week_start < new Date('2026-09-28'));
    return { progress: document.querySelector('#progressText').textContent, valueStatus: VALUE_SOURCE_STATUS, learning: L.map((x) => ({ channel: x.channel, sku: x.sku, period: x.period, spend: x.trade_spend_usd, netEU: x.net_incremental_eu, realized: x.realized_iROI, confidence: x.confidence, verdict: x.value_verdict })),
      promoWeeks: act.map((w) => ({ cust: w.customer_id, baseline: w.baseline, actual: w.actual, nsvCaseUsd: w.actual_nsv_per_case_usd, gsvCaseUsd: w.actual_gsv_per_case_usd, econ: w.economics_ready })),
      episodes: ep, postWeeksWithEconomics: post.filter((w) => w.economics_ready).length, postWeeks: post.length };
  });
  report.measurement = m;
  assert.match(m.progress, /complete/i); assert.equal(m.valueStatus, 'FINANCIAL'); assert.deepEqual(piqErrors, []);
  assert.equal(m.learning.length, 1);
  const L = m.learning[0];
  assert.equal(L.sku, truth.sku); assert.equal(L.channel, truth.channel); assert.equal(L.period, truth.period);
  assert.ok(Math.abs(L.spend - truth.trade_spend_usd) < 1e-6, `spend ${L.spend} vs ${truth.trade_spend_usd}`);
  report.netEUDeviation = L.netEU / truth.net_incremental_eu - 1;
  assert.ok(Math.abs(report.netEUDeviation) <= 0.05, `net incremental EU ${L.netEU} vs designed ${truth.net_incremental_eu}`);
  const base = { 660001: 10, 660002: 8, 660003: 6, 660004: 6 };
  report.maxBaselineDeviation = Math.max(...m.promoWeeks.map((w) => Math.abs(w.baseline / base[w.cust] - 1)));
  assert.ok(report.maxBaselineDeviation <= 0.01, 'PromoIQ counterfactual ensemble within 1% of the designed constant baseline');
  for (const w of m.promoWeeks) {
    assert.ok(Math.abs(w.actual - base[w.cust] * 1.3) < 1e-9);
    assert.ok(Math.abs(w.gsvCaseUsd - 180) < 1e-9 && Math.abs(w.nsvCaseUsd - (155 - 120 * 0.15)) < 1e-9, 'weekly GSV/NSV per case');
  }
  // PIQ-EXT-01 (documented, PromoIQ not modified): post-promo weeks fall in P02/P03, outside the plan period scope, so their GSV/NSV rows are
  // filtered out and the episode never reaches economics_ready; the learning record then carries 0 instead of N.A. for realized iROI.
  report.PIQ_EXT_01 = { episodeEconomicsReady: m.episodes.map((e) => e.economics_ready), postWeeksWithEconomics: m.postWeeksWithEconomics, postWeeks: m.postWeeks, exportedRealized: L.realized, exportedConfidence: L.confidence };
});

test('CL-03 PromoIQ Promo Memory export (download) is produced at the Channel × SKU × Period grain', { skip: SKIP }, async () => {
  await piq.click('.nav-btn[data-ws=learning]');
  const [dl] = await Promise.all([piq.waitForEvent('download'), piq.click('#exportLearning')]);
  await dl.saveAs(MEMORY);
  copyFileSync(MEMORY, path.join(ROOT, 'tests/fixtures/closed_loop/PromoIQ_Promo_Memory_from_V2.xlsx'));
  assert.match(dl.suggestedFilename(), /PromoIQ_Promo_Memory/);
  const wb = await openWorkbook(readFileSync(MEMORY), { inflateRaw });
  assert.ok(wb.sheetNames.includes('Promo Memory'));
});

test('CL-04 SpendIQ ingests the PromoIQ Promo Memory: unmeasured economics stay N.A. (never 0), measured volume kept', { skip: SKIP }, async () => {
  const parsed = await parsePromoMemory(await openWorkbook(readFileSync(MEMORY), { inflateRaw }));
  report.spendiqIngestion = parsed;
  const r = parsed.rows.find((x) => x.sku === truth.sku && x.channel === truth.channel);
  assert.ok(r, 'row matched by SKU × canonical channel');
  assert.equal(r.measured, false); assert.equal(r.realized, null); assert.equal(r.persistent, null);
  assert.ok(Math.abs(r.netIncEU - report.measurement.learning[0].netEU) < 1e-9); assert.ok(Math.abs(r.spend - truth.trade_spend_usd) < 1e-6);
  assert.ok(parsed.issues.some((i) => i.code === 'MEMORY_NOT_MEASURED'));
  // in the app: load V2 with the PromoIQ memory and open the matching promotion
  const { page, errors } = await openApp(browser);
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(V2_FILES)) if (k !== 'history' && k !== 'memory') await page.setInputFiles(`input[data-src=${k}]`, path.join(PACK_V2, v));
  await page.setInputFiles('input[data-src=memory]', MEMORY);
  for (const [k, list] of Object.entries(V2_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PACK_V2, f)));
  await page.fill('#setFx', String(GOLDEN.settings.fx)); await page.selectOption('#setScale', '1000'); await page.selectOption('#setForwardMode', 'QUALITATIVE');
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  assert.match(await page.textContent('#issues'), /MEMORY_NOT_MEASURED/);
  await page.click('#resultsTable tr[data-uid="V2-P01"] [data-act=plan]');
  const masters = await page.textContent('#labMasters');
  assert.match(masters, /not measured by PromoIQ/); assert.doesNotMatch(masters, /Promo Memory \(context only\)\s*0\.00x/);
  assert.equal(await page.evaluate(() => window.SpendIQ.state.lab.ev.memory[0].realized), null);
  await page.screenshot({ path: path.join(OUT, 'cert_04_promo_memory_from_promoiq.png'), fullPage: false });
  assert.deepEqual(errors, []);
  await page.close();
});

test('CL-05 measured Promo Memory (SpendIQ format) reaches the evaluation as context only', async () => {
  const m = await modelV2();
  const p = m.src.planning.rows.find((r) => r.promoId === 'V2-P01');
  const ev = m.evaluate(m.scenarioFromPlan(p));
  assert.equal(ev.memory.length, 1); assert.equal(ev.memory[0].realized, 0.42); assert.equal(ev.memory[0].measured, true);
  assert.equal(ev.input.uplift, GOLDEN.plan['V2-P01'].uplift, 'memory never changes the uplift');
});
