# SpendIQ 1.0 RC

SpendIQ is a revenue growth management promotion scenario engine. It plans Channel × SKU × Period promotions, evaluates them with one reconciled financial engine, governs approvals, and exports the Approved Plan to PromoIQ V26.2. It is distributed as **one self-contained offline HTML file** (`dist/SpendIQ.html`). All processing happens locally in the browser.

## Use (local, no install)
1. Open `dist/SpendIQ.html` in a current Chrome or Edge. Double-clicking is enough; no server or internet is needed.
2. **Data & Settings**
   - Select the six required masters: Promo Plan, SKU, COGS, Price, Guideline, Customer. Promo Memory is optional.
   - Add the history files (Weekly Depletion, Trade Spend, GSV/NSV). Each layer accepts several files.
   - Set the assumptions: FX, funding %, GSV/NSV scale, depletion unit, hurdle.
   - Click **Load & Match**.
3. **Simulation Results**: every planned row with its decision. Use Approve / Test / Reject / Reset on each row individually.
4. **Plan a Promotion**: edit a row or build a new one. Use the "source · formula" links under each KPI, the response evidence and the GP bridge.
5. **Decision Home**: review the approved plan and click **Export Approved Plan**. The resulting XLSX goes into PromoIQ.

For the synthetic pack, use the README settings: FX 50, funding 100 %, scale ×1 (USD), physical cases.

## Build and test (developers)
Requires Node ≥ 20 and Python 3 with openpyxl. Playwright with Chromium is needed for the E2E tests.

```bash
npm install
```
```bash
npm run build
```
```bash
npm test
```
```bash
npm run e2e
```
```bash
npm run oracle
```
```bash
npm run report
```

| Command | What it does |
|---|---|
| `npm install` | Installs esbuild (dev only) |
| `npm run build` | Writes `dist/SpendIQ.html` and its `.sha256` |
| `npm test` | Unit + integration tests (real synthetic workbooks, oracle, V25 regression) |
| `npm run e2e` | Builds, then runs the Chromium browser E2E suite, including the PromoIQ closed loop |
| `npm run oracle` | Independent Python check of the exported XLSX |
| `npm run report` | Runs everything and regenerates `TEST_REPORT.md` from the logs |
| `npm run package` | Builds the release folder and zip with a SHA-256 manifest (`release/`) |

`npm run legacy` re-captures the V25 characterization snapshot.

## Layout
```
src/            modular source (see CLAUDE.md for the module map)
dist/           SpendIQ.html release candidate (+ sha256)
tests/          unit · integration · e2e · oracle (python) · legacy · fixtures
reference/      PromoIQ_V26_2.html (closed-loop contract, unmodified)
legacy/         original V25 build (regression reference)
evidence/       screenshots, test logs, exported plans, oracle report, legacy snapshot
SpendIQ_Synthetic_Testing_Pack_V1/   fictional fixtures + Expected_Results oracle
```

## Deployment (local)
Copy `dist/SpendIQ.html` to the user's machine or a shared drive and check its SHA-256 against `dist/SpendIQ.html.sha256`. Nothing needs to be installed, and the page makes no network calls. Do not host it publicly with corporate data. External deployment requires explicit approval.

## Documents
- `USER_GUIDE.md`, `DATA_DICTIONARY.md`, `ARCHITECTURE.md`, `DEPLOYMENT_AND_ROLLBACK.md`, `CORPORATE_VALIDATION_CHECKLIST.md`
- `FINANCIAL_METHODOLOGY.md`: formulas, tiers, modes, PromoIQ contract
- `REQUIREMENTS_TRACEABILITY.md`
- `TEST_REPORT.md`
- `KNOWN_LIMITATIONS.md`
- `RELEASE_CHECKLIST.md`
- `CHANGELOG.md`
- `DEVELOPMENT_STATUS.md`

## Release certification
See **RELEASE_CERTIFICATION.md** (gates PASS / FAIL / NOT EXECUTED computed from the test logs) and **SECURITY_AND_CONFIDENTIALITY.md**. Golden datasets: `SpendIQ_Synthetic_Testing_Pack_V2/`.
