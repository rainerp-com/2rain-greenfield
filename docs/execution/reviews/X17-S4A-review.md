**MERGE** — no production defect found; five nits and three things no test exercises.

Reviewed read-only from archives of `de0df95c2`, `4b39bccd8` and `7bca45376`; I ran no tests, so the behaviour claims rest on reading the code plus the green CI run.

## Production harm: none found

- **Other company / unreadable viewer:** the day list is minted under the resource's availability permission, and the detail read under See {Owner} bookings with the owner get's company scope and one title selection. The query definition has no other data-bearing key, so the copy cannot widen it. The shard-72 test shows only Busy once the bookings grant is revoked.
- **Agreed vs possession dates:** the member writes booking-slot sources only and leaves the reader untouched. The preview says "agreed hours" and the related-interval form is absent (the schema accepts only `slots`).
- **Later Customize changes:**
  - Add a field: the field loop skips the detail get and the day list (`apply/field.ts:373-383`).
  - Add a workflow: lifecycle skips gets behind `ownerBookingsIds` (`apply/lifecycle.ts:518-524`). I found no compiler rule requiring a get to select the state field, but the lifecycle case is only tested at apply, not through a compile.
  - Add a role: the detail get is excluded from owner read offers (`booking-class.ts:101`), and the test applies a second role after the calendar.
  - No member changes a query's `parameters` or company scope after creation, so the meaning check cannot be tripped by a later change.
- **Replay / minted IDs:** IDs are derived from the entity names and every compile replays the chain from the base. A superseded revision mints only absent rows under the identity check; the last revision verifies without comparing selections.
- **Retire and Cancel:** the guard counts any active exact-set root on the owner, so a retired set with Cancel active still holds its view (`resource-rows-revision.ts:633-650`, `:736-755`).
- **Write path:** apply adds only queries, one capability requirement and the surface. No operation, permission or migration.

All six 4a amendments are built, including the `custom_timeline_` prefix (matched by `surface-runtime.ts:493`) and the four `window*`/`detail*` refusal rows.

## Mechanics

- **Line 4 run:** 48166261567 succeeded on `4b39bccd8`. The only tree difference to `7bca45376` is `docs/execution/packets/X17-S4A.md`.
- **Unit order:** the new test sits after `unit-down.test.ts` in both `test:unit` and `reachability-producers.ts`.
- **Controls:** nine entries; evidence run 48157760549 succeeded on the same commit. I read each replacement and it kills its named assertion for the stated reason.
- **Shard 72:** wired in `ci.yml`, `package.json`, `run-matrix.sh`, the hygiene and lock tests, with 67-71 reserved. The job ran 2 min 39 s wall clock.
- **CI tier line:** no line reads `CI tier: pending quick` or `pending full`.
- **UUIDs:** no UUID literals in the added files; runtime `randomUUID` only, as the neighbouring helpers do.
- **Lineage:** not exercised. No test here publishes through the customization service, so "one entry per compile" is unverified for this member.

## Nits (none production)

1. `render.ts:403-411`: re-activating a retired calendar, or relabelling one, adds no preview sentence from this block.
2. `resource-rows-revision.ts:647`: `{set}` in the `inUseBySet` sentence takes an operation label ("Cancel Delivery crew"), not the set label. Fix in 4b.1.
3. `resource-rows-revision.ts:143-152`: the day-list ID joins two stems with `_`, so two owner/resource pairs can produce the same ID. The result is a `windowTaken` refusal, not a wrong read.
4. `resource-rows-revision.ts:906-921`: any final-gate problem, including a model that fails to normalize, is reported as "changed outside this member".
5. `resource-rows-revision.ts:178`: the role label is the Hold label minus the English prefix "Hold ".

## Not exercised by any test

- A company-owned resource type through the member path (the fixture's Truck and Technician are declared without company ownership).
- "Test it yourself" steps 3-6 (publish through Customize, then revoke and remove).
- DR01, unless the agent eval runs in CI, which I did not check.
