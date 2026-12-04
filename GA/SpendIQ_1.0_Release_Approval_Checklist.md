# SpendIQ 1.0 — Release Approval Checklist

This checklist separates **technical evidence**, which this release package provides, from **authorizations**, which only the project owner or the responsible corporate authority can grant.
- Unticked boxes are **pending**.
- Nothing in this package grants or implies any authorization.

## A. Technical evidence (see Final QA Report and Final Release Assessment)
| # | Item | Evidence | Status |
|---|---|---|---|
| A1 | RC2 baseline preserved and recoverable | tag `ga-baseline-rc2`; RC2 artifacts kept read-only; baseline inventory with hashes | see Gate 01 |
| A2 | No production logic change vs RC2 | RC2_to_GA_Change_Report; production-logic hash comparison | see Gate 02 |
| A3 | Financial regression and RC2 equivalence | equivalence_rc2_vs_ga.json; golden datasets; marginal fixture | see Gate 03 |
| A4 | Governance regression | governance tests; offline 20-step E2E | see Gate 04 |
| A5 | Templates and ingestion | TPL-01…03, GA-TPL-01 | see Gates 05, 11 |
| A6 | Export contract v3 | CONTRACT-01/02, Python oracle, validation report | see Gate 06 |
| A7 | Offline and security checks | GA-SEC-01/02, PS-04/05, SEC-01/02, confidentiality scan | see Gates 07, 08 |
| A8 | Reproducible build and artifact integrity | rebuild from the source package, SHA256SUMS | see Gates 09, 12 |

## B. Authorizations (pending — to be granted outside this package)
| # | Authorization | Responsible | Decision | Date / reference |
|---|---|---|---|---|
| B1 | Project owner GO for controlled distribution (incl. the conditions of the Final Release Assessment) | Project owner | ☐ GO ☐ NO-GO | |
| B2 | Acceptance of each residual risk RISK-01…09 (or mitigation plan) | Project owner / risk owners | ☐ | |
| B3 | Corporate IT approval (distribution location, browser baseline, integrity check) | IT | ☐ | |
| B4 | Information Security approval (CSP, offline design, confidentiality of the exported plan) | InfoSec | ☐ | |
| B5 | Compliance / audit approval (approval traceability, RISK-02) | Compliance | ☐ | |
| B6 | Finance sign-off on the methodology (Technical Manual §C–E) | Commercial Finance | ☐ | |
| B7 | Data owner confirmation of input validation (RISK-03, RISK-05) | BI / Master data | ☐ | |
| B8 | Production activation authorization | Responsible corporate authority | ☐ | |

## C. Corporate Acceptance Test (reported by the project owner — not executed in this environment)
| CAT | Scope | Reported status |
|---|---|---|
| CAT-01 | Data Import & Financial Coverage | Reported complete by the project owner |
| CAT-02 | Negative Break-even & Marginal Economics | Reported complete by the project owner |
| CAT-03 | Decision Persistence & STALE | Reported complete by the project owner |
| CAT-04 | Commercial Override Governance | Reported complete by the project owner |
| CAT-05 | Sorting & Filtering | Reported complete by the project owner |
| CAT-06 | Decision Home UX | Reported complete by the project owner |
| CAT-07 | Approved Plan Export | Reported complete by the project owner |
| CAT-08 | Offline Functionality, Network & Session Security | Reported complete by the project owner |

The CAT results are user-performed functional checks. They were not reproduced in this development environment, and they do not constitute IT or Information Security approval.
