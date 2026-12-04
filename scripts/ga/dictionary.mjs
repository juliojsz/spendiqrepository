// Input data dictionary for SpendIQ 1.0. Aliases and parser-required fields are EXTRACTED from the production parsers' source
// (so the dictionary cannot drift from the code); descriptions, types, units and examples are documentation.
// Usage: node scripts/ga/dictionary.mjs <out.json>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SALES_SPEC, TRADE_SPEC } from '../../src/parsers/history.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const masters = readFileSync(path.join(root, 'src/parsers/masters.js'), 'utf8'), history = readFileSync(path.join(root, 'src/parsers/history.js'), 'utf8');
const literal = (txt) => Function(`"use strict"; return (${txt});`)(); // repository source only (array/object literals of strings)
function specOf(fn) {
  const i = masters.indexOf(`export async function ${fn}(`), j = masters.indexOf('const spec = {', i);
  let depth = 0, k = j + 'const spec = '.length;
  for (; k < masters.length; k++) { if (masters[k] === '{') depth++; else if (masters[k] === '}' && --depth === 0) break; }
  const spec = literal(masters.slice(j + 'const spec = '.length, k + 1));
  const call = masters.slice(k, masters.indexOf('\n}', k));
  const req = literal(call.match(/locate(?:Header|InWorkbook)\([^\n]*?spec, (\[[^\]]*\])/)[1]);
  return { spec, required: req };
}
const histReq = (name) => literal(history.match(new RegExp(`${name}, (\\[[^\\]]*\\])`))[1]);
const SRC = {
  planning: specOf('parsePlanning'), sku: specOf('parseSku'), customer: specOf('parseCustomers'), price: specOf('parsePrice'), cogs: specOf('parseCogs'), memory: specOf('parsePromoMemory'),
  sales: { spec: SALES_SPEC, required: histReq('SALES_SPEC') }, trade: { spec: TRADE_SPEC, required: histReq('TRADE_SPEC') },
};

// ---------------------------------------------------------------- documentation (Spanish descriptions; English identifiers)
const T = (type, unit, desc, example, analysis = false) => ({ type, unit, desc, example, analysis });
const DOC = {
  planning: {
    file: 'Promo Planning Template', sheet: '1_PROMO_PLAN', grain: 'Una fila por promoción (Channel × SKU × período, episodio completo)', owner: 'Commercial / RGM', frequency: 'Cada ciclo de planificación',
    fields: {
      promoId: T('Texto', '—', 'Identificador de la promoción. Debe ser único; si se repite, SpendIQ genera un UID por contenido y lo reporta.', 'PIL-001'),
      market: T('Texto', '—', 'Mercado (informativo).', 'SYNTHETIC'), fy: T('Texto', '—', 'Año fiscal.', 'FY27'),
      period: T('Texto', 'P01–P12', 'Período fiscal de la promoción.', 'P01'),
      channel: T('Texto', 'Canal canónico', 'Canal comercial. Debe mapear a un canal canónico (MODERNO, DDR, SMI, ON TRADE, VENTA DIRECTA, CEB (LS & WHS C/TIENDA)).', 'MODERNO'),
      skuSelection: T('Texto', '—', 'Selección de SKU en el formato "Descripción | código".', 'Aurora Reserve 750 | 880001'),
      material: T('Texto', 'Código SKU', 'Código interno del SKU (si falta se toma del final de SKU_Selection).', '880001', true),
      brand: T('Texto', '—', 'Marca (se usa para filtrar en Simulation Results).', 'AURORA'),
      start: T('Fecha', 'yyyy-mm-dd o dd/mm/yyyy', 'Inicio del episodio (inclusive).', '2026-07-06', true), end: T('Fecha', 'yyyy-mm-dd o dd/mm/yyyy', 'Fin del episodio (inclusive).', '2026-08-02', true),
      discount: T('Número', 'Fracción (0.15) o % (15)', 'Profundidad de descuento propuesta.', '0.15'),
      baseline: T('Número', 'Según Volume_Unit', 'Volumen base del EPISODIO completo (sin promoción), en la unidad de Volume_Unit. Se convierte a EU una sola vez.', '1440', true),
      promoUnits: T('Número', 'Según Volume_Unit', 'Volumen esperado con promoción (alternativa a Expected_Uplift_%).', '1872'),
      uplift: T('Número', 'Fracción o %', 'Uplift esperado sobre el baseline (supuesto comercial, no pronóstico).', '0.30', true),
      plannedSpend: T('Número', 'USD', 'Inversión comercial planeada (solo para conciliación con el spend modelado).', '1500'),
      cannibSku: T('Texto', 'Código SKU', 'SKU canibalizado (obligatorio si Cannibalization_% > 0).', '880005'),
      cannib: T('Número', 'Fracción o %', 'Porción del incremental persistente tomada del SKU canibalizado.', '0.25'),
      forward: T('Texto', 'LOW / MEDIUM / HIGH', 'Riesgo de forward buying (cualitativo en V8; no genera giveback por sí solo).', 'MEDIUM'),
      giveback: T('Número', 'Fracción o %', 'Giveback: porción del incremental positivo que se revierte después de la promoción.', '0.20'),
      mechanic: T('Texto', '—', 'Mecánica (por defecto Discount).', 'Discount'),
      volumeUnit: T('Texto', 'BOTTLES / CASES / EU', 'Unidad de Baseline_Units y Expected_Promo_Units. Un valor no reconocido deja la fila en DATA REVIEW (nunca se asume).', 'BOTTLES', true),
      packMl: T('Número', 'ml', 'Tamaño de botella (respaldo si falta en el SKU Master).', '750'),
      regularPrice: T('Número', 'USD por botella', 'Precio regular por botella (solo para la conciliación de spend).', '12.5'),
      promoPrice: T('Número', 'USD por botella', 'Precio promocional por botella (informativo).', '10.6'),
      nsvUnit: T('Número', 'USD por botella', 'NSV por botella de la plantilla (informativo; el motor usa NSV histórico).', '9.8'),
      cogsUnit: T('Número', 'USD por botella', 'COGS por botella de la plantilla (informativo; el motor usa COGS Master).', '3.3'),
    },
  },
  sku: {
    file: 'SKU Master', sheet: 'SKU_MASTER (o SKU MAP)', grain: 'Una fila por SKU', owner: 'Master data / RGM', frequency: 'Ante altas o cambios de empaque',
    fields: {
      id: T('Texto', 'Código SKU', 'Código interno del SKU.', '880001'), variant: T('Texto', '—', 'Descripción / variante (se muestra en la aplicación).', 'Aurora Reserve 750'),
      size: T('Número o texto', 'ml o L', 'Tamaño de botella ("750ml", "0.75L", 750).', '750', true),
      pack: T('Texto o número', 'Botellas por caja', 'Configuración de empaque ("12X01 STANDARD", "04X06" = 24) o botellas por caja.', '12X01 STANDARD', true),
    },
  },
  customer: {
    file: 'Customer Channel Master', sheet: 'CUSTOMER_MASTER', grain: 'Una fila por cliente', owner: 'Commercial / Sales ops', frequency: 'Mensual',
    fields: {
      id: T('Texto', 'Código cliente', 'Código del cliente (punto de compra).', '670001'), name: T('Texto', '—', 'Nombre del cliente.', 'Fictional Outlet 001'),
      channel: T('Texto', 'Canal canónico', 'Canal canónico del cliente.', 'MODERNO'),
      status: T('Texto', 'OBSERVED_UNIQUE', 'Estado del mapeo; solo OBSERVED_UNIQUE se usa por canal (vacío = OBSERVED_UNIQUE).', 'OBSERVED_UNIQUE'),
    },
  },
  price: {
    file: 'Price Master', sheet: 'PRICE_MASTER', grain: 'Una fila por SKU × vigencia', owner: 'Commercial Finance (archivo separado)', frequency: 'En cada cambio de lista',
    fields: {
      id: T('Texto', 'Código SKU', 'Código interno del SKU.', '880001'), variant: T('Texto', '—', 'Descripción.', 'Aurora Reserve 750'),
      size: T('Número', 'ml', 'Tamaño de botella (respaldo).', '750'), bpc: T('Número', 'Botellas por caja', 'Botellas por caja (respaldo).', '12'),
      distributor: T('Número', 'Moneda / Price_Unit', 'Precio de lista al distribuidor: base del funding (Funding Base/EU).', '120'),
      gsvList: T('Número', 'Moneda / Price_Unit', 'Precio de lista GSV (scale check y proxy T3 validado).', '180'),
      from: T('Fecha', 'yyyy-mm-dd', 'Inicio de vigencia.', '2025-01-01', true), to: T('Fecha', 'yyyy-mm-dd', 'Fin de vigencia (vacío = vigente).', ''),
      currency: T('Texto', 'USD / moneda local', 'Moneda del precio (no USD se convierte con FX).', 'USD'),
      unit: T('Texto', 'CASE / EU', 'Unidad del precio: caja física (por defecto) o EU.', 'CASE'),
      channel: T('Texto', 'ALL', 'Canal del precio; solo ALL se usa.', 'ALL'),
    },
  },
  cogs: {
    file: 'COGS Master', sheet: 'COGS_MASTER', grain: 'Una fila por SKU', owner: 'Commercial Finance (archivo separado, confidencial)', frequency: 'Por cierre de costos',
    fields: {
      id: T('Texto', 'Código SKU', 'Código interno del SKU. Nunca se usa el COGS de otro SKU.', '880001'), desc: T('Texto', '—', 'Descripción.', 'Aurora Reserve 750'),
      size: T('Número', 'ml', 'Tamaño (informativo).', '750'), euPerCase: T('Número', 'EU por caja', 'EU por caja para convertir COGS por caja.', ''),
      perCase: T('Número', 'USD por caja', 'COGS por caja física (se convierte con el empaque del SKU).', ''), perEU: T('Número', 'USD por EU', 'COGS por EU (prioritario si existe).', '40', true),
      currency: T('Texto', 'USD', 'Moneda.', 'USD'), status: T('Texto', '—', 'Estado de mapeo (informativo).', 'SYNTHETIC'),
    },
  },
  sales: {
    file: 'Weekly Sales History', sheet: 'Weekly Sales History', grain: 'Customer × SKU × Week (multiarchivo; filas repetidas de un mismo archivo se suman)', owner: 'Sales ops / BI', frequency: 'Semanal o mensual',
    fields: {
      fy: T('Texto', '—', 'Año fiscal.', 'FY26'), period: T('Texto', 'FYxx Pyy', 'Período fiscal.', 'FY26 P01'), week: T('Fecha', 'dd/mm/yyyy, ISO o serial Excel', 'Semana (se normaliza al lunes).', '07/07/2025'),
      customer: T('Texto', 'Código cliente', 'Código del cliente.', '670001'), segment: T('Texto', '—', 'Segmento (informativo).', 'MODERNO'), sku: T('Texto', 'Código SKU', 'Código del SKU.', '880001'),
      desc: T('Texto', '—', 'Variante (informativo).', 'Aurora Reserve 750'), pack: T('Texto', '—', 'Tamaño (informativo).', '750ml'), market: T('Texto', '—', 'País / mercado (informativo).', 'SYNTHETIC'),
      qty: T('Número', 'Cajas físicas (o EU según ajuste)', 'Volumen de depletion; negativo = devolución.', '10'),
      gsv: T('Número', 'USD o K USD (ajuste de escala)', 'GSV de depletion (vacío = sin financieros; nunca se usa 0).', '1.8'), nsv: T('Número', 'USD o K USD (ajuste de escala)', 'NSV de depletion.', '1.55'),
    },
  },
  trade: {
    file: 'Trade Spend History', sheet: 'TRADE_SPEND', grain: 'Línea de condición por factura (con signo)', owner: 'Commercial Finance', frequency: 'Mensual',
    fields: {
      customer: T('Texto', 'Código cliente', 'Cliente.', '670001', true), sku: T('Texto', 'Código SKU', 'SKU.', '880001', true), channel: T('Texto', 'Canal', 'Canal declarado (se valida contra el maestro de clientes).', 'MODERNO'),
      cases: T('Número', 'Cajas', 'Cajas únicas de la línea (profundidad ponderada).', '13'), spend: T('Número', 'Moneda local', 'Trade spend de la línea, CON SIGNO (reversos negativos).', '9048'),
      rate: T('Número', 'Fracción', 'Tasa de descuento decimal (0.15).', '0.15'), ratePP: T('Número', 'Puntos porcentuales', 'Descuento en puntos (−15); se usa solo si falta Discount_Rate.', '-15'),
      date: T('Fecha', 'yyyy-mm-dd', 'Fecha de factura (define la semana y la cobertura de Trade Spend).', '2025-08-11', true), period: T('Texto', '—', 'Período fiscal (informativo).', 'FY26 P02'),
      material: T('Texto', 'Código', 'Material (respaldo del SKU).', '880001'), desc: T('Texto', '—', 'Descripción (informativo).', 'Aurora Reserve 750'),
      invoice: T('Texto', '—', 'Número de factura.', 'INV-0001'), position: T('Texto', '—', 'Posición de factura.', '1'), condition: T('Texto', '—', 'Código de condición.', 'ZPR1'),
      recordId: T('Texto', '—', 'Identificador único de línea (deduplicación).', 'RC-0001'), sourceRow: T('Número', '—', 'Fila de origen (informativo).', '1'),
    },
  },
  memory: {
    file: 'Promo Memory (opcional)', sheet: 'Promo Memory', grain: 'Channel × SKU × Period (salida de medición post-promoción)', owner: 'RGM / futuro PromoIQ', frequency: 'Por ciclo de medición',
    fields: {
      market: T('Texto', '—', 'Mercado.', 'SYNTHETIC'), fy: T('Texto', '—', 'Año fiscal.', 'FY26'), period: T('Texto', '—', 'Período.', 'P07'), channel: T('Texto', 'Canal', 'Canal.', 'MODERNO'), sku: T('Texto', 'Código SKU', 'SKU.', '880001'),
      realized: T('Número', 'x', 'iROI realizado (solo contexto; nunca infiere uplift).', '0.38'), persistent: T('Número', 'x', 'iROI persistente.', '0.29'), action: T('Texto', '—', 'Acción recomendada.', 'OPTIMIZE'),
      confidence: T('Texto', '—', 'Confianza de la medición; "N.A." = no medido (iROI se lee como N.A.).', 'MEDIUM'), spend: T('Número', 'USD', 'Trade spend medido.', '2808'), netIncEU: T('Número', 'EU', 'EU incremental neto medido.', '34.9'),
    },
  },
};
const ORDER = ['planning', 'sku', 'customer', 'price', 'cogs', 'sales', 'trade', 'memory'];
const out = { generatedUtc: new Date().toISOString(), headerMatching: 'Case-, space- and punctuation-insensitive exact alias match (hnorm in src/parsers/headers.js); "%" is read as "PCT".', inputs: [] };
for (const id of ORDER) {
  const { spec, required } = SRC[id], doc = DOC[id];
  const missingDoc = Object.keys(spec).filter((k) => !doc.fields[k]), extraDoc = Object.keys(doc.fields).filter((k) => !spec[k]);
  if (missingDoc.length || extraDoc.length) throw new Error(`${id}: dictionary out of sync with parser (undocumented ${missingDoc}, unknown ${extraDoc})`);
  out.inputs.push({ id, file: doc.file, sheet: doc.sheet, grain: doc.grain, owner: doc.owner, frequency: doc.frequency, optional: id === 'memory',
    fields: Object.entries(spec).map(([k, aliases]) => ({ key: k, header: aliases[0], aliases, requiredByParser: required.includes(k), requiredForAnalysis: required.includes(k) || doc.fields[k].analysis, ...doc.fields[k] })) });
}
out.derived = [
  ['EU per case', 'bottles per case × ml / 9000', 'SKU Master (Package Configuration × size); respaldo PRICE_MASTER'],
  ['Baseline EU', 'Baseline_Units convertido con Volume_Unit (BOTTLES: × ml / 9000; CASES: × bpc × ml / 9000; EU: igual)', 'Promo Planning + SKU Master'],
  ['Expected EU', 'Baseline EU × (1 + uplift)', 'Motor'],
  ['Funding Base / EU', 'Distributor list price (USD) ÷ EU por caja × funding share', 'Price Master + ajustes'],
  ['GSV / EU, NSV / EU', 'Σ GSV × escala ÷ Σ EU (celdas con volumen positivo, ventana 52 semanas, cobertura Trade Spend, régimen de precio vigente)', 'Weekly Sales History'],
  ['Other deductions / EU', '(Σ GSV − Σ NSV − Σ trade spend USD) ÷ Σ EU', 'Weekly Sales History + Trade Spend'],
  ['COGS / EU', 'COGS_USD_Per_EU, o COGS_USD_Per_Case ÷ EU por caja', 'COGS Master'],
  ['Clean baseline (EU/semana)', 'Mediana de semanas limpias (sin trade spend ni semana posterior) en las 26 semanas previas; mínimo 4', 'Historia'],
  ['Habitual discount', 'Mediana de la profundidad de las semanas promocionadas en las 26 semanas previas', 'Trade Spend'],
  ['Effective counterfactual', 'Modo B: habitual detectado o valor manual; modos A/C: valor manual o ajuste por defecto (0 %); modo D: 0 %', 'Motor'],
  ['Promotion UID', 'Promo_ID único; repetido → Promo_ID#hash(canal, SKU, período, fechas)', 'Parser'],
];
mkdirSync(path.dirname(path.resolve(process.argv[2])), { recursive: true });
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(out.inputs.map((x) => `${x.id}: ${x.fields.length} fields, ${x.fields.filter((f) => f.requiredByParser).length} required by parser, ${x.fields.reduce((a, f) => a + f.aliases.length, 0)} aliases`).join('\n'));
