# X17-DISPATCH-S3 · Reserve the crew and equipment together

Status: INTEGRATED · main 00e3e241a merged into packet/X17-DISPATCH-S3; migration renumbered 0124 → 0126; no product change.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593944979

Previous status: FIX ROUND 1 DONE · Critical Booking change on packet/X17-DISPATCH-S3. Code tip 2a059a65b (fix round 1 over 2708a5a9c), merged with main at 47c9cb53e (#190); main not re-merged this round. No stop taken. No PR (orchestrator integrates).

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
- Migration 0126 is main's top (0125) + 1; renumbered from 0124 at the merge of main 00e3e241a. Reader rung 44 is a booking rung and does not collide with main (surface rungs 83, 84). app.authored/app.compiled are unchanged on both sides and need no regeneration. X6 My jobs and Customize publication remain with their chartered slices.

## Integration with main 00e3e241a (cloud lane, 2026-12-06)

Code tip fa112fe7e. Merged X38-S2 (#192) and X6-W2-W5 (#193): ci.yml, package.json and run-matrix shards now carry 53 and 54; the postgres-53 reserved-gap entry is deleted; migration 0126; CLASSIFIED 575 (main 567 + 8). Rung 44 is a booking rung and did not collide. Snapshots: [regenerated on CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593325444), both IDENTICAL to the merged files.
- [Dispatch PG files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593327327) green. [16 controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593943055) (9 X17-S3, 5 BOOKING-1, 1 G19, 1 X20) green. [Full CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47593944979) green.
- Owed tests added: the exact replay after the grant revoke re-reads the policy version and asserts `booking.endpointUnavailable`; a loose kit Cancel over the same member operations is refused `booking.setRevisionChanged` with no receipt.

## Fix round 1 (cloud lane, 2026-12-05)

Full CI at 2a059a65b: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47584365323 · [16 controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47583288061) (9 X17-S3, 5 BOOKING-1, 1 G19, 1 X20) each killed and restored · [dispatch PG files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47583286004) green · [snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47583290160) both IDENTICAL.
- D1: Confirm and Cancel read the declared slots and pin from the members' stored `exactSet` (first member, then every member must equal it, with id and ownerEntity equal to the operation's setId and ownerEntity); Hold still checks the current declaration. A loose kit operation still cannot move an exact set. The Task offers Confirm and Cancel, and lists positions, by the stored pin. New test: an added sixth slot (Confirm a held group, Cancel a confirmed group, one receipt) and a renamed revision (Cancel, one receipt) both succeed; another setId is refused `setRevisionChanged` with no receipt. New control `dispatch-stored-pin` drops that comparison and kills "another set moved the group pinned at Hold". No ADR change, no new lock: the pin is read after the diary, request-key and endpoint locks and rechecked under the owner-cursor locks.
- D1 removed member operation: acceptable, not fixed. A member's authority is its current released operation (permission and slot binding); a release that drops it withdraws that authority, the refusal announces itself (`endpointUnavailable`), and Customize replay names the broken contract. Recovery returns when a release restores the operation.
- D2: `exactResourceId` dropped. Owner usage returns `resourceId` from the current diary's record under that resource's own read grant, so history rows keep the earlier resource under its own grant. Tests: writer swap on a set slot shows only the replacement in the current terms, then group Cancel succeeds; served swap of T-12 for T-14 and the Cancel Task shows T-14 and not T-12.
- N3: "Return to", "is unavailable" use the record surface's entity label; no default hours (later positions prefill from the first entry).
- N7: an exact replay after the hold permission is revoked is refused, receipts stay 1.
- N8: `platform.inventory_movement_facts` is written only by document stock (0099-0104), which this journey never posts; it is now pinned empty (non-vacuity stays on the module movement and balance rows, asserted non-empty) rather than silently compared.
- N10: the seven re-pointed older controls ran in the controls run above.
- CLASSIFIED 565 → 566. Local: tsc, eslint, touched unit tests, both PG files (docker) pass; arch and preflight fail only on the sandbox lease cases and one `git show` of a historical commit (fetch refused), unrelated to this diff.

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
- Registration gaps the original lane never ran into: `test/unit/dispatch-exact-set.test.ts` was missing from the unit inventory and reachability producers, and `test:postgres` did not run shard 54. The reserved postgres-53 gap entry was deleted when X38 landed.
- Language coverage: added `decisions/X17-DISPATCH-S3.json` for the two new kinds, `booking.availabilityQueries` and `booking.usageQueryId` presence.
- `expected-red-live-target`: CLASSIFIED is 558 → 565 for the seven controls on this migration (now 0126). None is superseded. After merging main 00e3e241a the count is 575.

## Owed

- (a) A release that removes a slot or member operation from a set with live groups leaves Cancel unavailable to the dispatcher. Owed: a compiler refusal or an authorized recovery path.
- (b) Confirm completes a hold under the set it was held with, even if a later release added a position (product note).

## Review focus (silent harm)

- The bare-command exclusion in `surface-contract.ts` keys on `bindingVersion === 'booking.exactSet/v1'`. Check that no other route still offers an exact-set operation without the Task's members, especially the generic operation POST.
- `bookingSetActions` (now in `surface-runtime.ts`) offers Confirm and Cancel per group only when the group matches the full slot set, set id and revision, and each operation's own grant previews eligible. Check the per-group read is scoped to the selected company.
- Writer: the stored set revision, effective company-calendar selection under the locks, exact replay following current authorization, and the order of diary, request-key, endpoint and owner-cursor locks.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-DISPATCH-S3",
  "base": "47c9cb53ef82738ee25214b18da93388255ef507",
  "head": "2a059a65b2c2e881f82803a0dfac2fd12e57c518",
  "changedPaths": [
    ".github/workflows/ci.yml",
    "apps/web/src/component-registry.ts",
    "apps/web/src/surface-contract.ts",
    "apps/web/src/surface-runtime.ts",
    "db/migrations/0126_booking_exact_sets.sql",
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
