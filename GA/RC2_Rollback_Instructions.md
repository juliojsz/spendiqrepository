# Rollback from SpendIQ 1.0.0 to RC2

**When to roll back.** If 1.0.0 shows a defect in controlled use, or if the corporate authorization requires the previous build. 1.0.0 and RC2 are functionally equivalent: only the version metadata differs.

## Artifacts
| Item | Value |
|---|---|
| RC2 executable | `SpendIQ_1.0_RC2.html` |
| RC2 SHA-256 | `f655ab2bb83ac34c98f9031455169af535386a1ed071a48eb608d4b838cd4653` |
| RC2 source | git tag `ga-baseline-rc2` (also `v1.0.0-rc.2`), or `SpendIQ_1.0_RC2_Source.zip` from the RC2 release package |
| RC2 documentation | RC2 QA report, remediation report, contract validation (RC2 package) |

## Procedure
1. Retrieve the RC2 HTML from the RC2 release package and verify its SHA-256 (above).
2. Replace `SpendIQ_1.0.0.html` in the distribution location with the RC2 file, or place it next to it and tell users which one to use.
3. Tell users to export any open session first. Nothing is persisted, so no data migration is needed.
4. Approved Plans exported by 1.0.0 stay valid: contract v3, identical fields. Only `Engine Version` differs.
5. To rebuild RC2 from source, run these commands in the git repository:

```bash
git checkout ga-baseline-rc2
```

```bash
npm ci
```

```bash
npm run build
```

   The SHA-256 of `dist/SpendIQ.html` must equal the RC2 hash above.
6. Record the rollback (date, reason, approver) in the corporate change log.
