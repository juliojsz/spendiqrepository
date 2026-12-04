// RISK-05 synthetic reproduction: effect of duplicate financial records and signed returns on historical unit economics.
// Uses the production evidence engine unchanged. Writes evidence/ga/risk05_reproduction.json.
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildEvidence } from '../../src/engine/evidence.js';
const customers = new Map([['C1', { channel: 'SMI' }], ['C2', { channel: 'SMI' }]]);
const ctx = { customers, euFactor: () => 1, settings: { fx: 50, scale: 1, caseUnit: 'PHYSICAL' } };
const wk = (i) => 20000 + 7 * i;
// C1: 100 EU/week at GSV 200, NSV 170 (other 30/EU); C2: 100 EU/week at GSV 200, NSV 150 (other 50/EU) — weeks 0..9
const vol = [], val = [];
for (let i = 0; i < 10; i++) for (const [c, nsv] of [['C1', 170], ['C2', 150]]) { vol.push({ cust: c, sku: 'S1', wk: wk(i), qty: 100 }); val.push({ cust: c, sku: 'S1', wk: wk(i), gsv: 20000, nsv: nsv * 100 }); }
const prof = (h) => { const p = buildEvidence({ trade: [], ...h }, ctx).profiles.get('S1|SMI'); return { gsvPerEU: p.gsv, otherPerEU: p.other, eu: p.eu, matchedCoverage: p.diag.matchedCoverage, topCustomerShare: p.diag.topCustomerShare, duplicateFinancialRecords: p.diag.coverage.duplicateFinancialRecords, returnedEU: p.diag.coverage.returnedEU }; };
const res = {
  clean: prof({ volume: vol, value: val }),
  fullDuplicateOfEveryFinancialRow: prof({ volume: vol, value: [...val, ...val] }),
  duplicateOfOneCustomerFinancialRows: prof({ volume: vol, value: [...val, ...val.filter((r) => r.cust === 'C2')] }),
  returnOnlyCellsWithNegativeFinancials: prof({ volume: [...vol, ...[10, 11].map((i) => ({ cust: 'C1', sku: 'S1', wk: wk(i), qty: -20 }))], value: [...val, ...[10, 11].map((i) => ({ cust: 'C1', sku: 'S1', wk: wk(i), gsv: -4000, nsv: -3400 }))] }),
};
res.findings = {
  fullDuplicate: 'per-EU economics unchanged; profile EU (confidence volume check) doubled; coverage stays 100 % and the duplicates are reported',
  partialDuplicate: `other deductions/EU shift from ${res.clean.otherPerEU} to ${res.duplicateOfOneCustomerFinancialRows.otherPerEU.toFixed(4)} (duplicated customer weighted twice); duplicates are reported in diagnostics but NOT removed from economics`,
  returns: 'return-only cells (negative volume and negative financials) are excluded from per-EU economics (only cells with positive net volume enter); they are reported as returned EU in the coverage diagnostics',
};
mkdirSync('evidence/ga', { recursive: true });
writeFileSync('evidence/ga/risk05_reproduction.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
