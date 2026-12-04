# SpendIQ 1.0 RC2 — Release Notes

**Version:** 1.0.0-rc.2 (engine string `SpendIQ 1.0.0-rc.2`). **Contract:** `SPENDIQ-PROMOIQ-APPROVED-PLAN v3` (unchanged). **Previous:** 1.0.0-rc.1.

**Type:** stabilization release candidate for a controlled corporate acceptance test. **This is not General Availability**: GA requires a separate corporate acceptance test and explicit approval.

## Fixed
- **BUG-01 (P0) — decisions are no longer lost on Load & Match.**
  - Controlled reconciliation marks changed decisions STALE with a stated reason.
  - Decision snapshots and an in-session history are kept; promotions removed from the file are archived, not discarded.
  - UIDs stay stable when rows are reordered or Promo IDs are duplicated; Lab edits survive setting changes; a failed load keeps the last valid state.
- **BUG-02 (P0) — break-even reconciles with the engine.** It is the exact root of the engine's own net GP function (piecewise). Giveback and cannibalization never apply to a volume loss. Every displayed break-even reconciles to USD 0 net GP, and tolerable volume loss = −break-even.
- **GOV-01 (P1) — mandatory override justification.** At least 20 characters and 3 words, no placeholders, plus an explicit confirmation, all enforced in the decision layer. The recommendation and results are never altered.
- **DATA-01 (P1) — "Volume with matched GSV/NSV" uses positive sales volume over one universe.**
  - It can no longer exceed 100 %, and nothing is clipped.
  - Returns, signed net volume, unmatched volume, duplicate financial records and zero-volume cells are diagnosed; N.A. when nothing can be measured.
- **UX-01 (P1) — effective counterfactual visible.** Shown with its source (automatic habitual, manual, default) and exact value. Mode B never silently uses 0 % (N.A. / DATA REVIEW instead).
- **UX-02 (P1) — Simulation Results sorting and filtering.**
  - Every meaningful column sorts (numeric, fiscal periods, N.A. last).
  - Search plus filters by channel, period, brand, SKU, recommendation and status, with a reset; filtered-view KPIs are labelled separately from the portfolio KPIs.
- **UX-03 (P2) — compact Decision Home.** An accessible detail dialog holds the recommendation, justification, risk flags, economics then vs now, invalidation reason and history. The sticky header no longer hides the page title.

## Also changed
- Simulation Results has new **Brand** and **Confidence** columns.
- The Lab KPI for mode B is labelled "Spend saving vs counterfactual".
- The tier-3 proxy source text no longer names a company.
- Several documents no longer name real products or codes.

## Compatibility
- **Inputs:** the same 7 core inputs plus the optional Promo Memory. Price Master and COGS Master stay separate. No new mandatory input.
- **Approved Plan:** the same 63 fields, in the same order, with the same types and sheet names (tested against the RC1 field list).
  - `Engine Version` now reads `SpendIQ 1.0.0-rc.2`.
  - `Data Fingerprint` keeps its RC1 meaning (data + settings + scenario).
  - The new decision fingerprint is internal and is not exported.
  - Only APPROVED rows are exported. TEST AUTHORIZED rows go to the separate NOT APPROVED sheet. STALE, REJECTED, DRAFT and ARCHIVED rows are excluded.
- **PromoIQ:** not modified. See `SpendIQ_RC2_Contract_v3_Validation.md`.
- **Behaviour changes users will notice:**
  - Load & Match keeps decisions.
  - An override without a valid justification is rejected.
  - Mode B without a habitual discount asks for an explicit counterfactual.

## Known issues
- **Session only.** Decisions persist within the open browser session, not across browser restarts. Export before closing.
- **Browsers.** Only Chromium was tested. Microsoft Edge (Chromium-based), Firefox and Safari were NOT RUN.
- **PromoIQ V26.2 (external, not modified):**
  - It throws one page error when opened.
  - It drops post-promotion GSV/NSV outside the plan period, so its exported Promo Memory carries 0 instead of N.A. for realized iROI. SpendIQ reads such rows as N.A.
- **Input template header.** The template's `Diageo_GSV_List_Price` header alias is kept for compatibility. It is a column name, not data.
- **Identical duplicate rows.** Fully identical duplicate plan rows can only be told apart by order (`DUPLICATE_PROMO_ROW`).
- **Not certified.** No corporate data validation, IT or Information Security approval has been performed.
