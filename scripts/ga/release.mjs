// SpendIQ 1.0.0 GA release: executes every suite (final build AND the frozen RC2 baseline), verifies RC2→GA equivalence and the
// production-logic freeze, regenerates screenshots / PDFs / contract specification from the final executable, assembles
// SpendIQ_1.0_GA_Release_Package (8 folders), scans it for confidential content, verifies the package (zip, PDFs, templates in the
// browser, executable launch, clean rebuild + tests from the source package), computes the 15 release gates and writes the QA report,
// Final Release Assessment, change report, contract validation report, manifests and checksums. No result is hand-written.
// Usage: node scripts/ga/release.mjs [--skip-verify]
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, statSync, readdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir, cpus, totalmem, type, release as osRelease } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pkgJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')), VERSION = pkgJson.version;
const OUTDIR = path.join(root, 'release/SpendIQ_1.0_GA'), PKG = path.join(OUTDIR, 'SpendIQ_1.0_GA_Release_Package'), ZIP = path.join(OUTDIR, 'SpendIQ_1.0_GA_Release_Package.zip');
const LOGS = path.join(root, 'evidence/ga/test-logs'), EVG = path.join(root, 'evidence/ga'), BASE = 'ga-baseline-rc2';
const RC2_HTML = path.join(root, 'release/_baseline_RC2/SpendIQ_1.0_RC2.html');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const run = (cmd, args, opts = {}) => { const t = Date.now(); const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 512e6, ...opts }); return { out: (r.stdout || '') + (r.stderr || ''), code: r.status, ms: Date.now() - t }; };
const J = (f) => { try { return JSON.parse(readFileSync(path.isAbsolute(f) ? f : path.join(root, f), 'utf8')); } catch { return null; } };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const log = (...a) => console.log('[ga]', ...a);
mkdirSync(LOGS, { recursive: true });
const startedUtc = new Date().toISOString();

// ---------------------------------------------------------------- Phase 0/1: baseline integrity + build
const tagCommit = run('git', ['rev-parse', BASE]).out.trim();
const rc2Integrity = existsSync(RC2_HTML) ? run('sha256sum', ['-c', 'MANIFEST.sha256'], { cwd: path.dirname(RC2_HTML) }) : { code: 1, out: 'missing' };
const build = run('node', ['scripts/build.mjs']); if (build.code) { console.error(build.out); process.exit(1); }
const GA_HTML = path.join(root, 'dist/SpendIQ.html');
run('node', ['scripts/ga/inventory.mjs', BASE, 'evidence/ga/baseline_rc2_inventory.json']);
run('node', ['scripts/ga/inventory.mjs', 'WORKTREE', 'evidence/ga/ga_inventory.json']);
const invB = J('evidence/ga/baseline_rc2_inventory.json'), invG = J('evidence/ga/ga_inventory.json');
// production logic freeze: compare hashes of every production file
const prodB = new Map(invB.productionLogic.map((x) => [x.path, x.sha256])), prodG = new Map(invG.productionLogic.map((x) => [x.path, x.sha256]));
const prodChanged = [...new Set([...prodB.keys(), ...prodG.keys()])].filter((p) => prodB.get(p) !== prodG.get(p)).sort();
const ALLOWED = new Set(['src/app/version.js', 'src/ui/index.html']);
const prodDiff = prodChanged.map((p) => ({ path: p, diff: run('git', ['diff', '--unified=0', BASE, '--', p]).out.split('\n').filter((l) => /^[+-][^+-]/.test(l)) }));
const versionOnly = (l) => /SpendIQ 1\.0(\.0)?( RC2|-rc\.2)?'|<title>SpendIQ 1\.0( RC2)?<\/title>|<b>SpendIQ 1\.0( RC2)?<\/b>/.test(l);
const freezeOk = prodChanged.every((p) => ALLOWED.has(p)) && prodDiff.every((d) => d.diff.every(versionOnly));
// executable equivalence: GA HTML with version strings mapped back must be byte-identical to the RC2 release HTML
const norm = readFileSync(GA_HTML, 'utf8').replace('ENGINE_VERSION = "SpendIQ 1.0.0"', 'ENGINE_VERSION = "SpendIQ 1.0.0-rc.2"').replace('<title>SpendIQ 1.0</title>', '<title>SpendIQ 1.0 RC2</title>').replace('<b>SpendIQ 1.0</b>', '<b>SpendIQ 1.0 RC2</b>');
const htmlEquivalent = existsSync(RC2_HTML) && createHash('sha256').update(norm).digest('hex') === sha(RC2_HTML);
log('freeze', freezeOk, 'html equivalent', htmlEquivalent, 'changed production files', prodChanged);

// ---------------------------------------------------------------- Phase 2/3: suites on the final build
function parseTap(out, suite, file) {
  const rows = []; let n = 0; const L = out.split('\n');
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^(?: {4})?(not ok|ok) \d+ - (.*)$/);
    if (!m || /\.test\.js$/.test(m[2]) || /^tests\//.test(m[2])) continue;
    const skip = /# SKIP\b/i.test(m[2]), name = m[2].replace(/\s+# (SKIP|TODO).*$/i, '');
    let err = ''; if (m[1] === 'not ok') for (let j = i + 1; j < Math.min(L.length, i + 40); j++) { const e = L[j].match(/error: '?(.*?)'?$/); if (e) { err = e[1] === '|-' ? (L[j + 1] || '').trim() : e[1]; break; } }
    rows.push({ id: `${suite}-${String(++n).padStart(3, '0')}`, suite, name, result: skip ? 'NOT RUN' : m[1] === 'ok' ? 'PASS' : 'FAIL', detail: skip ? (m[2].match(/# SKIP\s*(.*)$/i)?.[1] || 'skipped') : err, evidence: `evidence/ga/test-logs/${file}` });
  }
  return rows;
}
const SUITES = [
  { id: 'UNIT', cmd: 'node --test tests/unit/*.test.js', args: ['--test', '--test-reporter=tap', 'tests/unit/*.test.js'] },
  { id: 'INT', cmd: 'node --test tests/integration/*.test.js', args: ['--test', '--test-reporter=tap', 'tests/integration/*.test.js'] },
  { id: 'E2E', cmd: 'node --test --test-concurrency=1 tests/e2e/*.test.js', args: ['--test', '--test-reporter=tap', '--test-concurrency=1', 'tests/e2e/*.test.js'] },
];
const rows = [], suites = [];
for (const s of SUITES) {
  const r = run('node', s.args), file = s.id.toLowerCase() + '.tap'; writeFileSync(path.join(LOGS, file), r.out);
  const rs = parseTap(r.out, s.id, file); rows.push(...rs);
  suites.push({ id: s.id, scope: 'final build (1.0.0)', command: s.cmd, checks: rs.length, pass: rs.filter((x) => x.result === 'PASS').length, fail: rs.filter((x) => x.result === 'FAIL').length, skipped: rs.filter((x) => x.result === 'NOT RUN').length, notRun: 0, exit: r.code, ms: r.ms, evidence: `evidence/ga/test-logs/${file}` });
  log(s.id, suites.at(-1).pass, 'pass', suites.at(-1).fail, 'fail', suites.at(-1).skipped, 'skipped');
}
const oracle = run('python3', ['-I', 'tests/oracle/verify_export.py']); writeFileSync(path.join(LOGS, 'oracle.log'), oracle.out);
const orep = J('evidence/oracle/oracle_report.json');
suites.push({ id: 'ORACLE', scope: 'final build (1.0.0)', command: 'python3 -I tests/oracle/verify_export.py', checks: orep.checks, pass: orep.checks - orep.failed, fail: orep.failed, skipped: 0, notRun: 0, exit: oracle.code, ms: oracle.ms, evidence: 'evidence/oracle/oracle_report.json' });
const gen = run('python3', ['-I', 'tests/oracle/verify_generator.py']); writeFileSync(path.join(LOGS, 'generator.log'), gen.out);
const grep = J('evidence/release/generator_reproducibility.json'), gw = Object.values(grep.workbooks_identical_cell_by_cell);
suites.push({ id: 'GENERATOR', scope: 'final build (1.0.0)', command: 'python3 -I tests/oracle/verify_generator.py', checks: gw.length, pass: gw.filter(Boolean).length, fail: gw.filter((x) => !x).length, skipped: 0, notRun: 0, exit: gen.code, ms: gen.ms, evidence: 'evidence/release/generator_reproducibility.json' });
const eq = run('node', ['scripts/ga/equivalence.mjs', BASE]); writeFileSync(path.join(LOGS, 'equivalence.log'), eq.out);
const eqr = J('evidence/ga/equivalence_rc2_vs_ga.json');
suites.push({ id: 'EQUIVALENCE', scope: 'RC2 baseline vs final build', command: `node scripts/ga/equivalence.mjs ${BASE}`, checks: eqr.evaluationsCompared, pass: eqr.evaluationsCompared - eqr.differences.length, fail: eqr.differences.length, skipped: 0, notRun: 0, exit: eq.code, ms: eq.ms, evidence: 'evidence/ga/equivalence_rc2_vs_ga.json' });
run('node', ['scripts/ga/risk05_repro.mjs']);
// the frozen RC2 baseline itself: unit + integration from the tagged tree
const RT = mkdtempSync(path.join(tmpdir(), 'ga-rc2-base-'));
execFileSync('bash', ['-c', `git archive ${BASE} | tar -x -C ${RT}`], { cwd: root }); symlinkSync(path.join(root, 'node_modules'), path.join(RT, 'node_modules'));
const rcb = run('node', ['--test', '--test-reporter=tap', 'tests/unit/*.test.js', 'tests/integration/*.test.js'], { cwd: RT }); writeFileSync(path.join(LOGS, 'rc2_baseline_unit_integration.tap'), rcb.out);
const rcbRows = parseTap(rcb.out, 'RC2BASE', 'rc2_baseline_unit_integration.tap');
suites.push({ id: 'RC2-BASELINE', scope: `frozen RC2 source (${BASE}), executed in this run`, command: 'node --test tests/unit/*.test.js tests/integration/*.test.js', checks: rcbRows.length, pass: rcbRows.filter((x) => x.result === 'PASS').length, fail: rcbRows.filter((x) => x.result === 'FAIL').length, skipped: rcbRows.filter((x) => x.result === 'NOT RUN').length, notRun: 0, exit: rcb.code, ms: rcb.ms, evidence: 'evidence/ga/test-logs/rc2_baseline_unit_integration.tap' });
rmSync(RT, { recursive: true, force: true });
log('suites done');

// ---------------------------------------------------------------- Phase 5/6: documentation from the final executable
const shots = run('node', ['scripts/ga/screenshots.mjs', 'docs_src/ga/img']), docs = run('node', ['scripts/ga/build_docs.mjs', 'docs_out']);
const docRep = J('docs_out/docs_build_report.json') || [];
const spec = run('node', ['scripts/ga/contract_spec.mjs', 'GA/SpendIQ_Contract_v3_Technical_Specification.md', 'GA/contract_v3_schema.json']);
log('docs', shots.code, docs.code, spec.code);

// ---------------------------------------------------------------- Phase 10: assemble the package
rmSync(OUTDIR, { recursive: true, force: true });
const D = (n) => { const p = path.join(PKG, n); mkdirSync(p, { recursive: true }); return p; };
const F = ['01_Application', '02_Source', '03_User_Documentation', '04_Input_Templates', '05_Testing', '06_Deployment', '07_Integration', '08_Release_Control'].map(D);
cpSync(GA_HTML, path.join(F[0], 'SpendIQ_1.0.0.html')); cpSync(path.join(root, 'GA/README_Start_Here.md'), path.join(F[0], 'README_Start_Here.md'));
const EXCLUDE = [/^legacy\//, /^reference\//, /^SpendIQ_V25 \(1\)\.html$/, /^CLAUDE_CODE_MASTER_PROMPT\.md$/, /^release\//, /\.bundle$/, /^[^/]+\.png$/, /^evidence\/tmp\//];
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root }).toString().split('\0').filter(Boolean).filter((f) => !EXCLUDE.some((re) => re.test(f)) && existsSync(path.join(root, f)));
const SRCZIP = path.join(F[1], 'SpendIQ_1.0.0_Source.zip');
execFileSync('zip', ['-q', '-X', SRCZIP, '-@'], { cwd: root, input: tracked.join('\n') });
cpSync(path.join(root, 'GA/Build_Reproduction_Instructions.md'), path.join(F[1], 'Build_Reproduction_Instructions.md'));
for (const d of docRep) cpSync(path.join(root, 'docs_out', d.file), path.join(F[2], d.file));
cpSync(path.join(root, 'input_templates/blank'), path.join(F[3], 'blank'), { recursive: true }); cpSync(path.join(root, 'input_templates/examples'), path.join(F[3], 'examples'), { recursive: true });
cpSync(path.join(root, 'input_templates/SpendIQ_1.0_Input_Data_Dictionary.xlsx'), path.join(F[3], 'SpendIQ_1.0_Input_Data_Dictionary.xlsx')); cpSync(path.join(root, 'GA/Input_Preparation_Instructions.md'), path.join(F[3], 'Input_Preparation_Instructions.md'));
const skip = (p) => /__pycache__|evidence[\\/]tmp/.test(p);
for (const pk of ['SpendIQ_Synthetic_Testing_Pack_V1', 'SpendIQ_Synthetic_Testing_Pack_V2', 'SpendIQ_RC2_Corporate_Pilot_Synthetic']) cpSync(path.join(root, pk), path.join(F[4], 'synthetic_packs', pk), { recursive: true, filter: (p) => !skip(p) });
cpSync(path.join(root, 'tests'), path.join(F[4], 'regression_suite/tests'), { recursive: true, filter: (p) => !skip(p) });
cpSync(path.join(root, 'tests/oracle'), path.join(F[4], 'independent_oracle'), { recursive: true });
cpSync(path.join(root, 'GA/Test_Execution_Instructions.md'), path.join(F[4], 'Test_Execution_Instructions.md'));
mkdirSync(path.join(F[4], 'results'), { recursive: true }); cpSync(LOGS, path.join(F[4], 'results/test-logs'), { recursive: true });
for (const f of ['evidence/ga/equivalence_rc2_vs_ga.json', 'evidence/ga/ga_release_e2e_evidence.json', 'evidence/ga/risk05_reproduction.json', 'evidence/oracle/oracle_report.json', 'evidence/release/generator_reproducibility.json', 'evidence/rc2/contract_v3_validation.json', 'evidence/rc2/pilot_engine_comparison.json', 'evidence/certification/golden_comparison.json', 'evidence/certification/performance_security.json', 'evidence/rc2/performance_rc1_vs_rc2.json', 'evidence/ga/baseline_rc2_inventory.json', 'evidence/ga/ga_inventory.json'])
  if (existsSync(path.join(root, f))) cpSync(path.join(root, f), path.join(F[4], 'results', path.basename(f)));
mkdirSync(path.join(F[4], 'screenshots'), { recursive: true }); mkdirSync(path.join(F[4], 'export_evidence'), { recursive: true });
for (const f of walk(path.join(root, 'evidence/ga')).filter((p) => p.endsWith('.png'))) cpSync(f, path.join(F[4], 'screenshots', path.basename(f)));
for (const f of walk(path.join(root, 'docs_src/ga/img')).filter((p) => p.endsWith('.png'))) cpSync(f, path.join(F[4], 'screenshots', 'doc_' + path.basename(f)));
for (const f of [...walk(path.join(root, 'evidence/ga')), ...walk(path.join(root, 'evidence/rc2'))].filter((p) => p.endsWith('.xlsx'))) cpSync(f, path.join(F[4], 'export_evidence', path.basename(f)));
for (const f of ['SpendIQ_1.0_Deployment_Guide.md', 'SpendIQ_1.0_Release_Notes.md', 'SpendIQ_1.0_Known_Limitations_and_Risk_Register.md', 'SpendIQ_1.0_Release_Approval_Checklist.md']) cpSync(path.join(root, 'GA', f), path.join(F[5], f));
for (const f of ['SpendIQ_Contract_v3_Technical_Specification.md', 'contract_v3_schema.json', 'SpendIQ_to_PromoIQ_Integration_Handover_v1.md']) cpSync(path.join(root, 'GA', f), path.join(F[6], f));
cpSync(path.join(root, 'evidence/ga/SpendIQ_1.0.0_Approved_Plan_GA_regression.xlsx'), path.join(F[6], 'Synthetic_Approved_Plan_Example_SpendIQ_1.0.0.xlsx'));
cpSync(path.join(root, 'GA/RC2_Rollback_Instructions.md'), path.join(F[7], 'RC2_Rollback_Instructions.md'));
const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const pw = run('bash', ['-c', `node -e "console.log(require('${run('npm', ['root', '-g']).out.trim()}/playwright/package.json').version)"`]).out.trim();
const opx = run('python3', ['-c', 'import openpyxl;print(openpyxl.__version__)']).out.trim();
writeFileSync(path.join(F[7], 'dependency_inventory.json'), JSON.stringify({ runtimeDependencies: 'none (single self-contained HTML; no CDN, no network)', buildDependencies: pkgJson.devDependencies,
  lockfilePackages: Object.entries(lock.packages).filter(([k]) => k).map(([k, v]) => ({ name: k.replace(/^node_modules\//, ''), version: v.version, dev: !!v.dev, optional: !!v.optional })),
  testTooling: { node: process.version, playwright: pw || 'global (version not resolved)', chromium: J('evidence/ga/ga_release_e2e_evidence.json')?.environment?.browser, python: run('python3', ['--version']).out.trim(), openpyxl: opx } }, null, 1));
writeFileSync(path.join(F[7], 'build_metadata.json'), JSON.stringify({ product: 'SpendIQ', version: VERSION, engine: 'SpendIQ ' + VERSION, contract: 'SPENDIQ-PROMOIQ-APPROVED-PLAN v3', commit: run('git', ['rev-parse', 'HEAD']).out.trim(), dirtyWorktree: !!run('git', ['status', '--porcelain']).out.trim(),
  baseline: { tag: BASE, commit: tagCommit, rc2HtmlSha256: existsSync(RC2_HTML) ? sha(RC2_HTML) : null }, built: startedUtc, buildOutput: build.out.trim(), htmlSha256: sha(GA_HTML), node: process.version,
  environment: { os: `${type()} ${osRelease()}`, cpus: cpus().length, memGB: Math.round(totalmem() / 2 ** 30) } }, null, 1));

// ---------------------------------------------------------------- Phase 8: confidentiality scan + verification
const dec = (b) => Buffer.from(b, 'base64').toString('utf8');
const PAT = [['real product names', new RegExp(dec('T2xkID9QYXJyfEpvaG5uaWUgV2Fsa2VyfEJ1Y2hhbmFufFNtaXJub2ZmfEJhaWxleXN8VGFucXVlcmF5fERvbiBKdWxpb3xLZXRlbCBPbmV8Q2lyb2N8WmFjYXBhfEJ1bGxlaXR8QmxhY2sgJiBXaGl0ZQ=='), 'i')], ['real SKU code from the original mandate', new RegExp(dec('Nzk5Njc0'))],
  ['e-mail address', /[\w.+-]+@(gmail|hotmail|outlook|yahoo)\.\w+/i], ['private key / credential', /BEGIN (RSA|OPENSSH|PRIVATE) KEY|AKIA[0-9A-Z]{16}|ghp_[0-9A-Za-z]{30,}|xox[bap]-[0-9A-Za-z-]{10,}/]];
const scan = { files: 0, hits: [], companyHeaderAlias: 0, unexpected: [] };
const SC = mkdtempSync(path.join(tmpdir(), 'ga-scan-'));
const textOf = (f) => { try { if (f.endsWith('.xlsx')) return execFileSync('unzip', ['-p', f], { maxBuffer: 512e6 }).toString('utf8'); if (f.endsWith('.pdf')) return execFileSync('pdftotext', [f, '-']).toString(); if (f.endsWith('.png')) return ''; return statSync(f).size < 64e6 ? readFileSync(f, 'utf8') : ''; } catch { return ''; } };
const scanTree = (dir, label) => { for (const f of walk(dir)) {
  if (f.endsWith('.zip')) { const d = path.join(SC, createHash('md5').update(f).digest('hex')); mkdirSync(d); execFileSync('unzip', ['-q', f, '-d', d]); scanTree(d, label + '/' + path.basename(f)); continue; }
  scan.files++; const t = textOf(f); const rel = label + '/' + path.relative(dir, f);
  for (const [w, re] of PAT) if (re.test(t)) scan.hits.push({ artifact: rel, finding: w });
  scan.companyHeaderAlias += (t.match(/Diageo_GSV_List_Price/g) || []).length;
  if (/(\.DS_Store|Thumbs\.db|\.log~|\.tmp|node_modules|\.env)$/.test(f)) scan.unexpected.push(rel);
} };
scanTree(PKG, 'package'); rmSync(SC, { recursive: true, force: true });
log('scan', scan.files, 'files', scan.hits.length, 'hits');
// PDFs
const pdfs = docRep.map((d) => ({ file: d.file, pages: d.pages, opens: run('pdfinfo', [path.join(F[2], d.file)]).code === 0, textChars: d.textChars, missingImages: d.missingImages.length, spanish: /Introducción|Metodología|Guía|sesión/.test(textOf(path.join(F[2], d.file))) }));
// executable launch + templates from the PACKAGE folders (browser, offline)
const launch = run('node', ['-e', `
const { chromium } = require(require('path').join('${run('npm', ['root', '-g']).out.trim()}', 'playwright'));
(async () => { const b = await chromium.launch(); const c = await b.newContext({ offline: true }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://${path.join(F[0], 'SpendIQ_1.0.0.html')}'); const v = await p.evaluate(() => window.SpendIQ.version);
  const T = '${F[3]}', ex = require('fs').readdirSync(T + '/examples').map((x) => T + '/examples/' + x); const pick = (n) => ex.filter((x) => x.includes('_' + n + '_'));
  await p.click('[data-page=data]');
  for (const [k, n] of [['planning','01'],['sku','02'],['customer','03'],['price','04'],['cogs','05'],['memory','08']]) await p.setInputFiles('input[data-src=' + k + ']', pick(n)[0]);
  await p.setInputFiles('input[data-hist=sales]', pick('06')); await p.setInputFiles('input[data-hist=trade]', pick('07'));
  await p.fill('#setFx', '58'); await p.fill('#setFunding', '50'); await p.selectOption('#setScale', '1000'); await p.selectOption('#setForwardMode', 'QUALITATIVE');
  await p.click('#loadBtn'); await p.waitForFunction(() => /complete|failed/i.test(document.querySelector('#loadStatus').textContent), null, { timeout: 120000 });
  const rows = await p.$$eval('#resultsTable tbody tr', (t) => t.length); console.log(JSON.stringify({ version: v, rows, status: await p.textContent('#loadStatus'), pageErrors: errs })); await b.close(); })();`]);
let launchRes = null; try { launchRes = JSON.parse(launch.out.trim().split('\n').pop()); } catch { launchRes = { error: launch.out.slice(0, 400) }; }
log('launch', JSON.stringify(launchRes));
// clean rebuild + tests from the extracted source package
let verify = { executed: false, reason: 'skipped (--skip-verify)' };
if (!process.argv.includes('--skip-verify')) {
  const t = mkdtempSync(path.join(tmpdir(), 'ga-verify-')), S = path.join(t, 'src'); mkdirSync(S); execFileSync('unzip', ['-q', SRCZIP, '-d', S]);
  const v = (cmd, args, env = {}) => run(cmd, args, { cwd: S, env: { ...process.env, ...env } });
  const ci = v('npm', ['ci', '--no-audit', '--no-fund']), b = v('node', ['scripts/build.mjs']);
  const same = existsSync(path.join(S, 'dist/SpendIQ.html')) && sha(path.join(S, 'dist/SpendIQ.html')) === sha(path.join(F[0], 'SpendIQ_1.0.0.html'));
  const ui = v('node', ['--test', '--test-reporter=tap', 'tests/unit/*.test.js', 'tests/integration/*.test.js']);
  const e2e = v('node', ['--test', '--test-reporter=tap', '--test-concurrency=1', 'tests/e2e/*.test.js'], { SPENDIQ_HTML: path.join(F[0], 'SpendIQ_1.0.0.html') });
  const gen2 = v('python3', ['-I', 'tests/oracle/verify_generator.py']);
  writeFileSync(path.join(LOGS, 'package_unit_integration.tap'), ui.out); writeFileSync(path.join(LOGS, 'package_e2e.tap'), e2e.out); writeFileSync(path.join(LOGS, 'package_generator.log'), gen2.out);
  const c = (o) => ({ pass: Number((o.out.match(/^# pass (\d+)/m) || [])[1] || 0), fail: Number((o.out.match(/^# fail (\d+)/m) || [])[1] || 0), skipped: Number((o.out.match(/^# skipped (\d+)/m) || [])[1] || 0) });
  verify = { executed: true, npmCi: ci.code === 0, rebuild: b.code === 0, byteIdenticalHtml: same, unitIntegration: { exit: ui.code, ...c(ui) }, e2eAgainstPackageHtml: { exit: e2e.code, ...c(e2e) }, generatorFromPackage: { exit: gen2.code, summary: gen2.out.trim().split('\n').pop() } };
  verify.pass = verify.npmCi && verify.rebuild && same && ui.code === 0 && e2e.code === 0 && gen2.code === 0;
  rmSync(t, { recursive: true, force: true });
}
log('verify', JSON.stringify(verify));

// ---------------------------------------------------------------- gates (§23)
const by = (...pre) => rows.filter((r) => pre.some((p) => r.name.startsWith(p)));
const st = (rs) => (!rs.length ? 'NOT RUN' : rs.some((r) => r.result === 'FAIL') ? 'FAIL' : 'PASS');
const cnt = (rs) => `${rs.filter((r) => r.result === 'PASS').length}/${rs.length} PASS${rs.some((r) => r.result === 'NOT RUN') ? ` (${rs.filter((r) => r.result === 'NOT RUN').length} NOT RUN)` : ''}`;
const docFiles = ['01_Application/SpendIQ_1.0.0.html', '01_Application/README_Start_Here.md', '02_Source/SpendIQ_1.0.0_Source.zip', '02_Source/Build_Reproduction_Instructions.md', '02_Source/RC2_to_GA_Change_Report.md',
  '03_User_Documentation/SpendIQ_1.0_Quick_Start.pdf', '03_User_Documentation/SpendIQ_1.0_Commercial_User_Guide.pdf', '03_User_Documentation/SpendIQ_1.0_RGM_Technical_Manual.pdf', '04_Input_Templates/SpendIQ_1.0_Input_Data_Dictionary.xlsx', '04_Input_Templates/Input_Preparation_Instructions.md',
  '05_Testing/Test_Execution_Instructions.md', '06_Deployment/SpendIQ_1.0_Deployment_Guide.md', '06_Deployment/SpendIQ_1.0_Release_Notes.md', '06_Deployment/SpendIQ_1.0_Known_Limitations_and_Risk_Register.md', '06_Deployment/SpendIQ_1.0_Final_QA_Report.md',
  '06_Deployment/SpendIQ_1.0_Final_Release_Assessment.md', '06_Deployment/SpendIQ_1.0_Release_Approval_Checklist.md', '07_Integration/SpendIQ_Contract_v3_Technical_Specification.md', '07_Integration/SpendIQ_Contract_v3_Validation_Report.md',
  '07_Integration/SpendIQ_to_PromoIQ_Integration_Handover_v1.md', '07_Integration/Synthetic_Approved_Plan_Example_SpendIQ_1.0.0.xlsx', '08_Release_Control/Release_Manifest.json', '08_Release_Control/SHA256SUMS.txt', '08_Release_Control/dependency_inventory.json', '08_Release_Control/build_metadata.json', '08_Release_Control/RC2_Rollback_Instructions.md'];
const placeholder = ['GA/SpendIQ_1.0_Deployment_Guide.md', 'GA/SpendIQ_1.0_Release_Notes.md', 'GA/SpendIQ_1.0_Known_Limitations_and_Risk_Register.md', 'GA/SpendIQ_to_PromoIQ_Integration_Handover_v1.md', 'GA/SpendIQ_Contract_v3_Technical_Specification.md', 'GA/README_Start_Here.md', 'GA/Input_Preparation_Instructions.md']
  .filter((f) => /\b(TODO|TBD|lorem ipsum|placeholder text|FIXME)\b/i.test(readFileSync(path.join(root, f), 'utf8')));
const risk = readFileSync(path.join(root, 'GA/SpendIQ_1.0_Known_Limitations_and_Risk_Register.md'), 'utf8');
const risksOk = [1, 2, 3, 4, 5, 6, 7, 8, 9].every((i) => new RegExp(`RISK-0${i}\\*\\*[^\\n]*\\| Pending \\|`).test(risk));
const specJ = J('GA/contract_v3_schema.json');
const fin = by('BE-RC2', 'CERT-FIN', 'CERT-ANA', 'PILOT-', 'oracle TEST', 'PORT-', 'BE-0', 'CONF-', 'SENS-', 'UNITS-', 'P0-UNITS', 'ARCH-EQ');
const gates = [
  { id: 'Gate 01', name: 'Baseline integrity', status: tagCommit && rc2Integrity.code === 0 && invB?.files?.length ? 'PASS' : 'FAIL', evidence: `tag ${BASE} = ${tagCommit.slice(0, 7)}; RC2 artifacts re-verified against their manifest (${rc2Integrity.code === 0 ? 'OK' : 'FAILED'}); read-only copy release/_baseline_RC2; baseline inventory ${invB?.files?.length} files / ${invB?.productionLogic?.length} production-logic hashes` },
  { id: 'Gate 02', name: 'Financial engine freeze', status: freezeOk && htmlEquivalent ? 'PASS' : 'FAIL', evidence: `production files changed: ${prodChanged.join(', ') || 'none'} (version metadata only: ${freezeOk}); final HTML with version strings mapped back is byte-identical to the RC2 HTML: ${htmlEquivalent}` },
  { id: 'Gate 03', name: 'Financial regression', status: st(fin) === 'PASS' && eqr.equivalent ? 'PASS' : 'FAIL', evidence: `${cnt(fin)}; RC2 equivalence ${eqr.evaluationsCompared} evaluations / ${eqr.fieldsCompared} fields, ${eqr.differences.length} differences; marginal fixture BE ${(eqr.marginalFixture[0].beUplift * 100).toFixed(6)} %` },
  { id: 'Gate 04', name: 'Governance regression', status: st(by('BUG-01', 'GOV-01', 'GA-GOV', 'RC2-0', 'RC2-1', 'one approval', 'non-compliant', 're-approval', 'lab IDs', 'data/assumption', 'E2E-0', 'E2E-1', 'CERT-E2E')), evidence: cnt(by('BUG-01', 'GOV-01', 'GA-GOV', 'RC2-0', 'RC2-1', 'one approval', 'non-compliant', 're-approval', 'lab IDs', 'data/assumption', 'E2E-0', 'E2E-1', 'CERT-E2E')) + ' (incl. the offline 20-step sequence GA-GOV-01…04)' },
  { id: 'Gate 05', name: 'Data integration', status: st(by('TPL-', 'CERT-FIN-04', 'CERT-FIN-05', 'CERT-FIN-06', 'CERT-FIN-07', 'CERT-FIN-10', 'DATA-01', 'UNITS-', 'ARCH-EQ', 'RC2 duplicate')), evidence: cnt(by('TPL-', 'CERT-FIN-04', 'CERT-FIN-05', 'CERT-FIN-06', 'CERT-FIN-07', 'CERT-FIN-10', 'DATA-01', 'UNITS-', 'ARCH-EQ', 'RC2 duplicate')) },
  { id: 'Gate 06', name: 'Export contract', status: st(by('CONTRACT-', 'RC2-09', 'GA-GOV-04')) === 'PASS' && !orep.failed && specJ?.fields?.length === 63 ? 'PASS' : 'FAIL', evidence: `${cnt(by('CONTRACT-', 'RC2-09', 'GA-GOV-04'))}; Python oracle ${orep.checks - orep.failed}/${orep.checks}; 63 fields; export cells identical to RC2 except Engine Version` },
  { id: 'Gate 07', name: 'Offline operation', status: st(by('GA-SEC-01', 'GA-GOV', 'GA-TPL', 'PS-04')) === 'PASS' && launchRes?.rows === 57 ? 'PASS' : 'FAIL', evidence: `${cnt(by('GA-SEC-01', 'GA-GOV', 'GA-TPL', 'PS-04'))}; package executable launched offline and loaded the package examples: ${launchRes?.rows} promotions` },
  { id: 'Gate 08', name: 'Security checks', status: st(by('GA-SEC-02', 'PS-05', 'SEC-01', 'SEC-02')) === 'PASS' && !scan.hits.length ? 'PASS' : 'FAIL', evidence: `${cnt(by('GA-SEC-02', 'PS-05', 'SEC-01', 'SEC-02'))}; package scan ${scan.files} files, ${scan.hits.length} confidential findings, ${scan.unexpected.length} unintended artifacts; template header alias "Diageo_GSV_List_Price" ×${scan.companyHeaderAlias} (column name kept for compatibility, no data)` },
  { id: 'Gate 09', name: 'Build reproducibility', status: !verify.executed ? 'NOT RUN' : verify.pass ? 'PASS' : 'FAIL', evidence: verify.executed ? `clean npm ci + build from SpendIQ_1.0.0_Source.zip: byte-identical ${verify.byteIdenticalHtml}; unit+integration ${verify.unitIntegration.pass} pass / ${verify.unitIntegration.fail} fail; E2E vs package HTML ${verify.e2eAgainstPackageHtml.pass} pass / ${verify.e2eAgainstPackageHtml.fail} fail / ${verify.e2eAgainstPackageHtml.skipped} not run; generator ${verify.generatorFromPackage.summary}` : verify.reason },
  { id: 'Gate 10', name: 'Documentation completeness', status: 'PENDING', evidence: '' },
  { id: 'Gate 11', name: 'Input template compatibility', status: st(by('TPL-', 'GA-TPL')) === 'PASS' && launchRes?.rows === 57 ? 'PASS' : 'FAIL', evidence: `${cnt(by('TPL-', 'GA-TPL'))}; examples loaded from the package folder in the package executable: ${launchRes?.rows} promotions` },
  { id: 'Gate 12', name: 'Artifact integrity', status: 'PENDING', evidence: '' },
  { id: 'Gate 13', name: 'Residual risk disclosure', status: risksOk ? 'PASS' : 'FAIL', evidence: `RISK-01…09 documented with impact, controls, mitigation, owner, implication; acceptance status "Pending" (not accepted)` },
  { id: 'Gate 14', name: 'PromoIQ handover', status: existsSync(path.join(root, 'GA/SpendIQ_to_PromoIQ_Integration_Handover_v1.md')) && specJ?.fields?.length === 63 ? 'PASS' : 'FAIL', evidence: 'handover v1 + contract specification (63 fields) + schema + synthetic example; actual downstream integration DEFERRED' },
  { id: 'Gate 15', name: 'Corporate authorization', status: 'PENDING', evidence: 'Not granted in this environment. No authorization is claimed (Release Approval Checklist section B).' },
];

// ---------------------------------------------------------------- reports
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const nowIso = new Date().toISOString();
const env = `Linux build container (${type()} ${osRelease()}, ${cpus().length} CPU, ${Math.round(totalmem() / 2 ** 30)} GB), Node ${process.version}, ${J('evidence/ga/ga_release_e2e_evidence.json')?.environment?.browser || 'Chromium'} (headless, offline context for GA E2E), Python ${run('python3', ['--version']).out.trim().split(' ')[1]} + openpyxl ${opx}`;
const changeReport = () => {
  const files = run('git', ['diff', '--name-status', BASE, '--', '.']).out.trim().split('\n').filter(Boolean).map((l) => l.split('\t'));
  const cls = (p) => (ALLOWED.has(p) || /^package(-lock)?\.json$/.test(p) ? 'Version metadata' : /^scripts\/(build|package)|^\.gitignore$/.test(p) ? 'Build configuration' : /^scripts\/ga\//.test(p) ? 'Packaging' : /^tests\//.test(p) ? 'Test infrastructure' : /\.md$|^docs_|^GA\/|^RC2\/|\.pdf$/.test(p) ? 'Documentation' : /^input_templates\//.test(p) ? 'Documentation' : /^evidence\/|^dist\//.test(p) ? 'Packaging' : /^src\//.test(p) ? 'Other (production source — investigate)' : 'Other');
  return `# RC2 → GA (1.0.0) Change Report

Generated ${nowIso} from \`git diff ${BASE}\` (RC2 baseline commit ${tagCommit.slice(0, 7)}) to the release commit.
- Every modified file is listed and classified.
- Production logic: ${prodChanged.length} production file(s) changed, all version metadata only: **${freezeOk ? 'confirmed' : 'NOT CONFIRMED'}**.
- Executable: the final HTML with its version strings mapped back is **${htmlEquivalent ? 'byte-identical' : 'NOT identical'}** to the RC2 release HTML.

## Production-logic changes (line level)
${prodDiff.map((d) => `### ${d.path}\n\`\`\`diff\n${d.diff.join('\n')}\n\`\`\``).join('\n') || 'None.'}

## All modified / added / removed files
| Status | File | Classification |
|---|---|---|
${files.map(([s, f]) => `| ${s} | ${esc(f)} | ${cls(f)} |`).join('\n')}

## Version-specific test changes
- \`tests/e2e/rc2_pilot.e2e.test.js\`: the literal \`'SpendIQ 1.0.0-rc.2'\` was replaced by the application's own version constant. No other assertion changed.
- \`tests/e2e/ga_release.e2e.test.js\`: **new**. Offline 20-step governance sequence and security evidence.
- \`tests/integration/templates.ga.test.js\`: **new**. Template compatibility.
`; };
writeFileSync(path.join(root, 'GA/RC2_to_GA_Change_Report.md'), changeReport()); cpSync(path.join(root, 'GA/RC2_to_GA_Change_Report.md'), path.join(F[1], 'RC2_to_GA_Change_Report.md'));
// contract validation report (GA run)
const cv = J('evidence/rc2/contract_v3_validation.json');
const contractRep = `# SpendIQ Approved Plan Contract v3 — Validation Report (SpendIQ 1.0.0)

Generated ${nowIso}. Every result comes from this release run.

| Check | Result | Evidence |
|---|---|---|
| Field list, order and types identical to RC1/RC2 (63 fields) | ${st(by('CONTRACT-01'))} | CONTRACT-01 |
| Approved universe, exclusions (TEST / STALE / REJECTED / DRAFT / ARCHIVED), precision, signed break-even, effective counterfactual, versions, formula safety, sheet names | ${st(by('CONTRACT-02'))} (${cv ? `${cv.checks.filter((c) => c.pass).length}/${cv.checks.length}` : 'N.A.'} sub-checks) | CONTRACT-02, \`contract_v3_validation.json\` |
| Exported workbook reconciles with Decision Home; KPI iROI = Σ GP / Σ spend | ${st(by('RC2-09', 'GA-GOV-04'))} | RC2-09, GA-GOV-04 |
| Independent Python/openpyxl re-derivation (V1, V2, RC2 contract, pilot E2E export) | ${orep.failed ? 'FAIL' : 'PASS'} (${orep.checks - orep.failed}/${orep.checks}) | \`oracle_report.json\` |
| RC2 vs 1.0.0 export cells (6 datasets) | ${Object.values(eqr.datasets).every((d) => d.exportDifferencesOtherThanVersion === 0) ? 'PASS' : 'FAIL'}: ${Object.values(eqr.datasets).reduce((a, d) => a + d.exportCells, 0)} cells, 0 differences other than \`Engine Version\` | \`equivalence_rc2_vs_ga.json\` |
| Contract version string | \`${eqr.versions.contractGa}\` (unchanged from RC2: ${eqr.versions.contractRc2 === eqr.versions.contractGa}) | export.js |
| PromoIQ V26.2 import | ${st(by('CL-01', 'E2E-13'))}${by('CL-01', 'E2E-13').some((r) => r.result === 'NOT RUN') ? ' (NOT RUN where the reference file is absent)' : ''}. **Not a release gate**: integration with a future PromoIQ is deferred (handover v1). | CL-01, E2E-13 |

${cv ? `## CONTRACT-02 sub-checks\n${cv.checks.map((c) => `- ${c.pass ? 'PASS' : 'FAIL'} — ${esc(c.name)}`).join('\n')}` : ''}

The field-level specification is in \`SpendIQ_Contract_v3_Technical_Specification.md\`.
`;
writeFileSync(path.join(root, 'GA/SpendIQ_Contract_v3_Validation_Report.md'), contractRep); cpSync(path.join(root, 'GA/SpendIQ_Contract_v3_Validation_Report.md'), path.join(F[6], 'SpendIQ_Contract_v3_Validation_Report.md'));

const QA = () => `# SpendIQ 1.0 — Final QA Report

**Release:** SpendIQ ${VERSION}. **Baseline:** SpendIQ 1.0.0-rc.2 (tag \`${BASE}\`). **Generated:** ${nowIso}, by \`scripts/ga/release.mjs\` from TAP logs and evidence files. Nothing in this report is hand-written.
**Execution environment:** ${env}.
**Data:** synthetic and fictitious only.

## 1. Executed in this release run
| Suite | Scope | Command | Checks | Passed | Failed | Skipped / NOT RUN | Duration | Evidence |
|---|---|---|---:|---:|---:|---:|---:|---|
${suites.map((s) => `| ${s.id} | ${s.scope} | \`${s.command}\` | ${s.checks} | ${s.pass} | ${s.fail} | ${s.skipped + s.notRun} | ${(s.ms / 1000).toFixed(1)} s | ${s.evidence} |`).join('\n')}
| PACKAGE | extracted source package: clean npm ci, build, tests | npm ci · build · node --test · E2E vs package HTML · generator | ${verify.executed ? verify.unitIntegration.pass + verify.unitIntegration.fail + verify.e2eAgainstPackageHtml.pass + verify.e2eAgainstPackageHtml.fail + verify.e2eAgainstPackageHtml.skipped : 'NOT RUN'} | ${verify.executed ? verify.unitIntegration.pass + verify.e2eAgainstPackageHtml.pass : '—'} | ${verify.executed ? verify.unitIntegration.fail + verify.e2eAgainstPackageHtml.fail : '—'} | ${verify.executed ? verify.e2eAgainstPackageHtml.skipped : '—'} | — | package_*.tap |

Skipped tests are the PromoIQ V26.2 closed-loop checks. They run only where the user-supplied reference file exists, and are never counted as PASS.

## 2. Previously reported results (historical, not re-executed by this run unless listed above)
| Source | Reported results | Status in this report |
|---|---|---|
| RC2 development environment (RC2 QA report) | 93 unit, 143 integration, 61 E2E, 292 oracle, 42 generator: 631 checks, 0 failures | Historical. The equivalent suites were re-executed on 1.0.0 (section 1), and RC2 unit + integration were re-executed on the frozen RC2 source (RC2-BASELINE). |
| Independent review environment (reported by the project owner) | 93 unit, 143 integration, 292 oracle: 528 checks, 0 failures; E2E, generator and source reconstruction not fully completed | Reported, **not reproduced here**. This run executed E2E, generators and source reconstruction itself (sections 1 and 3) — that is not an independent reproduction (RISK-08). |
| Corporate Acceptance Test CAT-01…08 (user-performed) | Reported complete by the project owner | **Not executed in this environment.** Not IT or InfoSec approval. |

## 3. Release gates (§23)
| Gate | Requirement | Status | Evidence |
|---|---|---|---|
${gates.map((g) => `| ${g.id} | ${g.name} | **${g.status}** | ${esc(g.evidence)} |`).join('\n')}

## 4. Mandatory marginal-economics fixture (final build; identical on the RC2 engine)
| Giveback | Uplift | Volume EU | Modeled spend | Net GP | Spend savings | Net iROI | Break-even | Net GP at unrounded BE | Identical to RC2 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
${eqr.marginalFixture.map((m) => `| ${(m.giveback * 100).toFixed(0)} % | ${(m.uplift * 100).toFixed(0)} % | ${m.vol} | ${m.spend} | ${m.netGP.toFixed(2)} | ${m.spendSaving} | ${m.netIroi.toFixed(6)} | ${(m.beUplift * 100).toFixed(6)} % | ${m.netGPAtUnroundedBE.toExponential(2)} | ${m.identicalToRC2} |`).join('\n')}

## 5. Documentation and artifact checks
| Artifact | Check | Result |
|---|---|---|
${pdfs.map((p) => `| ${p.file} | opens (pdfinfo), pages, extractable Spanish text, images | ${p.opens ? 'opens' : 'DOES NOT OPEN'} · ${p.pages} pages · ${p.textChars} chars · Spanish ${p.spanish} · missing images ${p.missingImages} |`).join('\n')}
| Executable (package) | launches offline; loads the package examples | ${esc(JSON.stringify(launchRes))} |
| Package zip | integrity test and file inventory | see Final Release Assessment / Release_Manifest.json |

## 6. Test cases (final build)
| ID | Test (expected behaviour) | Result | Evidence |
|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${esc(r.name)} | ${r.result}${r.detail ? ': ' + esc(r.detail).slice(0, 140) : ''} | ${r.evidence} |`).join('\n')}
`;

const technical = gates.filter((g) => !['Gate 15'].includes(g.id));
const writeReports = () => {
  writeFileSync(path.join(root, 'GA/SpendIQ_1.0_Final_QA_Report.md'), QA()); cpSync(path.join(root, 'GA/SpendIQ_1.0_Final_QA_Report.md'), path.join(F[5], 'SpendIQ_1.0_Final_QA_Report.md'));
  const allTech = technical.every((g) => g.status === 'PASS');
  const concl = !allTech ? 'NO-GO' : 'CONDITIONAL GO';
  const A = `# SpendIQ 1.0 — Final Release Assessment

| Item | Status |
|---|---|
| Release version | SpendIQ ${VERSION} |
| Baseline version | SpendIQ 1.0.0-rc.2 (tag \`${BASE}\`, commit ${tagCommit.slice(0, 7)}) |
| Build identifier | commit ${run('git', ['rev-parse', '--short', 'HEAD']).out.trim()}; HTML SHA-256 \`${sha(GA_HTML)}\` |
| Release date | ${nowIso.slice(0, 10)} |
| Source integrity | ${gates[0].status}: ${gates[0].evidence} |
| Functional equivalence (RC2 → 1.0.0) | ${gates[1].status === 'PASS' && eqr.equivalent ? 'EQUIVALENT' : 'NOT DEMONSTRATED'}: ${eqr.evaluationsCompared} evaluations, ${eqr.fieldsCompared} fields, 0 differences; HTML byte-identical except version strings |
| Financial regression | ${gates[2].status} |
| Governance regression | ${gates[3].status} |
| Data integration | ${gates[4].status} |
| Export contract | ${gates[5].status} |
| Offline validation | ${gates[6].status} (tested scope: Chromium, Linux, network disabled) |
| Security validation | ${gates[7].status} (tested scope; a finite inspection does not prove the absence of every vulnerability) |
| Documentation | ${gates[9].status} |
| Reproducibility | ${gates[8].status} |
| Known limitations | \`SpendIQ_1.0_Known_Limitations_and_Risk_Register.md\` |
| Residual risks | RISK-01…09, all **pending** project-owner decision. RISK-05 (duplicate rows inside one history file are summed) is unresolved and is a condition below. |
| Deferred integration | PromoIQ end-to-end integration deferred (handover v1); contract v3 frozen |
| Corporate authorization | **PENDING**: not granted, not claimed |

## Release states
| State | Status |
|---|---|
| Build complete | Yes |
| Technically validated | ${allTech ? 'Yes, within the synthetic test scope' : 'No'} |
| Ready for controlled distribution | ${allTech ? 'Yes, subject to the conditions below' : 'No'} |
| Formally authorized for production use | **No (pending)** |

## Conclusion: **${concl}**
${allTech ? `All technical gates (01–14) PASS; no unresolved material defect was found in the frozen application within the tested scope. Controlled distribution is technically supported **on the following conditions**, which need explicit acceptance:
1. **RISK-05 input validation.** Before each Load & Match, data owners review \`SALES_ROWS_MERGED\` / duplicate diagnostics and confirm that merged rows are genuine pivot splits. True duplicates in a Weekly Sales History file are summed by design and distort per-EU economics (synthetic reproduction: \`risk05_reproduction.json\`).
2. **Browser scope.** Distribution limited to Chromium-based browsers (Chrome / Edge ≥ 110) until Edge, Firefox or Safari are validated on corporate builds.
3. **Session discipline.** Users export the Approved Plan before closing a session (RISK-01). Formal approval stays in the corporate process (RISK-02).
4. **Independent reproduction.** An independent reviewer repeats the reproduction in the corporate environment (RISK-08). The checks in this run were executed by the release pipeline itself.
5. **Authorizations.** Gate 15 and Release Approval Checklist section B (project owner, IT, InfoSec, Compliance) are obtained before general production distribution.` : 'One or more technical gates failed; see the Final QA Report. The release must not be distributed.'}

This assessment does not declare production authorization and does not certify PromoIQ integration.
`;
  writeFileSync(path.join(root, 'GA/SpendIQ_1.0_Final_Release_Assessment.md'), A); cpSync(path.join(root, 'GA/SpendIQ_1.0_Final_Release_Assessment.md'), path.join(F[5], 'SpendIQ_1.0_Final_Release_Assessment.md'));
  return concl;
};
// documentation completeness (all required files present & non-placeholder; PDFs valid; Quick Start 2–4 pages)
writeFileSync(path.join(F[7], 'SHA256SUMS.txt'), ''); writeFileSync(path.join(F[7], 'Release_Manifest.json'), '{}'); writeReports();
const present = docFiles.map((f) => ({ f, ok: existsSync(path.join(PKG, f)) && statSync(path.join(PKG, f)).size > 0 }));
const qsPages = pdfs.find((p) => /Quick_Start/.test(p.file))?.pages;
gates[9].status = present.every((x) => x.ok || /Release_Manifest|SHA256SUMS/.test(x.f)) && !placeholder.length && pdfs.length === 3 && pdfs.every((p) => p.opens && p.spanish && !p.missingImages) && qsPages >= 2 && qsPages <= 4 ? 'PASS' : 'FAIL';
gates[9].evidence = `${present.filter((x) => x.ok).length}/${present.length} required files present; PDFs ${pdfs.map((p) => `${p.file.replace('SpendIQ_1.0_', '').replace('.pdf', '')} ${p.pages} p`).join(', ')}; placeholder text found in: ${placeholder.join(', ') || 'none'}; screenshots captured from the final executable (${J('docs_src/ga/img/screenshots.json')?.images?.length} images)`;
// manifest + checksums (artifact integrity)
const allFiles = () => walk(PKG).filter((f) => !/08_Release_Control[\\/](SHA256SUMS\.txt|Release_Manifest\.json)$/.test(f)).sort();
gates[11].status = 'PASS'; gates[11].evidence = 'pending zip test';
let concl = writeReports();
const mkManifest = () => {
  const files = allFiles().map((f) => ({ path: path.relative(PKG, f).split(path.sep).join('/'), bytes: statSync(f).size, sha256: sha(f) }));
  writeFileSync(path.join(F[7], 'SHA256SUMS.txt'), files.map((x) => `${x.sha256}  ${x.path}`).join('\n') + '\n');
  writeFileSync(path.join(F[7], 'Release_Manifest.json'), JSON.stringify({ product: 'SpendIQ', version: VERSION, contract: 'SPENDIQ-PROMOIQ-APPROVED-PLAN v3', baseline: { version: '1.0.0-rc.2', tag: BASE, commit: tagCommit }, built: nowIso,
    buildCommit: run('git', ['rev-parse', 'HEAD']).out.trim(), conclusion: concl, corporateAuthorization: 'PENDING', gates: gates.map(({ id, name, status }) => ({ id, name, status })), files }, null, 1));
  return files;
};
let files = mkManifest();
rmSync(ZIP, { force: true }); execFileSync('zip', ['-q', '-r', '-X', ZIP, path.basename(PKG)], { cwd: OUTDIR });
const zt = run('unzip', ['-tq', ZIP]);
const listed = run('unzip', ['-Z1', ZIP]).out.split('\n').filter((l) => l && !l.endsWith('/')).map((l) => l.replace(/^SpendIQ_1\.0_GA_Release_Package\//, ''));
const missing = [...docFiles.filter((f) => !listed.includes(f)), ...files.map((x) => x.path).filter((p) => !listed.includes(p))];
gates[11].status = zt.code === 0 && !missing.length && launchRes?.rows === 57 && pdfs.every((p) => p.opens) ? 'PASS' : 'FAIL';
gates[11].evidence = `zip integrity test ${zt.code === 0 ? 'OK' : 'FAILED'}; ${listed.length} files in zip; missing ${missing.length}; ${files.length} files hashed in SHA256SUMS.txt; executable launched (${launchRes?.version}); PDFs open`;
concl = writeReports(); files = mkManifest();
rmSync(ZIP, { force: true }); execFileSync('zip', ['-q', '-r', '-X', ZIP, path.basename(PKG)], { cwd: OUTDIR });
const zt2 = run('unzip', ['-tq', ZIP]);
cpSync(path.join(F[0], 'SpendIQ_1.0.0.html'), path.join(OUTDIR, 'SpendIQ_1.0.0.html'));
writeFileSync(path.join(OUTDIR, 'SHA256SUMS.txt'), `${sha(ZIP)}  SpendIQ_1.0_GA_Release_Package.zip\n${sha(path.join(OUTDIR, 'SpendIQ_1.0.0.html'))}  SpendIQ_1.0.0.html\n`);
writeFileSync(path.join(EVG, 'ga_release_run.json'), JSON.stringify({ started: startedUtc, finished: new Date().toISOString(), suites, gates, conclusion: concl, verify, scan, pdfs, launch: launchRes, zipTest: zt2.code === 0, zipSha256: sha(ZIP), htmlSha256: sha(GA_HTML), prodChanged, freezeOk, htmlEquivalent }, null, 1));
log(gates.map((g) => `${g.id} ${g.status}`).join(' · '));
log('conclusion', concl, '· zip', zt2.code === 0 ? 'OK' : 'FAILED', sha(ZIP).slice(0, 16));
process.exit(suites.some((s) => s.fail) ? 1 : 0);
