"""SpendIQ 1.0 input templates, populated synthetic examples and the input data dictionary (fictitious data only).

Reads the dictionary extracted from the production parsers (scripts/ga/dictionary.mjs → JSON) and the RC2 synthetic pilot inputs.
  python3 -I scripts/ga/build_templates.py <dictionary.json> <out_dir>
Outputs: <out>/blank/*.xlsx, <out>/examples/*.xlsx, <out>/SpendIQ_1.0_Input_Data_Dictionary.xlsx
The FIRST worksheet of every template is the data sheet the importer reads (header in row 1); documentation is on later sheets.
"""
import json, re, sys
from pathlib import Path
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

DICT, OUT = Path(sys.argv[1]), Path(sys.argv[2])
ROOT = Path(__file__).resolve().parents[2]
PILOT = ROOT / 'SpendIQ_RC2_Corporate_Pilot_Synthetic' / 'inputs'
D = json.loads(DICT.read_text())
NAVY, TEAL, GREY, INK = '17345F', '2F7F7A', '8A94A6', '1F2937'
F_REQ, F_AN, F_OPT = PatternFill('solid', fgColor=NAVY), PatternFill('solid', fgColor=TEAL), PatternFill('solid', fgColor=GREY)
THIN = Border(bottom=Side(style='thin', color='D0D5DD'))
hnorm = lambda s: re.sub(r'[^A-Z0-9]+', '', str(s or '').upper().replace('%', ' PCT '))
FILES = {
 'planning': ('01', 'Promo_Planning_Template', ['RC2_Promo_Planning_Template.xlsx']), 'sku': ('02', 'SKU_Master', ['RC2_SKU_Master.xlsx']),
 'customer': ('03', 'Customer_Channel_Master', ['RC2_Customer_Channel_Master.xlsx']), 'price': ('04', 'Price_Master', ['RC2_Price_Master.xlsx']),
 'cogs': ('05', 'COGS_Master', ['RC2_COGS_Master.xlsx']), 'sales': ('06', 'Weekly_Sales_History', ['RC2_Weekly_Sales_History_FY26_H1.xlsx', 'RC2_Weekly_Sales_History_FY26_H2.xlsx']),
 'trade': ('07', 'Trade_Spend_History', ['RC2_Trade_Spend_History.xlsx']), 'memory': ('08', 'Promo_Memory_OPTIONAL', ['RC2_Promo_Memory.xlsx']),
}
SHEET = {'planning': '1_PROMO_PLAN', 'sku': 'SKU_MASTER', 'customer': 'CUSTOMER_MASTER', 'price': 'PRICE_MASTER', 'cogs': 'COGS_MASTER', 'sales': 'Weekly Sales History', 'trade': 'TRADE_SPEND', 'memory': 'Promo Memory'}
LISTS = {('planning', 'volumeUnit'): 'BOTTLES,CASES,EU', ('planning', 'channel'): 'MODERNO,DDR,SMI,ON TRADE,VENTA DIRECTA', ('price', 'unit'): 'CASE,EU', ('price', 'channel'): 'ALL',
         ('customer', 'channel'): 'MODERNO,DDR,SMI,ON TRADE,VENTA DIRECTA', ('customer', 'status'): 'OBSERVED_UNIQUE', ('planning', 'forward'): 'LOW,MEDIUM,HIGH'}

def fill_of(f): return F_REQ if f['requiredByParser'] else F_AN if f['requiredForAnalysis'] else F_OPT

def data_sheet(ws, inp, rows=None):
    for j, f in enumerate(inp['fields'], 1):
        c = ws.cell(row=1, column=j, value=f['header'])
        c.font = Font(bold=True, color='FFFFFF'); c.fill = fill_of(f); c.alignment = Alignment(vertical='center', wrap_text=True)
        req = 'OBLIGATORIO (importador)' if f['requiredByParser'] else 'Requerido para el análisis' if f['requiredForAnalysis'] else 'Opcional'
        c.comment = Comment(f"{req}\n{f['desc']}\nTipo: {f['type']} · Unidad: {f['unit']}\nAlias aceptados: {' / '.join(f['aliases'])}", 'SpendIQ', width=360, height=180)
        ws.column_dimensions[get_column_letter(j)].width = max(14, min(34, len(f['header']) + 4))
        lst = LISTS.get((inp['id'], f['key']))
        if lst:
            dv = DataValidation(type='list', formula1=f'"{lst}"', allow_blank=True, showErrorMessage=False); ws.add_data_validation(dv); dv.add(f'{get_column_letter(j)}2:{get_column_letter(j)}5000')
    ws.row_dimensions[1].height = 30; ws.freeze_panes = 'A2'
    for r in rows or []: ws.append(r)

def doc_sheet(wb, inp, example):
    ws = wb.create_sheet('Instrucciones')
    ws['A1'] = f"SpendIQ 1.0 — {inp['file']}"; ws['A1'].font = Font(bold=True, size=14, color=NAVY)
    ws['A2'] = ('EJEMPLO SINTÉTICO (datos ficticios). ' if example else 'PLANTILLA EN BLANCO. ') + f"La aplicación lee la primera hoja ('{SHEET[inp['id']]}'), encabezados en la fila 1. Esta hoja no se importa."
    ws['A3'] = f"Grano: {inp['grain']} · Responsable sugerido: {inp['owner']} · Actualización: {inp['frequency']}"
    ws['A4'] = 'Leyenda de encabezados: azul oscuro = obligatorio para el importador · verde azulado = requerido para el análisis · gris = opcional. Los encabezados se reconocen sin distinguir mayúsculas, espacios ni signos; se aceptan los alias listados.'
    for a in ('A2', 'A3', 'A4'): ws[a].alignment = Alignment(wrap_text=True); ws.merge_cells(f'{a}:H{a[1:]}'); ws.row_dimensions[int(a[1:])].height = 32
    head = ['Columna', 'Obligatorio', 'Tipo', 'Unidad', 'Descripción', 'Ejemplo', 'Alias aceptados']
    for j, h in enumerate(head, 1):
        c = ws.cell(row=6, column=j, value=h); c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=INK)
    for i, f in enumerate(inp['fields'], 7):
        vals = [f['header'], 'Sí (importador)' if f['requiredByParser'] else 'Sí (análisis)' if f['requiredForAnalysis'] else 'No', f['type'], f['unit'], f['desc'], f['example'], ' / '.join(f['aliases'])]
        for j, v in enumerate(vals, 1):
            c = ws.cell(row=i, column=j, value=v); c.alignment = Alignment(wrap_text=True, vertical='top'); c.border = THIN
    for col, w in zip('ABCDEFG', [26, 16, 16, 22, 60, 22, 46]): ws.column_dimensions[col].width = w

def pilot_rows(inp, fname):
    wb = load_workbook(PILOT / fname, read_only=True); ws = wb[wb.sheetnames[0]]
    it = ws.iter_rows(values_only=True); head = list(next(it))
    pos = {}
    for f in inp['fields']:
        al = {hnorm(a) for a in f['aliases']}
        pos[f['key']] = next((i for i, h in enumerate(head) if hnorm(h) in al), None)
    out = [[(r[pos[f['key']]] if pos[f['key']] is not None and pos[f['key']] < len(r) else None) for f in inp['fields']] for r in it if any(v is not None for v in r)]
    wb.close(); return out

(OUT / 'blank').mkdir(parents=True, exist_ok=True); (OUT / 'examples').mkdir(parents=True, exist_ok=True)
manifest = []
for inp in D['inputs']:
    n, name, sources = FILES[inp['id']]
    wb = Workbook(); ws = wb.active; ws.title = SHEET[inp['id']]; data_sheet(ws, inp); doc_sheet(wb, inp, False)
    p = OUT / 'blank' / f'SpendIQ_Template_{n}_{name}.xlsx'; wb.save(p); manifest.append(str(p.relative_to(OUT)))
    for k, src in enumerate(sources):
        wb = Workbook(); ws = wb.active; ws.title = SHEET[inp['id']]; data_sheet(ws, inp, pilot_rows(inp, src)); doc_sheet(wb, inp, True)
        suffix = f'_part{k + 1}' if len(sources) > 1 else ''
        p = OUT / 'examples' / f'SpendIQ_Example_{n}_{name}{suffix}.xlsx'; wb.save(p); manifest.append(str(p.relative_to(OUT)))

# ---------------------------------------------------------------- data dictionary workbook
wb = Workbook(); ws = wb.active; ws.title = 'Resumen'
ws['A1'] = 'SpendIQ 1.0 — Input Data Dictionary'; ws['A1'].font = Font(bold=True, size=16, color=NAVY)
ws['A2'] = 'Generado a partir del código de los parsers de producción (alias y obligatorios extraídos automáticamente). Datos de ejemplo ficticios.'
ws['A3'] = 'Coincidencia de encabezados: ' + D['headerMatching']
heads = ['#', 'Insumo', 'Hoja leída', 'Grano', 'Obligatorio', 'Campos', 'Obligatorios (importador)', 'Responsable sugerido', 'Actualización', 'Plantilla en blanco']
for j, h in enumerate(heads, 1):
    c = ws.cell(row=5, column=j, value=h); c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=NAVY)
for i, inp in enumerate(D['inputs'], 6):
    n, name, _ = FILES[inp['id']]
    vals = [n, inp['file'], inp['sheet'], inp['grain'], 'No (opcional)' if inp['optional'] else 'Sí', len(inp['fields']), ', '.join(f['header'] for f in inp['fields'] if f['requiredByParser']), inp['owner'], inp['frequency'], f'SpendIQ_Template_{n}_{name}.xlsx']
    for j, v in enumerate(vals, 1): c = ws.cell(row=i, column=j, value=v); c.alignment = Alignment(wrap_text=True, vertical='top'); c.border = THIN
for col, w in zip('ABCDEFGHIJ', [5, 28, 24, 40, 12, 9, 46, 30, 22, 44]): ws.column_dimensions[col].width = w
HEAD = ['Campo (encabezado recomendado)', 'Clave interna', 'Obligatorio importador', 'Requerido análisis', 'Tipo', 'Unidad', 'Descripción', 'Ejemplo ficticio', 'Alias aceptados']
for inp in D['inputs']:
    s = wb.create_sheet(FILES[inp['id']][0] + ' ' + inp['file'][:24].replace('(', '').replace(')', ''))
    s['A1'] = f"{inp['file']} — hoja '{inp['sheet']}' — {inp['grain']}"; s['A1'].font = Font(bold=True, size=12, color=NAVY)
    for j, h in enumerate(HEAD, 1):
        c = s.cell(row=3, column=j, value=h); c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=INK)
    for i, f in enumerate(inp['fields'], 4):
        vals = [f['header'], f['key'], 'Sí' if f['requiredByParser'] else 'No', 'Sí' if f['requiredForAnalysis'] else 'No', f['type'], f['unit'], f['desc'], f['example'], ' / '.join(f['aliases'])]
        for j, v in enumerate(vals, 1):
            c = s.cell(row=i, column=j, value=v); c.alignment = Alignment(wrap_text=True, vertical='top'); c.border = THIN
        s.cell(row=i, column=1).fill = fill_of(f); s.cell(row=i, column=1).font = Font(bold=True, color='FFFFFF')
    for col, w in zip('ABCDEFGHI', [30, 14, 12, 12, 16, 22, 64, 24, 50]): s.column_dimensions[col].width = w
    s.freeze_panes = 'B4'
s = wb.create_sheet('Campos derivados')
for j, h in enumerate(['Campo derivado (interno)', 'Cálculo', 'Origen'], 1):
    c = s.cell(row=1, column=j, value=h); c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=NAVY)
for i, r in enumerate(D['derived'], 2):
    for j, v in enumerate(r, 1): c = s.cell(row=i, column=j, value=v); c.alignment = Alignment(wrap_text=True, vertical='top')
for col, w in zip('ABC', [30, 90, 40]): s.column_dimensions[col].width = w
s = wb.create_sheet('Reglas de validación')
rules = [
 ('Encabezados', 'Fila de encabezado dentro de las primeras 30 filas (60 en historia y SKU). Si falta un obligatorio, el error lista los alias aceptados y la fila más parecida.'),
 ('Valores vacíos', 'Un valor vacío es N.A., nunca 0. GSV/NSV vacíos excluyen la celda de los denominadores financieros.'),
 ('Unidades', 'Volume_Unit: BOTTLES, CASES o EU. Un valor no reconocido deja la fila en DATA REVIEW. Sin columna, debe elegirse la unidad en Data & Settings.'),
 ('Porcentajes', 'Se aceptan fracciones (0.15) o porcentajes (15).'),
 ('Fechas', 'ISO yyyy-mm-dd, dd/mm/yyyy o serial de Excel. Las semanas se normalizan al lunes.'),
 ('Escala monetaria', 'GSV/NSV en USD o K USD según el ajuste "Sales GSV / NSV monetary scale" (scale check advierte SUSPECT).'),
 ('Moneda', 'Precios en moneda local se convierten con el FX de Data & Settings; Trade Spend se registra en moneda local.'),
 ('Duplicados', 'Filas repetidas de Customer × SKU × Week dentro de un mismo archivo de historia se SUMAN (división de pivot) y se informan (SALES_ROWS_MERGED). Entre archivos se conserva el primero (SALES_OVERLAP). Revise los duplicados reales antes de cargar (RISK-05).'),
 ('Trade Spend', 'Duplicados por Record_ID se eliminan; reversos con signo negativo se conservan. Solo las semanas cubiertas por Trade Spend pueden ser "limpias".'),
 ('Mapeos', 'SKU sin maestro → DATA REVIEW; cliente sin canal OBSERVED_UNIQUE → solo mercado total; canal no canónico → advertencia CHANNEL_UNMAPPED.'),
 ('Confidencialidad', 'Price Master y COGS Master se mantienen como archivos separados. Las plantillas y ejemplos de este paquete son ficticios.'),
]
for j, h in enumerate(['Tema', 'Regla'], 1):
    c = s.cell(row=1, column=j, value=h); c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=NAVY)
for i, r in enumerate(rules, 2):
    for j, v in enumerate(r, 1): c = s.cell(row=i, column=j, value=v); c.alignment = Alignment(wrap_text=True, vertical='top')
s.column_dimensions['A'].width = 20; s.column_dimensions['B'].width = 120
p = OUT / 'SpendIQ_1.0_Input_Data_Dictionary.xlsx'; wb.save(p); manifest.append(str(p.relative_to(OUT)))
(OUT / 'templates_manifest.json').write_text(json.dumps(manifest, indent=1))
print(f'{len(manifest)} workbooks written to {OUT}')
