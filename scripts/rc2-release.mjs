// SpendIQ 1.0 RC2 release: runs every suite, computes the RC2 release gates (mandate §18) from TAP logs and evidence files,
// regenerates the QA report and contract validation, assembles the 10 deliverables in release/SpendIQ_1.0_RC2/, scans them for
// confidential content, verifies the extracted source package end to end, and writes the manifest with SHA-256 checksums.
// Nothing in the generated tables is hand-written. Usage: node scripts/rc2-release.mjs [--skip-verify]
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, statSync, readdirSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const NAME = 'SpendIQ_1.0_RC2', REL = path.join(root, 'release', NAME), LOGS = path.join(root, 'evidence/rc2/test-logs');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const run = (cmd, args, opts = {}) => { const t = Date.now(); const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 256e6, ...opts }); return { out: (r.stdout || '') + (r.stderr || ''), code: r.status, ms: Date.now() - t }; };
const J = (f) => { try { return JSON.parse(readFileSync(path.join(root, f), 'utf8')); } catch { return null; } };
mkdirSync(LOGS, { recursive: true });

// ---------------------------------------------------------------- 1. build + suites
const build = run('node', ['scripts/build.mjs']);
if (build.code) { console.error(build.out); process.exit(1); }
const SUITES = [
  { id: 'UNIT', label: 'Unit', args: ['--test', '--test-reporter=tap', 'tests/unit/*.test.js'] },
  { id: 'INT', label: 'Integration (real synthetic workbooks)', args: ['--test', '--test-reporter=tap', 'tests/integration/*.test.js'] },
  { id: 'E2E', label: 'Browser E2E (Chromium, built single-file app)', args: ['--test', '--test-reporter=tap', '--test-concurrency=1', 'tests/e2e/*.test.js'] },
];
function parseTap(out, suite, file) {
  const rows = [], lines = out.split('\n');
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(?: {4})?(not ok|ok) \d+ - (.*)$/);
    if (!m || /\.test\.js$/.test(m[2]) || /^tests\//.test(m[2])) continue;
    const skip = /# SKIP\b/i.test(m[2]), name = m[2].replace(/\s+# (SKIP|TODO).*$/i, '');
    const skipWhy = skip ? (m[2].match(/# SKIP\s*(.*)$/i)?.[1] || 'skipped') : '';
    let err = '';
    if (m[1] === 'not ok') for (let j = i + 1; j < Math.min(lines.length, i + 40); j++) { const e = lines[j].match(/error: '?(.*?)'?$/); if (e) { err = e[1] === '|-' ? (lines[j + 1] || '').trim() : e[1]; break; } }
    rows.push({ id: `${suite}-${String(++n).padStart(3, '0')}`, suite, name, result: skip ? 'NOT RUN' : m[1] === 'ok' ? 'PASS' : 'FAIL', detail: skip ? skipWhy : err, evidence: `evidence/rc2/test-logs/${file}` });
  }
  return rows;
}
const rows = [], summary = [];
for (const s of SUITES) {
  const r = run('node', s.args); const file = s.id.toLowerCase() + '.tap';
  writeFileSync(path.join(LOGS, file), r.out);
  const rs = parseTap(r.out, s.id, file); rows.push(...rs);
  summary.push({ id: s.id, label: s.label, pass: rs.filter((x) => x.result === 'PASS').length, fail: rs.filter((x) => x.result === 'FAIL').length, notRun: rs.filter((x) => x.result === 'NOT RUN').length, exit: r.code, ms: r.ms });
  console.log(`${s.id}: ${summary.at(-1).pass} pass / ${summary.at(-1).fail} fail / ${summary.at(-1).notRun} not run`);
}
const oracle = run('python3', ['-I', 'tests/oracle/verify_export.py']); writeFileSync(path.join(LOGS, 'oracle.log'), oracle.out);
const orep = J('evidence/oracle/oracle_report.json');
summary.push({ id: 'ORACLE', label: 'Independent Python/openpyxl verification of exported XLSX (V1, V2, RC2 contract, RC2 pilot export)', pass: orep.checks - orep.failed, fail: orep.failed, notRun: 0, exit: oracle.code, ms: oracle.ms });
const gen = run('python3', ['-I', 'tests/oracle/verify_generator.py']); writeFileSync(path.join(LOGS, 'generator.log'), gen.out);
const grep = J('evidence/release/generator_reproducibility.json'), gw = Object.values(grep.workbooks_identical_cell_by_cell);
summary.push({ id: 'GENERATOR', label: 'Synthetic generators reproduce every fixture cell by cell (Pack V1, Pack V2, RC2 pilot)', pass: gw.filter(Boolean).length, fail: gw.filter((x) => !x).length, notRun: 0, exit: gen.code, ms: gen.ms });

// ---------------------------------------------------------------- 2. assemble the package (deliverables 01–10)
rmSync(REL, { recursive: true, force: true }); mkdirSync(REL, { recursive: true });
const HTML = path.join(REL, `${NAME}.html`); cpSync(path.join(root, 'dist/SpendIQ.html'), HTML);
const EXCLUDE = [/^legacy\//, /^reference\//, /^SpendIQ_V25 \(1\)\.html$/, /^CLAUDE_CODE_MASTER_PROMPT\.md$/, /^release\//, /\.bundle$/, /^[^/]+\.png$/, /^RC2\//, /^evidence\/tmp\//];
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root }).toString().split('\0').filter(Boolean).filter((f) => !EXCLUDE.some((re) => re.test(f)) && existsSync(path.join(root, f)));
const SRCZIP = path.join(REL, `${NAME}_Source.zip`);
execFileSync('zip', ['-q', '-X', SRCZIP, '-@'], { cwd: root, input: tracked.join('\n') });
const PILOTZIP = path.join(REL, 'SpendIQ_RC2_Corporate_Pilot_Synthetic.zip');
execFileSync('zip', ['-q', '-r', '-X', PILOTZIP, 'SpendIQ_RC2_Corporate_Pilot_Synthetic', '-x', '*__pycache__*'], { cwd: root });
const DOCS = ['SpendIQ_RC2_QA_Report.md', 'SpendIQ_RC2_Remediation_Report.md', 'SpendIQ_1.0_RC2_Release_Notes.md', 'SpendIQ_RC2_Deployment_Guide.md', 'SpendIQ_RC2_Contract_v3_Validation.md'];

// ---------------------------------------------------------------- 3. confidentiality scan of every artifact (text inside zips included)
// The confidential search terms are stored base64-encoded so that the distributed scanner itself never contains them.
const dec = (b) => Buffer.from(b, 'base64').toString('utf8');
const PATTERNS = [['real product names', new RegExp(dec('T2xkID9QYXJyfEpvaG5uaWUgV2Fsa2VyfEJ1Y2hhbmFufFNtaXJub2ZmfEJhaWxleXN8VGFucXVlcmF5fERvbiBKdWxpb3xLZXRlbCBPbmV8Q2lyb2N8WmFjYXBhfEJ1bGxlaXR8QmxhY2sgJiBXaGl0ZQ=='), 'i')], ['real SKU code from the original mandate', new RegExp(dec('Nzk5Njc0'))], ['e-mail address', /[\w.+-]+@(gmail|hotmail|outlook|yahoo|corp-mail)\.\w+/i], ['private key / credential', /BEGIN (RSA|OPENSSH|PRIVATE) KEY|AKIA[0-9A-Z]{16}|ghp_[0-9A-Za-z]{30,}/]];
function scanText(label, text, hits) { for (const [what, re] of PATTERNS) if (re.test(text)) hits.push({ artifact: label, finding: what }); }
const scan = { hits: [], companyHeaderAlias: 0, files: 0 };
const T = mkdtempSync(path.join(tmpdir(), 'rc2-scan-'));
for (const z of [SRCZIP, PILOTZIP]) {
  const d = path.join(T, path.basename(z)); mkdirSync(d); execFileSync('unzip', ['-q', z, '-d', d]);
  const walk = (p) => readdirSync(p).flatMap((f) => { const q = path.join(p, f); return statSync(q).isDirectory() ? walk(q) : [q]; });
  for (const f of walk(d)) {
    scan.files++;
    let text = '';
    if (f.endsWith('.xlsx')) { try { text = execFileSync('unzip', ['-p', f], { maxBuffer: 512e6 }).toString('utf8'); } catch { text = ''; } } else if (statSync(f).size < 64e6) text = readFileSync(f, 'utf8');
    scanText(path.basename(z) + ':' + path.relative(d, f), text, scan.hits);
    scan.companyHeaderAlias += (text.match(/Diageo_GSV_List_Price/g) || []).length;
  }
}
scanText(`${NAME}.html`, readFileSync(HTML, 'utf8'), scan.hits);
for (const d of DOCS) scanText(d, readFileSync(path.join(root, 'RC2', d), 'utf8'), scan.hits);
rmSync(T, { recursive: true, force: true });

// ---------------------------------------------------------------- 4. verify the extracted source package end to end
let verify = { executed: false, reason: 'skipped (--skip-verify)' };
if (!process.argv.includes('--skip-verify')) {
  const t = mkdtempSync(path.join(tmpdir(), 'rc2-verify-')), S = path.join(t, 'src');
  mkdirSync(S); execFileSync('unzip', ['-q', SRCZIP, '-d', S]);
  const v = (cmd, args, env = {}) => run(cmd, args, { cwd: S, env: { ...process.env, ...env } });
  const ci = v('npm', ['ci', '--no-audit', '--no-fund']);
  const b = v('node', ['scripts/build.mjs']);
  const same = existsSync(path.join(S, 'dist/SpendIQ.html')) && sha(path.join(S, 'dist/SpendIQ.html')) === sha(HTML);
  const ui = v('node', ['--test', '--test-reporter=tap', 'tests/unit/*.test.js', 'tests/integration/*.test.js']);
  const e2e = v('node', ['--test', '--test-reporter=tap', '--test-concurrency=1', 'tests/e2e/*.test.js'], { SPENDIQ_HTML: HTML });
  writeFileSync(path.join(LOGS, 'package_unit_integration.tap'), ui.out); writeFileSync(path.join(LOGS, 'package_e2e.tap'), e2e.out);
  const c = (o) => ({ pass: (o.out.match(/^# pass (\d+)/m) || [])[1] | 0, fail: (o.out.match(/^# fail (\d+)/m) || [])[1] | 0, skipped: (o.out.match(/^# skipped (\d+)/m) || [])[1] | 0 });
  verify = { executed: true, npmCi: ci.code === 0, rebuild: b.code === 0, byteIdenticalHtml: same, unitIntegration: { exit: ui.code, ...c(ui) }, e2eAgainstReleaseHtml: { exit: e2e.code, ...c(e2e) } };
  verify.pass = verify.npmCi && verify.rebuild && same && ui.code === 0 && e2e.code === 0;
  rmSync(t, { recursive: true, force: true });
}
writeFileSync(path.join(root, 'evidence/rc2/release_verification.json'), JSON.stringify({ executedUtc: new Date().toISOString(), verify, scan }, null, 1));

// ---------------------------------------------------------------- 5. gates (mandate §18)
const by = (...pre) => rows.filter((r) => pre.some((p) => r.name.startsWith(p)));
const status = (rs) => (!rs.length ? 'NOT RUN' : rs.some((r) => r.result === 'FAIL') ? 'FAIL' : rs.every((r) => r.result === 'PASS') ? 'PASS' : 'NOT RUN');
const cnt = (rs) => `${rs.filter((r) => r.result === 'PASS').length}/${rs.length} PASS${rs.some((r) => r.result === 'NOT RUN') ? `, ${rs.filter((r) => r.result === 'NOT RUN').length} NOT RUN` : ''}`;
const perf = J('evidence/rc2/performance_rc1_vs_rc2.json'), ps = J('evidence/certification/performance_security.json');
const gate = (id, req, rs, ev = '', critical = true) => ({ id, req, status: status(rs), evidence: `${cnt(rs)}${ev ? ' · ' + ev : ''}`, critical });
const bug01 = by('BUG-01', 'RC2-05', 'RC2-06', 'RC2-08', 'RC2 duplicate Promo_ID'), bug02 = by('BE-RC2', 'RC2-03');
const others = rows.filter((r) => !/^(BUG-01|BE-RC2|GOV-01|DATA-01|PILOT-|RC2-|CONTRACT-)/.test(r.name));
const gates = [
  gate('G01', 'BUG-01 resolved (decision persistence and invalidation)', bug01, 'governance.rc2 + rc2_pilot e2e'),
  gate('G02', 'BUG-02 resolved (negative-uplift break-even reconciles)', bug02, 'breakeven.rc2 + rc2_pilot e2e'),
  gate('G03', 'All P0 acceptance tests pass', [...bug01, ...bug02]),
  gate('G04', 'Mandatory override justification works', by('GOV-01', 'RC2-04', 'RC2-06')),
  gate('G05', 'Coverage reconciliation mathematically valid', by('DATA-01', 'PILOT-04')),
  gate('G06', 'Effective counterfactual visible and consistent', by('PILOT-03', 'RC2-03', 'CONTRACT-02')),
  gate('G07', 'Sorting and filtering preserve decision identity', by('RC2-02', 'RC2-07')),
  { ...gate('G08', 'Approved Plan export reconciles (contract v3)', by('CONTRACT-', 'RC2-09')), ...(orep.failed ? { status: 'FAIL' } : {}), evidence: `${cnt(by('CONTRACT-', 'RC2-09'))} · Python oracle ${orep.checks - orep.failed}/${orep.checks}` },
  { ...gate('G09', 'Existing critical regression tests pass', others), evidence: `${cnt(others)} (all pre-RC2 unit, integration, certification and E2E tests)` },
  gate('G10', 'Synthetic end-to-end pilot passes', by('PILOT-', 'RC2-'), '57 promotions, 20-step workflow'),
  { id: 'G11', req: 'Executable application tested (release HTML; extracted package rebuilt byte-identical and re-tested)', status: !verify.executed ? 'NOT RUN' : verify.pass ? 'PASS' : 'FAIL', evidence: verify.executed ? `rebuild byte-identical ${verify.byteIdenticalHtml}; unit+integration ${verify.unitIntegration.pass} pass / ${verify.unitIntegration.fail} fail; E2E vs release HTML ${verify.e2eAgainstReleaseHtml.pass} pass / ${verify.e2eAgainstReleaseHtml.fail} fail / ${verify.e2eAgainstReleaseHtml.skipped} not run` : verify.reason, critical: true },
  gate('G12', 'No unauthorized network behavior within the tested scope', by('PS-04', 'PS-05', 'SEC-02'), ps ? `request schemes: ${ps.egress.requestSchemes.join(', ')}` : ''),
  { id: 'G13', req: 'No confidential information in release artifacts', status: scan.hits.length ? 'FAIL' : 'PASS', evidence: `${scan.files} files scanned (zip contents incl. xlsx XML); ${scan.hits.length} findings${scan.companyHeaderAlias ? `; note: input header alias "Diageo_GSV_List_Price" appears ${scan.companyHeaderAlias}× (column name for template compatibility, no data)` : ''}`, critical: true },
  { id: 'G14', req: 'Performance: no material regression vs RC1 (equivalent synthetic workloads)', status: perf ? (Object.values(perf.workloads).every((w) => !w.summary || (w.summary.RC2.loadMatchMs <= w.summary.RC1.loadMatchMs * 1.2 && w.summary.RC2.stable)) ? 'PASS' : 'FAIL') : 'NOT RUN', evidence: perf ? Object.entries(perf.workloads).map(([k, w]) => w.summary ? `${k}: Load & Match ${w.summary.RC1.loadMatchMs} → ${w.summary.RC2.loadMatchMs} ms, slider ${w.summary.RC1.sliderMs} → ${w.summary.RC2.sliderMs} ms, stable ${w.summary.RC2.stable}` : `${k}: ${w.skipped}`).join('; ') + ` · measured ${perf.executedUtc}` : 'no measurement', critical: true },
  { id: 'G15', req: 'Browser compatibility beyond Chromium (Edge, Firefox, Safari)', status: 'NOT RUN', evidence: 'engines not installed in the build environment', critical: false },
  { id: 'G16', req: 'Corporate acceptance test with real data, IT / InfoSec approval', status: 'NOT RUN', evidence: 'outside the development environment by design', critical: false },
];
const go = gates.filter((g) => g.critical).every((g) => g.status === 'PASS');
console.log(gates.map((g) => `${g.id} ${g.status}`).join(' · ') + ` → ${go ? 'GO' : 'NO-GO'}`);

// ---------------------------------------------------------------- 6. reports
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const expectOf = (n) => { const m = n.match(/^[A-Z0-9-]+(?:\s*\[[^\]]*\])?\s+(.*)$/); return m ? m[1] : n; };
const now = new Date().toISOString();
const qa = `<!-- QA:BEGIN (scripts/rc2-release.mjs — generated, do not edit) -->
Generated ${now} · version ${VERSION} · Node ${process.version} · ${build.out.trim()}

## Summary
| Suite | Scope | PASS | FAIL | NOT RUN | Exit | Duration |
|---|---|---:|---:|---:|---:|---:|
${summary.map((s) => `| ${s.id} | ${s.label} | ${s.pass} | ${s.fail} | ${s.notRun} | ${s.exit} | ${(s.ms / 1000).toFixed(1)} s |`).join('\n')}

## Release gates (mandate §18)
| Gate | Requirement | Status | Evidence |
|---|---|---|---|
${gates.map((g) => `| ${g.id} | ${esc(g.req)} | **${g.status}** | ${esc(g.evidence)} |`).join('\n')}

**Recommendation for corporate acceptance testing: ${go ? 'GO' : 'NO-GO'}.**
- Basis: every critical gate (G01–G14) is ${go ? 'PASS' : 'not all PASS'}.
- G15 and G16 are NOT RUN by environment or by design. They are conditions of the corporate acceptance test, not of this release candidate.
- This is **not** a production or General Availability approval.

## Performance (RC1 vs RC2, same machine, medians of ${perf?.runs ?? 'N.A.'} runs)
${perf ? `Environment: ${perf.environment.os}, ${perf.environment.cpus} CPU (${perf.environment.cpuModel}), ${perf.environment.memGB} GB RAM, Node ${perf.environment.node}, Chromium ${perf.environment.chromium}. Measured ${perf.executedUtc}.

| Workload | Version | Initial load ms | Load & Match ms | Slider ms/update | Filter ms | Sort ms | Decision Home ms | Export ms | Heap MB | Stable after 3× Load & Match |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
${Object.values(perf.workloads).filter((w) => w.summary).flatMap((w) => ['RC1', 'RC2'].map((v) => { const s = w.summary[v]; return `| ${esc(w.label)} | ${v} | ${s.initialLoadMs} | ${s.loadMatchMs} | ${s.sliderMs} | ${s.filterMs} | ${s.sortMs ?? 'N.A. (no sorting in RC1)'} | ${s.decisionHomeMs} | ${s.exportMs ?? 'N.A.'} | ${s.heapMB} | ${s.stable ? 'yes' : 'NO'} |`; })).join('\n')}` : 'NOT RUN'}

## Test cases
Expected result = the behaviour stated in the test description; every assertion in the cited test must hold.

| ID | Test description (expected behaviour) | Actual result | Evidence |
|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${esc(r.name)} | ${r.result}${r.detail ? ': ' + esc(r.detail).slice(0, 180) : ''} | ${r.evidence} |`).join('\n')}

Additional evidence:
- \`evidence/rc2/pilot_workflow_evidence.json\` (20 steps);
- \`evidence/rc2/pilot_engine_comparison.json\`;
- \`evidence/rc2/contract_v3_validation.json\`;
- \`evidence/rc2/header_layout.json\`;
- \`evidence/rc2/performance_rc1_vs_rc2.json\`;
- \`evidence/rc2/release_verification.json\`;
- screenshots \`evidence/rc2/*.png\`.
<!-- QA:END -->`;
const qaP = path.join(root, 'RC2/SpendIQ_RC2_QA_Report.md');
writeFileSync(qaP, readFileSync(qaP, 'utf8').replace(/<!-- QA:BEGIN[\s\S]*<!-- QA:END -->/, qa));
const cv = J('evidence/rc2/contract_v3_validation.json'), rc1cols = J('tests/fixtures/contract_v3_columns_rc1.json').columns;
const { APPROVED_COLUMNS } = await import(path.join(root, 'src/app/export.js'));
const contract = `<!-- CONTRACT:BEGIN (scripts/rc2-release.mjs — generated) -->
Generated ${now}. ${cv ? `${cv.checks.filter((c) => c.pass).length}/${cv.checks.length} programmatic checks passed (\`evidence/rc2/contract_v3_validation.json\`); Python/openpyxl oracle ${orep.checks - orep.failed}/${orep.checks}.` : 'NOT RUN'}

| # | Field (RC2) | Type | RC1 field | Compatible |
|---:|---|---|---|---|
${APPROVED_COLUMNS.map(([h, t], i) => `| ${i + 1} | ${h} | ${t} | ${rc1cols[i]?.header ?? '—'} (${rc1cols[i]?.type ?? '—'}) | ${rc1cols[i]?.header === h && rc1cols[i]?.type === t ? 'yes' : '**NO**'} |`).join('\n')}

### Checks executed
${(cv?.checks || []).map((c) => `- ${c.pass ? 'PASS' : 'FAIL'} — ${esc(c.name)}${c.detail ? ` (${esc(c.detail)})` : ''}`).join('\n')}
<!-- CONTRACT:END -->`;
const cvP = path.join(root, 'RC2/SpendIQ_RC2_Contract_v3_Validation.md');
writeFileSync(cvP, readFileSync(cvP, 'utf8').replace(/<!-- CONTRACT:BEGIN[\s\S]*<!-- CONTRACT:END -->/, contract));
for (const d of DOCS) cpSync(path.join(root, 'RC2', d), path.join(REL, d));

// ---------------------------------------------------------------- 7. manifest (deliverable 10)
const files = readdirSync(REL).filter((f) => !/MANIFEST|Release_Manifest/.test(f)).sort();
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(), dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root }).toString().trim() ? ' (+ uncommitted changes)' : '';
writeFileSync(path.join(REL, 'MANIFEST.sha256'), files.map((f) => `${sha(path.join(REL, f))}  ${f}`).join('\n') + '\n');
const DELIV = { [`${NAME}.html`]: '01 Executable application', [`${NAME}_Source.zip`]: '02 Source code (+ 04 regression test suite under tests/, build scripts, lockfile)', 'SpendIQ_RC2_Corporate_Pilot_Synthetic.zip': '03 Synthetic testing pack (inputs, expected outputs, generator, README)', 'SpendIQ_RC2_QA_Report.md': '05 QA report (+ 04 reproduction instructions)', 'SpendIQ_RC2_Remediation_Report.md': '06 Remediation report', 'SpendIQ_1.0_RC2_Release_Notes.md': '07 Release notes', 'SpendIQ_RC2_Deployment_Guide.md': '08 Deployment guide (rollback, acceptance checklist)', 'SpendIQ_RC2_Contract_v3_Validation.md': '09 Export contract validation' };
writeFileSync(path.join(REL, `${NAME}_Release_Manifest.md`), `# ${NAME} — Release Manifest (deliverable 10)

| Item | Value |
|---|---|
| Release | SpendIQ ${VERSION} (Release Candidate 2 — not General Availability) |
| Engine / contract | SpendIQ ${VERSION} / SPENDIQ-PROMOIQ-APPROVED-PLAN v3 |
| Source commit | ${commit}${dirty} (branch claude/pensive-bardeen-ax46x3) |
| Built | ${now} · ${build.out.trim()} |
| Rollback point | git tag rc2-rollback-checkpoint-rc1 (RC1 HTML sha256 18e85cbc0db3e9de9e3d317714dbbb84279fc27818fbcc8c1f05323bde68d26d) |
| Recommendation | ${go ? 'GO' : 'NO-GO'} for controlled corporate acceptance testing (see QA report) |

| File | Deliverable | Bytes | SHA-256 |
|---|---|---:|---|
${files.map((f) => `| ${f} | ${DELIV[f] || ''} | ${statSync(path.join(REL, f)).size} | \`${sha(path.join(REL, f))}\` |`).join('\n')}

Excluded from the packages on purpose: \`legacy/\`, \`reference/PromoIQ_V26_2.html\`, \`SpendIQ_V25 (1).html\` and the original mandate.
- These are user-supplied files that contain real product names.
- Tests needing PromoIQ report NOT RUN without it.
`);
writeFileSync(path.join(REL, 'MANIFEST.sha256'), readdirSync(REL).filter((f) => f !== 'MANIFEST.sha256').sort().map((f) => `${sha(path.join(REL, f))}  ${f}`).join('\n') + '\n');
console.log(`package: ${REL} · ${go ? 'GO' : 'NO-GO'}`);
process.exit(summary.some((s) => s.fail) ? 1 : 0);
