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
summary.push({ id: 'ORACLE', label: 'Independent Python/openpyxl verification of exported XLSX vs Expected_Results', pass: orep.checks - orep.failed, fail: orep.failed, exit: oracle.code, ms: oracle.ms });
const genRun = run('python3', ['-I', 'tests/oracle/verify_generator.py']);
writeFileSync(path.join(logs, 'generator.log'), genRun.out);
const grep = JSON.parse(readFileSync(path.join(root, 'evidence/release/generator_reproducibility.json'), 'utf8'));
const gw = Object.values(grep.workbooks_identical_cell_by_cell);
summary.push({ id: 'GENERATOR', label: 'Synthetic generator reproduces all fixtures cell by cell (generate.py, seed 731)', pass: gw.filter(Boolean).length + (grep.manifest_identical ? 1 : 0), fail: gw.filter((x) => !x).length + (grep.manifest_identical ? 0 : 1), exit: genRun.code, ms: genRun.ms });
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
const out = tpl.includes('<!-- AUTO:BEGIN') ? tpl.replace(/<!-- AUTO:BEGIN[\s\S]*<!-- AUTO:END -->/, gen) : tpl + '\n' + gen + '\n';
writeFileSync(path.join(root, 'TEST_REPORT.md'), out);
console.log(summary.map((s) => `${s.id}: ${s.pass} pass / ${s.fail} fail`).join('\n'));
process.exit(summary.some((s) => s.fail || s.exit) ? 1 : 0);
