// Trade Spend reconciliation: original sign, gross positive, reversals, net, duplicates,
// legitimate multi-condition lines, Cases_Unique, mapping status, FX and effective discount.
import { canonicalChannel } from '../domain/keys.js';

export function dedupeKey(r) {
  return r.recordId ? 'R:' + r.recordId : ['K', r.invoice, r.position, r.condition, r.sku, r.cust, r.spendDop, r.date].join('|');
}

/**
 * @param rows trade records (parseTradeRows)
 * @param ctx { fx (DOP per USD), customers: Map id→{channel}, skus: Set of ids, listPriceUsdPerCase(sku,wk)→number|null }
 */
export function reconcileTrade(rows, ctx = {}) {
  const fx = ctx.fx;
  const seen = new Map(), kept = [], duplicates = [];
  for (const r of rows) {
    const k = dedupeKey(r);
    if (seen.has(k)) { duplicates.push(r); continue; }
    seen.set(k, r);
    kept.push(r);
  }
  let gross = 0, reversals = 0, mappedNet = 0, unmappedNet = 0, conflicts = 0, uniqueCases = 0;
  const invoiceCases = new Map();
  const casesRepeated = new Set();
  let maxRate = null, effNum = 0, effDen = 0;
  for (const r of kept) {
    if (r.spendDop > 0) gross += r.spendDop; else reversals += r.spendDop;
    const master = ctx.customers?.get(r.cust);
    const declared = canonicalChannel(r.channelRaw);
    r.channel = master?.channel ?? null;
    r.mapped = !!master && (!ctx.skus || ctx.skus.has(r.sku));
    r.channelConflict = !!master && !!declared && declared !== master.channel;
    if (r.channelConflict) { conflicts++; r.mapped = false; r.channel = null; }
    if (r.mapped) mappedNet += r.spendDop; else unmappedNet += r.spendDop;
    if (r.cases != null && r.cases !== 0) {
      const ik = r.invoice + '|' + r.sku;
      if (invoiceCases.has(ik)) casesRepeated.add(ik);
      invoiceCases.set(ik, (invoiceCases.get(ik) || 0) + r.cases);
      uniqueCases += r.cases;
    }
    if (r.rate != null && r.spendDop > 0) maxRate = maxRate == null ? r.rate : Math.max(maxRate, r.rate);
    const lp = ctx.listPriceUsdPerCase?.(r.sku, r.wk);
    if (lp > 0 && r.cases > 0 && fx > 0) { effDen += r.cases * lp; }
    if (fx > 0) effNum += r.spendDop / fx;
  }
  const net = gross + reversals;
  return {
    records: kept, duplicates,
    grossPositiveDop: gross, reversalsDop: reversals, netDop: net,
    netUsd: fx > 0 ? net / fx : null, mappedNetDop: mappedNet, unmappedNetDop: unmappedNet,
    channelConflicts: conflicts, uniqueCases, casesRepeatedInvoices: [...casesRepeated],
    maxDiscountRate: maxRate,
    // effective discount = spend / (cases × list price); not the maximum condition rate
    effectiveDiscount: effDen > 0 ? effNum / effDen : null,
  };
}
