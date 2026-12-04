# SpendIQ 1.0 RC2 — Remediation Report

**Baseline.** RC1 = git tag `rc2-rollback-checkpoint-rc1`, commit `7203cfd`. The rebuilt RC1 HTML has SHA-256 `18e85cbc…`, identical to the RC1 release.

**Data.** All analysis and tests use fictitious, synthetic data only. No corporate data was requested, used or packaged.

Test results quoted here come from the executed suite. See `SpendIQ_RC2_QA_Report.md`, which is generated from the TAP logs.

## Phase 0 — Baseline audit (RC1)

| Area | Finding (code level) |
|---|---|
| Builds | `dist/SpendIQ.html`: one esbuild IIFE with inlined CSS and JS. Source in `src/`. |
| Financial engine entry points | `engine/calc.js → calc()` is the only P&L function. `app/model.js → evaluate()` is the only producer of results. Sensitivity, feasibility, chart, optimizer and Lab all call `calc()`. |
| Break-even | Computed inside `calc()` as one closed formula, `(m(cf) − m(d)) / (m(d) − f·m(cf) − (1−f)·c·m_t)`. Basic version: `(m(cf) − m(d)) / m(d)`. |
| Risk adjustments | Giveback and cannibalization: `calc()` applies them to `max(inc, 0)` and to positive persistent volume (correct). The break-even formula did not follow this rule. |
| State management | `ui/app.js`: a single object `S`. Decisions live in `app/governance.js → createRegistry()`, an in-memory `Map` keyed by UID, holding the simulation result and the decision together in one record. |
| Load & Match lifecycle | `ui/app.js → loadAll()`: parse → `createModel` → **`S.reg.clearAll()`** → upsert every plan row as DRAFT. |
| Settings lifecycle | `applySettings()`: rebuild the model → `revalidate()` (decided → STALE). |
| Promotion identity | `parsers/masters.js → parsePlanning`: `uid = Promo_ID`. A repeated ID got the suffix `#<row number>`. Lab rows: `SIQ-<period>-<channel>-<sku>-<seq>`. |
| Historical economics | `engine/evidence.js → buildEvidence`: profiles over value rows matched to signed volume cells. Coverage was `a.eu / volWindow`. |
| Decision fingerprint | `stableHash(dataVersion, settingsVersion, scenario)`. |
| Override | `approveWithPolicy` dialog: justification "recommended". `setStatus(..., {override})` accepted any reason, including empty. |
| Approved Plan export | `app/export.js → APPROVED_COLUMNS` (63 fields), sheets `Approved Plan`, `Test Authorized (NOT APPROVED)`, `Read Me`. |
| Baseline tests | 213 unit and integration tests pass, 50 E2E pass (recorded before changes). |

---

## BUG-01 — Decision persistence and invalidation (P0)

**Root cause, confirmed in code.**
- `loadAll()` called `S.reg.clearAll()` and re-created every promotion as DRAFT.
- Every Load & Match therefore erased APPROVED and TEST decisions, which is the pilot symptom.

**Further defects found during remediation:**
- Repeated Promo IDs got a UID based on the row position (`#<row>`), so re-ordering the file swapped identities.
- `applySettings()` refreshed plan fields of rows whose baseline equalled the plan baseline. A giveback edited in the Lab was overwritten by the plan value after a funding change. This was found by test RC2-05.
- The fingerprint mixed every data and settings change. It is now decision-relevant only.

**Files and functions:**
- `src/app/governance.js` (rewritten):
  - `createRegistry().reconcile()`, `upsert({edited})`, `setStatus`, `revalidate`;
  - `snapshotOf`, `staleDiff`;
  - the `ARCHIVED` status and the `live()` view.
- `src/app/model.js`: `decisionFingerprint()`; the evaluation carries both `fingerprint` (decision basis) and `dataFingerprint`.
- `src/parsers/masters.js → parsePlanning`: content-based UID for repeated Promo IDs.
- `src/ui/app.js`:
  - `loadAll()`: everything that can fail is computed before the state changes, then `reconcile()` runs;
  - `applySettings()`: edited rows are skipped;
  - `labDecide()`: sets the `edited` flag.
- `src/app/version.js`.

**Approach:**
- The commercial decision is stored separately from the recomputed simulation, in `rec.decision`. It holds the status, timestamp, original recommendation and reason, approval type, justification, risk flags, the scenario (mode, effective counterfactual, discount, baseline, uplift, giveback, cannibalization), results, per-EU economics with sources, fingerprint, and engine and contract versions.
- `rec.history` keeps an in-session audit trail: CREATED, DECISION, STALE, ARCHIVED and RESTORED events.
- `reconcile()` behaviour on Load & Match:
  - matches rows by stable UID and keeps user-edited scenarios (flagging `planChanged`);
  - recomputes every row with the single engine;
  - marks APPROVED and TEST rows STALE when their decision fingerprint changes, with a human-readable reason (for example "Funding base/EU 60.0000 → 72.0000; Modeled spend …");
  - archives decided rows that are missing from the new file and drops untouched drafts;
  - returns archived rows as STALE, never as approved;
  - adds new rows as DRAFT and rejects duplicate UIDs.
- A failed load leaves the previous state untouched.
- Nothing is persisted to browser storage. Decisions persist for the session only, by design.

**Acceptance tests:**

| Test | What it covers |
|---|---|
| `tests/integration/governance.rc2.test.js` BUG-01 (two tests) | The full mandated sequence with funding 50 % → 60 %; Approved 0, Test 0, Stale 2; snapshot, justification and edits kept; restore without re-approval; explicit re-authorization; idempotent Load & Match; reordered, removed, added and duplicate rows. |
| `tests/e2e/rc2_pilot.e2e.test.js` RC2-04…RC2-08 | The same sequence in the browser, plus sorting and filtering, and a failed import. |
| `tests/integration/export.test.js` | Duplicate Promo_ID and re-ordering. |

**Remaining limitations:**
- Decisions are not persisted across browser restarts. Export the Approved Plan before closing the tab.
- Rows that are fully identical (same Promo ID, channel, SKU, period and dates) can only be told apart by order of occurrence; this is reported as `DUPLICATE_PROMO_ROW`.

## BUG-02 — Negative-uplift break-even (P0)

**Root cause, reproduced by execution.**
- `calc()` used the positive-increment formula for every root.
- Fixture: baseline 1,000 EU, GSV 200, other 30, COGS 50, funding base 100, habitual 10 %, proposed 5 %, giveback 20 %.
  - RC1 displayed a break-even of **−5.376 %**.
  - The engine evaluated at that uplift gave **−1,182.80 USD** instead of 0.
- The scenario evaluator was already correct: 1,550 USD at −3 %.

**Files and functions:** `src/engine/calc.js → calc()` (break-even block, `breakEven.branch / reason / upper / adjustmentsApply`, `tolerableVolumeLoss`); `src/ui/app.js → renderBreakEven()`, the Lab KPI for mode B.

**Approach — piecewise root of the same net GP function:**
- `netGP/B = (1+u)·m1 − m0 − max(u,0)·[f·m0 + (1−f)·c·m_t]`.
- Negative root: `m0/m1 − 1` (requires `m0 ≥ 0`).
- Positive root: `(m0 − m1)/(m1 − f·m0 − (1−f)·c·m_t)` (requires a positive denominator).
- Zero root: when `m0 = m1`.
- Every root is re-evaluated against the engine. A root that does not reconcile is never returned; the result is N.A. with a reason.
- An upper root is reported when giveback or cannibalization make GP fall again at high uplift.
- Tolerable volume loss = −break-even on the negative branch.
- The feasibility table, chart, Lab, Break-even explained, export and optimizer all read the same value.

**Acceptance tests:**

| Test | What it covers |
|---|---|
| `tests/unit/breakeven.rc2.test.js` BE-RC2-01…05 | Giveback 0/10/20/50 %, the −3 % and −5 % results, the positive-uplift case where giveback raises break-even, cannibalization, degenerate cases (no NaN or Infinity), and a 2,000-case random reconciliation sweep with residual ≤ USD 0.01. |
| `tests/e2e/rc2_pilot.e2e.test.js` RC2-03 | Panel residual $0.00 and the feasibility table in the browser. |

**Oracle correction:** the V2 Python oracle had reproduced the same defective formula. It was corrected (`generate_v2.py → breakeven()`), and only 30 negative-branch sensitivity values changed.

**Remaining limitations:** none known in the tested domain (uplift ≥ −100 %).

## GOV-01 — Mandatory override justification (P1)

**Root cause, confirmed in code.**
- The dialog labelled the rationale "recommended".
- `setStatus(..., {override:{reason}})` stored any string, including an empty one.
- No layer validated it, so the export could carry an empty justification. Both the Lab path and the table path called the same unvalidated function.

**Files and functions:**
- `src/app/governance.js → validateJustification()`, `setStatus()`.
- `src/ui/app.js → approveWithPolicy()`.
- `src/ui/index.html`: confirmation checkbox and inline error.

**Approach (enforced in the decision layer, so no UI path can bypass it):**
- The justification is trimmed, must not be empty, must not be a placeholder or one repeated character, and must have at least 20 characters and 3 words.
- `override.confirmed === true` is required; the checkbox is never pre-ticked.
- A failed attempt records nothing and the dialog stays open with the error.
- The original recommendation, risk flags, results and timestamp are kept in the snapshot. An override never changes GP or the recommendation.
- After a row becomes STALE, a new override requires a fresh confirmation. The previous text is offered for review.

**Acceptance tests:**
- `governance.rc2.test.js` GOV-01: empty, whitespace, placeholders, unconfirmed, valid, negative iROI, insufficient evidence, STALE re-approval.
- `rc2_pilot.e2e.test.js` RC2-04 and RC2-06: the same cases in the UI, navigation and detail dialog.
- `export.rc2.test.js`: verbatim export and round trip.

**Remaining limitations:** user identity is not captured; there is no authentication in a local single-file app.

## DATA-01 — Financial coverage reconciliation (P1)

**Root causes, reproduced by execution:**
1. Returns netted in the denominator but not the numerator. A return-only cell of −30 EU next to 100 EU of matched sales gave **143 %**.
2. Duplicate financial records added the cell's volume again to the numerator: **182 %**.
3. Different universes: the price-regime filter applied to the numerator only.

**Files and functions:** `src/engine/evidence.js → buildEvidence` (`volPos`, `volNeg`, `volZero`, `finCount`, `cov` and `diag.coverage`); `src/ui/app.js → renderConfidence()` (diagnostics line).

**Approach:**
- Coverage is computed per Customer × SKU × Week cell.
- The eligible universe applies the same filters as the economics numerator: trailing window, Trade Spend coverage, and current price regime.
- Matched = eligible cells that have a GSV/NSV record. This is a boolean per cell, so duplicates cannot inflate it.
- Ratio = matched positive sales EU / eligible positive sales EU.
- Returns, signed net volume, unmatched volume, duplicate records, zero-volume cells and financial rows without volume are reported separately.
- Signed financial values still flow into economics unchanged.
- With no positive eligible volume the ratio is N.A. and the confidence check fails. Nothing is clipped.

**Acceptance tests:**
- `tests/unit/coverage.rc2.test.js`:
  - 100 matched, 20 unmatched and 10 returned EU give **83.3333 %**, with signed net **110 EU**;
  - duplicates and return-only cells handled;
  - N.A. case.
- `tests/integration/pilot.rc2.test.js` PILOT-04: pilot SKU with returns, reversals and unmatched sales.

**Confidence review:** synthetic profiles keep their designed levels (CERT-ANA-04, PILOT-04). On real data, coverage can only fall relative to RC1, where it was inflated. Profiles that showed above 100 % may now fail the 80 % threshold.

## UX-01 — Effective counterfactual visibility (P1)

**Root cause.**
- In mode B the Lab input showed a placeholder of "0" while the engine used the detected habitual depth.
- With no habitual history, mode B **silently used 0 %** (`hb.habitualDepth ?? 0` in `evaluate()`).

**Files and functions:**
- `src/app/model.js → evaluate()`: `cfInfo` with `effective`, `source` (HABITUAL_AUTO, USER, SETTING, NONE, UNAVAILABLE), `detected`, `label` and confidence data.
- `src/engine/calc.js`: `cfMissing` sets the COUNTERFACTUAL_MISSING blocker.
- `src/engine/policy.js → decide()`: DATA REVIEW with a reason.
- `src/ui/app.js`: `#labCfInfo` and `#labCfEffective` (rounded display, exact value in the tooltip, never fed back); changing mode clears the manual value.

**Approach:**
- The effective value is shown with its source.
- The exact precision is used internally and in the export.
- Mode B with no habitual depth and no manual value is N.A. and DATA REVIEW, never 0.

**Acceptance tests:**
- PILOT-03 (engine): habitual depth 8.7654 % at full precision, the unavailable case, and mode C showing 0.
- RC2-03 (browser): display "8.77%" with the exact value in the tooltip; Break-even explained shows 8.7654 %; switching to mode C and back.
- CONTRACT-02: the export carries 0.087654 exactly.

## UX-02 — Simulation Results sorting and filtering (P1)

**Files and functions:** `src/ui/app.js`: `VIEW`, `SORT_KEYS`, `sortRows`, `filterRows`, `renderResults`, wiring. `src/ui/index.html`: 22 sortable headers, search box, filters for channel, period, brand, SKU, recommendation and status, and a reset button.

**Approach:**
- Sorting and filtering are view-only.
- Numeric sorting is used for money, percentages and iROI; periods use fiscal order (FY × 100 + P); confidence, recommendation and status use defined orders.
- N.A. values always sort last, and the sort is stable.
- Sort direction is shown by `aria-sort` and ▲/▼ indicators, and headers work from the keyboard.
- Filtered-view KPIs are labelled "not the portfolio". Portfolio KPIs always cover all live promotions.

**Acceptance tests:** RC2-02 (ascending and descending net GP against independent orders; iROI, spend, depth, period; N.A. last; recommendation filter) and RC2-07 (approve after sorting, test after filtering, reset, export universe unchanged).

## UX-03 — Compact Decision Home (P2)

**Files and functions:** `src/ui/app.js → renderDecision()` (compact table), `showDetails()` (accessible dialog), `show()` (instant scroll reset); `src/ui/index.html` (`#detailModal`); `src/ui/styles.css`.

**Approach:**
- One line per promotion, with an override tag and "Stale (was …)" status.
- The detail dialog holds the current and original recommendation, full justification, risk flags, economics at decision vs now, invalidation reason and session history.
- Switching workspaces resets the scroll instantly, so the sticky header never covers the title.

**Acceptance tests:**
- RC2-04: rows under 60 px, justification only in the dialog.
- RC2-05: STALE detail with the invalidation reason.
- RC2-11: header vs title at 1280, 1440 and 1920 px and at 100, 125 and 150 % zoom.
- E2E-15 and CERT-E2E-11: assertions moved to the dialog.

## Test changes (none weakened)

| Test | Change | Reason |
|---|---|---|
| `tests/unit/governance.test.js` | Override now passes `confirmed: true` | GOV-01 requires explicit confirmation |
| `tests/e2e/app.e2e.test.js` (E2E-15), `certification.e2e.test.js` (CERT-E2E-05/10/11) | Tick `#ovConfirmChk`; read the justification from the detail dialog | GOV-01 / UX-03 |
| `tests/integration/export.test.js` | `uid === 'X1#3'` replaced by content-based UID assertions plus a re-ordering test | The old assertion encoded the position-based defect (BUG-01) |
| `app.e2e` E2E-13, `closedloop.e2e` CL-01…04 | Skipped as **NOT RUN** when `reference/PromoIQ_V26_2.html` is absent | That file is user-supplied and is not distributed in RC2 packages |
