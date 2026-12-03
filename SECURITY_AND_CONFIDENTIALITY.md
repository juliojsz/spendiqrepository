# SpendIQ V1.0 RC — Security and Confidentiality

## What is verified (synthetic certification, Phase 5)
| Control | Evidence |
|---|---|
| **No outbound transmission.** Over a full session (load, approval, export), the Chrome DevTools Protocol network log shows only `file:` requests. No WebSocket is created. | PS-05, `evidence/certification/performance_security.json` |
| **Content Security Policy:** `default-src 'none'; connect-src 'none'; form-action 'none'; worker-src 'none'`. A `fetch` to an external URL is blocked. | SEC-02, PS-05 |
| **Static scan of the distributed HTML:** no `fetch(`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource`, `localStorage`, `sessionStorage`, `indexedDB`, `serviceWorker` or `window.open(`. The only URLs are XML namespace identifiers inside the XLSX code, which are never requested. | PS-05 |
| **Offline operation:** with the browser network disabled, the full workflow works, including the XLSX export. | PS-04 |
| **Hostile cell content** (HTML or script in names, IDs and periods) is rendered as text and never executed. | SEC-01 |
| **No persistence:** uploaded data and decisions live only in the memory of the open browser tab. Closing the tab discards them. | Static scan (no storage API) |

## Confidentiality limitations (must be accepted by Information Security)
1. **The exported Approved Plan is not encrypted.**
   - It contains COGS per EU, the funding base per EU (derived from the distributor list price), GSV per EU and other deductions per EU. These columns are part of contract v3 with PromoIQ.
   - Anyone who receives the file can read them. Distribute it only to people cleared for Price and COGS data.
2. **Price Master and COGS Master stay separate files.** Once both are loaded in the same session, the operator can see COGS/EU and margins on screen (Plan a Promotion → masters panel). Separation therefore protects the files at rest, not the session.
3. **Downloads, screenshots and the browser's download history** are outside SpendIQ's control. Chart exports (SVG/PNG) can contain financial values.
4. **Browser extensions** with page access can read the DOM of any open page, including SpendIQ. Use a managed corporate browser profile.
5. **Integrity of the file:** check the SHA-256 against `MANIFEST.sha256` before use (DEPLOYMENT_AND_ROLLBACK §1). A modified HTML file could remove the CSP.
6. **No authentication, audit trail or role separation inside the application.** Approval identity is not recorded; the export records approval timestamps and the data fingerprint only.
7. **Promo Memory** from PromoIQ is accepted as context only, and is never used to infer uplift.

## Not verified here
- Corporate browser builds and group policies (Edge, Chrome enterprise), and Firefox / Safari (gate G14).
- Information Security review of the CSP and of the distribution location (CORPORATE_VALIDATION_CHECKLIST §E).
