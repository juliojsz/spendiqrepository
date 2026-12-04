"""SpendIQ Synthetic Testing Pack V2 — golden certification datasets (fictitious data only).

Every number is derived from DESIGN PARAMETERS defined in this file (list price, pack, GSV/EU, other deductions/EU,
COGS/EU, weekly volumes, promo programme). Expected results are computed here in plain Python from the published
methodology (FINANCIAL_METHODOLOGY.md) — no SpendIQ code is imported or executed.

Outputs (this folder):
  input workbooks (7 core inputs + optional Promo Memory), Expected_Results_V2.xlsx, expected_golden.json, manifest.json
Run:  python3 -I generate_v2.py
"""
from pathlib import Path
from datetime import date, timedelta
import json, statistics, zipfile
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

P = Path(__file__).parent
FX = 58.0            # DOP per USD (settings.fx)
SCALE = 1000         # GSV/NSV written in K USD (settings.scale)
WEEKS = 52
W0 = date(2025, 7, 7)                       # Monday, FY26 P01
PLAN_START, PLAN_END = '2026-07-06', '2026-08-02'   # Monday after history end; 28 days = 4.0 weeks
PLAN_WEEKS = 4.0
SETTINGS = {'fx': FX, 'funding': 1, 'scale': SCALE, 'caseUnit': 'PHYSICAL', 'planUnit': '', 'forwardMode': 'QUALITATIVE'}

counts = {}
def book(name, sheets):
    w = Workbook(); w.remove(w.active)
    for sn, head, rows in sheets:
        s = w.create_sheet(sn); s.append(head); n = 0
        for r in rows: s.append(list(r)); n += 1
        s.freeze_panes = 'A2'
        for c in s[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='17345F')
        for i, h in enumerate(head, 1): s.column_dimensions[get_column_letter(i)].width = min(40, max(14, len(str(h)) + 3))
        counts[name + '/' + sn] = n
    w.save(P / (name + '.xlsx'))

# ------------------------------------------------------------------ design parameters
# id, label, size ml, package text, bottles/case, price, price currency, price unit, G (GSV USD/EU), O (other USD/EU),
# COGS (value, 'EU' | 'CASE' | None), price effective to
SKUS = {
 'A': dict(id='770001', label='Golden Reserve 750', ml=750, pack='12X01 STANDARD', bpc=12, price=120.0, cur='USD', unit='CASE', G=180.0, O=25.0, cogs=(40.0, 'EU'), to=None),
 'B': dict(id='770002', label='Golden Crest 700', ml=700, pack='06X01 STANDARD', bpc=6, price=6960.0, cur='DOP', unit='CASE', G=200.0, O=30.0, cogs=(21.0, 'CASE'), to=None),
 'C': dict(id='770003', label='Golden Peak 1L', ml=1000, pack='12X01 STANDARD', bpc=12, price=150.0, cur='USD', unit='EU', G=210.0, O=20.0, cogs=(50.0, 'EU'), to=None),
 'D': dict(id='770004', label='Golden Mini 375', ml=375, pack='04X06', bpc=24, price=100.0, cur='USD', unit='CASE', G=150.0, O=15.0, cogs=(30.0, 'EU'), to=None),
 'E': dict(id='770005', label='Golden Twin 750', ml=750, pack='06X01 STANDARD', bpc=6, price=70.0, cur='USD', unit='CASE', G=170.0, O=20.0, cogs=(35.0, 'EU'), to=None),
 'F': dict(id='770006', label='Golden Habit 750', ml=750, pack='12X01 STANDARD', bpc=12, price=110.0, cur='USD', unit='CASE', G=175.0, O=22.0, cogs=(38.0, 'EU'), to=None),
 'G': dict(id='770007', label='Golden Lapsed 750', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=160.0, O=20.0, cogs=(40.0, 'EU'), to='2026-03-31'),
 'H': dict(id='770008', label='Golden Nocost 750', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=160.0, O=20.0, cogs=None, to=None),
 'Z': dict(id='770099', label='Golden Anchor 750', ml=750, pack='12X01 STANDARD', bpc=12, price=100.0, cur='USD', unit='CASE', G=150.0, O=20.0, cogs=(40.0, 'EU'), to=None),
}
for k, s in SKUS.items():
    s['eupc'] = s['bpc'] * s['ml'] / 9000.0                          # EU per physical case
    usd = s['price'] if s['cur'] == 'USD' else s['price'] / FX
    s['listPerEU'] = usd if s['unit'] == 'EU' else usd / s['eupc']  # distributor list price USD/EU (before funding share)
    s['listUsdCase'] = usd * s['eupc'] if s['unit'] == 'EU' else usd
    s['cogsEU'] = None if s['cogs'] is None else (s['cogs'][0] if s['cogs'][1] == 'EU' else s['cogs'][0] / s['eupc'])
    s['margin'] = None if s['cogsEU'] is None else s['G'] - s['O'] - s['cogsEU']  # counterfactual GP/EU (cannibal target)
BYID = {s['id']: s for s in SKUS.values()}

CUST = {  # channel: [(id, weekly base cases weight)]
 'MODERNO': [('660001', 10), ('660002', 8), ('660003', 6), ('660004', 6)],
 'DDR': [('660011', 10), ('660012', 8), ('660013', 6), ('660014', 6)],
 'SMI': [('660021', 20)],
 'ON TRADE': [('660031', 10), ('660032', 8), ('660033', 6), ('660034', 6)],
}
CUST_NAME = lambda cid: f'Fictional Outlet {cid[-3:]}'

def wk_date(k): return W0 + timedelta(weeks=k)
def period_of(d): fy = d.year + (d.month >= 7); return fy, f'FY{fy % 100:02d} P{(d.month - 7) % 12 + 1:02d}'

# promo programmes: sku-key -> {week: (depth, uplift)}
A_PROMO = {6 + 4 * i: ((0.10, 0.18) if i % 3 == 2 else (0.15, 0.30)) for i in range(12)}
F_PROMO = {k: (0.10, 0.15) for k in range(WEEKS) if k % 4 != 3}
Z_PROMO = {0: (0.05, 0.0), 51: (0.05, 0.0)}   # anchor SKU: makes the Trade Spend extract cover weeks 0..51
# sales design: (sku-key, channel, customers subset or None, weeks range, base multiplier, promo programme)
SALES = [
 ('A', 'MODERNO', None, range(0, 52), 1.0, A_PROMO),
 ('B', 'SMI', None, range(0, 52), 1.0, {}),
 ('C', 'ON TRADE', None, range(46, 52), 1.0, {}),
 ('D', 'DDR', ['660011'], range(47, 52), 0.1, {}),
 ('E', 'MODERNO', None, range(0, 52), 1.0, {}),
 ('F', 'DDR', None, range(0, 52), 1.0, F_PROMO),
 ('G', 'MODERNO', None, range(0, 52), 0.5, {}),
 ('H', 'MODERNO', None, range(0, 52), 0.5, {}),
 ('Z', 'SMI', None, range(0, 52), 0.25, Z_PROMO),
]

cells = []   # (cust, channel, skukey, week, cases, depth)
for key, ch, only, wrange, mult, promo in SALES:
    for cid, base in CUST[ch]:
        if only and cid not in only: continue
        for k in wrange:
            d, u = promo.get(k, (0.0, 0.0))
            cells.append((cid, ch, key, k, base * mult * (1 + u), d))

# trade spend lines (DOP): spend = cases × list USD/case × depth × FX ; one line per promoted cell
trade, rid = [], 0
ts_usd_cell = {}
for cid, ch, key, k, cases, d in cells:
    if d <= 0: continue
    s = SKUS[key]; rid += 1
    dop = cases * s['listUsdCase'] * d * FX
    ts_usd_cell[(cid, s['id'], k)] = ts_usd_cell.get((cid, s['id'], k), 0) + dop / FX
    trade.append([cid, s['id'], ch, cases, dop, d, -d * 100, wk_date(k).isoformat(), period_of(wk_date(k))[1], s['id'], s['label'], f'INV-V2-{rid:05d}', 1, 'ZPR1', f'V2-{rid:05d}', rid])
dup_line = list(trade[10]); dup_line[-1] = 99001          # exact duplicate (same Record_ID): must be removed
rev_pos = ['660021', SKUS['Z']['id'], 'SMI', 0, 5000.0, 0.05, -5, wk_date(20).isoformat(), period_of(wk_date(20))[1], SKUS['Z']['id'], SKUS['Z']['label'], 'INV-V2-R1', 1, 'ZPR1', 'V2-R1', 99002]
rev_neg = ['660021', SKUS['Z']['id'], 'SMI', 0, -5000.0, 0.05, -5, wk_date(20).isoformat(), period_of(wk_date(20))[1], SKUS['Z']['id'], SKUS['Z']['label'], 'INV-V2-R1', 1, 'ZPR1-REV', 'V2-R2', 99003]
trade_all = trade + [dup_line, rev_pos, rev_neg]
TRADE_EXPECT = {
    'linesRead': len(trade_all), 'duplicates': 1,
    'grossPositiveDop': sum(r[4] for r in trade) + 5000.0, 'reversalsDop': -5000.0,
    'netDop': sum(r[4] for r in trade), 'netUsd': sum(r[4] for r in trade) / FX,
}

# weekly sales history: GSV/NSV in K USD. NSV = (G − O)·EU − trade USD in the cell  ⇒ other deductions/EU = O exactly
sales = []
for cid, ch, key, k, cases, d in cells:
    s = SKUS[key]; eu = cases * s['eupc']; dt = wk_date(k); fy, per = period_of(dt)
    ts = ts_usd_cell.get((cid, s['id'], k), 0.0)
    gsv = s['G'] * eu / SCALE; nsv = ((s['G'] - s['O']) * eu - ts) / SCALE
    sales.append([f'FY{fy % 100:02d}', per, dt.strftime('%d/%m/%Y'), dt.isocalendar()[1], ch, cid, CUST_NAME(cid), s['id'], s['label'], f"{s['ml']}ml", cases, gsv, nsv])
SALES_HEAD = ['Fiscal Year Name', 'Fiscal Period Name', 'Calendar Week', 'Calendar Week Number', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume', 'Depletion GSV', 'Depletion NSV']
week_of = lambda r: (date(int(r[2][6:]), int(r[2][3:5]), int(r[2][:2])) - W0).days // 7
part1 = [r for r in sales if week_of(r) <= 27]
part2 = [r for r in sales if week_of(r) >= 27]          # week 27 deliberately in both files (identical) → SALES_OVERLAP, counted once
OVERLAP_CELLS = sum(1 for r in sales if week_of(r) == 27)

# ------------------------------------------------------------------ input workbooks
book('SKU_Master_V2', [('SKU MAP', ['SKU', 'Individual Variant', 'Volume', 'Package Configuration'],
     [(s['id'], s['label'], f"{s['ml'] / 1000:g}L", s['pack']) for s in SKUS.values()])])
book('Customer_Channel_Master_V2', [('CUSTOMER_MASTER', ['Customer_ID', 'Customer_Name', 'Canonical_Channel', 'Mapping_Status'],
     [(cid, CUST_NAME(cid), ch, 'OBSERVED_UNIQUE') for ch, lst in CUST.items() for cid, _ in lst])])
book('Price_Master_V2', [('PRICE_MASTER', ['Internal_SKU', 'Variant', 'Bottle_Size_ML', 'Bottles_Per_Case', 'Distributor_List_Price', 'Diageo_GSV_List_Price', 'Effective_From', 'Effective_To', 'Currency', 'Price_Unit', 'Price_Channel'],
     [(s['id'], s['label'], s['ml'], s['bpc'], s['price'], round(s['G'] * (s['eupc'] if s['unit'] == 'CASE' else 1) * (FX if s['cur'] == 'DOP' else 1), 4), '2025-01-01', s['to'], s['cur'], s['unit'], 'ALL') for s in SKUS.values()])])
book('COGS_Master_V2', [('COGS_MASTER', ['Internal_SKU', 'Product_Description', 'Bottle_Size_ML', 'EU_Per_Case', 'COGS_USD_Per_Case', 'COGS_USD_Per_EU', 'Currency', 'Mapping_Status'],
     [(s['id'], s['label'], s['ml'], None, s['cogs'][0] if s['cogs'][1] == 'CASE' else None, s['cogs'][0] if s['cogs'][1] == 'EU' else None, 'USD', 'SYNTHETIC') for s in SKUS.values() if s['cogs']])])
book('Weekly_Sales_History_V2_H1', [('Weekly Sales History', SALES_HEAD, part1)])
book('Weekly_Sales_History_V2_H2', [('Weekly Sales History', SALES_HEAD, part2)])
book('Trade_Spend_V2', [('TRADE_SPEND', ['Customer_ID', 'Internal_SKU', 'Canonical_Channel', 'Cases_Unique', 'Total_Trade_Spend_DOP', 'Discount_Rate', 'Raw_Discount_Pct', 'Invoice_Date', 'Fiscal_Period', 'Material', 'Product_Description', 'Invoice_ID', 'Invoice_Position', 'Condition_Code', 'Record_ID', 'Source_Row'], trade_all)])
book('Promo_Memory_V2', [('Promo Memory', ['Market', 'FY', 'Period', 'Channel', 'SKU', 'Realized iROI', 'Persistent iROI', 'Recommended Action'],
     [('SYNTHETIC', 'FY26', 'P07', 'MODERNO', SKUS['A']['id'], 0.42, 0.31, 'OPTIMIZE / MAINTAIN'), ('SYNTHETIC', 'FY26', 'P07', 'DDR', SKUS['F']['id'], -0.12, -0.20, 'REVIEW / REDUCE')])])

# ------------------------------------------------------------------ independent oracle (methodology, plain Python)
def unit_eu(qty, unit, s):
    if qty is None: return None
    u = (unit or '').upper()
    if u == 'BOTTLES': return qty * s['ml'] / 9000.0
    if u == 'CASES': return qty * s['bpc'] * s['ml'] / 9000.0
    if u == 'EU': return float(qty)
    return None

def breakeven(m0, m1, f, c, mT):
    """RC2 (BUG-02): root of netGP(u)/B = (1+u)·m1 − m0 − max(u,0)·[f·m0 + (1−f)·c·mT]; giveback/cannibalization only on positive increments."""
    if mT is None: return None
    if abs(m1 - m0) < 1e-12: return 0.0
    if m1 > m0: return m0 / m1 - 1 if m0 >= 0 else None          # negative-uplift root
    den = m1 - f * m0 - (1 - f) * c * mT
    return (m0 - m1) / den if den > 0 else None                  # positive-uplift root

def calc(base, d, u, f, c, s, funding, cf=0.0, target=None, mode='C'):
    """FINANCIAL_METHODOLOGY §2–§5. Returns dict with None for N.A."""
    fb = None if s['to'] and s['to'] < PLAN_START else s['listPerEU'] * funding
    econ = s['cogsEU'] is not None and fb is not None
    m = (lambda x: s['G'] - s['O'] - fb * x - s['cogsEU']) if econ else None
    out = dict(fundingBase=fb, gsv=s['G'], other=s['O'], cogs=s['cogsEU'])
    if mode == 'D': u = None
    mT = 0.0 if c == 0 else (target['margin'] if target and target['margin'] is not None else None)
    if not econ or base is None:
        # volume lines need no economics (baseline × uplift, giveback share)
        if base is not None and u is not None:
            vol = base * (1 + u); give = max(0.0, vol - base) * f; pers = vol - base - give
            out.update(vol=vol, inc=vol - base, giveback=give, cannibEU=max(0.0, pers) * c if (c == 0 or target is not None) else None,
                       netEU=pers - max(0.0, pers) * c if mT is not None else None)
        out.update(spend=None if (base is None or u is None or d is None or fb is None) else base * (1 + u) * fb * d, netGP=None, netIroi=None, beUplift=None)
        if base is not None and fb is not None: out['cfSpend'] = base * fb * cf   # spend lines need no GSV/COGS
        if econ:  # break-even uplift is a ratio of per-EU margins: defined without a baseline
            out.update(beUplift=breakeven(m(cf), m(d), f, c, mT), beUpliftBasic=(m(cf) - m(d)) / m(d) if m(d) > 0 else None)
        return out
    vol = None if u is None else base * (1 + u)
    inc = None if vol is None else vol - base
    give = None if inc is None else max(0.0, inc) * f
    pers = None if inc is None else inc - give
    cannEU = None if pers is None else max(0.0, pers) * c
    spend = None if vol is None or d is None else vol * fb * d
    netGP = None
    if vol is not None and mT is not None:
        netGP = vol * m(d) - base * m(cf) - give * m(cf) - cannEU * mT
    be = breakeven(m(cf), m(d), f, c, mT)
    out.update(vol=vol, inc=inc, giveback=give, cannibEU=cannEU, netEU=None if pers is None or mT is None else pers - cannEU,
               spend=spend, cfSpend=base * fb * cf, netGP=netGP, netIroi=netGP / spend if netGP is not None and spend else None,
               gpPerEU=m(d), cfGpPerEU=m(cf), beUplift=be, beUpliftBasic=(m(cf) - m(d)) / m(d) if m(d) > 0 else None)
    return out

# designed observed evidence (each promoted week vs its own prior clean baseline; see README)
def a_points():
    pts = {}
    for k, (d, u) in A_PROMO.items(): pts.setdefault(d, []).append(u)
    return {d: dict(n=len(v), median=statistics.median(v), q1=min(v), q3=max(v), confidence='HIGH' if len(v) >= 8 else 'MEDIUM' if len(v) >= 4 else 'LOW') for d, v in pts.items()}
EVIDENCE = {('A', 'MODERNO'): a_points()}
CLEAN_WEEKLY = {('A', 'MODERNO'): 30.0 * SKUS['A']['eupc'], ('E', 'MODERNO'): 30.0 * SKUS['E']['eupc']}
win = range(52 - 26, 52)
HABITUAL = {('A', 'MODERNO'): statistics.median([A_PROMO[k][0] for k in win if k in A_PROMO]), ('F', 'DDR'): 0.10}
CONFIDENCE = {('A', 'MODERNO'): 'HIGH', ('B', 'SMI'): 'MEDIUM', ('C', 'ON TRADE'): 'LOW', ('D', 'DDR'): 'INSUFFICIENT', ('E', 'MODERNO'): 'HIGH'}
EXPECT_FAILED = {('B', 'SMI'): ['Top customer share of EU'], ('C', 'ON TRADE'): ['Distinct weeks'], ('D', 'DDR'): ['Historical EU', 'Distinct weeks', 'Top customer share of EU']}

def support(key, ch, d, u):
    pts = EVIDENCE.get((key, ch), {})
    pt = next((p for dd, p in pts.items() if abs(dd - d) < 0.0125), None)
    if pt is None or u is None: return False
    if pt['confidence'] == 'LOW': return False
    return u <= max(pt['q3'], pt['median'] + 0.05) + 1e-9

def optimum(key, ch, base, f, c, s, funding, cf, target, cap=None, hurdle=0.0):
    best = None
    for d, p in EVIDENCE.get((key, ch), {}).items():
        if p['confidence'] == 'LOW' or d <= 0: continue
        r = calc(base, d, p['median'], f, c, s, funding, cf, target)
        if cap is not None and d > cap + 0.0005: continue
        if r['netGP'] is None or r['netGP'] <= 0 or r['netIroi'] < hurdle: continue
        if best is None or r['netGP'] > best[1]: best = (d, r['netGP'])
    return best

def decide(r, key, ch, d, u, mode, base, f, c, s, funding, cf, target, policy):
    hurdle, cap, req = policy.get('hurdle', 0.0), policy.get('maxDiscount'), policy.get('requireEvidence', True)
    if r['fundingBase'] is None or s['cogsEU'] is None: return 'DATA REVIEW'
    if base is None: return 'DATA REVIEW'
    if c > 0 and (target is None or target['margin'] is None): return 'DATA REVIEW'
    if mode == 'D': return 'TEST'
    if d is None or u is None: return 'DATA REVIEW'
    if not (r['spend'] and r['spend'] > 0): return 'REDESIGN'
    if r['netIroi'] < 0 or r['netIroi'] < hurdle: return 'REDESIGN'
    if cap is not None and d > cap + 0.0005: return 'OPTIMIZE'
    best = optimum(key, ch, base, f, c, s, funding, cf, target, cap, hurdle)
    if best and d > best[0] + 0.005: return 'OPTIMIZE'
    sup = (u is not None) if mode == 'A' else support(key, ch, d, u)
    if req and not sup: return 'TEST'
    if CONFIDENCE.get((key, ch)) in ('LOW', 'INSUFFICIENT'): return 'TEST'
    return 'APPROVE'

# ------------------------------------------------------------------ commercial plan (template V8)
# (id, sku, channel, depth, uplift, baseline qty, Volume_Unit, giveback, cannib, cannibalized sku, note)
PLAN = [
 ('V2-P01', 'A', 'MODERNO', 0.15, 0.30, 1440, 'BOTTLES', 0.0, 0.0, None, 'Evidenced depth & uplift, HIGH confidence'),
 ('V2-P02', 'A', 'MODERNO', 0.15, 0.45, 120, 'CASES', 0.0, 0.0, None, 'Uplift above observed range'),
 ('V2-P03', 'A', 'MODERNO', 0.20, 0.40, 120, 'EU', 0.0, 0.0, None, 'Deeper than evidenced optimum'),
 ('V2-P04', 'A', 'MODERNO', 0.15, 0.30, 1440, 'Bottles', 0.20, 0.25, 'E', 'Forward buying + cannibalization'),
 ('V2-P05', 'A', 'MODERNO', 0.15, 0.30, None, 'BOTTLES', 0.0, 0.0, None, 'Blank baseline → clean history × duration'),
 ('V2-P06', 'B', 'SMI', 0.10, 0.35, 120, 'CASES', 0.0, 0.0, None, 'DOP price, COGS per case, MEDIUM confidence'),
 ('V2-P07', 'C', 'ON TRADE', 0.10, 0.25, 40, 'EU', 0.0, 0.0, None, 'Price per EU, LOW confidence'),
 ('V2-P08', 'D', 'DDR', 0.10, 0.20, 10, 'EU', 0.0, 0.0, None, 'INSUFFICIENT confidence'),
 ('V2-P09', 'F', 'DDR', 0.10, 0.15, 100, 'CASES', 0.0, 0.0, None, 'Habitual promotion SKU'),
 ('V2-P10', 'F', 'DDR', 0.10, 0.15, None, 'CASES', 0.0, 0.0, None, 'Habitual: blank baseline, no clean weeks'),
 ('V2-P11', 'G', 'MODERNO', 0.10, 0.20, 100, 'CASES', 0.0, 0.0, None, 'Price not effective on promo date'),
 ('V2-P12', 'H', 'MODERNO', 0.10, 0.20, 100, 'CASES', 0.0, 0.0, None, 'No COGS record'),
 ('V2-P13', 'E', 'MODERNO', 0.00, 0.05, 120, 'CASES', 0.0, 0.0, None, 'Zero depth: not a priced promotion'),
 ('V2-P14', 'E', 'MODERNO', 0.25, 0.10, 120, 'CASES', 0.0, 0.0, None, 'Value destructive'),
 ('V2-P15', 'A', 'MODERNO', 0.15, None, 120, 'CASES', 0.0, 0.0, None, 'Uplift missing'),
 ('V2-P16', 'A', 'MODERNO', 0.15, 0.30, 10, 'PALLETS', 0.0, 0.0, None, 'Unknown Volume_Unit'),
]
def plan_baseline(p):
    _, key, ch, d, u, qty, unit, *_ = p
    s = SKUS[key]
    if qty is None: return CLEAN_WEEKLY.get((key, ch), None) and CLEAN_WEEKLY[(key, ch)] * PLAN_WEEKS
    return unit_eu(qty, unit, s)

def expect_row(p, funding=1.0, mode='C', cf=None, policy=None, d=None, u='plan'):
    pid, key, ch, d0, u0, qty, unit, f, c, tkey, _ = p
    s = SKUS[key]; d = d0 if d is None else d
    target = SKUS[tkey] if tkey else None
    base = plan_baseline(p)
    if mode == 'A':
        pt = next((pp for dd, pp in EVIDENCE.get((key, ch), {}).items() if abs(dd - d) < 0.0125 and pp['confidence'] != 'LOW'), None)
        u = pt['median'] if pt else None
    elif u == 'plan': u = u0
    cfv = HABITUAL.get((key, ch), 0.0) if mode == 'B' and cf is None else (cf or 0.0)
    r = calc(base, d, u, f, c, s, funding, cfv, target, mode)
    r.update(baselineEU=base, uplift=None if mode == 'D' else u, cfDiscount=cfv, discount=d, mode=mode)
    r['decision'] = decide(r, key, ch, d, u, mode, base, f, c, s, funding, cfv, target, policy or {})
    return r

PLAN_ROWS = []
for p in PLAN:
    pid, key, ch, d, u, qty, unit, f, c, tkey, note = p
    s = SKUS[key]
    r1 = expect_row(p)
    planned = round(r1['spend'] * 1.08, 2) if r1.get('spend') else 1500.0    # commercial estimate (≠ modeled, on purpose)
    PLAN_ROWS.append([pid, 'SYNTHETIC', 'FY27', 'P01', ch, f"{s['label']} | {s['id']}", s['id'], s['label'].split()[0] + ' ' + s['label'].split()[1], PLAN_START, PLAN_END,
                      d, qty, unit, u, planned, SKUS[tkey]['id'] if tkey else None, c, 'MEDIUM' if f else 'LOW', f if f else None, 'Discount', note])
book('Promo_Planning_V2', [('1_PROMO_PLAN', ['Promo_ID', 'Market', 'Fiscal_Year', 'Period', 'Channel', 'SKU_Selection', 'Material', 'Brand', 'Start_Date', 'End_Date',
     'Proposed_Discount_%', 'Baseline_Units', 'Volume_Unit', 'Expected_Uplift_%', 'Planned_Trade_Spend', 'Cannibalized_SKU', 'Cannibalization_%', 'Forward_Buying_Risk', 'Giveback_%', 'Promo_Mechanic', 'Test_Note'], PLAN_ROWS)])
PLANNED = {r[0]: r[14] for r in PLAN_ROWS}

# ------------------------------------------------------------------ golden expectations
KEYS = ['baselineEU', 'uplift', 'discount', 'cfDiscount', 'fundingBase', 'gsv', 'other', 'cogs', 'vol', 'giveback', 'cannibEU', 'netEU', 'spend', 'cfSpend', 'netGP', 'netIroi', 'beUplift', 'beUpliftBasic', 'decision']
pick = lambda r: {k: r.get(k) for k in KEYS}
P_BY = {p[0]: p for p in PLAN}
golden = {'settings': SETTINGS, 'tolerance': 1e-6, 'planned': PLANNED, 'plan': {}, 'plan_funding60': {}, 'modes': [], 'policy': [], 'sensitivity': {}, 'portfolio': {}, 'confidence': {}, 'evidence': {}, 'habitual': {}, 'units': [], 'trade': TRADE_EXPECT, 'overlapCells': OVERLAP_CELLS, 'skus': {}}
for p in PLAN:
    golden['plan'][p[0]] = pick(expect_row(p))
    golden['plan_funding60'][p[0]] = pick(expect_row(p, funding=0.6))
golden['planDecisionsRequireEvidenceOff'] = {p[0]: expect_row(p, policy={'requireEvidence': False})['decision'] for p in PLAN}
for key, s in SKUS.items():
    golden['skus'][s['id']] = dict(key=key, eupc=s['eupc'], listPerEU=s['listPerEU'], cogsEU=s['cogsEU'], G=s['G'], O=s['O'], margin=s['margin'])
# modes A–D on the evidenced scenario and the habitual SKU
for pid, mode, d, cf, note in [
    ('V2-P01', 'A', 0.15, None, 'A at evidenced 15% → observed median uplift'),
    ('V2-P01', 'A', 0.10, None, 'A at evidenced 10% (MEDIUM point)'),
    ('V2-P01', 'A', 0.20, None, 'A at unevidenced 20% → N.A., not fabricated'),
    ('V2-P09', 'A', 0.10, None, 'A on habitual SKU: no clean prior baseline → N.A.'),
    ('V2-P01', 'B', 0.15, None, 'B: counterfactual = median promoted depth (26 wks)'),
    ('V2-P09', 'B', 0.10, None, 'B on habitual SKU: counterfactual = habitual 10%'),
    ('V2-P09', 'B', 0.05, None, 'B shallower than habitual: spend saving'),
    ('V2-P01', 'C', 0.15, None, 'C: commercial assumption'),
    ('V2-P01', 'D', 0.15, None, 'D: break-even only'),
    ('V2-P04', 'D', 0.15, None, 'D with forward buying + cannibalization'),
]:
    golden['modes'].append(dict(promoId=pid, mode=mode, discount=d, note=note, expect=pick(expect_row(P_BY[pid], mode=mode, d=d))))
for pid, pol, note in [('V2-P01', {'maxDiscount': 0.12}, 'policy cap below depth → OPTIMIZE'), ('V2-P01', {'hurdle': 0.6}, 'hurdle above net iROI → REDESIGN'),
                       ('V2-P07', {'requireEvidence': False}, 'LOW confidence caps at TEST'), ('V2-P06', {'requireEvidence': False}, 'MEDIUM confidence may APPROVE')]:
    golden['policy'].append(dict(promoId=pid, policy=pol, note=note, decision=expect_row(P_BY[pid], policy=pol)['decision']))
# sensitivity (financial feasibility): break-even uplift by depth, absolute and vs habitual
for pid in ['V2-P01', 'V2-P04', 'V2-P09']:
    p = P_BY[pid]; key, ch = p[1], p[2]; hab = HABITUAL.get((key, ch))
    rows = []
    for k in range(0, int(round(max(0.4, p[3] + 0.1) / 0.025)) + 1):
        dd = k * 0.025
        a = expect_row(p, mode='D', d=dd)['beUplift']
        h = expect_row(p, mode='D', d=dd, cf=hab)['beUplift'] if hab else None
        rows.append(dict(d=dd, beAbsolute=a, beHabitual=h))
    golden['sensitivity'][pid] = dict(habitualDepth=hab, rows=rows)
# portfolio over all plan rows (mode C, counterfactual 0) and a mixed absolute + marginal set
def portfolio(rs):
    valid = [r for r in rs if r['netGP'] is not None and r['spend'] is not None and r['spend'] > 0]
    agg = lambda xs: dict(n=len(xs), netGP=sum(x['netGP'] for x in xs) if xs else None, spend=sum(x['spend'] for x in xs) if xs else None,
                          netIroi=(sum(x['netGP'] for x in xs) / sum(x['spend'] for x in xs)) if xs else None, netEU=sum(x['netEU'] for x in xs if x.get('netEU') is not None) if xs else None)
    absr = [r for r in valid if (r['cfDiscount'] or 0) <= 0]; marg = [r for r in valid if (r['cfDiscount'] or 0) > 0]
    comparable = not absr or not marg
    allr = agg(valid)
    return dict(validN=len(valid), absolute=agg(absr), marginal=agg(marg), comparable=comparable, netGP=allr['netGP'], modeledSpend=allr['spend'], netIroi=allr['netIroi'] if comparable else None, incEU=allr['netEU'])
plan_eval = [dict(expect_row(p), promoId=p[0]) for p in PLAN]
golden['portfolio']['allPlan'] = portfolio(plan_eval)
mixed = plan_eval + [dict(expect_row(P_BY['V2-P09'], mode='B'), promoId='V2-P09-B')]
golden['portfolio']['mixed'] = portfolio(mixed)
for (key, ch), lvl in CONFIDENCE.items():
    golden['confidence'][f"{SKUS[key]['id']}|{ch}"] = dict(level=lvl, failed=EXPECT_FAILED.get((key, ch), []))
golden['evidence'][f"{SKUS['A']['id']}|MODERNO"] = [dict(d=d, **v) for d, v in sorted(EVIDENCE[('A', 'MODERNO')].items())]
golden['evidence'][f"{SKUS['F']['id']}|DDR"] = []
golden['habitual'] = {f"{SKUS['F']['id']}|DDR": dict(habitual=True, habitualDepth=0.10, weeklyEU=None, habitualWeeklyEU=30 * 1.15),
                      f"{SKUS['A']['id']}|MODERNO": dict(habitual=False, habitualDepth=HABITUAL[('A', 'MODERNO')], weeklyEU=CLEAN_WEEKLY[('A', 'MODERNO')])}
for qty, unit, key in [(1440, 'BOTTLES', 'A'), (120, 'CASES', 'A'), (120, 'EU', 'A'), (120, 'CASES', 'B'), (336, 'BOTTLES', 'B'), (40, 'CASES', 'C'), (240, 'BOTTLES', 'D'), (10, 'PALLETS', 'A')]:
    golden['units'].append(dict(qty=qty, unit=unit, sku=SKUS[key]['id'], eu=unit_eu(qty, unit, SKUS[key])))
(P / 'expected_golden.json').write_text(json.dumps(golden, indent=1))

# human-readable expected results
fmt = lambda v: None if v is None else (round(v, 6) if isinstance(v, float) else v)
book('Expected_Results_V2', [
    ('Golden Plan (funding 100%)', ['Promo_ID', 'Note'] + KEYS, [[p[0], p[10]] + [fmt(golden['plan'][p[0]][k]) for k in KEYS] for p in PLAN]),
    ('Golden Plan (funding 60%)', ['Promo_ID'] + KEYS, [[p[0]] + [fmt(golden['plan_funding60'][p[0]][k]) for k in KEYS] for p in PLAN]),
    ('Modes A-D', ['Promo_ID', 'Mode', 'Depth', 'Note'] + KEYS, [[m['promoId'], m['mode'], m['discount'], m['note']] + [fmt(m['expect'][k]) for k in KEYS] for m in golden['modes']]),
    ('Confidence', ['SKU|Channel', 'Level', 'Failed checks'], [[k, v['level'], '; '.join(v['failed'])] for k, v in golden['confidence'].items()]),
    ('Design', ['SKU', 'Key', 'EU/case', 'List USD/EU', 'COGS USD/EU', 'GSV USD/EU', 'Other USD/EU', 'CF margin USD/EU'], [[i, v['key'], fmt(v['eupc']), fmt(v['listPerEU']), fmt(v['cogsEU']), v['G'], v['O'], fmt(v['margin'])] for i, v in golden['skus'].items()]),
])
for p in P.glob('*.xlsx'):
    with zipfile.ZipFile(p) as z: assert z.testzip() is None
    w = load_workbook(p, read_only=True); assert w.sheetnames; w.close()
assert len(PLAN) == 16 and len(trade) > 0
(P / 'manifest.json').write_text(json.dumps(counts, indent=2))
print(json.dumps({'files': len(list(P.glob('*.xlsx'))), 'salesCells': len(sales), 'tradeLines': len(trade_all), 'overlapCells': OVERLAP_CELLS}, indent=1))
