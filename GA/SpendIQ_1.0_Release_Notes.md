# SpendIQ 1.0.0 — Release Notes

**Release type.** General Availability **release package** (functional freeze of RC2). Formal production activation is subject to explicit project-owner approval and the applicable corporate authorizations.

| | |
|---|---|
| Version | SpendIQ 1.0.0 (engine string `SpendIQ 1.0.0`) |
| Baseline | SpendIQ 1.0.0-rc.2 (git tag `ga-baseline-rc2`) |
| Export contract | `SPENDIQ-PROMOIQ-APPROVED-PLAN v3` (unchanged) |

## What changed since RC2
- **Version metadata only**, in `src/app/version.js`, `package.json`, `package-lock.json` and the application title and label.
  - **No financial, governance, parser, export or UI-behaviour change.** See `02_Source/RC2_to_GA_Change_Report.md`.
  - Equivalence was verified by running the frozen RC2 engine and the 1.0.0 engine on identical synthetic inputs. 1,267 full evaluations and every exported cell were compared, with 0 differences other than the version string.
- **New release assets:**
  - user documentation in Spanish (Quick Start, Commercial User Guide, RGM Technical Manual);
  - input templates, synthetic examples and a data dictionary generated from the parser source;
  - Contract v3 technical specification and PromoIQ handover;
  - risk register, offline GA regression E2E, reproducible build, manifests and checksums.

## Functionality included (validated in RC2, preserved)
- **Workspaces.** Four: Simulation Results, Plan a Promotion, Decision Home, Data & Settings.
- **Inputs.** Seven core inputs plus the optional Promo Memory. Price Master and COGS Master are separate.
- **Engine and evidence.** One financial engine (modes A–D), economics tiers and confidence, clean baseline, habitual promotion, historical response evidence, financial feasibility, spend reconciliation, net GP bridge, forward buying and cannibalization.
- **RC2 remediations:**
  - BUG-01: decision persistence and STALE invalidation.
  - BUG-02: negative-uplift break-even solver.
  - GOV-01: mandatory override justification.
  - DATA-01: financial coverage reconciliation.
  - UX-01: effective counterfactual visibility.
  - UX-02: sorting and filtering.
  - UX-03: compact Decision Home.

## Compatibility
- Inputs are unchanged.
- Approved Plan contract v3 is unchanged: 63 fields, same order and types.
- The only exported value that differs from RC2 is `Engine Version`, which now reads `SpendIQ 1.0.0`.

## Known issues and limitations
See `SpendIQ_1.0_Known_Limitations_and_Risk_Register.md`. In particular:
- Session-only persistence.
- No authenticated approver.
- Duplicate rows inside a Weekly Sales History file are summed (RISK-05).
- Chromium-only testing.
- PromoIQ integration is deferred.
