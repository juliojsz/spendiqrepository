// Builds the release package: release/SpendIQ_V1.0_RC/ + release/SpendIQ_V1.0_RC.zip with MANIFEST.sha256.
// Usage: node scripts/package.mjs            (assemble + zip)
//        node scripts/package.mjs --verify   (assemble + zip + verify the extracted package end to end)
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, readdirSync, statSync, readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'SpendIQ_V1.0_RC';
const REL = path.join(root, 'release'), PKG = path.join(REL, NAME), ZIP = path.join(REL, NAME + '.zip');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64e6, ...opts }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };

// 1. build
execFileSync('node', ['scripts/build.mjs'], { cwd: root, stdio: 'inherit' });
rmSync(REL, { recursive: true, force: true });
mkdirSync(PKG, { recursive: true });

// 2. assemble
const DOCS = ['README.md', 'RELEASE_CERTIFICATION.md', 'SECURITY_AND_CONFIDENTIALITY.md', 'USER_GUIDE.md', 'DATA_DICTIONARY.md', 'ARCHITECTURE.md', 'FINANCIAL_METHODOLOGY.md', 'CHANGELOG.md', 'TEST_REPORT.md', 'KNOWN_LIMITATIONS.md',
  'DEPLOYMENT_AND_ROLLBACK.md', 'CORPORATE_VALIDATION_CHECKLIST.md', 'RELEASE_CHECKLIST.md', 'REQUIREMENTS_TRACEABILITY.md', 'DEVELOPMENT_STATUS.md'];
cpSync(path.join(root, 'dist/SpendIQ.html'), path.join(PKG, `${NAME}.html`));
mkdirSync(path.join(PKG, 'docs'));
for (const d of DOCS) cpSync(path.join(root, d), path.join(PKG, 'docs', d));
const SRC = path.join(PKG, 'source');
const skip = (p) => /node_modules|evidence[\\/]tmp|__pycache__|\.bundle$/.test(p);
for (const item of ['src', 'scripts', 'tests', 'legacy', 'reference', 'SpendIQ_Synthetic_Testing_Pack_V1', 'SpendIQ_Synthetic_Testing_Pack_V2', 'package.json', 'package-lock.json', '.gitignore', 'CLAUDE.md', 'CLAUDE_CODE_MASTER_PROMPT.md', ...DOCS])
  cpSync(path.join(root, item), path.join(SRC, item), { recursive: true, filter: (p) => !skip(p) });
cpSync(path.join(root, 'evidence/legacy'), path.join(SRC, 'evidence/legacy'), { recursive: true }); // regression snapshot used by tests
cpSync(path.join(root, 'SpendIQ_Synthetic_Testing_Pack_V1'), path.join(PKG, 'fixtures/SpendIQ_Synthetic_Testing_Pack_V1'), { recursive: true });
cpSync(path.join(root, 'SpendIQ_Synthetic_Testing_Pack_V2'), path.join(PKG, 'fixtures/SpendIQ_Synthetic_Testing_Pack_V2'), { recursive: true, filter: (p) => !skip(p) });
cpSync(path.join(root, 'evidence'), path.join(PKG, 'evidence'), { recursive: true, filter: (p) => !skip(p) });

const htmlSha = sha(path.join(PKG, `${NAME}.html`));
writeFileSync(path.join(PKG, 'RELEASE_NOTES.md'), `# ${NAME} — Release package

**Version:** SpendIQ 1.0.0-rc.1. **Git tag:** \`v1.0.0-rc.1\`. **Built:** ${new Date().toISOString()}.
**Application SHA-256:** \`${htmlSha}\`.

## Contents (deliverables)
| # | Deliverable | Path |
|---|---|---|
| 1 | SpendIQ_V1.0_RC.html (self-contained, offline) | \`${NAME}.html\` |
| 2 | Complete modular source code | \`source/src\`, \`source/scripts\`, \`source/package.json\`, \`source/package-lock.json\` |
| 3 | Automated regression test suite | \`source/tests\` (unit, integration, certification, e2e, closed loop, performance/security, oracle, legacy) |
| 4 | Synthetic Testing Pack V2 (golden datasets, independent Python oracle, PromoIQ actuals) | \`fixtures/SpendIQ_Synthetic_Testing_Pack_V2\` (+ Pack V1 in \`fixtures/SpendIQ_Synthetic_Testing_Pack_V1\`) |
| 5 | Financial methodology | \`docs/FINANCIAL_METHODOLOGY.md\` |
| 6 | Data dictionary | \`docs/DATA_DICTIONARY.md\` |
| 7 | User guide | \`docs/USER_GUIDE.md\` |
| 8 | Technical architecture | \`docs/ARCHITECTURE.md\` |
| 9 | Test execution report and release gates | \`docs/TEST_REPORT.md\`, \`docs/RELEASE_CERTIFICATION.md\`, \`evidence/\` |
| 10 | Known limitations (incl. confidentiality) | \`docs/KNOWN_LIMITATIONS.md\`, \`docs/SECURITY_AND_CONFIDENTIALITY.md\` |
| 11 | Deployment instructions | \`docs/DEPLOYMENT_AND_ROLLBACK.md\` §1–3, §5 |
| 12 | Rollback instructions | \`docs/DEPLOYMENT_AND_ROLLBACK.md\` §4 |
| 13 | Corporate UAT checklist | \`docs/CORPORATE_VALIDATION_CHECKLIST.md\` |

Also included:
- \`docs/RELEASE_CHECKLIST.md\` and \`docs/REQUIREMENTS_TRACEABILITY.md\`;
- \`source/legacy\` (the V25 regression reference) and \`source/reference\` (PromoIQ V26.2, unmodified, closed-loop contract).

## Verify
\`\`\`bash
sha256sum -c MANIFEST.sha256
\`\`\`
Rebuild and test from source (Node ≥ 20, Python 3 + openpyxl; Playwright Chromium for e2e):
\`\`\`bash
cd source && npm ci && npm run build && npm test && npm run e2e && npm run oracle
\`\`\`

## Verdict
Technically verified Release Candidate on **synthetic data** (see docs/RELEASE_CERTIFICATION.md, docs/TEST_REPORT.md).
**Corporate production readiness is NOT declared.** docs/CORPORATE_VALIDATION_CHECKLIST.md sections A–E are open; they must be completed on real data and signed off by RGM, Finance, Commercial and IT.
No corporate or real commercial data is included in this package.
`);

// 3. manifest + zip
const files = walk(PKG).filter((p) => !p.endsWith('MANIFEST.sha256')).sort();
writeFileSync(path.join(PKG, 'MANIFEST.sha256'), files.map((p) => `${sha(p)}  ${path.relative(PKG, p).split(path.sep).join('/')}`).join('\n') + '\n');
rmSync(ZIP, { force: true });
execFileSync('zip', ['-qr', ZIP, NAME], { cwd: REL });
console.log(`${files.length + 1} files · ${(statSync(ZIP).size / 1048576).toFixed(1)} MB · html sha256 ${htmlSha}`);

// 4. optional end-to-end verification of the extracted package
if (process.argv.includes('--verify')) {
  const t = mkdtempSync(path.join(tmpdir(), 'spendiq-verify-'));
  const steps = {};
  steps.unzip = run('unzip', ['-q', ZIP, '-d', t]).code === 0;
  const P = path.join(t, NAME);
  const m = run('sha256sum', ['-c', '--quiet', 'MANIFEST.sha256'], { cwd: P });
  steps.manifest = { pass: m.code === 0, files: files.length, failures: m.out.trim() || null };
  steps.htmlEqualsBuild = sha(path.join(P, `${NAME}.html`)) === sha(path.join(root, 'dist/SpendIQ.html'));
  const html = readFileSync(path.join(P, `${NAME}.html`), 'utf8');
  steps.selfContained = !/<script[^>]+src=|<link[^>]+href=["']https?:|@import\s+url\(/i.test(html) && html.includes('Content-Security-Policy');
  const S = path.join(P, 'source');
  const ci = run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: S });
  steps.npmCi = ci.code === 0;
  const b = run('node', ['scripts/build.mjs'], { cwd: S });
  steps.rebuildFromSource = { pass: b.code === 0, sameBytesAsRelease: existsSync(path.join(S, 'dist/SpendIQ.html')) && sha(path.join(S, 'dist/SpendIQ.html')) === htmlSha };
  const tests = run('node', ['--test', 'tests/unit/*.test.js', 'tests/integration/*.test.js'], { cwd: S });
  steps.unitIntegrationFromSource = { exit: tests.code, summary: (tests.out.match(/^# (tests|pass|fail) \d+/gm) || []).join(' · ') };
  const e2e = run('node', ['--test', '--test-concurrency=1', 'tests/e2e/*.test.js'], { cwd: S, env: { ...process.env, SPENDIQ_HTML: path.join(P, `${NAME}.html`) } });
  steps.e2eAgainstReleaseHtml = { exit: e2e.code, summary: (e2e.out.match(/^# (tests|pass|fail) \d+/gm) || []).join(' · ') };
  const o = run('python3', ['-I', 'tests/oracle/verify_export.py'], { cwd: S });
  steps.oracleFromPackage = { exit: o.code, summary: o.out.trim().split('\n').pop() };
  const ok = steps.unzip && steps.manifest.pass && steps.htmlEqualsBuild && steps.selfContained && steps.npmCi && steps.rebuildFromSource.pass && steps.rebuildFromSource.sameBytesAsRelease && steps.unitIntegrationFromSource.exit === 0 && steps.e2eAgainstReleaseHtml.exit === 0 && steps.oracleFromPackage.exit === 0;
  const report = { executedUtc: new Date().toISOString(), package: `${NAME}.zip`, zipSha256: sha(ZIP), htmlSha256: htmlSha, steps, pass: ok };
  mkdirSync(path.join(root, 'evidence/release'), { recursive: true });
  writeFileSync(path.join(root, 'evidence/release/artifact_verification.json'), JSON.stringify(report, null, 2));
  // gate G17 in RELEASE_CERTIFICATION.md (the final, non-verify packaging run then ships the updated document)
  const certP = path.join(root, 'RELEASE_CERTIFICATION.md'), cert = readFileSync(certP, 'utf8');
  let upd = cert.replace(/\| G17 \| ([^|]+) \| \*\*[A-Z ]+\*\* \| [^\n]*/, `| G17 | $1 | **${ok ? 'PASS' : 'FAIL'}** | ${ok ? 'manifest OK, rebuild byte-identical, unit/integration/e2e/oracle pass from the extracted package' : 'see failures'} · zip sha256 ${report.zipSha256.slice(0, 16)}… · evidence/release/artifact_verification.json |`);
  const st = [...upd.matchAll(/^\| G\d+ \|[^\n]*\| \*\*([A-Z ]+)\*\* \|/gm)].map((m) => m[1]);
  upd = upd.replace(/\*\*Totals:\*\*[^\n]*/, `**Totals:** ${['PASS', 'FAIL', 'NOT EXECUTED', 'PENDING'].map((k) => `${k} ${st.filter((x) => x === k).length}`).join(' · ')}`);
  writeFileSync(certP, upd);
  rmSync(t, { recursive: true, force: true });
  console.log(JSON.stringify(report, null, 2));
  process.exit(ok ? 0 : 1);
}
