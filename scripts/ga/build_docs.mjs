// Renders the Spanish user documentation (docs_src/ga/*.html) to PDF with Chromium and checks the result (pdfinfo, text extraction).
// Usage: node scripts/ga/build_docs.mjs <out_dir> [name...]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../tests/helpers/browser.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.argv[2] || 'docs_out'); mkdirSync(OUT, { recursive: true });
const DOCS = [
  ['quick_start', 'SpendIQ_1.0_Quick_Start.pdf', 'SpendIQ 1.0 — Quick Start'],
  ['commercial_guide', 'SpendIQ_1.0_Commercial_User_Guide.pdf', 'SpendIQ 1.0 — Commercial User Guide'],
  ['technical_manual', 'SpendIQ_1.0_RGM_Technical_Manual.pdf', 'SpendIQ 1.0 — RGM Technical Manual'],
].filter(([id]) => process.argv.length < 4 || process.argv.slice(3).includes(id));
const b = await chromium.launch();
const report = [];
for (const [id, file, title] of DOCS) {
  const page = await b.newPage();
  const errs = []; page.on('requestfailed', (r) => errs.push(r.url())); page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file://' + path.join(root, 'docs_src/ga', id + '.html'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const missingImg = await page.$$eval('img', (is) => is.filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src));
  const out = path.join(OUT, file);
  await page.pdf({ path: out, format: 'A4', printBackground: true, displayHeaderFooter: true, preferCSSPageSize: true,
    headerTemplate: `<div style="font-size:7px;width:100%;padding:0 16mm;color:#8a94a6;font-family:Inter,sans-serif;display:flex;justify-content:space-between"><span>${title}</span><span>SpendIQ 1.0.0 · datos de ejemplo ficticios</span></div>`,
    footerTemplate: '<div style="font-size:7px;width:100%;padding:0 16mm;color:#8a94a6;font-family:Inter,sans-serif;text-align:right">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' });
  await page.close();
  const info = execFileSync('pdfinfo', [out]).toString();
  const pages = Number(info.match(/Pages:\s+(\d+)/)[1]);
  const text = execFileSync('pdftotext', ['-layout', out, '-']).toString();
  const fonts = execFileSync('pdffonts', [out]).toString().split('\n').slice(2).filter(Boolean).map((l) => l.split(/\s+/)[0]);
  report.push({ file, pages, bytes: info.match(/File size:\s+(\d+)/)?.[1], textChars: text.length, fontsEmbedded: fonts, missingImages: missingImg, loadErrors: errs });
  console.log(`${file}: ${pages} pages, ${text.length} text chars, missing images ${missingImg.length}, errors ${errs.length}`);
}
await b.close();
writeFileSync(path.join(OUT, 'docs_build_report.json'), JSON.stringify(report, null, 1));
