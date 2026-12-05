# X17-DISPATCH-S3 · Reserve the crew and equipment together

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47575527028

Status BUILT, CI green · Critical Booking change on packet/X17-DISPATCH-S3. Code tip 2708a5a9c, merged with main at 47c9cb53e (#190). No stop taken. No PR (orchestrator integrates).

The Hold resources Task reserves the declared slots of one saved company job. Review one resource and its hours per position. Hold, Confirm and Cancel each recheck the member operations and persist one Booking group with one success receipt. Group expiry uses Booking’s existing timer. The real operating assistant asks the person before Hold.

## Test it yourself

1. On the demo host run `node --import tsx test/helpers/dispatch-journey.ts --serve-dispatch-set` and open the printed jobs List as the demo manager. It includes R-204, test units U-7 and U-9, truck T-12, and technicians Bea and Ivo. Open R-204 from the jobs List. Choose **Hold resources**.
2. Enter 08:00–11:00 for both units, 07:30–11:30 for the truck, and 08:30–10:30 for both technicians on the same future day. Review the company zone, all five resources and their hours. Approve Hold.
3. Reopen **Hold resources**, select **Confirm resources**, review the saved group and approve. Open Dispatch day and follow any of its five rows back to R-204.
4. On R-205 pick U-10, U-11, Luz and Kai, with T-12 overlapping R-204. Review the request. Check that the first job still holds the truck and the second job has no assignment. Return to R-204 and use **Cancel resources** to release all five positions.

## Evidence and review focus

- Shard 54 took 5 min 12 s in the final full run. Earlier, the writer file took 60 seconds and the served file 193 and 239 seconds. Both use CI PostgreSQL and the real gateway. The assistant’s host decisions are scripted. No browser spec was added.

- [PostgreSQL writer and served journeys](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47496442381),[populated stock and ledger comparison](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47496603863), and [migration snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47495880819) ran on CI.

- Two PostgreSQL sessions submit reversed inputs under different companies and request keys. The winner holds all five slots with one receipt. The loser has zero members and zero success receipts.
- [Expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47497277167) exercise the production predicates. The three primary controls remove slot equality, common ownership, or rollback of earlier writes on the late truck conflict. Other controls cover the prepared company, calendar revision, reviewed instants, resource-detail authority and the assistant’s approval decision.
- The financial journey links the repair to an in-use rental pump. It compares the rental fact, billing coverage, stock movements, posted balances, and ledger entries and lines across every dispatch mutation and cancellation replay. It verifies dispatch histories against receipts independently.
- Review the stored set revision, effective company-calendar selection under the locks, exact replay following current authorization, resource-detail grants and the kit’s ordered diary, request-key, endpoint and owner-cursor locks.
- Migration 0124 is main's top (0123) + 1. Main added no reader rung, so the rung stays as built. X14-S3 also holds a provisional 0124. Whichever lands second renumbers. app.authored/app.compiled are unchanged on both sides and need no regeneration. X6 My jobs and Customize publication remain with their chartered slices.

## Finish run (cloud lane, 2026-12-05)

Final evidence at 557b9e58a. The code is unchanged since then. 2708a5a9c only moves a test count.
- [Dispatch PostgreSQL files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47572907379): writer 1.5 min, served 4.6 min, both green.
- [All eight X17-S3 controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47572909540): each failed only its declared assertion and passed again once restored.
- [Schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47572911699): db/schema.snapshot.json and the fresh-tenant full-replay snapshot both IDENTICAL.
- [Full CI at 2708a5a9c](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47575527028): green. The first full run, [47573434335](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47573434335), stopped on the classified-control count.
- Local: tsc, eslint, touched unit tests and the architecture suite pass. Preflight passes except two lock-observability cases. They fail the same way on unchanged main in this root sandbox, where a 0500 directory stays writable.

What changed and why:
- Serving failure (run 47498640740): the product was wrong, not the assertion. Every capability operation on the job was bound as a bare record command, so Hold, Confirm and Cancel resources also rendered as `capability-command` forms. Those forms had no members, calendar or reviewed instants and no grant preview, so Hold stayed offered after its grant was revoked. `surface-contract.ts` now leaves `booking.exactSet/v1` operations to the Hold resources Task. The assertion is stricter: Hold is offered before the revoke and gone after it, Confirm stays as its Task form, and no set operation renders as a bare command.
- Control `dispatch-assistant-approval` (run 47498707217) killed neither the wrong test nor nothing. Its unmutated reference run was red from the serving failure above, so the gate refused to measure. With that fixed, it kills exactly "the assistant skipped the dispatcher’s decision".
- `booking-set-task.ts` imported SurfaceRuntime and rendered forms outside the closed registry, which SURF001 refuses. It moved into `surface-runtime.ts`, next to the hosted card actions, with the same behaviour. No new seam exception was added.
- Registration gaps the original lane never ran into: `test/unit/dispatch-exact-set.test.ts` was missing from the unit inventory and reachability producers, and `test:postgres` did not run shard 54. The 1..N shard rule now names only postgres-53 (X38) as a reserved gap. Delete that entry when X38 lands.
- Language coverage: added `decisions/X17-DISPATCH-S3.json` for the two new kinds, `booking.availabilityQueries` and `booking.usageQueryId` presence.
- `expected-red-live-target`: CLASSIFIED is 558 → 565 for the seven controls on migration 0124. None is superseded.

## Review focus (silent harm)

- The bare-command exclusion in `surface-contract.ts` keys on `bindingVersion === 'booking.exactSet/v1'`. Check that no other route still offers an exact-set operation without the Task's members, especially the generic operation POST.
- `bookingSetActions` (now in `surface-runtime.ts`) offers Confirm and Cancel per group only when the group matches the full slot set, set id and revision, and each operation's own grant previews eligible. Check the per-group read is scoped to the selected company.
- Writer: the stored set revision, effective company-calendar selection under the locks, exact replay following current authorization, and the order of diary, request-key, endpoint and owner-cursor locks.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-DISPATCH-S3",
  "base": "47c9cb53ef82738ee25214b18da93388255ef507",
  "head": "2708a5a9c5bc41c0b768eb857a5f4b822ddfe6a7",
  "changedPaths": [
    ".github/workflows/ci.yml",
    "apps/web/src/component-registry.ts",
    "apps/web/src/surface-contract.ts",
    "apps/web/src/surface-runtime.ts",
    "db/migrations/0124_booking_exact_sets.sql",
    "db/schema.snapshot.json",
    "docs/execution/packets/X17-DISPATCH-S3.md",
    "package.json",
    "packages/canonical-model/src/booking-binding-schema.ts",
    "packages/canonical-model/src/booking.ts",
    "packages/canonical-model/src/reader-rungs.ts",
    "packages/compiler/src/compiler.ts",
    "packages/compiler/src/projections.ts",
    "packages/operations-agent/src/business-words.ts",
    "packages/operations-agent/src/catalog.ts",
    "packages/operations-agent/src/risk.ts",
    "packages/operations-agent/src/session.ts",
    "packages/postgres-provider/src/booking-capability-executor.ts",
    "packages/postgres-provider/src/release-repository.ts",
    "packages/postgres-provider/src/request-runtime-view-service.ts",
    "packages/runtime/src/semantic-operation-gateway.ts",
    "scripts/run-matrix.sh",
    "test/architecture/expected-red-live-target.test.ts",
    "test/architecture/repository-hygiene.test.ts",
    "test/architecture/test-lock-observability.test.ts",
    "test/architecture/test-reachability.test.ts",
    "test/evidence/BOOKING-1.expected-red.json",
    "test/evidence/G19-CLASS-RESERVATION.expected-red.json",
    "test/evidence/X17-DISPATCH-S3.expected-red.json",
    "test/evidence/X20-RESOURCE-BLOCKED.expected-red.json",
    "test/fixtures/booking-exact-sets.sql",
    "test/fixtures/g2/language-conformance/decisions/X17-DISPATCH-S3.json",
    "test/helpers/dispatch-definition.ts",
    "test/helpers/dispatch-journey.ts",
    "test/helpers/reachability-producers.ts",
    "test/postgres/dispatch-exact-set-serving.test.ts",
    "test/postgres/dispatch-exact-set.test.ts",
    "test/unit/dispatch-exact-set.test.ts"
  ],
  "symbols": [
    {
      "path": "apps/web/src/surface-runtime.ts",
      "name": "bookingSetTask"
    },
    {
      "path": "packages/canonical-model/src/booking-binding-schema.ts",
      "name": "exactSetArguments"
    }
  ]
}
```
