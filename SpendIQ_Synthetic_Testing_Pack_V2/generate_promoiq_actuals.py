"""Closed-loop fixture: synthetic ACTUALS in PromoIQ V26.2 input formats (fictitious data only).

Scenario executed after SpendIQ approval of V2-P01 / V2-P03 (SKU 770001, MODERNO, FY27 P01):
  * 4 customers, constant weekly depletion 10 / 8 / 6 / 6 cases from FY25 P01 to FY27 P03 (≈ 2.25 years)
  * promotion executed 2026-07-06 → 2026-07-27 (4 weeks) at 15 % depth with a realised +30 % volume response
  * no post-promo dip (8 clean post weeks), so designed incremental = 0.30 × baseline in promo weeks
  * list price 120 USD/case = 6,960 DOP (FX 58), COGS 40 USD/case, GSV 180 USD/EU, other deductions 25 USD/EU
Writes promoiq_actuals/*.xlsx and promoiq_actuals/expected_actuals.json (designed truth, computed here).
"""
from pathlib import Path
from datetime import date, timedelta, datetime
import json
from openpyxl import Workbook

P = Path(__file__).parent / 'promoiq_actuals'; P.mkdir(exist_ok=True)
FX, PRICE, COGS_CASE, G, O, DEPTH, UPLIFT = 58.0, 120.0, 40.0, 180.0, 25.0, 0.15, 0.30
SKU, MAT, VARIANT, EUPC = '770001', 'M-770001', 'Golden Reserve 750', 12 * 750 / 9000
CUSTS = [('660001', 10), ('660002', 8), ('660003', 6), ('660004', 6)]
START, PROMO0, NPROMO, END = date(2024, 7, 1), date(2026, 7, 6), 4, date(2026, 9, 28)

def save(name, sheet, head, rows):
    w = Workbook(); s = w.active; s.title = sheet; s.append(head)
    for r in rows: s.append(list(r))
    w.save(P / name)
def fp(d): fy = d.year + (d.month >= 7); return f'FY{fy % 100:02d} P{(d.month - 7) % 12 + 1:02d}'

weeks = []
d = START
while d <= END: weeks.append(d); d += timedelta(weeks=1)
promo = {PROMO0 + timedelta(weeks=i) for i in range(NPROMO)}
hist, value, trade, inv = [], [], [], 0
truth = {'spend_dop': 0.0, 'base_cases': 0.0, 'actual_cases': 0.0}
for w in weeks:
    for cid, base in CUSTS:
        on = w in promo
        cases = base * (1 + UPLIFT) if on else base
        eu = cases * EUPC
        spend_dop = cases * PRICE * DEPTH * FX if on else 0.0
        hist.append((fp(w), w.strftime('%d/%m/%Y'), w.isocalendar()[1], 'MODERNO', cid, f'Fictional Outlet {cid[-3:]}', SKU, VARIANT, '0.75L', cases))
        value.append((fp(w), w.strftime('%d/%m/%Y'), 'MODERNO', cid, SKU, G * eu, (G - O) * eu - spend_dop / FX))
        if on:
            inv += 1
            trade.append((cid, f'Fictional Outlet {cid[-3:]}', 'MODERNO', 'MODERNO', f'9{inv:07d}', 10, MAT, VARIANT + ' 12X0.75L', cases, datetime(w.year, w.month, w.day), -spend_dop, -DEPTH * 100, fp(w)))
            truth['spend_dop'] += spend_dop; truth['base_cases'] += base; truth['actual_cases'] += cases

save('PromoIQ_Trade_Spend_Actuals.xlsx', 'RELACION', ['Solicitant', 'Nombre 1', 'Canal BI', 'Canal BI', 'Factura', 'Pos.', 'Material', 'Denominación', 'Cant-factura UME', 'Fecha factura', 'ImporteCond (DOP)', '%Cond.', 'PERIODO'], trade)
save('PromoIQ_Weekly_Depletion_Actuals.xlsx', 'BW', ['Fiscal Period Name', 'Calendar Week', 'Calendar Week Number', 'Segment', 'Point Of Purchase Code', 'Point Of Purchase Name', 'SKU', 'Individual Variant', 'Volume', 'Depletion Volume'], hist)
save('PromoIQ_GSV_NSV_Actuals.xlsx', 'GSV NSV', ['Fiscal Period Name', 'Calendar Week', 'Segment', 'Point Of Purchase Code', 'SKU', 'Depletion GSV', 'Depletion NSV'], value)
save('PromoIQ_Product_Master.xlsx', 'Internal SKU Master', ['Distributor Material', 'Distributor Description', 'Internal SKU', 'Individual Variant', 'Volume', 'Brand', 'Category'], [(MAT, VARIANT + ' 12X0.75L', SKU, VARIANT, '0.75L', 'GOLDEN', 'Whisky')])
save('PromoIQ_Price_List.xlsx', 'Price List', ['Código SKU', 'Descripción SKU', 'L5L6 Descripción', 'Tamaño', 'BPC', 'Precio de Lista USD', 'Precio de Lista DOP'], [(SKU, VARIANT, VARIANT, 750, 12, PRICE, PRICE * FX)])
save('PromoIQ_COGS.xlsx', 'COGS', ['Product', 'Size', 'Currency', 'COGS/CS'], [(VARIANT, '750ml', 'USD', COGS_CASE)])

inc_cases = truth['actual_cases'] - truth['base_cases']
spend_usd = truth['spend_dop'] / FX
expected = {
    'sku': SKU, 'channel': 'MODERNO', 'period': 'FY27 P01', 'fx': FX,
    'trade_spend_usd': spend_usd, 'incremental_cases': inc_cases, 'net_incremental_eu': inc_cases * EUPC,
    'note': 'Designed truth: constant baseline, +30 % in 4 promo weeks, no post-promo dip. PromoIQ uses its own counterfactual ensemble; '
            'spend must match exactly, incremental volume within the stated tolerance.',
}
(P / 'expected_actuals.json').write_text(json.dumps(expected, indent=1))
print(json.dumps(expected, indent=1))
