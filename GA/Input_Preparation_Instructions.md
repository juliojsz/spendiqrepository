# SpendIQ 1.0 — Instrucciones de preparación de insumos

Este paquete contiene:
- `blank/`: 8 plantillas en blanco listas para producción.
- `examples/`: ejemplos completos con **datos ficticios**, en el mismo formato.
- `SpendIQ_1.0_Input_Data_Dictionary.xlsx`: cada campo, sus alias aceptados, si es obligatorio, tipo, unidad y ejemplo. Los alias se generaron automáticamente desde el código de los importadores.

## Reglas generales
1. **No cambie el nombre ni el orden de la primera hoja.** La primera hoja es la que se importa y su fila 1 es el encabezado. La hoja `Instrucciones` es solo documentación y no se importa.
2. **Colores de los encabezados:**
   - azul oscuro: obligatorio para el importador;
   - verde azulado: necesario para el análisis;
   - gris: opcional.

   Pase el cursor sobre un encabezado para ver su descripción y los alias aceptados.
3. Los encabezados se reconocen sin distinguir mayúsculas, espacios ni signos. Puede usar cualquiera de los alias listados en el diccionario.
4. **Una celda vacía significa "no disponible"**, nunca cero. No rellene con 0 lo que no conoce.
5. **Porcentajes:** fracción (0.15) o porcentaje (15).
6. **Fechas:** `yyyy-mm-dd`, `dd/mm/yyyy` o fecha de Excel.
7. Price Master y COGS Master son **archivos separados**: no los combine.

## Por insumo
| # | Plantilla | Puntos de atención |
|---|---|---|
| 01 | Promo Planning Template | `Promo_ID` único. `Baseline_Units` es el total del episodio en la unidad de `Volume_Unit` (BOTTLES, CASES o EU). Si hay `Cannibalization_%`, complete `Cannibalized_SKU`. `Giveback_%` es la tasa de giveback. |
| 02 | SKU Master | `Package Configuration` (p. ej. `12X01 STANDARD`, `04X06`) y tamaño de botella: necesarios para convertir a EU. |
| 03 | Customer Channel Master | `Canonical_Channel` con un canal canónico. Solo se usa `Mapping_Status` = `OBSERVED_UNIQUE` (vacío = OBSERVED_UNIQUE). |
| 04 | Price Master | Vigencias `Effective_From` / `Effective_To` que cubran las fechas de las promociones. `Currency` (≠ USD se convierte con FX). `Price_Unit`: CASE o EU. |
| 05 | COGS Master | `COGS_USD_Per_EU`, o `COGS_USD_Per_Case` (con el empaque del SKU). Un SKU sin COGS queda en DATA REVIEW. |
| 06 | Weekly Sales History | Cliente × SKU × semana. GSV/NSV en USD o K USD (indíquelo en Data & Settings). Puede cargar varios archivos sin solapar semanas. **Revise que no haya filas duplicadas reales** (RISK-05). |
| 07 | Trade Spend History | Montos con signo: los reversos son negativos. `Record_ID` único. `Invoice_Date` define la semana. Debe cubrir el mismo período que la historia. |
| 08 | Promo Memory (opcional) | Salida de medición. Si `Confidence` = N.A., deje vacíos los iROI. |

## Validación antes de usar
1. Cargue los archivos en **Data & Settings** y ejecute **Load & Match**.
2. Revise:
   - **Scale check**: debe decir OK.
   - **Data issues**: en especial `SALES_ROWS_MERGED`, `SALES_OVERLAP`, `TRADE_SKU_NOT_IN_MAPPING`, `COGS_MISSING` y `VOLUME_UNIT_UNKNOWN`.
   - La conciliación de **Trade Spend**.
   - **Data readiness** en Simulation Results.
3. Abra una promoción por canal y compruebe en **Economics confidence** la cobertura (*Volume with matched GSV/NSV*) y los diagnósticos de devoluciones y duplicados.
4. Con los ejemplos de `examples/`, Load & Match debe producir 57 promociones ficticias. Esta prueba se ejecuta automáticamente en cada release.
