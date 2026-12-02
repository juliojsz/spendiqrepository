import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { ROOT, PACK } from './node-xlsx.js';
import { PACK_FILES } from './pack.js';

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* fall back to the preinstalled global copy */ }
  const g = execSync('npm root -g').toString().trim();
  return createRequire(path.join(g, '/'))('playwright');
}
export const { chromium } = loadPlaywright();
export const DIST = 'file://' + (process.env.SPENDIQ_HTML ? path.resolve(process.env.SPENDIQ_HTML) : path.join(ROOT, 'dist/SpendIQ.html'));
export const EVIDENCE = path.join(ROOT, 'evidence');

/** Opens the built app and collects console errors / page errors. */
export async function openApp(browser, { viewport = { width: 1500, height: 1000 } } = {}) {
  const page = await browser.newPage({ viewport, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await page.goto(DIST);
  return { page, errors };
}

/** Selects the synthetic pack per README settings and runs Load & Match. */
export async function loadPackInUi(page, { withMemory = true } = {}) {
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(PACK_FILES)) {
    if (k === 'history' || (k === 'memory' && !withMemory)) continue;
    await page.setInputFiles(`input[data-src=${k}]`, path.join(PACK, v));
  }
  for (const [k, list] of Object.entries(PACK_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PACK, f)));
  await page.fill('#setFx', '50');
  await page.fill('#setFunding', '100');
  await page.selectOption('#setScale', '1');
  await page.selectOption('#setCaseUnit', 'PHYSICAL');
  await page.selectOption('#setPlanUnit', 'EU'); // synthetic pack: Baseline_Units are EU (9 L packs)
  await page.selectOption('#setForwardMode', 'RATE'); // synthetic pack: numeric giveback rate
  await page.$eval('#loadStatus', (e) => { e.textContent = 'starting'; });
  const t0 = Date.now();
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 180000 });
  return Date.now() - t0;
}
export const rowsOf = (page) => page.$$eval('#resultsTable tbody tr', (trs) => trs.map((tr) => ({ uid: tr.dataset.uid, cells: [...tr.cells].map((c) => c.textContent.trim()) })));
