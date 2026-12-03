// Decision experience: lab spend preservation, feasibility without evidence, break-even explainability,
// confidence panel, readiness coverage, no negative-zero labels, chart annotations, portfolio separation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, openApp, loadPackInUi, EVIDENCE } from '../helpers/browser.js';

let browser, page, errors;
before(async () => { browser = await chromium.launch(); ({ page, errors } = await openApp(browser)); await loadPackInUi(page); });
after(async () => browser.close());
const text = () => page.evaluate(() => document.body.innerText);

test('EXP-01 opening an existing promotion preserves Commercial Planned Spend and shows the spend reconciliation', async () => {
  await page.click('#resultsTable tr[data-uid="TEST-003"] [data-act=plan]');
  await page.waitForTimeout(200);
  assert.match(await page.textContent('#labKpis'), /planned \$13,000/);
  assert.match(await page.textContent('#labSpendRec'), /Commercial planned spend\s*\$13,000/);
  await page.$eval('#labDiscount', (e) => { e.value = 12; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.match(await page.textContent('#labKpis'), /planned \$13,000/, 'planned spend kept while levers move');
  assert.match(await page.textContent('#labSpendRec'), /Discount depth/);
});
test('EXP-02 break-even explained reconciles with the engine (net GP at break-even = $0)', async () => {
  const be = await page.textContent('#labBreakEven');
  assert.match(be, /Basic break-even uplift/); assert.match(be, /Risk-adjusted break-even uplift/);
  assert.match(be, /net GP recomputed by the engine at that uplift = \$0(\.00)?/);
});
test('EXP-03 no evidence: feasibility table + annotated chart, no fabricated curve', async () => {
  await page.click('[data-page=results]');
  await page.click('#resultsTable tr[data-uid="TEST-007"] [data-act=plan]');
  await page.waitForTimeout(200);
  const f = await page.textContent('#labFeasibility');
  assert.match(f, /Financial feasibility, not predicted demand/); assert.match(f, /no response curve is drawn or assumed/); assert.match(f, /vs habitual/);
  assert.match(await page.textContent('#labResponse'), /Financial feasibility only — no observed response evidence/);
  assert.match(await page.textContent('#labResponse'), /above the chart from/);
  assert.equal(await page.$$eval('#labResponse circle[r="6"]', (c) => c.length), 0, 'no observed points drawn');
  await page.locator('#labFeasibility').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(EVIDENCE, 'screenshots', '08_feasibility_breakeven_confidence.png'), fullPage: true });
});
test('EXP-04 economics confidence panel separates tier from reliability', async () => {
  const c = await page.textContent('#labConfidence');
  assert.match(c, /Source tier T1 SKU×Channel · reliability HIGH/); assert.match(c, /Top customer share of EU/); assert.match(c, /Cells in the current price regime/);
});
test('EXP-05 data readiness reports promotions, planned spend, SKUs, channels and categorized causes', async () => {
  await page.click('[data-page=results]');
  const d = await page.textContent('#resultsDiag');
  assert.match(d, /Promotions with full economics\s*21 \/ 30/); assert.match(d, /Planned spend covered/); assert.match(d, /SKUs covered/); assert.match(d, /Channels covered/);
  assert.match(d, /Missing record/); assert.match(d, /Not a priced promotion/);
});
test('EXP-06 no negative-zero labels anywhere (results, lab, decision home)', async () => {
  for (const p of ['results', 'plan', 'decision']) { await page.click(`[data-page=${p}]`); await page.waitForTimeout(150); const t = await text(); assert.ok(!/−\$0(?![.,\d])|-0\.0+%|-0\.00x/.test(t), `${p}: negative zero found`); }
});
test('EXP-07 absolute and marginal (habitual) outcomes are not pooled into one iROI', async () => {
  await page.click('[data-page=results]');
  await page.click('#resultsTable tr[data-uid="TEST-003"] [data-act=approve]');
  await page.click('#resultsTable tr[data-uid="TEST-008"] [data-act=plan]');
  await page.selectOption('#labMode', 'B'); await page.fill('#labCf', '15'); await page.dispatchEvent('#labCf', 'change');
  await page.$eval('#labDiscount', (e) => { e.value = 10; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#labUplift', (e) => { e.value = 5; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#labApprove');
  if (await page.$eval('#overrideModal', (m) => !m.hidden)) await page.click('#ovConfirm');
  await page.click('[data-page=decision]');
  const k = await page.textContent('#decisionKpis');
  assert.match(k, /absolute \| marginal/); assert.match(k, /not pooled/);
  assert.deepEqual(errors, []);
});
