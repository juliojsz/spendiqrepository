// Re-runs the original V25 build (legacy/SpendIQ_V25.html) against the synthetic pack and stores its
// Simulation Results table as a characterization snapshot: evidence/legacy/legacy_run.json
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '../helpers/browser.js';
import { ROOT, PACK } from '../helpers/node-xlsx.js';

const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1500, height: 1000 } });
const errs = [];
pg.on('pageerror', (e) => errs.push('pageerror ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
pg.on('dialog', (d) => { errs.push('dialog ' + d.message()); d.dismiss(); });
await pg.goto('file://' + path.join(ROOT, 'legacy/SpendIQ_V25.html'));
await pg.click('[data-page=data]');
const m = { planning: 'Promo_Planning_Synthetic', sku: 'SKU_Master_Synthetic', cogs: 'COGS_Master_Synthetic', price: 'Price_Master_Synthetic', guideline: 'Promo_Guideline_Synthetic', customer: 'Customer_Channel_Master_Synthetic' };
for (const [k, v] of Object.entries(m)) await pg.setInputFiles(`input[data-src=${k}]`, path.join(PACK, v + '.xlsx'));
await pg.setInputFiles('#v19VolInput', path.join(PACK, 'Weekly_Depletions_Synthetic.xlsx'));
await pg.setInputFiles('#v19TsInput', path.join(PACK, 'Trade_Spend_Synthetic.xlsx'));
await pg.setInputFiles('#v19ValInput', path.join(PACK, 'GSV_NSV_Synthetic.xlsx'));
await pg.selectOption('#v25Scale', '1');
for (const [s, v] of [['#v22Fx', '50'], ['#v22Funding', '100']]) { await pg.fill(s, v); await pg.$eval(s, (e) => e.dispatchEvent(new Event('change', { bubbles: true }))); }
const t0 = Date.now();
await pg.click('#v16Load');
await pg.waitForFunction(() => /complete|Ready|failed/i.test(document.querySelector('#v16LoadStatus')?.textContent || ''), null, { timeout: 300000 });
const rows = await pg.$$eval('#v16ResultsBody tr', (t) => t.map((r) => [...r.cells].slice(0, 12).map((c) => c.textContent.trim())));
mkdirSync(path.join(ROOT, 'evidence/legacy'), { recursive: true });
writeFileSync(path.join(ROOT, 'evidence/legacy/legacy_run.json'), JSON.stringify({ loadMs: Date.now() - t0, rows, errs }, null, 1));
await pg.screenshot({ path: path.join(ROOT, 'evidence/legacy/legacy_results.png') });
console.log(`legacy rows ${rows.length}, errors ${errs.length}`);
await b.close();
