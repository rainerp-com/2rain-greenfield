# CHANGE-VALUES-1 — keep the last answer when a rule ends

Status: BUILT, closed pending joined checks
CI tier: pull request

## For the owner

If four at eight gave 32, ending the calculation leaves 32 on the record.
Changing four to five no longer changes it. Letting people type a new amount
needs an owner who may create and edit those records across the workspace.
The normal sign-in still refuses that return of rights.

Stopping a lookup leaves older answers alone. New records start without it.
Removing a simple create button keeps the drafts it made and their links.

## Scope and verification

The same rules apply to any eligible field or pair of record types. One
standing change may end. Pricing, automatic unwinding and wider buttons
stay closed. A former writer cannot silently return. A saved answer may
not expose a hidden input, including one on a different record type.
Keep the database, signed program and former owner checks with this change.

Live-change and live-read-s1 cover the retained values and missing history.
The design-writes list includes formulas. Live-values and live-change-delegation
exercise stored drafts, manual entry and workspace grants in a disposable
company. Eight controls target the protections. No new grant or migration.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-VALUES-1",
  "base": "5b07a94dc1cc57b72e5fa0c32fc11df40df4d466",
  "head": "151834fcc5002abced0d9a2c7b9b5241b4846eb0",
  "changedPaths": [
    ".github/workflows/ci.yml",
    "package.json",
    "packages/customization/src/change-kinds/declare-starting-value.ts",
    "packages/customization/src/live-change-words.ts",
    "packages/customization/src/live-change.ts",
    "packages/customization/src/live-kept.ts",
    "packages/customization/src/live-rights.ts",
    "packages/customization/src/taken-off.ts",
    "packages/postgres-provider/src/former-starting-values.ts",
    "packages/postgres-provider/src/live-change-rights.ts",
    "packages/runtime/src/request-runtime-view.ts",
    "scripts/run-matrix.sh",
    "test/evidence/CHANGE-VALUES-1.expected-red.json",
    "test/helpers/live-values.ts",
    "test/postgres/live-change-delegation.test.ts",
    "test/postgres/live-values.test.ts",
    "test/unit/design-writes.test.ts",
    "test/unit/live-change.test.ts",
    "test/unit/live-read-s1.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/customization/src/live-kept.ts",
      "name": "keptAsPromised"
    },
    {
      "path": "packages/customization/src/live-rights.ts",
      "name": "restoredRights"
    },
    {
      "path": "packages/postgres-provider/src/former-starting-values.ts",
      "name": "formerValuesOf"
    }
  ]
}
```
