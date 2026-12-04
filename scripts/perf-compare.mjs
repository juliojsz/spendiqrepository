// RC1 vs RC2 performance under identical synthetic workloads (Chromium, same machine, same session).
// Usage: node scripts/perf-compare.mjs <RC1.html> <RC2.html> [runs=3]  → evidence/rc2/performance_rc1_vs_rc2.json
// Timings are measured in-page with performance.now() around synchronous UI work, plus wall-clock for Load & Match.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from '../tests/helpers/browser.js';
import { ROOT, PACK } from '../tests/helpers/node-xlsx.js';
import { PACK_FILES } from '../tests/helpers/pack.js';
import { PILOT_IN, PILOT_FILES } from '../tests/helpers/pack_rc2.js';

const [rc1, rc2, runsArg] = process.argv.slice(2);
const RUNS = Number(runsArg || 3);
const BIG = path.join(ROOT, 'evidence/tmp/Weekly_Sales_History_4x.xlsx');
const WORKLOADS = {
  pilot: { label: 'RC2 pilot pack (57 promotions, 2 history files)', dir: PILOT_IN, files: PILOT_FILES, settings: { fx: '58', funding: '50', scale: '1000', planUnit: '', fwd: 'QUALITATIVE' } },
  large: { label: 'Pack V1 masters + 4× history in one workbook (224,640 rows, 182 MB)', dir: PACK, files: { ...PACK_FILES, history: { sales: [BIG], trade: PACK_FILES.history.trade } }, settings: { fx: '50', funding: '100', scale: '1', planUnit: 'EU', fwd: 'RATE' } },
};
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };

async function session(browser, html, w) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const t0 = Date.now(); await page.goto('file://' + path.resolve(html)); const initialLoadMs = Date.now() - t0;
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(w.files)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, path.join(w.dir, v));
  for (const [k, list] of Object.entries(w.files.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => (path.isAbsolute(f) ? f : path.join(w.dir, f))));
  await page.fill('#setFx', w.settings.fx); await page.fill('#setFunding', w.settings.funding); await page.selectOption('#setScale', w.settings.scale);
  await page.selectOption('#setPlanUnit', w.settings.planUnit); await page.selectOption('#setForwardMode', w.settings.fwd);
  const lm = async () => { await page.click('[data-page=data]'); await page.$eval('#loadStatus', (e) => { e.textContent = 'x'; }); const t = Date.now(); await page.click('#loadBtn'); await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 300000 }); return Date.now() - t; };
  const loadMatchMs = await lm();
  const rows = await page.$$eval('#resultsTable tbody tr', (t) => t.length);
  // scenario slider: 30 synchronous re-evaluations of the lab
  await page.click('#resultsTable tbody tr [data-act=plan]');
  const sliderMs = await page.evaluate(() => { const el = document.querySelector('#labDiscount'), out = []; for (let i = 0; i < 30; i++) { el.value = 5 + i % 20; const t = performance.now(); el.dispatchEvent(new Event('input', { bubbles: true })); out.push(performance.now() - t); } out.sort((a, b) => a - b); return out[15]; });
  await page.click('[data-page=results]');
  const filterMs = await page.evaluate(() => { const s = document.querySelector('#fltDecision'), v = [...s.options].map((o) => o.value).find((x) => x); const t = performance.now(); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); const d = performance.now() - t; s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); return d; });
  const sortMs = await page.evaluate(() => { const th = document.querySelector('#resultsTable th[data-sort=netGP]'); if (!th) return null; const t = performance.now(); th.click(); return performance.now() - t; });
  // decide every compliant row (no dialog), then time Decision Home rendering and the XLSX export
  const approvals = await page.evaluate(() => { let n = 0; for (const b of [...document.querySelectorAll('#resultsTable [data-act=approve]')]) { const tr = b.closest('tr'); if (!b.disabled && b.textContent === 'Approve' && tr.textContent.includes('APPROVE')) { b.click(); n++; } } return n; });
  const decisionHomeMs = await page.evaluate(() => { const t = performance.now(); document.querySelector('[data-page=decision]').click(); return performance.now() - t; });
  const exportMs = await page.evaluate(() => { const b = document.querySelector('#exportPlan'); if (b.disabled) return null; const t = performance.now(); b.click(); return performance.now() - t; });
  // stability: repeated Load & Match must not duplicate rows or handlers
  const reg0 = await page.evaluate(() => window.SpendIQ.state.reg.list().length);
  const repeatMs = []; for (let i = 0; i < 3; i++) repeatMs.push(await lm());
  const reg1 = await page.evaluate(() => window.SpendIQ.state.reg.list().length), rows1 = await page.$$eval('#resultsTable tbody tr', (t) => t.length);
  const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('Performance.enable');
  const heapMB = Math.round((await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576);
  const listeners = (await cdp.send('DOMDebugger.getEventListeners', { objectId: (await cdp.send('Runtime.evaluate', { expression: 'document' })).result.objectId })).listeners.length;
  await page.close();
  return { initialLoadMs, loadMatchMs, rows, sliderMs, filterMs, sortMs, approvals, decisionHomeMs, exportMs, repeatLoadMatchMs: repeatMs, registryBefore: reg0, registryAfter: reg1, rowsAfterRepeats: rows1, heapMB, documentListeners: listeners };
}

const browser = await chromium.launch();
const out = { executedUtc: new Date().toISOString(), environment: { os: `${os.type()} ${os.release()}`, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model, memGB: Math.round(os.totalmem() / 2 ** 30), node: process.version, chromium: browser.version() }, runs: RUNS, workloads: {} };
for (const [id, w] of Object.entries(WORKLOADS)) {
  if (id === 'large' && !existsSync(BIG)) { out.workloads[id] = { label: w.label, skipped: 'large file missing: run tests/e2e/zz_performance_security.e2e.test.js first' }; continue; }
  const res = { RC1: [], RC2: [] };
  for (let r = 0; r < RUNS; r++) for (const [name, html] of [['RC1', rc1], ['RC2', rc2]]) res[name].push(await session(browser, html, w));
  const summary = {};
  for (const name of ['RC1', 'RC2']) {
    const keys = ['initialLoadMs', 'loadMatchMs', 'sliderMs', 'filterMs', 'sortMs', 'decisionHomeMs', 'exportMs', 'heapMB'];
    summary[name] = Object.fromEntries(keys.map((k) => [k, res[name].every((x) => x[k] == null) ? null : Math.round(median(res[name].map((x) => x[k])) * 100) / 100]));
    summary[name].stable = res[name].every((x) => x.registryBefore === x.registryAfter && x.rowsAfterRepeats === x.rows);
    summary[name].documentListeners = res[name].map((x) => x.documentListeners);
  }
  out.workloads[id] = { label: w.label, summary, raw: res };
  console.log(id, JSON.stringify(summary));
}
await browser.close();
mkdirSync(path.join(ROOT, 'evidence/rc2'), { recursive: true });
writeFileSync(path.join(ROOT, 'evidence/rc2/performance_rc1_vs_rc2.json'), JSON.stringify(out, null, 1));
