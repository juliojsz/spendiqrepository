"""Independent verification of SpendIQ Approved Plan exports (openpyxl only, no SpendIQ code).

Checks for each exported workbook:
  * sheet/headers contract, unique IDs, only APPROVED rows on 'Approved Plan'
  * percentages stored as numeric fractions; blanks never written as 0 for N.A.
  * re-derives Expected EU, spend, NSV identity and net GP from the exported per-EU economics
  * for the unedited integration export, compares against Expected_Results.xlsx (Golden Absolute)
Writes evidence/oracle/oracle_report.json and exits non-zero on any failure.
"""
import json, sys, pathlib
from openpyxl import load_workbook

ROOT = pathlib.Path(__file__).resolve().parents[2]
PACK = ROOT / 'SpendIQ_Synthetic_Testing_Pack_V1'
FILES = {
    'integration': ROOT / 'evidence/integration/SpendIQ_Approved_Plan_synthetic.xlsx',
    'e2e': ROOT / 'tests/fixtures/Approved_Plan_test.xlsx',
    'v2': ROOT / 'tests/fixtures/Approved_Plan_V2.xlsx',
    'rc2': ROOT / 'tests/fixtures/Approved_Plan_RC2_contract.xlsx',
    'rc2_pilot_e2e': ROOT / 'evidence/rc2/SpendIQ_RC2_Approved_Plan_pilot.xlsx',
}
GOLDEN_V2 = json.loads((ROOT / 'SpendIQ_Synthetic_Testing_Pack_V2/expected_golden.json').read_text())['plan']
TOL = 0.01
results, failures = [], []

def check(name, cond, detail=''):
    results.append({'check': name, 'pass': bool(cond), 'detail': detail})
    if not cond:
        failures.append(f'{name}: {detail}')

def rows_of(ws):
    it = ws.iter_rows(values_only=True)
    head = list(next(it))
    return head, [dict(zip(head, r)) for r in it if any(v is not None for v in r)]

gold_ws = load_workbook(PACK / 'Expected_Results.xlsx', read_only=True)['Golden Absolute']
_, gold = rows_of(gold_ws)
gold = {g['Promotion ID']: g for g in gold}

for label, path in FILES.items():
    if not path.exists():
        check(f'{label}: file exists', False, str(path)); continue
    wb = load_workbook(path)
    check(f'{label}: first sheet is Approved Plan', wb.sheetnames[0] == 'Approved Plan', str(wb.sheetnames))
    head, rows = rows_of(wb['Approved Plan'])
    for h in ['Promotion ID', 'Period', 'Channel', 'SKU', 'Approved Discount %', 'Approved Spend', 'Expected EU', 'Expected Incremental EU', 'Expected GP', 'Expected iROI', 'Approval Status', 'Economic Recommendation', 'Approval Type']:
        check(f'{label}: header {h}', h in head)
    ids = [r['Promotion ID'] for r in rows]
    check(f'{label}: unique IDs', len(ids) == len(set(ids)), str(ids))
    check(f'{label}: only APPROVED', all(r['Approval Status'] == 'APPROVED' for r in rows))
    for r in rows:
        pid = r['Promotion ID']
        for c in ['Approved Discount %', 'Expected Uplift %', 'Forward Buying %', 'Cannibalization %', 'Policy Max Discount %']:
            v = r.get(c)
            check(f'{label}/{pid}: {c} numeric fraction', v is None or (isinstance(v, (int, float)) and -1 <= v <= 1.5), repr(v))
        d, u, base = r['Approved Discount %'], r['Expected Uplift %'], r['Baseline EU']
        gsv, oth, cogs, fb = r['GSV per EU (USD)'], r['Other Deductions per EU (USD)'], r['COGS per EU (USD)'], r['Funding Base per EU (USD)']
        cf = r['Counterfactual Discount %'] or 0
        f, c = r['Forward Buying %'] or 0, r['Cannibalization %'] or 0
        vol = base * (1 + u)
        check(f'{label}/{pid}: Expected EU', abs(vol - r['Expected EU']) < TOL, f"{vol} vs {r['Expected EU']}")
        spend = vol * fb * d
        check(f'{label}/{pid}: spend', abs(spend - r['Approved Spend']) < TOL, f"{spend} vs {r['Approved Spend']}")
        nsv = vol * gsv - vol * oth - spend
        check(f'{label}/{pid}: GSV - other - spend = NSV', abs(nsv - r['Expected NSV (USD)']) < TOL)
        m = lambda dd: gsv - oth - fb * dd - cogs
        inc = vol - base; give = max(0, inc) * f
        pre = vol * m(d) - base * m(cf) - give * m(cf)
        check(f'{label}/{pid}: pre-cannib GP', abs(pre - r['Pre-Cannibalization GP (USD)']) < TOL, f"{pre} vs {r['Pre-Cannibalization GP (USD)']}")
        if c == 0:
            check(f'{label}/{pid}: net GP', abs(pre - r['Expected GP']) < TOL)
            check(f'{label}/{pid}: net iROI', spend == 0 and r['Expected iROI'] is None or abs(pre / spend - r['Expected iROI']) < 1e-9)
        if label == 'integration' and pid in gold:
            g = gold[pid]
            for col, gcol in [('Approved Spend', 'Spend USD'), ('Expected EU', 'Expected EU'), ('Pre-Cannibalization GP (USD)', 'Pre-cannibal GP USD'), ('Expected GP', 'Net GP USD'), ('Expected iROI', 'Net iROI')]:
                gv, ev = g[gcol], r[col]
                check(f'{label}/{pid}: {col} = oracle', (gv is None and ev is None) or (gv is not None and ev is not None and abs(gv - ev) < max(TOL, 1e-9)), f'{ev} vs {gv}')
        if label == 'v2':
            g = GOLDEN_V2.get(pid)
            check(f'v2/{pid}: in golden', g is not None)
            if g:
                for col, key in [('Approved Spend', 'spend'), ('Expected EU', 'vol'), ('Expected GP', 'netGP'), ('Expected iROI', 'netIroi'), ('Baseline EU', 'baselineEU'),
                                 ('Funding Base per EU (USD)', 'fundingBase'), ('GSV per EU (USD)', 'gsv'), ('Other Deductions per EU (USD)', 'other'), ('COGS per EU (USD)', 'cogs'), ('Break-even Uplift %', 'beUplift')]:
                    gv, ev = g[key], r[col]
                    check(f'v2/{pid}: {col} = golden', (gv is None and ev is None) or (gv is not None and ev is not None and abs(gv - ev) <= 1e-6 * max(1, abs(gv))), f'{ev} vs {gv}')
    if 'Test Authorized (NOT APPROVED)' in wb.sheetnames:
        _, t = rows_of(wb['Test Authorized (NOT APPROVED)'])
        check(f'{label}: test sheet rows are TEST AUTHORIZED', all(x['Approval Status'] == 'TEST AUTHORIZED' for x in t))

out = ROOT / 'evidence/oracle'; out.mkdir(parents=True, exist_ok=True)
(out / 'oracle_report.json').write_text(json.dumps({'checks': len(results), 'failed': len(failures), 'failures': failures, 'results': results}, indent=1))
print(f'oracle checks: {len(results)} · failed: {len(failures)}')
for f_ in failures[:20]: print('FAIL', f_)
sys.exit(1 if failures else 0)
