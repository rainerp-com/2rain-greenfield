# TIME-TOTALS-1-JOIN — clocked hours and stage totals after billing

Status: BUILT against 605dc82a8, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

Critical. Restores FAB-GAPS-3-S1 and TIME-TOTALS-1 after their joint reversal at a31f1a094.
TRAIN-9 includes the X5-DOCGEN-2 invoice target both original billing checks required.
Both historical records describe their own original code. The changes here use migration 0161
and query reader 21. No installed release changes.

## Claims

1. A linked record's hours and entry count read ended, non-void time. A parent adds seconds
   before rounding. Open clocks and its own time stay out of its child total.
2. A delegated time read requires the employee and the person to hold the Time grant in the
   issuance company. Revoking the person's grant hides hours, count, parent hours and percent.
   The record remains readable. Restoring the grant restores hours under the same issuance.
3. The billing capability identifies the target records it inserts. New ledger Close, Reopen
   and open-item carry-in capabilities retain conservative module-wide exclusions.
4. A lifecycle stage filter counts linked records in the selected stages. The screen offers
   clocked totals. Stage filters are available through the assistant or a patch in this slice.
5. A direct or delegated get sees one snapshot for membership, hours and entries. A workflow
   needs the Time permission at activation and now, for both the record and linked totals.
   The uncounted parent takes a separate slot above the 100,000-child ceiling.

## Decisions

The same time reader enforces permission on an empty parent and a populated one.
Hours include closed entries before approval. Approval-only hours, pay rates, cost and invoice
amounts are separate work. Shifted three test allocations to preserve the 480-second budget.

## Gates and controls

- The first local capability census found three missing rows. After adding the conservative
  rows, [both unit suites, fabrication discovery and both PostgreSQL suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029467693)
  passed at e7e173117, including billing F1 and B24.
- [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029467699) regenerated at the same source.
  Only the new time reader differed from the restored function. Fresh-tenant replay matched.
- [Five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029657584) passed at 4958c9f07.
  Removing the requester check or the issuance company check independently exposes a forbidden read.
  The original permission guard, reader version floor and line total parent join were also replayed.
  Earlier dispatch 49029468088 stopped on stale G16 targets and an ambiguous parent join.
- Workspace typecheck, changed TypeScript lint and formatting, release check, regeneration check,
  shard budget and 2,706 control targets passed locally on the first pass. Full
  integrated CI remains due.
- [Updated schema](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49031234432) captured
  the parent ceiling change. Fresh-tenant replay matched again. The first attempt also compared
  the release verifier's synthetic version with the live policy epoch, so activation refused.
  The reader now compares live PostgreSQL versions, as the other scoped reads do.
- The gateway test checks the serialized workflow result before journal insertion. It observes
  no forbidden value keys in the result when the approver lacked the grant at activation or
  lost it before dispatch. It does not read a persisted journal row. The separate SQL checks
  still run when the test deliberately allows the outer policy.
- The first barrier test did not intercept an already bound client. It now installs before
  the pool binds connections. The control commits a 30-minute clock-out after the first
  time query and checks the current get and a new get independently.

## Test it yourself

On a Phase linked to Project, enable Time entries and add a total of Time clocked on this Phase.
Ask for the sum of the phases’ hours on Project. Close three 20-minute entries. The total is one hour.
Remove the viewer’s Time grant. The viewer sees Hidden on both records.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"TIME-TOTALS-1-JOIN","base":"605dc82a8aea0551bd6c3094029d6601583d8151","head":"161e855f2336e46539530c1967f76e7ff26c6a93","changedPaths":["apps/web/src/customize-screen.ts","apps/web/src/surface-composition.ts","db/migrations/0161_time_seconds_for_records.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/capability-inserts.ts","packages/canonical-model/src/filtered-aggregates.ts","packages/canonical-model/src/formula-validation-bindings.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-totals-schema.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/time-totals.ts","packages/compiler/src/compiler.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/derived-value.ts","packages/customization/src/derived-value.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FAB-GAPS-3-S1.expected-red.json","test/evidence/LINE-TOTALS-s1.expected-red.json","test/evidence/TIME-TOTALS-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/time-totals-fixture.ts","test/postgres/fab-gaps-3-s1.test.ts","test/postgres/rollups-nested.test.ts","test/postgres/staff-worker-link-w2.test.ts","test/postgres/time-totals.test.ts","test/unit/fab-gaps-3-s1.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/time-totals.test.ts"],"symbols":[{"path":"packages/canonical-model/src/capability-inserts.ts","name":"capabilityInserts"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"resolveTimeTotals"},{"path":"packages/canonical-model/src/time-totals.ts","name":"TIME_TOTAL_QUERY_READER"}]}
```
