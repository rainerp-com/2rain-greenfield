# CHANGE-FILL-3 resumes a confirmed answer within the original hour

Status: CODE FINAL (checks pending)
CI tier: pull request

A private demonstration host can confirm one reviewed answer and keep an opaque recovery ticket. If a server loses the reply to an edit, the same person can present the same question and ticket to another host. The retry reads the committed position so it cannot apply the same change twice.

## What is kept

- A review stays in memory until an explicit confirmation. The existing approval issuer binds one start to the scoped question, reader list, ordered record IDs, revisions, child request keys and input digests. It uses the existing one-hour expiry. No renewal, shared queue, worker, customer route, sign-in change or new role is enabled.
- Migration 0551 (0514 on the original branch) adds two tenant-scoped tables. Only the existing runtime login receives execution of `older_fill_start`, `older_fill_take` and `older_fill_mark`. Internal helpers remain private. There is no direct login access to the tables. A digest in the approval reference cannot stand in for the original secret.
- Temporary rows hold approved IDs and revisions, digests and the progress of individual edits. They do not hold the answer, labels, prior values or a usable ticket. The existing sweep removes this temporary state with the confirmation after its retention period. Ordinary business history and receipts remain.

## Proof of each edit

- Recovery needs a fresh authorized scan and the same person, company, field, operation, query, release, policy and answer. The authorized rows can match only their original IDs and revisions. A partial scan or missing record cannot advance progress. A verified changed, archived or already answered record is left alone.
- Only the exact next ordinal can be taken. The database resolves the physical table and field from the verified release, checks dedicated company-owned storage and locks the exact company row. It never accepts a caller-supplied table name.
- Within one ordinary commit the writer must have taken that blank and changed it to the approved text at the next revision. The database requires the matching receipt, human invocation and business change in the current transaction. A deferred constraint prevents a taken row committing without its mark. If the reply disappears, resubmitting the same ordinal reports the completed position.

## Limits and evidence

- The demonstration supplies its own private test ticket store. There is no production persistence for server secrets, automatic restart, background execution or customer access. The existing service grants no new business rights.
- The independently revised design uses the approval issuer, a transaction-bound take and the physical company check. The first database fixture at `c16b22a2c9` reached the same ambiguous-owner refusal as CHANGE-FILL-2 in 53133867350.
- Snapshot 53133815669 at `8215317ebe` covers unchanged SQL. The schema adds only the two temporary tables and their routines and constraints. The fresh-tenant snapshot stayed byte-identical. The migration controls passed 13 architecture checks. The four static inventory files passed 14 checks. Database enumeration is separate.
- At `cc1776e477` an independent reader accepted the limited proof. In 53134458461 the recovery case passed, including rollback, repeated start, wrong company and lost permission. The other case detected a history lookup by the design ID. At `c19ef41c86` both cases use the exact audit field and record type.
- Both the ordinary edits and the resumed edits passed together in test/postgres/older-fill.test.ts at `c19ef41c86` in run 53134915223. It ran the file without a build. A joined build, the full gates and a new combined schema replay are still due.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CHANGE-FILL-3", "base": "0b4f9b4709115e5a6e1438ce46e04793f9c059b4", "head": "c19ef41c86dae1f829ca0da5b60640263ca685c8",
 "changedPaths": [
  "db/migrations/0514_older_fill.sql", "db/schema.snapshot.json", "packages/postgres-provider/src/bulk-jobs.ts",
  "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/older-fill-run.ts", "packages/postgres-provider/src/older-fill-store.ts",
  "test/architecture/expected-red-live-target.test.ts", "test/architecture/press-undo-tables.test.ts", "test/architecture/tenant-completeness.manifest.json",
  "test/evidence/CHANGE-FILL-3.expected-red.json", "test/postgres/older-fill.test.ts", "test/unit/merge-points-at.test.ts", "test/unit/role-shared-tables.test.ts"
 ],
 "symbols": [
  {"path": "packages/postgres-provider/src/older-fill-store.ts", "name": "approveFill"},
  {"path": "packages/postgres-provider/src/older-fill-store.ts", "name": "openFill"},
  {"path": "packages/postgres-provider/src/older-fill-store.ts", "name": "markFill"},
  {"path": "packages/postgres-provider/src/older-fill-store.ts", "name": "takeFill"}
 ]
}
```
