# CHANGE-VALUE-OWNERS-1 checks the readers of each record

Status: Awaiting joined evidence
CI tier: pull request

## For the owner

A bill can keep an amount calculated from a site’s figures. Ending the calculation does not erase that amount. When a second role can see the site alone, it must not lift a restriction on the bill. A role that can read the bill itself still counts.

## Decision

Match each additional hidden field to its own record type. Use the earlier saved field, the current query, operation inputs, displayed calculations and totals. A missing or conflicting type stops the read. A change of release or saved history requires the check again.

The reader still asks for the record’s own permission in the same company. A separate calculation on another type adds no restriction here. No changes to logins, roles, grants or reports.

## Proof

`node --import tsx --test test/unit/report-authorization.test.ts`

Before the repair a report disclosed the figure to a reader of the site alone, and a separate case assigned restrictions to an unrelated type. The tests exercise report listing, the page, its records and CSV export, extra roles on either type, lookup evidence, totals, an unrelated copy and conflicting ownership across releases.

All 26 tests passed on restoration after each of `change-owner-linked`, `change-owner-conflict` and `change-owner-reuse` caught its declared failures. Changed-file formatting, lint, TypeScript and both affected manifests passed. The full joined release still needs its history reader and PostgreSQL checks.

The five signed-field tests passed on the same head. The record check found the three changed paths. Its only finding was the existing duplicate BILLING-RULES-REDO-1 entry in the native ledger.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-VALUE-OWNERS-1","base":"6ca597e2c1f4d8d32afe63e68dbc7560b0b9fcdc","head":"10b6c107e5990e0ada17d2d888cf3688a95d0f1f","changedPaths":["packages/runtime/src/role-reads.ts","test/evidence/CHANGE-VALUE-OWNERS-1.expected-red.json","test/unit/report-authorization.test.ts"],"symbols":[]}
```
