# SpendIQ V1.0 RC — Deployment and Rollback

SpendIQ is a single static HTML file. Deployment means distributing that file and verifying its checksum. There is no server, database or installation.

> **Scope.** This release candidate is approved for **synthetic testing and controlled corporate validation only**. Production use requires every item in CORPORATE_VALIDATION_CHECKLIST.md to be signed off. External or public hosting requires explicit approval and is not covered here.

## 1. Pre-deployment
1. Obtain the package `SpendIQ_V1.0_RC.zip` and its manifest `MANIFEST.sha256`.
2. Verify integrity. All lines must report `OK`.
   - Linux / macOS:
     ```bash
     sha256sum -c MANIFEST.sha256
     ```
   - Windows (PowerShell), single file:
     ```powershell
     Get-FileHash SpendIQ_V1.0_RC.html -Algorithm SHA256
     ```
     Compare the result with the `SpendIQ_V1.0_RC.html` line in `MANIFEST.sha256`.
3. *(Optional, developers)* Rebuild from source and confirm the same behaviour:
   ```bash
   cd source && npm ci && npm run build && npm test
   ```

## 2. Deployment (local / shared drive)
1. Copy `SpendIQ_V1.0_RC.html` to the user's machine or a controlled shared folder. Shared folder: read-only for users, write access for the release owner only.
2. Keep the previous version alongside it, for example `SpendIQ_V25.html`, in an `archive/` folder.
3. Users open the file in Chrome or Edge. No installation and no network access are needed. The CSP blocks all outbound connections.
4. Record the deployment in the change log: version, SHA-256, date, owner, target users.

## 3. Smoke test after deployment (5 minutes, synthetic data)
1. Open the HTML file. The four workspaces must appear and the top bar must show "No session loaded".
2. Data & Settings:
   - load the six required synthetic masters and the three history layers;
   - set FX 50, scale ×1;
   - run Load & Match.
3. Expect **"Load & Match complete"** and **30** rows in Simulation Results.
4. Check TEST-003: Modeled spend $13,000, Net GP $2,000, Net iROI 0.15x, decision APPROVE.
5. Approve TEST-003 and export the Approved Plan. The XLSX must contain 1 row on sheet "Approved Plan".
6. The browser developer console (F12) must show no errors.

## 4. Rollback
SpendIQ keeps no server-side state, so rollback is immediate:
1. Remove or rename `SpendIQ_V1.0_RC.html` in the distribution location.
2. Restore the previous file (for example `legacy/SpendIQ_V25.html`, git tag `v25-baseline`) and tell users to reopen it.
3. Approvals live only in the browser session and in exported XLSX files. Exported Approved Plans remain valid files and should be archived with the version that produced them (column `Engine Version` = `SpendIQ 1.0.0-rc.1`).
4. To rebuild any version from source:
   ```bash
   git checkout v1.0.0-rc.1
   ```
   ```bash
   npm ci && npm run build
   ```

## 5. Versioning and traceability
- **Release tag:** `v1.0.0-rc.1`. Baseline tag: `v25-baseline`.
- **Every export** carries `Engine Version`, `Contract Version` and a per-row `Data Fingerprint` (a hash of data, settings and inputs). With these an approval can be traced to the exact data and assumptions that produced it.
- **The build is reproducible** from `source/` with the pinned esbuild version (`package-lock.json`).
