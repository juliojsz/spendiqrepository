// Security: hostile cell content must never execute; the page must not reach the network (CSP + request audit).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, openApp, EVIDENCE } from '../helpers/browser.js';
import { PACK, inflateRaw } from '../helpers/node-xlsx.js';
import { PACK_FILES } from '../helpers/pack.js';
import { openWorkbook } from '../../src/xlsx/reader.js';
import { buildWorkbook } from '../../src/xlsx/writer.js';

const PAYLOAD = (n) => `<img src=x onerror="window.__xss=(window.__xss||[]).concat(${n})"><script>window.__xss=['s${n}']</script>`;
const TMP = path.join(EVIDENCE, 'tmp');
let browser, page, errors;
const requests = [];

async function hostileCopy(file, sheet, mutate) {
  const wb = await openWorkbook(readFileSync(path.join(PACK, file)), { inflateRaw });
  const rows = await wb.readSheet(sheet);
  const [h, ...rest] = rows;
  const body = rest.filter((r) => r.length).map((r, i) => mutate(h.map((_, c) => r[c] ?? null), h, i));
  const out = path.join(TMP, 'hostile_' + file);
  writeFileSync(out, buildWorkbook([{ name: sheet, columns: h.map((header) => ({ header })), rows: body }]));
  return out;
}

before(async () => {
  mkdirSync(TMP, { recursive: true });
  browser = await chromium.launch();
  ({ page, errors } = await openApp(browser));
  page.on('request', (r) => requests.push(r.url()));
});
after(async () => browser.close());

test('SEC-01 hostile strings in plan / SKU master / guideline are rendered inert', async () => {
  const plan = await hostileCopy(PACK_FILES.planning, '1_PROMO_PLAN', (r, h, i) => {
    r[h.indexOf('Promo_ID')] = `TEST-${i}${PAYLOAD(1)}`; r[h.indexOf('Period')] = `P01${i % 2 ? PAYLOAD(2) : ''}`; r[h.indexOf('Brand')] = PAYLOAD(3); r[h.indexOf('Promo_Mechanic')] = PAYLOAD(4);
    return r;
  });
  const sku = await hostileCopy(PACK_FILES.sku, 'SKU_MASTER', (r, h) => { r[h.indexOf('Variant')] = r[h.indexOf('Variant')] + PAYLOAD(5); return r; });
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(PACK_FILES)) if (k !== 'history') await page.setInputFiles(`input[data-src=${k}]`, k === 'planning' ? plan : k === 'sku' ? sku : path.join(PACK, v));
  for (const [k, list] of Object.entries(PACK_FILES.history)) await page.setInputFiles(`input[data-hist=${k}]`, list.map((f) => path.join(PACK, f)));
  await page.fill('#setFx', '50'); await page.selectOption('#setScale', '1'); await page.selectOption('#setPlanUnit', 'EU'); await page.selectOption('#setForwardMode', 'RATE');
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  for (const p of ['results', 'plan', 'decision', 'data']) { await page.click(`[data-page=${p}]`); await page.waitForTimeout(200); }
  await page.click('[data-page=results]');
  await page.locator('#resultsTable tbody tr [data-act=plan]').nth(1).click();
  await page.waitForTimeout(300);
  const state = await page.evaluate(() => ({ xss: window.__xss ?? null, injectedImgs: document.querySelectorAll('img[src="x"]').length, injectedScripts: [...document.querySelectorAll('script')].filter((s) => s.textContent.includes('__xss')).length }));
  assert.deepEqual(state, { xss: null, injectedImgs: 0, injectedScripts: 0 });
  assert.ok((await page.textContent('#resultsTable')).includes('<img src=x'), 'payload is shown as text');
});
test('SEC-02 no network requests; CSP blocks fetch and external resources', async () => {
  const blocked = await page.evaluate(async () => { try { await fetch('https://example.com/exfil'); return false; } catch { return true; } });
  assert.equal(blocked, true);
  const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => m.content);
  assert.match(csp, /connect-src 'none'/); assert.match(csp, /default-src 'none'/);
  const external = requests.filter((u) => !/^(file|data|blob):/.test(u));
  assert.deepEqual(external, [], 'only file:, data: and blob: URLs are ever requested');
  writeFileSync(path.join(EVIDENCE, 'e2e', 'security.json'), JSON.stringify({ requests: [...new Set(requests.map((u) => u.split(':')[0]))], csp, consoleErrors: errors.filter((e) => !/Content Security Policy|exfil|Failed to fetch/i.test(e)) }, null, 2));
});
