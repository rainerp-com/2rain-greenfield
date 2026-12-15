# BUILDER-RECEIPT-BOOKS-1 — Start stock accounting from a published incoming document

Status: Merged in [PR #315](https://github.com/rainerp-com/2rain-greenfield/pull/315) at `f9efe63e4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49478221234).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49389868344

## Claims

An owner can publish a supply plan and a matched receipt with an actual cost. That receipt can be the first accounting-capable operation on the active release. After separate administrator setup its stock and journal entries reconcile on confirmation and retry.

## Decisions

Allow a released actual-cost receipt only when its operation and compiled storage route agree. Keep existing stock cutover checks and require activation of this operation separately. Keep the slower staff proof on its own PostgreSQL shard to preserve the time budget.

## Slices

The [signed-in owner test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49385265526/job/151994641748) refused setup on the supply plan alone. A second identity approved the new receipt. Staff review was unavailable until the administrator enabled the action. On confirmation, five units at CAD 4 moved from On order to On hand. The CAD 20 debit to inventory and CAD 20 clearing credit reconciled to one movement and its original receipt line, including after retry.

## Controls

Band A. [The controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49385561532) check each side of the new eligibility decision and the existing cutover and account checks against the replacement function.

## Gates

Astra accepted `edabd385e`. All 14 preflight steps passed. [Schema regeneration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49385276271) verified the migration and replay.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The fixture supplies permissions, reviewer identity, company and account setup. Staff commands use the released gateway. The test requires no supplied purchase operation. It does not match a supplier bill or pay it.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECEIPT-BOOKS-1","base":"612bcc9b3360b851da5802f9bdf9ae3f0c335575","head":"edabd385eff0ad2dde43041a980c20f99f509ece","changedPaths":[".github/workflows/ci.yml","db/migrations/0170_document_receipt_enrolment.sql","db/schema.snapshot.json","package.json","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-RECEIPT-BOOKS-1.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-fresh-inflow.ts","test/postgres/staff-booked-inflow.test.ts"],"symbols":[{"path":"test/helpers/staff-fresh-inflow.ts","name":"staffFreshInflow"}]}
```
