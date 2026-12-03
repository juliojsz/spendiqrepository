// RELEASE CERTIFICATION — Phase 5 (performance and security) in Chromium on the built single-file app. Synthetic data only.
//   PS-01 large file (4× synthetic history in ONE Weekly Sales History workbook) — load time and heap
//   PS-02 multi-file (the same history split into 4 workbooks) — identical results to the single file
//   PS-03 memory: repeated Load & Match cycles do not accumulate heap
//   PS-04 offline: browser context with the network disabled; full workflow including XLSX export
//   PS-05 egress audit (CDP network log over a full session) + static scan of the distributed HTML
//   PS-06 browser compatibility: engine/version recorded; required web APIs present
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, DIST, EVIDENCE } from '../helpers/browser.js';
import { PACK, inflateRaw, ROOT } from '../helpers/node-xlsx.js';
import { PACK_FILES } from '../helpers/pack.js';
import { PACK_V2, V2_FILES, GOLDEN } from '../helpers/pack_v2.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { buildWorkbook } from '../../src/xlsx/writer.js';

const OUT = path.join(EVIDENCE, 'certification'), TMP = path.join(EVIDENCE, 'tmp');
const report = {};
let browser, big, parts;

async function replicatedSales(k) {
  const wb = await openWorkbook(readFileSync(path.join(PACK, PACK_FILES.history.sales[0])), { inflateRaw });
  const sheet = wb.sheetNames[0], rows = await wb.readSheet(sheet);
  const [h, ...rest] = rows; const ci = h.indexOf('Point Of Purchase Code');
  return { h, sheet, rows: rest.filter((r) => r.length).map((r) => { const x = h.map((_, c) => r[c] ?? null); if (k) x[ci] = x[ci] + '_' + k; return x; }) };
}
async function session(page, files) {
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(PACK_FILES)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, path.join(PACK, v));
  await page.setInputFiles('input[data-hist=sales]', files);
  await page.setInputFiles('input[data-hist=trade]', PACK_FILES.history.trade.map((f) => path.join(PACK, f)));
  await page.fill('#setFx', '50'); await page.selectOption('#setScale', '1'); await page.selectOption('#setPlanUnit', 'EU'); await page.selectOption('#setForwardMode', 'RATE');
  const t0 = Date.now();
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 300000 });
  const ms = Date.now() - t0;
  assert.match(await page.textContent('#loadStatus'), /complete/);
  return ms;
}
async function heapMB(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  await cdp.detach();
  return Math.round(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576);
}
const results = (page) => page.evaluate(() => window.SpendIQ.state.reg.list().map((r) => [r.uid, r.evaluation.result.netGP, r.evaluation.result.spend, r.evaluation.decision.action]));

before(async () => {
  mkdirSync(TMP, { recursive: true }); mkdirSync(OUT, { recursive: true });
  const all = await Promise.all([0, 1, 2, 3].map(replicatedSales));
  big = path.join(TMP, 'Weekly_Sales_History_4x.xlsx');
  writeFileSync(big, buildWorkbook([{ name: all[0].sheet, columns: all[0].h.map((header) => ({ header })), rows: all.flatMap((x) => x.rows) }]));
  parts = all.map((x, k) => { const f = path.join(TMP, `Weekly_Sales_History_part${k}.xlsx`); writeFileSync(f, buildWorkbook([{ name: x.sheet, columns: x.h.map((header) => ({ header })), rows: x.rows }])); return f; });
  report.largeFile = { rows: all.reduce((s, x) => s + x.rows.length, 0), bytes: readFileSync(big).length };
  browser = await chromium.launch();
});
after(async () => { writeFileSync(path.join(OUT, 'performance_security.json'), JSON.stringify(report, null, 1)); await browser.close(); });

let singleResults;
test('PS-01 large file: 4× synthetic history in one workbook loads within budget', async () => {
  const page = await browser.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(DIST);
  report.largeFile.heapBeforeMB = await heapMB(page);
  report.largeFile.loadMs = await session(page, [big]);
  report.largeFile.heapAfterMB = await heapMB(page);
  singleResults = await results(page);
  report.largeFile.parsedCells = await page.evaluate(() => ({ sales: window.SpendIQ.state.src.historyCounts.sales, volume: window.SpendIQ.state.src.history.volume.length, value: window.SpendIQ.state.src.history.value.length }));
  assert.equal(report.largeFile.parsedCells.sales, report.largeFile.rows, 'every row of the large file parsed');
  assert.equal(singleResults.length, 30); assert.deepEqual(errs, []);
  assert.ok(report.largeFile.loadMs < 120000, `load ${report.largeFile.loadMs} ms`);
  assert.ok(report.largeFile.heapAfterMB < 1024, `heap ${report.largeFile.heapAfterMB} MB`);
  await page.close();
});
test('PS-02 multi-file: the same history split in 4 workbooks gives identical results', async () => {
  const page = await browser.newPage(); await page.goto(DIST);
  report.multiFile = { files: parts.length, loadMs: await session(page, parts) };
  assert.deepEqual(await results(page), singleResults);
  await page.close();
});
test('PS-03 memory: 5 consecutive Load & Match cycles do not accumulate heap', async () => {
  const page = await browser.newPage(); await page.goto(DIST);
  const heaps = [];
  for (let i = 0; i < 5; i++) { await session(page, [path.join(PACK, PACK_FILES.history.sales[0])]); heaps.push(await heapMB(page)); }
  report.memoryCycles = heaps;
  assert.ok(heaps[4] - heaps[1] <= Math.max(25, heaps[1] * 0.2), `heap growth ${heaps.join(' → ')} MB`);
  await page.close();
});
test('PS-04 offline: network disabled; V2 load, approval and XLSX export work', async () => {
  const ctx = await browser.newContext({ offline: true, acceptDownloads: true });
  const external = [];
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (/^(file|data|blob):/.test(u)) return r.continue(); external.push(u); return r.abort(); });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(DIST);
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(V2_FILES)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, path.join(PACK_V2, v));
  for (const [k, list] of Object.entries(V2_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PACK_V2, f)));
  await page.fill('#setFx', String(GOLDEN.settings.fx)); await page.selectOption('#setScale', '1000'); await page.selectOption('#setForwardMode', 'QUALITATIVE');
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  await page.click('#resultsTable tr[data-uid="V2-P01"] [data-act=approve]');
  await page.click('[data-page=decision]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  const f = path.join(TMP, 'offline_export.xlsx'); await dl.saveAs(f);
  assert.ok(readFileSync(f).length > 2000);
  report.offline = { externalRequests: external, pageErrors: errs };
  assert.deepEqual(external, []); assert.deepEqual(errs, []);
  await ctx.close();
});
test('PS-05 egress: CDP network log over a full session shows only file:/data:/blob:; static scan clean', async () => {
  const page = await browser.newPage({ acceptDownloads: true });
  const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable');
  const seen = []; cdp.on('Network.requestWillBeSent', (e) => seen.push(e.request.url.slice(0, 40)));
  const ws = []; cdp.on('Network.webSocketCreated', (e) => ws.push(e.url));
  await page.goto(DIST);
  await session(page, [path.join(PACK, PACK_FILES.history.sales[0])]);
  await page.click('#resultsTable tr[data-uid="TEST-003"] [data-act=approve]');
  await page.click('[data-page=decision]');
  await Promise.all([page.waitForEvent('download'), page.click('#exportPlan')]);
  const leaving = seen.filter((u) => !/^(file|data|blob):/.test(u));
  const html = readFileSync(new URL(DIST)).toString();
  const apis = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB', 'serviceWorker', 'navigator.share', 'window.open('].filter((k) => html.includes(k));
  const urls = [...new Set(html.match(/https?:\/\/[^\s"'<>)]+/g) || [])].filter((u) => !/^http:\/\/(schemas\.openxmlformats\.org|purl\.org|www\.w3\.org)\//.test(u));
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  report.egress = { requestSchemes: [...new Set(seen.map((u) => u.split(':')[0]))], leaving, webSockets: ws, networkApisInBundle: apis, nonNamespaceUrls: urls, csp };
  assert.deepEqual(leaving, []); assert.deepEqual(ws, []); assert.deepEqual(apis, []); assert.deepEqual(urls, []);
  assert.match(csp, /default-src 'none'/); assert.match(csp, /connect-src 'none'/);
  await page.close();
});
test('PS-06 browser compatibility: engine recorded, required APIs present', async () => {
  const page = await browser.newPage(); await page.goto(DIST);
  report.browser = { engine: 'Chromium', version: browser.version(), apis: await page.evaluate(() => ({ DecompressionStream: typeof DecompressionStream === 'function', Blob: typeof Blob === 'function', TextDecoder: typeof TextDecoder === 'function', DOMParser: typeof DOMParser === 'function' })) };
  assert.ok(Object.values(report.browser.apis).every(Boolean));
  report.browser.notExecuted = 'Firefox and WebKit (Safari) engines are not installed in this environment; Edge shares the Chromium engine but was not run as a separate binary.';
  await page.close();
});
