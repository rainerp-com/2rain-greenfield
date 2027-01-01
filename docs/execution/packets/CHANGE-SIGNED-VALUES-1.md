# CHANGE-SIGNED-VALUES-1 keeps old values within the owner’s approval

Status: Awaiting joined evidence
CI tier: pull request

## For the owner

An app may have permission to read a job without permission to see the cost behind its price. Stopping the calculation leaves the old figures in storage. The app must still wait for a new approval before it can see the cost or anything that gives it away.

This change turns on no service, login, permission or access for programs.

## Decision

Use the signed field list together with earlier sources on the same release view. Follow earlier copies, formulas and linked values through today’s calculations and across record types. A field the owner has not approved still waits. So do possible copy targets while their history loads. A price expressly shown by the owner remains distinct from the hidden figures used to work it out.

The list response, fields that an app may ask a person to fill, and the owner’s preview take the same signed decision. The preview also applies the role as it stands today. Compute that set once per app. Reports, files and calendars gain no entry point.

## Checks

The test first failed on the earlier code when an ended rule exposed a field. All five tests now pass, including a second record type, a newly confidential source, an approved source, unresolved history and three distinct choices for the same list. Changed-file lint, formatting, focused TypeScript and both control manifests passed.

`node --import tsx --test test/unit/program-fields-closed.test.ts`

The focused runner caught and restored all nine changes. The six new controls are `signed-value-history`, `signed-value-pending`, `signed-value-shown`, `signed-value-preview`, `signed-value-source` and `signed-value-current`. The three older controls are `door-1c-unhidden-is-not-given`, `door-1c-confidential-is-not-given` and `door-1c-new-field-is-not-given`. The last two now require the extra failure across record types as well.

This packet consumes the existing history reader. Join with the companion correction that loads formula-only releases and all possible copy targets. The full PostgreSQL app check is still due on that combination.

The record check found all seven paths. The native ledger still has a duplicate BILLING-RULES-REDO-1 row inherited from the base.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-SIGNED-VALUES-1","base":"5b07a94dc1cc57b72e5fa0c32fc11df40df4d466","head":"6ca597e2c1f4d8d32afe63e68dbc7560b0b9fcdc","changedPaths":["apps/api/src/program-answer.ts","packages/canonical-model/src/role-reads.ts","packages/postgres-provider/src/program-kit-read.ts","packages/postgres-provider/src/program-lists.ts","test/evidence/CHANGE-SIGNED-VALUES-1.expected-red.json","test/evidence/DOOR-1.expected-red.json","test/unit/program-fields-closed.test.ts"],"symbols":[]}
```
