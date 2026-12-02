"""Synthetic UNIT fixture (fictional SKUs/customers) for the P0 input-unit contract.

Five pack configurations, a Promo Planning V8 file in BOTTLES (Volume_Unit column), per-bottle template prices,
per-case Price/COGS masters (COGS without EU_Per_Case), weekly depletion in physical cases, absolute-USD GSV/NSV,
Trade Spend in DOP with both Discount_Rate (decimal) and Raw_Discount_Pct (percentage points).

Writes the workbooks next to this script plus expected_units.json, computed INDEPENDENTLY from the design
parameters (no SpendIQ code). Deterministic: no randomness.
"""
import json, pathlib, datetime
from openpyxl import Workbook

HERE = pathlib.Path(__file__).parent
FX = 60.0
CHANNELS = ['MODERNO', 'DDR', 'SMI', 'ON TRADE', 'VENTA DIRECTA']
# id, variant, size_ml, bottles_per_case, package text, distributor USD/bottle, GSV list USD/bottle, COGS USD/bottle, other deductions USD/bottle
SKUS = [
    ('991001', 'Unit Fixture Whisky A', 700, 12, '12X01 STANDARD', 11.0, 9.5, 4.8, 0.95),
    ('991002', 'Unit Fixture Whisky B', 1000, 12, '12X01 STANDARD', 15.0, 13.0, 6.5, 1.30),
    ('991003', 'Unit Fixture Whisky C', 375, 24, '04X06 STANDARD', 6.2, 5.3, 2.6, 0.53),
    ('991004', 'Unit Fixture Whisky D', 200, 48, '08X06 STANDARD', 3.9, 3.2, 1.5, 0.32),
    ('991005', 'Unit Fixture Malt E', 750, 6, '06X01 STANDARD', 40.0, 34.0, 15.0, 3.40),
]
# plan rows: sku index, channel, baseline bottles (episode), uplift, discount, start, end
PLAN = [
    (0, 'MODERNO', 1397, 0.30, 0.10, '2026-07-01', '2026-07-28'),   # mandated regression fixture
    (1, 'DDR', 2400, 0.15, 0.08, '2026-08-01', '2026-08-31'),
    (2, 'SMI', 4800, 0.25, 0.12, '2026-09-01', '2026-09-30'),
    (3, 'ON TRADE', 9600, 0.10, 0.05, '2026-10-01', '2026-10-31'),
    (4, 'VENTA DIRECTA', 300, 0.40, 0.20, '2026-11-01', '2026-11-30'),
]
WEEKS = 60
START = datetime.date(2025, 3, 3)  # Monday
CUSTOMERS = [(str(770000 + i), f'Unit Fixture Customer {i:02d}', CHANNELS[i % 5]) for i in range(10)]
PROMO_WEEKS = (2, 30, 57)          # trade-spend weeks spread over the history → full trade coverage
CASES_PER_WEEK = 4.0
HIST_DEPTH = 0.10

def eu_per_case(size, bpc): return bpc * size / 9000.0

def book(path, sheets):
    wb = Workbook(); wb.remove(wb.active)
    for name, head, rows in sheets:
        ws = wb.create_sheet(name); ws.append(head)
        for r in rows: ws.append(r)
    wb.save(HERE / path)

def main():
    book('Units_SKU_Mapping.xlsx', [('BW', ['SKU', 'Individual Variant', 'Volume', 'Package Configuration', 'Depletion Volume'],
        [(s[0], s[1], f'{s[2] / 1000:g}L', s[4], 100) for s in SKUS])])
    book('Units_Price_Master.xlsx', [('PRICE_MASTER', ['Internal_SKU', 'Variant', 'Bottle_Size_ML', 'Bottles_Per_Case', 'Distributor_List_Price', 'Diageo_GSV_List_Price', 'Effective_From', 'Effective_To', 'Currency', 'Price_Unit', 'Price_Channel'],
        [(s[0], s[1], s[2], s[3], round(s[5] * s[3], 6), round(s[6] * s[3], 6), '2025-01-01', None, 'USD', 'CASE', 'ALL') for s in SKUS])])
    book('Units_COGS_Master.xlsx', [('COGS_MASTER', ['Internal_SKU', 'Product_Description', 'Bottle_Size_ML', 'EU_Per_Case', 'COGS_USD_Per_Case', 'COGS_USD_Per_EU', 'Currency', 'Mapping_Status'],
        [(s[0], s[1], s[2], None, round(s[7] * s[3], 6), None, 'USD', 'PRICE_ATTRIBUTE_MATCH') for s in SKUS])])
    book('Units_Customer_Master.xlsx', [('CUSTOMER_MASTER', ['Customer_ID', 'Customer_Name', 'Canonical_Channel', 'Mapping_Status'], [(c[0], c[1], c[2], 'OBSERVED_UNIQUE') for c in CUSTOMERS])])
    vol, val, ts, rid = [], [], [], 0
    for k in range(WEEKS):
        day = START + datetime.timedelta(weeks=k)
        per = f'FY{(day.year + (day.month >= 7)) % 100:02d} P{(day.month - 7) % 12 + 1:02d}'
        for (sid, var, size, bpc, pk, dist_b, gsv_b, cogs_b, oth_b) in SKUS:
            epc = eu_per_case(size, bpc)
            for (cid, cname, ch) in CUSTOMERS:
                cases = CASES_PER_WEEK
                vol.append((per, 'WC ' + day.strftime('%d/%m/%Y'), day.isocalendar().week, ch, cid, cname, sid, var, f'{size}ml', cases))
                gsv = cases * gsv_b * bpc
                spend = cases * dist_b * bpc * HIST_DEPTH if k in PROMO_WEEKS else 0.0
                nsv = gsv - cases * oth_b * bpc - spend
                val.append((per, 'WC ' + day.strftime('%d/%m/%Y'), cid, sid, round(gsv, 6), round(nsv, 6)))
                if spend:
                    rid += 1
                    ts.append((cid, sid, ch, cases, round(spend * FX, 6), HIST_DEPTH, -HIST_DEPTH * 100, day.isoformat(), per, sid, var, f'UINV{rid}', 1, 'PROMO', f'U{rid}'))
    book('Units_Weekly_Depletion.xlsx', [('Weekly Depletion', ['Fiscal Period Name', 'Calendar Week', 'Calendar Week Number', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume'], vol)])
    book('Units_GSV_NSV.xlsx', [('Financial History', ['Fiscal Period Name', 'Calendar Week', 'Point Of Purchase Code', 'SKU', 'Depletion GSV', 'Depletion NSV'], val)])
    vmap = {(r[1], r[2], r[3]): (r[4], r[5]) for r in val}
    sales = [('FY' + r[0][2:4],) + r + vmap.get((r[1], r[4], r[6]), (None, None)) for r in vol]
    book('Units_Weekly_Sales_History.xlsx', [('Weekly Sales History', ['Fiscal Year Name', 'Fiscal Period Name', 'Calendar Week', 'Calendar Week Number', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume', 'Depletion GSV', 'Depletion NSV'], sales)])
    book('Units_Trade_Spend.xlsx', [('TRADE_SPEND', ['Customer_ID', 'Internal_SKU', 'Canonical_Channel', 'Cases_Unique', 'Total_Trade_Spend_DOP', 'Discount_Rate', 'Raw_Discount_Pct', 'Invoice_Date', 'Fiscal_Period', 'Material', 'Product_Description', 'Invoice_ID', 'Invoice_Position', 'Condition_Code', 'Record_ID'], ts)])

    plan_rows, expected = [], []
    for i, (si, ch, bottles, up, d, start, end) in enumerate(PLAN):
        sid, var, size, bpc, pk, dist_b, gsv_b, cogs_b, oth_b = SKUS[si]
        promo_b = bottles * (1 + up)
        planned = promo_b * dist_b * d                       # commercial estimate, absolute USD
        plan_rows.append((f'UNIT-{i + 1:03d}', 'SYNTHETIC', 'FY27', f'P{i + 1:02d}', ch, f'{var} | {size}ml | {sid}', sid, 'Unit Fixture', var, size,
                          start, end, d, bottles, promo_b, up, round(planned, 6), 'Bottles', round(dist_b, 6), round(dist_b * (1 - d), 6), round(gsv_b - oth_b, 6), round(cogs_b, 6), 'Medium', 'Temporary Price Reduction'))
        base_eu, vol_eu = bottles * size / 9000, promo_b * size / 9000
        # per-EU economics from per-bottle design parameters (× 9000 / ml)
        f = 9000 / size
        gsv_eu, oth_eu, cogs_eu, fb_eu = gsv_b * f, oth_b * f, cogs_b * f, dist_b * f
        m = lambda dd: gsv_eu - oth_eu - fb_eu * dd - cogs_eu
        spend = vol_eu * fb_eu * d
        net = vol_eu * m(d) - base_eu * m(0)
        expected.append({'promoId': f'UNIT-{i + 1:03d}', 'sku': sid, 'size_ml': size, 'bottles_per_case': bpc, 'baseline_bottles': bottles,
                         'baseline_eu': base_eu, 'expected_eu': vol_eu, 'baseline_eu_if_read_as_cases': bottles * eu_per_case(size, bpc),
                         'funding_base_per_eu': fb_eu, 'cogs_per_eu': cogs_eu, 'gsv_per_eu': gsv_eu, 'other_per_eu': oth_eu,
                         'modeled_spend_usd': spend, 'planned_spend_usd': planned, 'net_gp_usd': net, 'net_iroi': net / spend if spend else None})
    book('Units_Promo_Plan_V8.xlsx', [('1_PROMO_PLAN', ['Promo_ID', 'Market', 'Fiscal_Year', 'Period', 'Channel', 'SKU_Selection', 'Material', 'Brand', 'Variant', 'Pack_ml', 'Start_Date', 'End_Date',
        'Proposed_Discount_%', 'Baseline_Units', 'Expected_Promo_Units', 'Expected_Uplift_%', 'Planned_Trade_Spend', 'Volume_Unit', 'Regular_Price_Unit', 'Proposed_Promo_Price', 'NSV_per_Unit', 'COGS_per_Unit', 'Forward_Buying_Risk', 'Promo_Mechanic'], plan_rows)])
    (HERE / 'expected_units.json').write_text(json.dumps({'fx': FX, 'scale': 1, 'note': 'Computed independently from design parameters (per-bottle → per-EU × 9000/ml; bottles → EU × ml/9000).', 'rows': expected}, indent=2))
    print(f'unit fixture written: {len(SKUS)} SKUs, {len(vol)} depletion rows, {len(ts)} trade rows, {len(plan_rows)} plan rows')

if __name__ == '__main__':
    main()
