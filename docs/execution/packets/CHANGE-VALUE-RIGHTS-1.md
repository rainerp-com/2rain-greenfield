# CHANGE-VALUE-RIGHTS-1 checks who may restore manual entry

Status: Awaiting joined evidence
CI tier: pull request

## For the owner

When a saved calculation ends, people can type into that field again. The person who asks for this must be an owner with permission to create and edit those records across all companies. The owner seat alone is insufficient. Seeing names in every company does not confer permission to edit them.

## Decision

The database compares the earlier and resulting designs. For a surviving field whose calculation is gone, check all active create and update operations on the same record type. A missing writer, moved field, retired permission or mismatched resource prevents the change. Any rights needed for other changes still apply at the same time.

Migration 0553 in this batch (0516 on the original branch) keeps the two existing private staff checks and their grants. A separate flag requests a grant across all companies. Existing shared-name grants keep their earlier meaning. The worker change and final schema snapshots belong to the joined release. This work enables no login or permission.

## Proof

`node --import tsx --test test/postgres/change-rights-designs.test.ts`

The PostgreSQL check on 32c6ee87d7 passed in run 53138041266. It covers an unchanged formula, removal of the whole field, both required actions, a second writer, a change restoring another permission, recovery and revocation.

Run 53138044330 checked `change-value-owner`, `change-value-global`, `change-value-actions`, `change-value-resource`, `change-value-mixed` and `change-value-moved`. Each failed its intended assertion and passed on restoration.

The migration reader loaded 516 files. The 13 checks on live control targets, changed-file formatting, lint and focused TypeScript diagnostics passed. The record check saw four paths and reported only the native ledger’s duplicate BILLING-RULES-REDO-1.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-VALUE-RIGHTS-1","base":"5b07a94dc1cc57b72e5fa0c32fc11df40df4d466","head":"32c6ee87d7c32862aa0a083d405d9fff8193a21e","changedPaths":["db/migrations/0516_change_value_rights.sql","test/architecture/expected-red-live-target.test.ts","test/evidence/CHANGE-VALUE-RIGHTS-1.expected-red.json","test/postgres/change-rights-designs.test.ts"],"symbols":[]}
```
