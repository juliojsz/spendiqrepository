"""SpendIQ RC2 Corporate Pilot — synthetic end-to-end test pack (fictitious data only).

57 planned promotions, 3 fiscal periods (FY27 P01–P03), 4 channels, 11 fictitious SKUs. Every expected value is derived in plain
Python from the design parameters below and the published methodology (FINANCIAL_METHODOLOGY.md); no SpendIQ code is used.
Contents: positive / negative / near-break-even promotions, habitual promotion (habitual depth 8.7654 %), discount-reduction and
negative-uplift lab scenarios, low / insufficient confidence, no historical response evidence, missing financial records, missing
effective price dates, returns and reversals, duplicate trade lines, unmatched sales (coverage < 100 %).
Run:  python3 -I generate_rc2_pilot.py      → inputs/*.xlsx, expected/expected_results.json, expected/Expected_Results.xlsx
"""
from pathlib import Path
from datetime import date, timedelta
import json, statistics, zipfile
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill

P = Path(__file__).parent
IN, EX = P / 'inputs', P / 'expected'
IN.mkdir(exist_ok=True); EX.mkdir(exist_ok=True)
FX, SCALE, FUNDING = 58.0, 1000, 0.5
W0 = date(2025, 7, 7)
PERIODS = {'P01': ('2026-07-06', '2026-08-02'), 'P02': ('2026-08-03', '2026-08-30'), 'P03': ('2026-08-31', '2026-09-27')}
SETTINGS = {'fx': FX, 'funding': FUNDING, 'scale': SCALE, 'caseUnit': 'PHYSICAL', 'planUnit': '', 'forwardMode': 'QUALITATIVE'}
HAB = 0.087654

def book(path, sheets):
    w = Workbook(); w.remove(w.active)
    for sn, head, rows in sheets:
        s = w.create_sheet(sn); s.append(head)
        for r in rows: s.append(list(r))
        for c in s[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='17345F')
    w.save(path)

SKUS = {
 'K1': dict(id='880001', label='Aurora Reserve 750', brand='AURORA', ml=750, pack='12X01 STANDARD', bpc=12, price=120.0, cur='USD', unit='CASE', G=180.0, O=25.0, cogs=(40.0, 'EU'), to=None),
 'K2': dict(id='880002', label='Aurora Habit 750', brand='AURORA', ml=750, pack='12X01 STANDARD', bpc=12, price=110.0, cur='USD', unit='CASE', G=175.0, O=22.0, cogs=(38.0, 'EU'), to=None),
 'K3': dict(id='880003', label='Borealis Crest 700', brand='BOREALIS', ml=700, pack='06X01 STANDARD', bpc=6, price=6960.0, cur='DOP', unit='CASE', G=200.0, O=30.0, cogs=(21.0, 'CASE'), to=None),
 'K4': dict(id='880004', label='Cirrus Peak 1L', brand='CIRRUS', ml=1000, pack='12X01 STANDARD', bpc=12, price=150.0, cur='USD', unit='EU', G=210.0, O=20.0, cogs=(50.0, 'EU'), to=None),
 'K5': dict(id='880005', label='Delta Twin 750', brand='DELTA', ml=750, pack='06X01 STANDARD', bpc=6, price=70.0, cur='USD', unit='CASE', G=170.0, O=20.0, cogs=(35.0, 'EU'), to=None),
 'K6': dict(id='880006', label='Echo Lapsed 750', brand='ECHO', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=160.0, O=20.0, cogs=(40.0, 'EU'), to='2026-03-31'),
 'K7': dict(id='880007', label='Fjord Nocost 750', brand='FJORD', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=160.0, O=20.0, cogs=None, to=None),
 'K8': dict(id='880008', label='Gale Mini 375', brand='GALE', ml=375, pack='04X06', bpc=24, price=100.0, cur='USD', unit='CASE', G=150.0, O=15.0, cogs=(30.0, 'EU'), to=None),
 'K9': dict(id='880009', label='Halo Returns 750', brand='HALO', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=165.0, O=18.0, cogs=(42.0, 'EU'), to=None),
 'K10': dict(id='880010', label='Iris Newlaunch 750', brand='IRIS', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=160.0, O=20.0, cogs=(40.0, 'EU'), to=None),
 'Z': dict(id='880099', label='Zenith Anchor 750', brand='ZENITH', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=150.0, O=20.0, cogs=(40.0, 'EU'), to=None),
}
for s in SKUS.values():
    s['eupc'] = s['bpc'] * s['ml'] / 9000.0
    usd = s['price'] if s['cur'] == 'USD' else s['price'] / FX
    s['listPerEU'] = usd if s['unit'] == 'EU' else usd / s['eupc']
    s['listUsdCase'] = usd * s['eupc'] if s['unit'] == 'EU' else usd
    s['cogsEU'] = None if s['cogs'] is None else (s['cogs'][0] if s['cogs'][1] == 'EU' else s['cogs'][0] / s['eupc'])
    s['margin'] = None if s['cogsEU'] is None else s['G'] - s['O'] - s['cogsEU']
CUST = {
 'MODERNO': [('670001', 10), ('670002', 8), ('670003', 6), ('670004', 6)],
 'DDR': [('670011', 10), ('670012', 8), ('670013', 6), ('670014', 6)],
 'SMI': [('670021', 20)],
 'ON TRADE': [('670031', 10), ('670032', 8), ('670033', 6), ('670034', 6)],
}
CNAME = lambda c: f'Fictional Outlet {c[-3:]}'
wk = lambda k: W0 + timedelta(weeks=k)
def fp(d): fy = d.year + (d.month >= 7); return fy, f'FY{fy % 100:02d} P{(d.month - 7) % 12 + 1:02d}'

K1_PROMO = {6 + 4 * i: ((0.10, 0.18) if i % 3 == 2 else (0.15, 0.30)) for i in range(12)}
K2_PROMO = {k: (HAB, 0.12) for k in range(52) if k % 4 != 3}
Z_PROMO = {0: (0.05, 0.0), 51: (0.05, 0.0)}
SALES = [('K1', 'MODERNO', None, range(52), 1.0, K1_PROMO), ('K1', 'DDR', None, range(52), 1.0, {}), ('K1', 'SMI', None, range(52), 1.0, {}),
         ('K2', 'DDR', None, range(52), 1.0, K2_PROMO), ('K3', 'SMI', None, range(52), 1.0, {}), ('K4', 'ON TRADE', None, range(46, 52), 1.0, {}),
         ('K5', 'MODERNO', None, range(52), 1.0, {}), ('K6', 'MODERNO', None, range(52), 0.5, {}), ('K7', 'MODERNO', None, range(52), 0.5, {}),
         ('K8', 'DDR', ['670011'], range(47, 52), 0.1, {}), ('K9', 'MODERNO', None, range(52), 0.5, {}), ('Z', 'SMI', None, range(52), 0.25, Z_PROMO)]
cells = []   # (cust, channel, key, week, cases, depth, has_financials)
for key, ch, only, wr, mult, promo in SALES:
    for cid, base in CUST[ch]:
        if only and cid not in only: continue
        for k in wr:
            if key == 'K9' and cid == '670004' and k % 10 == 3: continue           # K9: that customer only RETURNS in these weeks (see RETURNS)
            d, u = promo.get(k, (0.0, 0.0))
            fin = not (key == 'K9' and cid == '670003' and k % 5 == 0)            # K9: some sales without GSV/NSV (unmatched)
            cells.append((cid, ch, key, k, base * mult * (1 + u), d, fin))
# K9 returns: customer 670004 returns 1 case in weeks k % 10 == 3, weeks in which it buys nothing (return-only cells)
RETURNS = [('670004', 'MODERNO', 'K9', k, -1.0) for k in range(52) if k % 10 == 3]

trade, rid, ts_cell = [], 0, {}
for cid, ch, key, k, cases, d, fin in cells:
    if d <= 0: continue
    s = SKUS[key]; rid += 1
    dop = cases * s['listUsdCase'] * d * FX
    ts_cell[(cid, s['id'], k)] = ts_cell.get((cid, s['id'], k), 0) + dop / FX
    trade.append([cid, s['id'], ch, cases, dop, d, -d * 100, wk(k).isoformat(), fp(wk(k))[1], s['id'], s['label'], f'INV-RC2-{rid:05d}', 1, 'ZPR1', f'RC2-{rid:05d}', rid])
k9 = SKUS['K9']['id']
extra = [list(trade[5]), ['670001', k9, 'MODERNO', 0, 4000.0, 0.05, -5, wk(15).isoformat(), fp(wk(15))[1], k9, SKUS['K9']['label'], 'INV-RC2-R1', 1, 'ZPR1', 'RC2-R1', 99002],
         ['670001', k9, 'MODERNO', 0, -4000.0, 0.05, -5, wk(15).isoformat(), fp(wk(15))[1], k9, SKUS['K9']['label'], 'INV-RC2-R1', 1, 'ZPR1-REV', 'RC2-R2', 99003]]
extra[0][-1] = 99001
TRADE_EXPECT = {'duplicates': 1, 'grossPositiveDop': sum(r[4] for r in trade) + 4000.0, 'reversalsDop': -4000.0, 'netDop': sum(r[4] for r in trade)}

HEAD = ['Fiscal Year Name', 'Fiscal Period Name', 'Calendar Week', 'Calendar Week Number', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume', 'Depletion GSV', 'Depletion NSV']
sales = []
for cid, ch, key, k, cases, d, fin in cells:
    s = SKUS[key]; eu = cases * s['eupc']; dt = wk(k); fy, per = fp(dt); ts = ts_cell.get((cid, s['id'], k), 0.0)
    sales.append([f'FY{fy % 100:02d}', per, dt.strftime('%d/%m/%Y'), dt.isocalendar()[1], ch, cid, CNAME(cid), s['id'], s['label'], f"{s['ml']}ml", cases,
                  s['G'] * eu / SCALE if fin else None, ((s['G'] - s['O']) * eu - ts) / SCALE if fin else None])
for cid, ch, key, k, cases in RETURNS:
    s = SKUS[key]; eu = cases * s['eupc']; dt = wk(k); fy, per = fp(dt)
    sales.append([f'FY{fy % 100:02d}', per, dt.strftime('%d/%m/%Y'), dt.isocalendar()[1], ch, cid, CNAME(cid), s['id'], s['label'], f"{s['ml']}ml", cases, s['G'] * eu / SCALE, (s['G'] - s['O']) * eu / SCALE])
# K9 coverage truth (positive-volume basis): every K9 cell is in the window, coverage and the single price regime
k9pos = [(c, k, cases * SKUS['K9']['eupc'], fin) for c, ch, key, k, cases, d, fin in cells if key == 'K9']
ret = {(c, k): -cases * SKUS['K9']['eupc'] for c, ch, key, k, cases in RETURNS}
cell_pos = {(c, k): eu for c, k, eu, fin in k9pos}
cell_fin = {(c, k): fin for c, k, eu, fin in k9pos}
COVERAGE = {'eligiblePosEU': sum(cell_pos.values()), 'matchedPosEU': sum(eu for key, eu in cell_pos.items() if cell_fin[key]), 'returnedEU': sum(ret.values())}
COVERAGE['matchedCoverage'] = COVERAGE['matchedPosEU'] / COVERAGE['eligiblePosEU']
COVERAGE['signedNetEU'] = COVERAGE['eligiblePosEU'] - COVERAGE['returnedEU']

book(IN / 'RC2_SKU_Master.xlsx', [('SKU MAP', ['SKU', 'Individual Variant', 'Volume', 'Package Configuration'], [(s['id'], s['label'], f"{s['ml'] / 1000:g}L", s['pack']) for s in SKUS.values()])])
book(IN / 'RC2_Customer_Channel_Master.xlsx', [('CUSTOMER_MASTER', ['Customer_ID', 'Customer_Name', 'Canonical_Channel', 'Mapping_Status'], [(c, CNAME(c), ch, 'OBSERVED_UNIQUE') for ch, l in CUST.items() for c, _ in l])])
book(IN / 'RC2_Price_Master.xlsx', [('PRICE_MASTER', ['Internal_SKU', 'Variant', 'Bottle_Size_ML', 'Bottles_Per_Case', 'Distributor_List_Price', 'Diageo_GSV_List_Price', 'Effective_From', 'Effective_To', 'Currency', 'Price_Unit', 'Price_Channel'],
     [(s['id'], s['label'], s['ml'], s['bpc'], s['price'], round(s['G'] * (s['eupc'] if s['unit'] == 'CASE' else 1) * (FX if s['cur'] == 'DOP' else 1), 4), '2025-01-01', s['to'], s['cur'], s['unit'], 'ALL') for s in SKUS.values()])])
book(IN / 'RC2_COGS_Master.xlsx', [('COGS_MASTER', ['Internal_SKU', 'Product_Description', 'Bottle_Size_ML', 'EU_Per_Case', 'COGS_USD_Per_Case', 'COGS_USD_Per_EU', 'Currency', 'Mapping_Status'],
     [(s['id'], s['label'], s['ml'], None, s['cogs'][0] if s['cogs'][1] == 'CASE' else None, s['cogs'][0] if s['cogs'][1] == 'EU' else None, 'USD', 'SYNTHETIC') for s in SKUS.values() if s['cogs']])])
book(IN / 'RC2_Weekly_Sales_History_FY26_H1.xlsx', [('Weekly Sales History', HEAD, [r for r in sales if (date(int(r[2][6:]), int(r[2][3:5]), int(r[2][:2])) - W0).days // 7 < 26])])
book(IN / 'RC2_Weekly_Sales_History_FY26_H2.xlsx', [('Weekly Sales History', HEAD, [r for r in sales if (date(int(r[2][6:]), int(r[2][3:5]), int(r[2][:2])) - W0).days // 7 >= 26])])
book(IN / 'RC2_Trade_Spend_History.xlsx', [('TRADE_SPEND', ['Customer_ID', 'Internal_SKU', 'Canonical_Channel', 'Cases_Unique', 'Total_Trade_Spend_DOP', 'Discount_Rate', 'Raw_Discount_Pct', 'Invoice_Date', 'Fiscal_Period', 'Material', 'Product_Description', 'Invoice_ID', 'Invoice_Position', 'Condition_Code', 'Record_ID', 'Source_Row'], trade + extra)])

# ------------------------------------------------------------------ independent oracle
def unit_eu(q, unit, s):
    u = (unit or '').upper()
    return None if q is None else q * s['ml'] / 9000 if u == 'BOTTLES' else q * s['bpc'] * s['ml'] / 9000 if u == 'CASES' else float(q) if u == 'EU' else None
def breakeven(m0, m1, f, c, mT):
    if mT is None: return None
    if abs(m1 - m0) < 1e-12: return 0.0
    if m1 > m0: return m0 / m1 - 1 if m0 >= 0 else None
    den = m1 - f * m0 - (1 - f) * c * mT
    return (m0 - m1) / den if den > 0 else None
def calc(base, d, u, f, c, s, funding, cf=0.0, target=None, start='2026-07-06'):
    fb = None if s['to'] and s['to'] < start else s['listPerEU'] * funding
    has_hist = s is not SKUS['K10']
    econ = s['cogsEU'] is not None and fb is not None and has_hist
    out = dict(fundingBase=fb, spend=None, netGP=None, netIroi=None, beUplift=None, vol=None)
    if base is not None and u is not None:
        vol = base * (1 + u); out['vol'] = vol
        if fb is not None and d is not None: out['spend'] = vol * fb * d
    if not econ: return out
    m = lambda x: s['G'] - s['O'] - fb * x - s['cogsEU']
    mT = 0.0 if c == 0 else (target['margin'] if target else None)
    out['beUplift'] = breakeven(m(cf), m(d), f, c, mT)
    if base is None or u is None or mT is None: return out
    vol = base * (1 + u); inc = vol - base; give = max(0.0, inc) * f; pers = inc - give; cann = max(0.0, pers) * c
    netGP = vol * m(d) - base * m(cf) - give * m(cf) - cann * mT
    out.update(netGP=netGP, netIroi=netGP / out['spend'] if out['spend'] else None, cfSpend=base * fb * cf, netEU=pers - cann, gpPerEU=m(d), cfGpPerEU=m(cf))
    return out
def pts():
    p = {}
    for k, (d, u) in K1_PROMO.items(): p.setdefault(d, []).append(u)
    return {d: dict(n=len(v), median=statistics.median(v), q1=min(v), q3=max(v), conf='HIGH' if len(v) >= 8 else 'MEDIUM') for d, v in p.items()}
EVIDENCE = {('K1', 'MODERNO'): pts()}
CONF = {('K1', 'MODERNO'): 'HIGH', ('K1', 'DDR'): 'HIGH', ('K1', 'SMI'): 'MEDIUM', ('K2', 'DDR'): 'HIGH', ('K3', 'SMI'): 'MEDIUM', ('K4', 'ON TRADE'): 'LOW', ('K5', 'MODERNO'): 'HIGH', ('K8', 'DDR'): 'INSUFFICIENT', ('K9', 'MODERNO'): 'HIGH'}
def decide(r, key, ch, d, u, base, f, c, s, funding, target, start):
    if r['fundingBase'] is None or s['cogsEU'] is None or s is SKUS['K10'] or base is None: return 'DATA REVIEW'
    if c > 0 and target is None: return 'DATA REVIEW'
    if d is None or u is None: return 'DATA REVIEW'
    if not (r['spend'] and r['spend'] > 0): return 'REDESIGN'
    if r['netIroi'] < 0: return 'REDESIGN'
    best = None
    for dd, p in EVIDENCE.get((key, ch), {}).items():
        x = calc(base, dd, p['median'], f, c, s, funding, 0.0, target, start)
        if x['netGP'] is not None and x['netGP'] > 0 and (best is None or x['netGP'] > best[1]): best = (dd, x['netGP'])
    if best and d > best[0] + 0.005: return 'OPTIMIZE'
    pt = next((p for dd, p in EVIDENCE.get((key, ch), {}).items() if abs(dd - d) < 0.0125), None)
    if not (pt and u <= max(pt['q3'], pt['median'] + 0.05) + 1e-9): return 'TEST'
    if CONF.get((key, ch)) in ('LOW', 'INSUFFICIENT'): return 'TEST'
    return 'APPROVE'

# ------------------------------------------------------------------ plan: 57 promotions
rows = []   # (pid, key, ch, period, d, u, qty, unit, f, c, tkey, note)
n = 0
def add(key, ch, per, d, u, qty, unit, f=0.0, c=0.0, tkey=None, note=''):
    global n; n += 1; rows.append((f'PIL-{n:03d}', key, ch, per, d, u, qty, unit, f, c, tkey, note))
for per in PERIODS:
    s = SKUS['K1']; fb = s['listPerEU'] * FUNDING; m = lambda x: s['G'] - s['O'] - fb * x - s['cogsEU']
    near = breakeven(m(0), m(0.15), 0, 0, 0.0) + 0.002
    add('K1', 'MODERNO', per, 0.15, 0.30, 1440, 'BOTTLES', note='Evidenced depth and uplift, HIGH confidence')
    add('K1', 'MODERNO', per, 0.15, 0.45, 120, 'CASES', note='Uplift above observed range')
    add('K1', 'MODERNO', per, 0.20, 0.40, 120, 'EU', note='Deeper than the evidenced optimum')
    add('K1', 'MODERNO', per, 0.10, 0.18, 120, 'CASES', note='Evidenced 10% point (MEDIUM)')
    add('K1', 'MODERNO', per, 0.15, round(near, 6), 120, 'EU', note='Near break-even (+0.2 pp)')
    add('K1', 'MODERNO', per, 0.15, -0.05, 120, 'EU', note='Negative volume assumption')
    add('K1', 'MODERNO', per, 0.15, 0.30, 1440, 'BOTTLES', 0.20, 0.25, 'K5', 'Giveback + cannibalization of Delta Twin')
    add('K1', 'DDR', per, 0.10, 0.20, 100, 'CASES', note='No historical response evidence')
    add('K1', 'SMI', per, 0.10, 0.25, 40, 'EU', note='Single customer: MEDIUM confidence')
    add('K2', 'DDR', per, 0.10, 0.15, 100, 'CASES', note='Habitually promoted (8.7654%)')
    add('K2', 'DDR', per, 0.05, -0.02, 100, 'CASES', note='Discount reduction with volume loss (absolute plan view)')
    add('K3', 'SMI', per, 0.10, 0.35, 120, 'CASES', note='DOP price list, COGS per case')
    add('K4', 'ON TRADE', per, 0.10, 0.25, 40, 'EU', note='LOW confidence (6 weeks)')
    add('K5', 'MODERNO', per, 0.25, 0.10, 120, 'CASES', note='Value destructive')
    add('K5', 'MODERNO', per, 0.00, 0.05, 120, 'CASES', note='Zero depth: not a priced promotion')
    add('K8', 'DDR', per, 0.10, 0.20, 10, 'EU', note='INSUFFICIENT confidence')
    add('K9', 'MODERNO', per, 0.10, 0.20, 1200, 'BOTTLES', note='History with returns, reversals and unmatched sales')
    add('K9', 'MODERNO', per, 0.30, 0.05, 100, 'CASES', note='Financially negative')
add('K6', 'MODERNO', 'P01', 0.10, 0.20, 100, 'CASES', note='Price not effective on the promotion date')
add('K7', 'MODERNO', 'P01', 0.10, 0.20, 100, 'CASES', note='No COGS record')
add('K10', 'MODERNO', 'P01', 0.10, 0.20, 100, 'CASES', note='No financial history (new SKU)')
assert len(rows) == 57

def expect(row, funding):
    pid, key, ch, per, d, u, qty, unit, f, c, tkey, note = row
    s = SKUS[key]; start = PERIODS[per][0]; target = SKUS[tkey] if tkey else None
    base = unit_eu(qty, unit, s)
    r = calc(base, d, u, f, c, s, funding, 0.0, target, start)
    r.update(baselineEU=base, uplift=u, discount=d, cfDiscount=0.0, decision=decide(r, key, ch, d, u, base, f, c, s, funding, target, start))
    return r
KEYS = ['baselineEU', 'uplift', 'discount', 'cfDiscount', 'fundingBase', 'vol', 'spend', 'netGP', 'netIroi', 'beUplift', 'decision']
exp50 = {r[0]: {k: expect(r, 0.5).get(k) for k in KEYS} for r in rows}
exp60 = {r[0]: {k: expect(r, 0.6).get(k) for k in KEYS} for r in rows}
plan_rows = []
for r in rows:
    pid, key, ch, per, d, u, qty, unit, f, c, tkey, note = r
    s = SKUS[key]; sp = exp50[pid]['spend']
    plan_rows.append([pid, 'SYNTHETIC', 'FY27', per, ch, f"{s['label']} | {s['id']}", s['id'], s['brand'], *PERIODS[per], d, qty, unit, u, round(sp * 1.1, 2) if sp else 1000.0,
                      SKUS[tkey]['id'] if tkey else None, c, 'MEDIUM' if f else 'LOW', f or None, 'Discount', note])
book(IN / 'RC2_Promo_Planning_Template.xlsx', [('1_PROMO_PLAN', ['Promo_ID', 'Market', 'Fiscal_Year', 'Period', 'Channel', 'SKU_Selection', 'Material', 'Brand', 'Start_Date', 'End_Date', 'Proposed_Discount_%', 'Baseline_Units', 'Volume_Unit',
     'Expected_Uplift_%', 'Planned_Trade_Spend', 'Cannibalized_SKU', 'Cannibalization_%', 'Forward_Buying_Risk', 'Giveback_%', 'Promo_Mechanic', 'Test_Note'], plan_rows)])
book(IN / 'RC2_Promo_Memory.xlsx', [('Promo Memory', ['Market', 'FY', 'Period', 'Channel', 'SKU', 'Realized iROI', 'Persistent iROI', 'Recommended Action', 'Confidence'],
     [('SYNTHETIC', 'FY26', 'P07', 'MODERNO', SKUS['K1']['id'], 0.38, 0.29, 'OPTIMIZE', 'MEDIUM'), ('SYNTHETIC', 'FY26', 'P07', 'DDR', SKUS['K2']['id'], 0, 0, 'DATA REVIEW', 'N.A.')])])

# ------------------------------------------------------------------ pilot workflow expectations (lab, mode B, habitual SKU, P01)
s2 = SKUS['K2']; fb2 = s2['listPerEU'] * FUNDING; m2 = lambda x: s2['G'] - s2['O'] - fb2 * x - s2['cogsEU']
lab = []
for d, u, f in [(0.10, 0.15, 0.0), (0.05, 0.15, 0.0), (0.05, -0.03, 0.0), (0.05, -0.03, 0.2), (0.05, -0.08, 0.2), (0.05, 0.10, 0.2), (0.05, -0.01, 0.2)]:
    r = calc(100.0, d, u, f, 0.0, s2, FUNDING, HAB)
    lab.append(dict(discount=d, uplift=u, forward=f, cf=HAB, vol=r['vol'], spend=r['spend'], cfSpend=r['cfSpend'], netGP=r['netGP'], netIroi=r['netIroi'], beUplift=r['beUplift'],
                    tolerableVolumeLoss=-r['beUplift'] if r['beUplift'] is not None and r['beUplift'] < 0 else None))
assert abs(lab[2]['beUplift'] - (m2(HAB) / m2(0.05) - 1)) < 1e-12 and abs(lab[3]['beUplift'] - lab[2]['beUplift']) < 1e-15
portf = lambda ids, e: (lambda v: dict(n=len(v), netGP=sum(e[i]['netGP'] for i in v), spend=sum(e[i]['spend'] for i in v)))([i for i in ids if e[i]['netGP'] is not None and e[i]['spend']])
counts = {}
for v in exp50.values(): counts[v['decision']] = counts.get(v['decision'], 0) + 1
expected = {'settings': SETTINGS, 'tolerance': 1e-6, 'promotions': len(rows), 'decisionCounts50': counts, 'plan50': exp50, 'plan60': exp60,
            'portfolio50': portf(list(exp50), exp50), 'habitualDepth': HAB, 'habitualSku': SKUS['K2']['id'], 'lab': lab, 'coverageK9': COVERAGE, 'trade': TRADE_EXPECT,
            'confidence': {f"{SKUS[k]['id']}|{ch}": v for (k, ch), v in CONF.items()}, 'notes': {r[0]: r[11] for r in rows}}
(EX / 'expected_results.json').write_text(json.dumps(expected, indent=1))
book(EX / 'Expected_Results.xlsx', [('Funding 50%', ['Promo_ID', 'Note'] + KEYS, [[r[0], r[11]] + [exp50[r[0]][k] for k in KEYS] for r in rows]),
                                     ('Funding 60%', ['Promo_ID'] + KEYS, [[r[0]] + [exp60[r[0]][k] for k in KEYS] for r in rows]),
                                     ('Lab mode B habitual', list(lab[0].keys()), [list(x.values()) for x in lab])])
for f in list(IN.glob('*.xlsx')) + list(EX.glob('*.xlsx')):
    with zipfile.ZipFile(f) as z: assert z.testzip() is None
print(json.dumps({'promotions': len(rows), 'decisions': counts, 'salesRows': len(sales), 'tradeLines': len(trade) + len(extra), 'coverageK9': round(COVERAGE['matchedCoverage'], 6)}, indent=1))
