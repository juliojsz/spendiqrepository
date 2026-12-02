import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openWorkbook } from '../../src/xlsx/reader.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PACK = path.join(ROOT, 'SpendIQ_Synthetic_Testing_Pack_V1');
export const inflateRaw = async (u8) => new Uint8Array(inflateRawSync(u8));
export async function openFile(p) {
  const abs = path.isAbsolute(p) ? p : path.join(PACK, p);
  return openWorkbook(readFileSync(abs), { inflateRaw });
}
export async function sheetObjects(file, sheet) {
  const wb = await openFile(file);
  const rows = await wb.readSheet(sheet);
  const [h, ...rest] = rows;
  return rest.filter((r) => r.length).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? null])));
}
