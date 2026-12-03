// Runs every suite, stores raw TAP logs under evidence/test-logs/, and regenerates TEST_REPORT.md from them.
// Nothing in the results table is hand-written: each row is a TAP line from an actual execution.
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logs = path.join(root, 'evidence/test-logs');
mkdirSync(logs, { recursive: true });
const run = (cmd, args) => { const t = Date.now(); const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 64e6 }); return { out: (r.stdout || '') + (r.stderr || ''), code: r.status, ms: Date.now() - t }; };

const build = run('node', ['scripts/build.mjs']);
writeFileSync(path.join(logs, 'build.log'), build.out);
const suites = [
  { id: 'UNIT', label: 'Unit (engine, parsers, governance, policy, xlsx)', glob: 'tests/unit/*.test.js' },
  { id: 'INT', label: 'Integration (real synthetic workbooks, export, V25 regression)', glob: 'tests/integration/*.test.js' },
  { id: 'E2E', label: 'Browser E2E (Chromium/Playwright, dist/SpendIQ.html, PromoIQ V26.2)', glob: 'tests/e2e/*.test.js', serial: true },
];
const rows = [], summary = [];
for (const s of suites) {
  const r = run('node', ['--test', '--test-reporter=tap', ...(s.serial ? ['--test-concurrency=1'] : []), s.glob]);
  const file = `${s.id.toLowerCase()}.tap`;
  writeFileSync(path.join(logs, file), r.out);
  let pass = 0, fail = 0, n = 0;
  const lines = r.out.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^ {4}(not ok|ok) \d+ - (.*)$/) || lines[i].match(/^(not ok|ok) \d+ - (?!tests\/)(.*)$/);
    if (!m) continue;
    const name = m[2].replace(/ # .*$/, '');
    if (/\.test\.js$/.test(name)) continue;
    const ok = m[1] === 'ok';
    let err = '';
    if (!ok) for (let j = i + 1; j < Math.min(lines.length, i + 30); j++) { const e = lines[j].match(/error: '?(.*?)'?$/); if (e) { err = e[1]; break; } }
    n++; ok ? pass++ : fail++;
    rows.push({ id: `${s.id}-${String(n).padStart(3, '0')}`, suite: s.id, name, result: ok ? 'PASS' : 'FAIL', evidence: `evidence/test-logs/${file}`, err });
  }
  summary.push({ ...s, pass, fail, exit: r.code, ms: r.ms });
}
const oracle = run('python3', ['-I', 'tests/oracle/verify_export.py']);
writeFileSync(path.join(logs, 'oracle.log'), oracle.out);
const orep = JSON.parse(readFileSync(path.join(root, 'evidence/oracle/oracle_report.json'), 'utf8'));
summary.push({ id: 'ORACLE', label: 'Independent Python/openpyxl verification of exported XLSX (V1 Expected_Results, V2 expected_golden.json)', pass: orep.checks - orep.failed, fail: orep.failed, exit: oracle.code, ms: oracle.ms });
const genRun = run('python3', ['-I', 'tests/oracle/verify_generator.py']);
writeFileSync(path.join(logs, 'generator.log'), genRun.out);
const grep = JSON.parse(readFileSync(path.join(root, 'evidence/release/generator_reproducibility.json'), 'utf8'));
const gw = Object.values(grep.workbooks_identical_cell_by_cell);
summary.push({ id: 'GENERATOR', label: 'Synthetic generators reproduce all fixtures cell by cell (Pack V1 generate.py seed 731; Pack V2 generate_v2.py + generate_promoiq_actuals.py)', pass: gw.filter(Boolean).length + (grep.manifest_identical ? 1 : 0), fail: gw.filter((x) => !x).length + (grep.manifest_identical ? 0 : 1), exit: genRun.code, ms: genRun.ms });
const metrics = JSON.parse(readFileSync(path.join(root, 'evidence/e2e/metrics.json'), 'utf8'));
const now = new Date().toISOString();
const tpl = readFileSync(path.join(root, 'TEST_REPORT.md'), 'utf8');
const gen = `<!-- AUTO:BEGIN (scripts/test-report.mjs — do not edit by hand) -->
Generated ${now} · Node ${process.version} · build: ${build.out.trim()}

| Suite | Scope | Pass | Fail | Exit | Duration |
|---|---|---:|---:|---:|---:|
${summary.map((s) => `| ${s.id} | ${s.label} | ${s.pass} | ${s.fail} | ${s.exit} | ${(s.ms / 1000).toFixed(1)} s |`).join('\n')}

Browser metrics (E2E-02): Load & Match ${metrics.loadMs} ms for the full synthetic pack (4.4 MB, 109k history rows); JS heap ${metrics.heapMB} MB; SpendIQ console errors: ${metrics.consoleErrors.length}. PromoIQ pre-existing page errors on open (not caused by SpendIQ): ${(metrics.promoiqPreexistingErrors || []).length}.

### Test case results

| ID | Test (expected behaviour) | Obtained | Evidence |
|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.name.replace(/\|/g, '\\|')} | ${r.result}${r.err ? ': ' + r.err.replace(/\|/g, '\\|').slice(0, 160) : ''} | ${r.evidence} |`).join('\n')}
<!-- AUTO:END -->`;
// ---------------------------------------------------------------- release certification gates (computed, never hand-written)
const J = (f) => { try { return JSON.parse(readFileSync(path.join(root, f), 'utf8')); } catch { return null; } };
const byPrefix = (...pre) => rows.filter((r) => pre.some((p) => r.name.startsWith(p)));
const verdict = (rs) => (!rs.length ? 'NOT EXECUTED' : rs.every((r) => r.result === 'PASS') ? 'PASS' : 'FAIL');
const cnt = (rs) => `${rs.filter((r) => r.result === 'PASS').length}/${rs.length} tests`;
const golden = J('evidence/certification/golden_comparison.json'), cl = J('evidence/certification/closed_loop.json'), ps = J('evidence/certification/performance_security.json');
const gate = (id, name, rs, extra = '', ev = '') => ({ id, name, status: verdict(rs), evidence: `${cnt(rs)}${extra ? ' · ' + extra : ''}${ev ? ' · ' + ev : ''}` });
const gates = [
  gate('G01', 'Financial certification — golden datasets (units, FX, scale, funding, GSV, NSV, COGS, spend, GP, iROI, break-even, forward buying, cannibalization)', byPrefix('CERT-FIN-0', 'CERT-FIN-1'), golden ? `${golden.comparisons} golden comparisons, ${golden.failed} failed` : '', 'evidence/certification/golden_comparison.json'),
  gate('G02', 'Portfolio aggregation and counterfactual consistency', byPrefix('CERT-FIN-08', 'PORT-'), '', 'tests/integration/certification.test.js'),
  gate('G03', 'Optimization modes A / B / C / D (no fabricated evidence)', byPrefix('CERT-ANA-01', 'CERT-E2E-08'), '', 'golden modes + lab in browser'),
  gate('G04', 'Evidence eligibility, habitual promotion, confidence classification, counterfactual selection, financial sensitivity', byPrefix('CERT-ANA-0', 'CONF-', 'SENS-', 'BE-')),
  gate('G05', 'Regression: V1 oracle 30/30, V25 regression, legacy ↔ consolidated history equivalence, unit contract', byPrefix('ORACLE', 'REG', 'ARCH-EQ', 'UNITS-', 'P0-UNITS')),
  gate('G06', 'Functional E2E: imports, scenarios, navigation, approvals, overrides, tests, rejection, editing, stale invalidation, Decision Home, XLSX export', byPrefix('CERT-E2E-', 'E2E-'), '', 'evidence/certification/*.png, evidence/e2e/'),
  gate('G07', 'Closed loop — SpendIQ Approved Plan export ingested by PromoIQ V26.2', byPrefix('CL-01', 'E2E-13')),
  gate('G08', 'Closed loop — PromoIQ measurement of synthetic actuals (spend, baseline, incremental volume)', byPrefix('CL-02'), cl ? `spend exact; net incremental EU deviation ${(cl.netEUDeviation * 100).toFixed(1)}% vs designed; baseline max deviation ${(cl.maxBaselineDeviation * 100).toFixed(2)}%` : '', 'evidence/certification/closed_loop.json'),
  { id: 'G09', name: 'Closed loop — PromoIQ realized economics (realized / persistent iROI) on synthetic actuals', status: cl?.PIQ_EXT_01 ? (cl.PIQ_EXT_01.episodeEconomicsReady.some(Boolean) ? 'PASS' : 'FAIL') : 'NOT EXECUTED', evidence: cl?.PIQ_EXT_01 ? `PIQ-EXT-01 (PromoIQ defect, not modified): ${cl.PIQ_EXT_01.postWeeksWithEconomics}/${cl.PIQ_EXT_01.postWeeks} post-promo weeks with GSV/NSV after PromoIQ scope filter; exported Realized iROI ${cl.PIQ_EXT_01.exportedRealized} with Confidence ${cl.PIQ_EXT_01.exportedConfidence} · evidence/certification/closed_loop.json` : '' },
  gate('G10', 'Closed loop — Promo Memory ingestion into SpendIQ (unmeasured economics stay N.A.)', byPrefix('CL-03', 'CL-04', 'CL-05')),
  gate('G11', 'Performance — large file, multi-file, memory', byPrefix('PS-01', 'PS-02', 'PS-03', 'PERF-'), ps ? `${ps.largeFile.rows.toLocaleString('en-US')} rows / ${(ps.largeFile.bytes / 1048576).toFixed(0)} MB in ${(ps.largeFile.loadMs / 1000).toFixed(1)} s, heap ${ps.largeFile.heapAfterMB} MB; ${ps.multiFile.files} files identical; heap over 5 cycles ${ps.memoryCycles.join('→')} MB` : '', 'evidence/certification/performance_security.json'),
  gate('G12', 'Security — offline operation, no transmission of uploaded data (CDP network log, CSP, static scan), XSS', byPrefix('PS-04', 'PS-05', 'SEC-'), ps ? `request schemes: ${ps.egress.requestSchemes.join(', ')}; network APIs in bundle: ${ps.egress.networkApisInBundle.length}` : ''),
  { ...gate('G13', 'Browser compatibility — Chromium', byPrefix('PS-06')), evidence: ps ? `Chromium ${ps.browser.version} · ${cnt(byPrefix('PS-06'))}` : '' },
  { id: 'G14', name: 'Browser compatibility — Microsoft Edge, Firefox, Safari', status: 'NOT EXECUTED', evidence: ps?.browser?.notExecuted || 'engines not installed' },
  { id: 'G15', name: 'Independent Python oracle on exported XLSX (V1 + V2) and generator reproducibility (V1 + V2)', status: summary.filter((x) => ['ORACLE', 'GENERATOR'].includes(x.id)).every((x) => !x.fail && !x.exit) ? 'PASS' : 'FAIL', evidence: summary.filter((x) => ['ORACLE', 'GENERATOR'].includes(x.id)).map((x) => `${x.id} ${x.pass} pass / ${x.fail} fail`).join(' · ') + ' · evidence/oracle/oracle_report.json, evidence/release/generator_reproducibility.json' },
  { id: 'G16', name: 'Critical and high-severity defects resolved', status: verdict(byPrefix('CERT-FIN-10', 'CERT-FIN-01', 'CL-04')) === 'PASS' ? 'PASS' : 'FAIL', evidence: 'SpendIQ: DEF-24 (high), DEF-26 (high), DEF-27 (medium) fixed with regression tests; open external: PIQ-EXT-01 (PromoIQ, not authorized to modify) — see CHANGELOG' },
  { id: 'G17', name: 'Release artifact: extracted package verified (manifest, byte-identical rebuild, tests from package)', status: 'PENDING', evidence: 'set by scripts/package.mjs --verify · evidence/release/artifact_verification.json' },
  { id: 'G18', name: 'V24 regression and Master Build §31 traceability', status: 'NOT EXECUTED', evidence: 'SpendIQ_V24.html and MASTER_BUILD_V25.txt not provided (KNOWN_LIMITATIONS)' },
  { id: 'G19', name: 'Corporate validation on real data and business sign-off', status: 'NOT EXECUTED', evidence: 'out of scope of synthetic certification; CORPORATE_VALIDATION_CHECKLIST.md' },
];
const certTpl = readFileSync(path.join(root, 'RELEASE_CERTIFICATION.md'), 'utf8');
const certGen = `<!-- GATES:BEGIN (scripts/test-report.mjs — do not edit by hand) -->
Computed ${now} from the TAP logs in evidence/test-logs/ and the JSON evidence files.

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
${gates.map((g) => `| ${g.id} | ${g.name} | **${g.status}** | ${g.evidence.replace(/\|/g, '\\|')} |`).join('\n')}

**Totals:** ${['PASS', 'FAIL', 'NOT EXECUTED', 'PENDING'].map((k) => `${k} ${gates.filter((g) => g.status === k).length}`).join(' · ')}
<!-- GATES:END -->`;
writeFileSync(path.join(root, 'RELEASE_CERTIFICATION.md'), certTpl.replace(/<!-- GATES:BEGIN[\s\S]*<!-- GATES:END -->/, certGen));
const out = tpl.includes('<!-- AUTO:BEGIN') ? tpl.replace(/<!-- AUTO:BEGIN[\s\S]*<!-- AUTO:END -->/, gen) : tpl + '\n' + gen + '\n';
writeFileSync(path.join(root, 'TEST_REPORT.md'), out);
console.log(summary.map((s) => `${s.id}: ${s.pass} pass / ${s.fail} fail`).join('\n'));
console.log(gates.map((g) => `${g.id} ${g.status}`).join(' · '));
process.exit(summary.some((s) => s.fail || s.exit) ? 1 : 0);
