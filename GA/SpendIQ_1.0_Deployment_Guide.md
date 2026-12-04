# SpendIQ 1.0 — Deployment Guide

## 1. Release status (keep these four states distinct)
| State | Status |
|---|---|
| Build complete | **Yes.** SpendIQ 1.0.0, reproducible from source. |
| Technically validated | **Yes, within the synthetic test scope.** See the Final QA Report. |
| Ready for controlled distribution | **Per the Final Release Assessment**, subject to its conditions. |
| Formally authorized for production use | **No — pending** project-owner and corporate authorization (Release Approval Checklist). |

## 2. Architecture and environment
- **Delivery.** One self-contained HTML file. JavaScript and CSS are inline; there is no server, database, external CDN, telemetry, analytics or remote logging.
- **Network.** The Content Security Policy blocks every connection (`connect-src 'none'`). The application works offline.
- **Processing.** Everything happens locally in the browser tab. Nothing is written to `localStorage`, `sessionStorage`, IndexedDB or cookies.
- **Tested environment.** Chromium 158 on Linux (build machine), with network disabled.
  - Google Chrome and Microsoft Edge ≥ 110 (Chromium) are expected to work. Edge was **not run** as a separate binary.
  - Firefox and Safari were **not tested**.
- **Hardware (synthetic measurement).** About 4 s and a 47 MB JS heap for 224,640 history rows on a 4-CPU machine. Real data may differ.

## 3. Installation and distribution
1. Copy `01_Application/SpendIQ_1.0.0.html` to the authorized location: a controlled share or the user workstation.
2. Verify the SHA-256 against `08_Release_Control/SHA256SUMS.txt`.
3. Distribute the user documentation (`03_User_Documentation`) and the input templates (`04_Input_Templates`).
4. Keep the RC2 file next to it for rollback (§6).

## 4. Data handling and confidentiality
- **Inputs.** Input files stay on the user's machine; SpendIQ reads them in memory.
- **Confidential export fields.** The exported Approved Plan contains COGS per EU and the funding base per EU (contract v3), unencrypted. Classify and store it accordingly.
- **Separate masters.** Price Master and COGS Master remain separate files. Once both are loaded, the on-screen economics show COGS and margins to the operator.
- **No embedded data.** The package contains no corporate data. All examples are fictitious.

## 5. Session behaviour and limitations
- Decisions persist within the open session: navigation, recalculation, Load & Match and setting changes.
- **Closing or reloading the tab discards the session.** Export before closing.
- There is no user authentication. Formal approval stays in the corporate process (RISK-02).

## 6. Rollback to RC2
See `08_Release_Control/RC2_Rollback_Instructions.md`. In short:
1. Replace the 1.0.0 HTML with the RC2 HTML (SHA-256 `f655ab2bb83ac34c98f9031455169af535386a1ed071a48eb608d4b838cd4653`).
2. Tell the users.

There is no data migration, because nothing is persisted. RC2 and 1.0.0 are functionally equivalent and share contract v3.

## 7. Troubleshooting
| Symptom | Action |
|---|---|
| File does not open or stays blank | Use Chrome/Edge ≥ 110. Check the SHA-256. Do not open it from inside a zip preview. |
| "required column(s) not found" | Use the templates or the aliases in the data dictionary. |
| Scale check SUSPECT | Fix the GSV/NSV scale (USD vs K USD) or the FX. |
| Decisions became STALE | Expected after data or setting changes. Open Details and re-decide. |
| Export button disabled | There are no APPROVED (non-stale) promotions. |
| Override cannot be confirmed | Enter a justification of at least 20 characters and 3 words, and tick the confirmation box. |

## 8. Corporate acceptance and authorization
Use `SpendIQ_1.0_Release_Approval_Checklist.md`. Production use requires the explicit authorizations listed there.
