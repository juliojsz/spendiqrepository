// SVG charts: legible with negatives and missing values; export SVG / PNG 2x / 4x.
import { esc, money, pct } from '../util/format.js';
import { isNum } from '../util/num.js';

const W = 900, H = 330, L = 90, R = 24, T = 26, B = 56;

function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || step0;
  const out = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(Math.round(v / step) * step); if (v >= hi - step * 1e-9) break; }
  return out;
}

/**
 * Response / feasibility chart. Axes always include 0, the observed points, the current scenario and its break-even.
 * Break-even values beyond the visible range are ANNOTATED (never silently clipped); depths where no break-even exists
 * (promo GP/EU ≤ 0) are shaded. A second dashed line shows the habitual-discount counterfactual when available.
 */
export function responseChart(el, { points, beLine, beLineHabitual = [], current, policyMax, recommended, habitualDepth = null }) {
  const curBE = isNum(current.be) ? current.be : null;
  const must = [0, ...points.flatMap((p) => [p.q1, p.q3, p.median]), current.uplift, curBE].filter(isNum);
  const xsMax = Math.max(0.3, (current.d || 0) * 1.25, (policyMax || 0) * 1.1, ...points.map((p) => p.d * 1.1), (habitualDepth || 0) * 1.2);
  let lo = Math.min(...must), hi = Math.max(...must);
  const span0 = Math.max(0.2, hi - lo);
  hi += span0 * 0.15; lo = Math.min(lo, 0) - (lo < 0 ? span0 * 0.1 : 0);
  // extend moderately for the break-even curve, but never beyond 2.5× the mandatory span (the rest is annotated)
  const beVals = beLine.filter((b) => b.d <= xsMax && isNum(b.be)).map((b) => b.be);
  const cap = hi + span0 * 1.5;
  if (beVals.length) hi = Math.min(Math.max(hi, ...beVals), cap);
  const yt = niceTicks(lo, hi);
  lo = Math.min(lo, yt[0]); hi = Math.max(hi, yt[yt.length - 1]);
  const x = (d) => L + (d / xsMax) * (W - L - R), y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const grid = yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#8b98a8' : '#e1e7ef'}"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#5d6b7e">${pct(v, 0)}</text>`).join('');
  const xt = niceTicks(0, xsMax, 6).filter((d) => d <= xsMax).map((d) => `<text x="${x(d)}" y="${H - B + 18}" text-anchor="middle" font-size="12" fill="#5d6b7e">${pct(d, 0)}</text>`).join('');
  const notes = [];
  const drawBE = (line, color, dash) => {
    const segs = []; let cur = [], offFrom = null, noneFrom = null, noneTo = null, belowTo = null;
    for (const b of line) {
      if (b.d > xsMax) break;
      if (!isNum(b.be)) { if (noneFrom == null) noneFrom = b.d; noneTo = b.d; if (cur.length > 1) segs.push(cur); cur = []; continue; }
      if (b.be > hi || b.be < lo) { if (offFrom == null && b.be > hi) offFrom = b; if (b.be < lo) belowTo = b; if (cur.length > 1) segs.push(cur); cur = []; continue; }
      cur.push(`${x(b.d)},${y(b.be)}`);
    }
    if (cur.length > 1) segs.push(cur);
    let out = segs.map((sg) => `<polyline points="${sg.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="${dash}"/>`).join('');
    if (offFrom) { out += `<path d="M${x(offFrom.d)} ${T + 14} l-5 8 h10 z" fill="${color}"/>`; notes.push(`${color === '#b3261e' ? 'Break-even' : 'Habitual break-even'} above the chart from ${pct(offFrom.d)} depth (${pct(offFrom.be, 0)} required there)`); }
    if (belowTo) notes.push(`${color === '#b3261e' ? 'Break-even' : 'Habitual break-even'} below the chart up to ${pct(belowTo.d)} depth (negative: volume may fall ${pct(-belowTo.be, 0)} and still break even)`);
    if (noneFrom != null && color === '#b3261e') { out = `<rect x="${x(noneFrom)}" y="${T}" width="${Math.max(2, x(Math.min(noneTo + 0.0125, xsMax)) - x(noneFrom))}" height="${H - T - B}" fill="#b3261e" opacity="0.06"/>` + out; notes.push(`No break-even possible from ${pct(noneFrom)} depth (promo GP per EU ≤ 0)`); }
    return out;
  };
  const be = drawBE(beLine, '#b3261e', '6 4') + (beLineHabitual.length ? drawBE(beLineHabitual, '#7b5ea7', '2 4') : '');
  const pts = points.map((p) => `<line x1="${x(p.d)}" x2="${x(p.d)}" y1="${y(p.q1)}" y2="${y(p.q3)}" stroke="#315e9c" stroke-width="2"/><circle cx="${x(p.d)}" cy="${y(p.median)}" r="${p.confidence === 'LOW' ? 4 : 6}" fill="${p.confidence === 'LOW' ? '#fff' : '#315e9c'}" stroke="#315e9c" stroke-width="2"><title>${pct(p.d)} depth: median uplift ${pct(p.median)} (IQR ${pct(p.q1)}–${pct(p.q3)}), n=${p.n}, ${p.customers} customers, ${p.confidence}</title></circle><text x="${x(p.d) + 8}" y="${y(p.median) - 8}" font-size="11" fill="#315e9c">n=${p.n}</text>`).join('');
  const guide = isNum(policyMax) ? `<line x1="${x(policyMax)}" x2="${x(policyMax)}" y1="${T}" y2="${H - B}" stroke="#a86500" stroke-dasharray="2 4"/><text x="${x(policyMax) + 4}" y="${T + 12}" font-size="11" fill="#a86500">policy max ${pct(policyMax)}</text>` : '';
  const rec = isNum(recommended) ? `<line x1="${x(recommended)}" x2="${x(recommended)}" y1="${T}" y2="${H - B}" stroke="#16804a" stroke-dasharray="5 5"/><text x="${x(recommended) + 4}" y="${T + 26}" font-size="11" fill="#16804a">recommended ${pct(recommended)}</text>` : '';
  const curM = isNum(current.d) && isNum(current.uplift) ? `<rect x="${x(current.d) - 6}" y="${y(current.uplift) - 6}" width="12" height="12" fill="#b18a44" transform="rotate(45 ${x(current.d)} ${y(current.uplift)})"><title>Current assumption: ${pct(current.d)} depth, ${pct(current.uplift)} uplift</title></rect>` : '';
  const curBEm = isNum(current.d) && isNum(curBE) ? `<circle cx="${x(current.d)}" cy="${y(curBE)}" r="5" fill="#fff" stroke="#b3261e" stroke-width="2.5"><title>Break-even at current depth: ${pct(curBE)}</title></circle>` + (isNum(current.uplift) ? `<line x1="${x(current.d)}" x2="${x(current.d)}" y1="${y(current.uplift)}" y2="${y(curBE)}" stroke="#b18a44" stroke-width="1.5" stroke-dasharray="3 3"/>` : '') : '';
  const title = points.length ? 'Observed response (demand evidence) and break-even uplift (financial feasibility)' : 'Financial feasibility only — no observed response evidence (no curve is fabricated)';
  const legend = `Depth · blue: observed uplift (IQR) · red: break-even${beLineHabitual.length ? ' · purple: vs habitual' : ''} · ◆ assumption · ○ break-even now`;
  el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" font-family="system-ui,Arial"><title>${esc(title)}</title><rect width="${W}" height="${H}" fill="#fff"/><text x="${L}" y="16" font-size="12" font-weight="700" fill="#152235">${esc(title)}</text>${grid}${xt}${guide}${rec}${be}${pts}${curBEm}${curM}<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="11.5" fill="#5d6b7e">${esc(legend)}</text><text transform="rotate(-90)" x="${-(T + (H - T - B) / 2)}" y="18" text-anchor="middle" font-size="12" fill="#5d6b7e">Uplift vs counterfactual</text></svg>` + (notes.length ? `<div class="chart-notes">${notes.map((n) => `▲ ${esc(n)}`).join('<br>')}</div>` : '');
  return { lo, hi, xsMax, notes };
}

/** Net GP bridge: discount cost on baseline + incremental volume GP − giveback − cannibalization = net GP. */
export function waterfallChart(el, r) {
  const steps = [
    { k: 'Discount cost on baseline volume', v: r.base != null && r.cfGpPerEU != null && r.gpPerEU != null ? -r.base * (r.cfGpPerEU - r.gpPerEU) : null },
    { k: 'Incremental volume GP', v: r.inc != null && r.gpPerEU != null ? r.inc * r.gpPerEU : null },
    { k: 'Giveback GP', v: r.givebackGP != null ? -r.givebackGP : null },
    { k: 'Cannibalization GP', v: r.cannibGP != null ? -r.cannibGP : null },
  ];
  const total = r.netGP;
  if (steps.some((s) => s.v == null) || total == null) {
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 120"><rect width="${W}" height="120" fill="#fff"/><text x="${W / 2}" y="60" text-anchor="middle" font-size="14" fill="#5d6b7e">Net GP bridge not available: ${esc(steps.filter((s) => s.v == null).map((s) => s.k).join(', ') || 'net GP N.A.')} missing</text></svg>`;
    return null;
  }
  let run = 0;
  const bars = steps.map((s) => { const a = run; run += s.v; return { ...s, a, b: run }; });
  bars.push({ k: 'Net GP', v: total, a: 0, b: total, total: true });
  const vals = bars.flatMap((b) => [b.a, b.b, 0]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) hi = lo + 1;
  const yt = niceTicks(lo, hi);
  lo = Math.min(lo, yt[0]); hi = Math.max(hi, yt[yt.length - 1]);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B), bw = (W - L - R) / bars.length;
  const grid = yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#8b98a8' : '#e1e7ef'}"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#5d6b7e">${money(v)}</text>`).join('');
  const rects = bars.map((b, i) => {
    const x0 = L + i * bw + bw * 0.18, w = bw * 0.64, top = y(Math.max(b.a, b.b)), h = Math.max(1, Math.abs(y(b.a) - y(b.b)));
    const fill = b.total ? (b.v >= 0 ? '#16804a' : '#b3261e') : b.v >= 0 ? '#315e9c' : '#d9776f';
    return `<rect x="${x0}" y="${top}" width="${w}" height="${h}" fill="${fill}"><title>${esc(b.k)}: ${money(b.v)}</title></rect><text x="${x0 + w / 2}" y="${top - 5}" text-anchor="middle" font-size="12" fill="#152235">${money(b.v)}</text><text x="${x0 + w / 2}" y="${H - B + 18}" text-anchor="middle" font-size="11.5" fill="#5d6b7e">${esc(b.k.length > 26 ? b.k.slice(0, 25) + '…' : b.k)}</text>`;
  }).join('');
  el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" font-family="system-ui,Arial"><title>Net GP bridge</title><rect width="${W}" height="${H}" fill="#fff"/>${grid}${rects}</svg>`;
  return run - total; // reconciliation residual
}

export function exportSvg(el, name) {
  const svg = el.querySelector('svg');
  if (!svg) return;
  download(new Blob([svg.outerHTML], { type: 'image/svg+xml' }), name + '.svg');
}
export function exportPng(el, name, scale = 2) {
  const svg = el.querySelector('svg');
  if (!svg) return Promise.resolve();
  const vb = svg.viewBox.baseVal, w = vb.width * scale, h = vb.height * scale;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg.outerHTML], { type: 'image/svg+xml' }));
  return new Promise((res) => {
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob((b) => { download(b, `${name}@${scale}x.png`); res(); }, 'image/png');
    };
    img.src = url;
  });
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
