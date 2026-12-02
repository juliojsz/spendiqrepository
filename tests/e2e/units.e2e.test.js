// Browser: P0 input-unit contract — V8 plan in bottles (Volume_Unit column) and the mandatory import unit for legacy plans.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, openApp, EVIDENCE } from '../helpers/browser.js';
import { ROOT, PACK } from '../helpers/node-xlsx.js';
import { PACK_FILES } from '../helpers/pack.js';

const U = path.join(ROOT, 'tests/fixtures/units');
let browser, page, errors;
before(async () => { browser = await chromium.launch(); ({ page, errors } = await openApp(browser)); });
after(async () => browser.close());

async function load(files, history, settings) {
  await page.click('[data-page=data]');
  for (const [k, v] of Object.entries(files)) await page.setInputFiles(`input[data-src=${k}]`, v);
  for (const [k, v] of Object.entries(history)) await page.setInputFiles(`input[data-hist=${k}]`, v);
  for (const [sel, v] of Object.entries(settings)) { const tag = await page.$eval(sel, (e) => e.tagName); tag === 'SELECT' ? await page.selectOption(sel, v) : await page.fill(sel, v); }
  await page.$eval('#loadStatus', (e) => { e.textContent = 'starting'; });
  await page.click('#loadBtn');
  await page.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  return page.textContent('#loadStatus');
}

test('UNITS-E2E-01 legacy plan without Volume_Unit is rejected until the import unit is selected', async () => {
  const files = Object.fromEntries(Object.entries(PACK_FILES).filter(([k]) => k !== 'history').map(([k, v]) => [k, path.join(PACK, v)]));
  const status = await load(files, {}, { '#setFx': '50', '#setScale': '1', '#setPlanUnit': '' });
  assert.match(status, /failed/i);
  assert.match(await page.textContent('#issues'), /no Volume_Unit[\s\S]*Plan volume unit/);
  errors.length = 0;
});
test('UNITS-E2E-02 V8 plan in bottles: 1,397 bottles × 700 ml → 108.66 EU, expected 141.25 EU, lineage shown', async () => {
  const files = { planning: path.join(U, 'Units_Promo_Plan_V8.xlsx'), sku: path.join(U, 'Units_SKU_Mapping.xlsx'), cogs: path.join(U, 'Units_COGS_Master.xlsx'), price: path.join(U, 'Units_Price_Master.xlsx'), guideline: path.join(U, 'Units_Guideline.xlsx'), customer: path.join(U, 'Units_Customer_Master.xlsx') };
  await page.goto(page.url()); // fresh session
  const status = await load(files, { volume: [path.join(U, 'Units_Weekly_Depletion.xlsx')], value: [path.join(U, 'Units_GSV_NSV.xlsx')], trade: [path.join(U, 'Units_Trade_Spend.xlsx')] }, { '#setFx': '60', '#setScale': '1', '#setPlanUnit': '' });
  assert.match(status, /complete/);
  const cells = await page.$$eval('#resultsTable tr[data-uid="UNIT-001"] td', (t) => t.map((c) => c.textContent.trim()));
  assert.ok(cells.includes('109'), `baseline EU shown rounded: ${cells.join(' | ')}`);
  assert.ok(cells.includes('141'));
  await page.click('#resultsTable tr[data-uid="UNIT-001"] [data-act=plan]');
  await page.waitForTimeout(300);
  assert.equal(await page.inputValue('#labBase'), '108.65555555555555');
  const kpis = await page.textContent('#labKpis');
  assert.match(kpis, /1,397 bottles × 700 ml ÷ 9000 = 108\.6556 EU/);
  assert.match(kpis, /Volume_Unit "Bottles"/);
  assert.match(await page.textContent('#labMasters'), /Plan volume \(raw → EU\)[\s\S]*1,397 bottles/);
  await page.screenshot({ path: path.join(EVIDENCE, 'screenshots', '07_units_bottles_lineage.png'), fullPage: true });
  assert.deepEqual(errors, []);
});
