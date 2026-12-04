// RC2 → GA functional equivalence: the frozen RC2 source (git ref) and the GA working tree evaluate the SAME synthetic inputs;
// every evaluation (all fields: inputs, economics, results, break-even, sensitivity, spend bridge, decision, fingerprints) and the
// exported Approved Plan workbook are compared. Only version metadata may differ. Usage: node scripts/ga/equivalence.mjs [ref]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ref = process.argv[2] || 'ga-baseline-rc2';
const T = mkdtempSync(path.join(tmpdir(), 'ga-eq-'));
execFileSync('bash', ['-c', `git archive ${ref} src | tar -x -C ${T}`], { cwd: root });
const inflateRaw = async (u8) => new Uint8Array(inflateRawSync(u8));
const load = async (base) => ({
  loader: await import(pathToFileURL(path.join(base, 'src/app/loader.js'))), model: await import(pathToFileURL(path.join(base, 'src/app/model.js'))),
  gov: await import(pathToFileURL(path.join(base, 'src/app/governance.js'))), exp: await import(pathToFileURL(path.join(base, 'src/app/export.js'))), calc: await import(pathToFileURL(path.join(base, 'src/engine/calc.js'))),
  reader: await import(pathToFileURL(path.join(base, 'src/xlsx/reader.js'))),
});
const RC2 = await load(T), GA = await load(root);
const f = (dir, n) => ({ name: n, buffer: new Uint8Array(readFileSync(path.join(root, dir, n))) });
const DATA = {
  V1: { dir: 'SpendIQ_Synthetic_Testing_Pack_V1', files: { planning: 'Promo_Planning_Synthetic.xlsx', sku: 'SKU_Master_Synthetic.xlsx', cogs: 'COGS_Master_Synthetic.xlsx', price: 'Price_Master_Synthetic.xlsx', customer: 'Customer_Channel_Master_Synthetic.xlsx', memory: 'Promo_Memory_Synthetic.xlsx' }, history: { sales: ['Weekly_Sales_History_Synthetic.xlsx'], trade: ['Trade_Spend_Synthetic.xlsx'] }, settings: [{ fx: 50, funding: 1, scale: 1, caseUnit: 'PHYSICAL', planUnit: 'EU', forwardMode: 'RATE' }] },
  V2: { dir: 'SpendIQ_Synthetic_Testing_Pack_V2', files: { planning: 'Promo_Planning_V2.xlsx', sku: 'SKU_Master_V2.xlsx', customer: 'Customer_Channel_Master_V2.xlsx', price: 'Price_Master_V2.xlsx', cogs: 'COGS_Master_V2.xlsx', memory: 'Promo_Memory_V2.xlsx' }, history: { sales: ['Weekly_Sales_History_V2_H1.xlsx', 'Weekly_Sales_History_V2_H2.xlsx'], trade: ['Trade_Spend_V2.xlsx'] }, settings: [{ fx: 58, funding: 1, scale: 1000, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE' }, { fx: 58, funding: 0.6, scale: 1000, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE', maxDiscount: 0.12, hurdle: 0.2 }] },
  PILOT: { dir: 'SpendIQ_RC2_Corporate_Pilot_Synthetic/inputs', files: { planning: 'RC2_Promo_Planning_Template.xlsx', sku: 'RC2_SKU_Master.xlsx', customer: 'RC2_Customer_Channel_Master.xlsx', price: 'RC2_Price_Master.xlsx', cogs: 'RC2_COGS_Master.xlsx', memory: 'RC2_Promo_Memory.xlsx' }, history: { sales: ['RC2_Weekly_Sales_History_FY26_H1.xlsx', 'RC2_Weekly_Sales_History_FY26_H2.xlsx'], trade: ['RC2_Trade_Spend_History.xlsx'] }, settings: [{ fx: 58, funding: 0.5, scale: 1000, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE' }, { fx: 58, funding: 0.6, scale: 1000, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE', requireEvidence: false }] },
  UNITS: { dir: 'tests/fixtures/units', files: { planning: 'Units_Promo_Plan_V8.xlsx', sku: 'Units_SKU_Mapping.xlsx', cogs: 'Units_COGS_Master.xlsx', price: 'Units_Price_Master.xlsx', customer: 'Units_Customer_Master.xlsx' }, history: { sales: ['Units_Weekly_Sales_History.xlsx'], trade: ['Units_Trade_Spend.xlsx'] }, settings: [{ fx: 58, scale: 1000, funding: 1, caseUnit: 'PHYSICAL', planUnit: '', forwardMode: 'QUALITATIVE' }] },
};
// variants per plan row: the plan scenario + modes A/B/C/D, two depths, negative and positive uplift, giveback
const variants = (s) => [s, { ...s, mode: 'A' }, { ...s, mode: 'B', cfDiscount: null }, { ...s, mode: 'D' }, { ...s, mode: 'B', cfDiscount: null, discount: 0.05, uplift: -0.03, forward: 0.2 },
  { ...s, discount: 0.2, uplift: 0.35, forward: 0.1 }, { ...s, mode: 'C', cfDiscount: 0.1, discount: 0.05, uplift: -0.05, forward: 0.5 }];
const strip = (ev) => JSON.parse(JSON.stringify(ev, (k, v) => (v instanceof Set || v instanceof Map ? [...v] : v)));
const out = { ref, executedUtc: new Date().toISOString(), datasets: {}, evaluationsCompared: 0, fieldsCompared: 0, differences: [] };
const countLeaves = (o) => (o && typeof o === 'object' ? Object.values(o).reduce((a, v) => a + countLeaves(v), 0) : 1);
for (const [id, d] of Object.entries(DATA)) {
  const files = Object.fromEntries(Object.entries(d.files).map(([k, v]) => [k, f(d.dir, v)]));
  files.history = Object.fromEntries(Object.entries(d.history).map(([k, v]) => [k, v.map((n) => f(d.dir, n))]));
  const srcA = await RC2.loader.loadSources(files, { inflateRaw }), srcB = await GA.loader.loadSources(files, { inflateRaw });
  if (JSON.stringify(strip(srcA)) !== JSON.stringify(strip(srcB))) out.differences.push({ dataset: id, what: 'parsed sources differ' });
  for (const st of d.settings) {
    const mA = RC2.model.createModel(srcA, st), mB = GA.model.createModel(srcB, st);
    let n = 0;
    for (const p of srcA.planning.rows) {
      const sA = mA.scenarioFromPlan(p), sB = mB.scenarioFromPlan(p);
      if (JSON.stringify(sA) !== JSON.stringify(sB)) out.differences.push({ dataset: id, uid: p.uid, what: 'scenario differs' });
      for (const [i, v] of variants(sA).entries()) {
        const a = strip(mA.evaluate(v)), b = strip(mB.evaluate(v));
        n++; out.evaluationsCompared++; out.fieldsCompared += countLeaves(a);
        if (JSON.stringify(a) !== JSON.stringify(b)) out.differences.push({ dataset: id, uid: p.uid, variant: i, what: 'evaluation differs' });
      }
    }
    // governance + export: identical decisions in both registries, compare every exported cell (Engine Version excluded)
    const wb = async (X, m) => {
      const g = X.gov.createRegistry(); g.reconcile(srcA.planning.rows.map((p) => m.scenarioFromPlan(p)), m.evaluate);
      for (const r of g.list()) {
        const a = r.evaluation.decision.action;
        if (a === 'APPROVE') g.setStatus(r.uid, 'APPROVED', { now: new Date('2026-12-01T00:00:00Z') });
        else if (a === 'TEST') g.setStatus(r.uid, 'TEST_AUTHORIZED', { now: new Date('2026-12-01T00:00:00Z') });
        else if (a === 'REDESIGN' || a === 'OPTIMIZE') g.setStatus(r.uid, 'APPROVED', { now: new Date('2026-12-01T00:00:00Z'), override: { reason: 'Synthetic equivalence check: defensive account activity', confirmed: true } });
      }
      const w = await X.reader.openWorkbook(X.exp.approvedPlanWorkbook(g.list(), new Date('2026-12-01T00:00:00Z')), { inflateRaw });
      const res = {}; for (const s of w.sheetNames) res[s] = await w.readSheet(s); return res;
    };
    const A = await wb(RC2, mA), B = await wb(GA, mB);
    let cells = 0, diff = 0;
    for (const s of Object.keys(A)) {
      const ver = A[s][0]?.indexOf('Engine Version');
      A[s].forEach((row, i) => row.forEach((c, j) => {
        cells++;
        if (c === B[s][i][j]) return;
        const isVersion = (j === ver && i > 0) || (s === 'Read Me' && /^SpendIQ 1\.0\.0/.test(String(c)));
        if (isVersion) return;
        diff++; out.differences.push({ dataset: id, sheet: s, row: i, col: A[s][0]?.[j], rc2: c, ga: B[s][i][j] });
      }));
    }
    out.datasets[`${id}${d.settings.length > 1 ? '@' + JSON.stringify(st) : ''}`] = { planRows: srcA.planning.rows.length, evaluations: n, exportCells: cells, exportDifferencesOtherThanVersion: diff, approvedRows: A['Approved Plan'].length - 1 };
  }
}
// mandatory marginal-economics regression on both engines (giveback 0/10/20/50 %)
const econ = { gsv: 200, other: 30, cogs: 50, fundingBase: 100 };
out.marginalFixture = [];
for (const fwd of [0, 0.1, 0.2, 0.5]) for (const u of [-0.03, -0.05, 0.1]) {
  const i = { baselineEU: 1000, discount: 0.05, cfDiscount: 0.1, uplift: u, forward: fwd, cannib: 0, econ, mode: 'C' };
  const a = RC2.calc.calc(i), b = GA.calc.calc(i), atBE = GA.calc.calc({ ...i, uplift: b.beUplift });
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) out.differences.push({ fixture: 'marginal', forward: fwd, uplift: u });
  out.marginalFixture.push({ giveback: fwd, uplift: u, vol: b.vol, spend: b.spend, netGP: b.netGP, cfSpend: b.cfSpend, spendSaving: b.spendSaving, netIroi: b.netIroi, cfGpPerEU: b.cfGpPerEU, gpPerEU: b.gpPerEU, beUplift: b.beUplift, netGPAtUnroundedBE: atBE.netGP, tolerableVolumeLoss: b.tolerableVolumeLoss, identicalToRC2: same });
}
out.equivalent = out.differences.length === 0;
out.versions = { rc2: RC2.exp.ENGINE_VERSION, ga: GA.exp.ENGINE_VERSION, contractRc2: RC2.exp.CONTRACT_VERSION, contractGa: GA.exp.CONTRACT_VERSION };
rmSync(T, { recursive: true, force: true });
mkdirSync(path.join(root, 'evidence/ga'), { recursive: true });
writeFileSync(path.join(root, 'evidence/ga/equivalence_rc2_vs_ga.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ equivalent: out.equivalent, evaluations: out.evaluationsCompared, fields: out.fieldsCompared, differences: out.differences.length, datasets: out.datasets, versions: out.versions }, null, 1));
process.exit(out.equivalent ? 0 : 1);
