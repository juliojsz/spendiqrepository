// Minimal, dependency-free XLSX reader. Works in browsers (DecompressionStream)
// and Node (pass an inflateRaw implementation, e.g. zlib.inflateRawSync).

const td = new TextDecoder('utf-8');

export async function browserInflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser lacks DecompressionStream; use a current Chrome/Edge.');
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

/** Index a ZIP archive by its central directory. Entries are inflated lazily. */
export function zipIndex(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a valid .xlsx (ZIP end-of-directory not found).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt ZIP central directory.');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { method, csize, local });
    p += 46 + nameLen + extraLen + commLen;
  }
  return { u8, dv, entries };
}

async function entryBytes(zip, name, inflateRaw) {
  const e = zip.entries.get(name);
  if (!e) return null;
  const { dv, u8 } = zip;
  const lp = e.local;
  if (dv.getUint32(lp, true) !== 0x04034b50) throw new Error('Corrupt ZIP local header: ' + name);
  const start = lp + 30 + dv.getUint16(lp + 26, true) + dv.getUint16(lp + 28, true);
  const data = u8.subarray(start, start + e.csize);
  if (e.method === 0) return data;
  if (e.method === 8) return await inflateRaw(data);
  throw new Error('Unsupported ZIP compression method ' + e.method);
}

const decodeXml = (s) =>
  s.indexOf('&') < 0 ? s : s.replace(/&(lt|gt|amp|quot|apos|#x[0-9a-fA-F]+|#\d+);/g, (m, g) =>
    g === 'lt' ? '<' : g === 'gt' ? '>' : g === 'amp' ? '&' : g === 'quot' ? '"' : g === 'apos' ? "'" :
    g[1] === 'x' ? String.fromCodePoint(parseInt(g.slice(2), 16)) : String.fromCodePoint(parseInt(g.slice(1), 10)));

function textOf(xml) {
  // concatenates all <t> runs inside a <si> or <is>; phonetic runs (<rPh>) are not part of the value
  xml = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g;
  let m;
  while ((m = re.exec(xml))) out += m[1] ? decodeXml(m[1]) : '';
  return out;
}

export function colIndex(ref) {
  let n = 0;
  for (let i = 0; i < ref.length; i++) {
    const c = ref.charCodeAt(i);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/**
 * Open a workbook. Returns { sheetNames, readSheet(name) → Promise<any[][]> }.
 * Cells: numbers as Number, strings as String, booleans as Boolean, blanks as null.
 */
export async function openWorkbook(buffer, { inflateRaw = browserInflateRaw } = {}) {
  const zip = zipIndex(buffer);
  const text = async (n) => { const b = await entryBytes(zip, n, inflateRaw); return b ? td.decode(b) : null; };
  const wbXml = await text('xl/workbook.xml');
  if (!wbXml) throw new Error('Not an Excel workbook (xl/workbook.xml missing).');
  const relsXml = (await text('xl/_rels/workbook.xml.rels')) || '';
  const rels = new Map();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = m[1].match(/\bId="([^"]+)"/)?.[1], target = m[1].match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) rels.set(id, target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, ''));
  }
  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = decodeXml(m[1].match(/\bname="([^"]*)"/)?.[1] || '');
    const rid = m[1].match(/\br:id="([^"]+)"/)?.[1] || m[1].match(/\bid="([^"]+)"/)?.[1];
    sheets.push({ name, path: rels.get(rid) });
  }
  let shared = null;
  const sharedStrings = async () => {
    if (shared) return shared;
    const x = (await text('xl/sharedStrings.xml')) || '';
    shared = [];
    // <si/> (empty) and <si attr> entries must keep their index, otherwise every later string shifts
    for (const m of x.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) shared.push(m[1] ? textOf(m[1]) : '');
    return shared;
  };
  const cache = new Map();
  async function readSheet(name) {
    if (cache.has(name)) return cache.get(name);
    const sh = sheets.find((s) => s.name === name);
    if (!sh) throw new Error(`Sheet "${name}" not found.`);
    const xml = await text(sh.path);
    const ss = await sharedStrings();
    const rows = parseSheetXml(xml || '', ss);
    cache.set(name, rows);
    return rows;
  }
  return { sheetNames: sheets.map((s) => s.name), readSheet };
}

export function parseSheetXml(xml, ss) {
  const rows = [];
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let rm, implicitRow = 0;
  while ((rm = rowRe.exec(xml))) {
    const rAttr = rm[1].match(/\br="(\d+)"/);
    const r = rAttr ? +rAttr[1] - 1 : implicitRow;
    implicitRow = r + 1;
    const out = [];
    if (rm[2]) {
      let cm, implicitCol = 0;
      cellRe.lastIndex = 0;
      while ((cm = cellRe.exec(rm[2]))) {
        const attrs = cm[1];
        const ref = attrs.match(/\br="([A-Z]+)\d+"/);
        const ci = ref ? colIndex(ref[1]) : implicitCol;
        implicitCol = ci + 1;
        const t = attrs.match(/\bt="([^"]+)"/)?.[1];
        const body = cm[2] || '';
        let v = null;
        if (t === 'inlineStr') v = textOf(body);
        else {
          const vm = body.match(/<v>([\s\S]*?)<\/v>/);
          if (vm) {
            const raw = vm[1];
            if (t === 's') v = ss[+raw] ?? '';
            else if (t === 'str' || t === 'e') v = decodeXml(raw);
            else if (t === 'b') v = raw === '1';
            else { const x = Number(raw); v = Number.isFinite(x) ? x : decodeXml(raw); }
          }
        }
        if (v === '') v = null;
        out[ci] = v;
      }
    }
    for (let i = 0; i < out.length; i++) if (out[i] === undefined) out[i] = null;
    rows[r] = out;
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  return rows;
}
