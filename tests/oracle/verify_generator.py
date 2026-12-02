"""Regenerates the synthetic pack in a temporary directory and compares every workbook cell by cell
with the committed fixtures. Writes evidence/release/generator_reproducibility.json; exits non-zero on mismatch."""
import json, pathlib, shutil, subprocess, sys, tempfile, datetime
from openpyxl import load_workbook

ROOT = pathlib.Path(__file__).resolve().parents[2]
PACK = ROOT / 'SpendIQ_Synthetic_Testing_Pack_V1'
with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    shutil.copy(PACK / 'generate.py', tmp / 'generate.py')
    subprocess.run([sys.executable, '-I', 'generate.py'], cwd=tmp, check=True, capture_output=True)
    res = {}
    for f in sorted(PACK.glob('*.xlsx')):
        a, b = load_workbook(f, read_only=True), load_workbook(tmp / f.name, read_only=True)
        res[f.name] = a.sheetnames == b.sheetnames and all(list(a[s].iter_rows(values_only=True)) == list(b[s].iter_rows(values_only=True)) for s in a.sheetnames)
    manifest = (PACK / 'manifest.json').read_text() == (tmp / 'manifest.json').read_text()
out = {'executed_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'python': sys.version.split()[0],
       'workbooks_identical_cell_by_cell': res, 'manifest_identical': manifest, 'pass': all(res.values()) and manifest}
(ROOT / 'evidence/release').mkdir(parents=True, exist_ok=True)
(ROOT / 'evidence/release/generator_reproducibility.json').write_text(json.dumps(out, indent=2))
print(f"generator reproducibility: {sum(res.values())}/{len(res)} workbooks identical, manifest {manifest}")
sys.exit(0 if out['pass'] else 1)
