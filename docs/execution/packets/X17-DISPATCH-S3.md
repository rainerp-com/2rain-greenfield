# X17-DISPATCH-S3 · Reserve the crew and equipment together

CI tier: pending full

Status BUILT · Critical Booking change on packet/X17-DISPATCH-S3.

The Hold resources Task reserves the declared slots of one saved company job. Review one resource and its hours per position. Hold, Confirm and Cancel each recheck the member operations and persist one Booking group with one success receipt. Group expiry uses Booking’s existing timer. The real operating assistant asks the person before Hold.

## Test it yourself

1. On the demo host run `node --import tsx test/helpers/dispatch-journey.ts --serve-dispatch-set` and open the printed jobs List as the demo manager. It includes R-204, test units U-7 and U-9, truck T-12, and technicians Bea and Ivo. Open R-204 from the jobs List. Choose **Hold resources**.
2. Enter 08:00–11:00 for both units, 07:30–11:30 for the truck, and 08:30–10:30 for both technicians on the same future day. Review the company zone, all five resources and their hours. Approve Hold.
3. Reopen **Hold resources**, select **Confirm resources**, review the saved group and approve. Open Dispatch day and follow any of its five rows back to R-204.
4. On R-205 pick U-10, U-11, Luz and Kai, with T-12 overlapping R-204. Review the request. Check that the first job still holds the truck and the second job has no assignment. Return to R-204 and use **Cancel resources** to release all five positions.

## Evidence and review focus

- Shard 54 took 60 seconds for the writer file. The served file took 193 and 239 seconds. Both use CI PostgreSQL and the real gateway. The assistant’s host decisions are scripted. No browser spec was added.

- [PostgreSQL writer and served journeys](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47496442381),[populated stock and ledger comparison](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47496603863), and [migration snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47495880819) ran on CI.

- Two PostgreSQL sessions submit reversed inputs under different companies and request keys. The winner holds all five slots with one receipt. The loser has zero members and zero success receipts.
- [Expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47497277167) exercise the production predicates. The three primary controls remove slot equality, common ownership, or rollback of earlier writes on the late truck conflict. Other controls cover the prepared company, calendar revision, reviewed instants, resource-detail authority and the assistant’s approval decision.
- The financial journey links the repair to an in-use rental pump. It compares the rental fact, billing coverage, stock movements, posted balances, and ledger entries and lines across every dispatch mutation and cancellation replay. It verifies dispatch histories against receipts independently.
- Review the stored set revision, effective company-calendar selection under the locks, exact replay following current authorization, resource-detail grants and the kit’s ordered diary, request-key, endpoint and owner-cursor locks.
- The operation reader and migration are provisional at the branch base. The integrator owns renumbering against main. X6 My jobs and Customize publication remain with their chartered slices.


```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-DISPATCH-S3",
  "base": "9ea9f5a4e4a04b356a3f12db0dd1cb8b95429f6c",
  "head": "91551698ff43518af9d50c24956ea92083e7319a",
  "changedPaths": [
    ".github/workflows/ci.yml", "apps/web/src/booking-set-task.ts",
    "apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts",
    "db/migrations/0124_booking_exact_sets.sql", "db/schema.snapshot.json",
    "docs/execution/packets/X17-DISPATCH-S3.md", "package.json",
    "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/booking.ts",
    "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/compiler.ts",
    "packages/compiler/src/projections.ts", "packages/operations-agent/src/business-words.ts",
    "packages/operations-agent/src/catalog.ts", "packages/operations-agent/src/risk.ts",
    "packages/operations-agent/src/session.ts", "packages/postgres-provider/src/booking-capability-executor.ts",
    "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/request-runtime-view-service.ts",
    "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh",
    "test/architecture/repository-hygiene.test.ts", "test/architecture/test-lock-observability.test.ts",
    "test/evidence/BOOKING-1.expected-red.json", "test/evidence/G19-CLASS-RESERVATION.expected-red.json",
    "test/evidence/X17-DISPATCH-S3.expected-red.json", "test/evidence/X20-RESOURCE-BLOCKED.expected-red.json",
    "test/fixtures/booking-exact-sets.sql", "test/helpers/dispatch-definition.ts",
    "test/helpers/dispatch-journey.ts", "test/helpers/reachability-producers.ts",
    "test/postgres/dispatch-exact-set-serving.test.ts", "test/postgres/dispatch-exact-set.test.ts",
    "test/unit/dispatch-exact-set.test.ts"
  ],
  "symbols": [
    {
      "path": "apps/web/src/booking-set-task.ts",
      "name": "bookingSetTask"
    },
    {
      "path": "packages/canonical-model/src/booking-binding-schema.ts",
      "name": "exactSetArguments"
    }
  ]
}
```
