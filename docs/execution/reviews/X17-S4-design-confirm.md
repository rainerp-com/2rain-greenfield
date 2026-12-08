**AMEND AGAIN** — slice 4a has two production defects in the minted reads (items 1 and 2), so it should not start. Slice 4b.1 is buildable as written and has no production finding of its own, but it depends on 4a.

Nothing was edited, committed, pushed or built. Design line numbers below are from `docs/design-notes/X17-S4.md` at `473c9d0bb`.

## Production (both gate 4a)

1. **The mint-or-verify check now compares selections, so an ordinary field add blocks the calendar's next revision.** `X17-S4.md:121-128`.
   - The amendment added "selections" to the meaning check; the pre-amendment text did not have it. The lesson it cites, `availabilityIntact`, deliberately leaves selections out (`booking-slot.ts:943-945` on `0d25576a1`).
   - The window is copied from the resource list at mint. A later field add grows `<res>_list` but not the window (`apply/field.ts:373-406`).
   - Scenario: publish the delivery calendar, add a "Plate" field to Truck, then revise the calendar to add a role. That revision is the path Q5 mandates and `addRoles` needs. A check built from today's resource list refuses with `windowChanged`, "changed outside this member".
   - `minted` records IDs only (`:71-74`), and the note does not say what a superseded revision mints on replay. Superseded revisions are not skipped: they are applied under an identity-only check (`upgrade-replay.ts:745-749`, `calendar-revision.ts:250`, `:278-309`).
   - Fix: verify as `availabilityIntact` does (permission, tier, source, scope, read model, no selections), and state the mint rule under the identity check.

2. **Amendment 2 fixes one enumerator of the owner's plain gets, not the lifecycle one.** `X17-S4.md:99-113`, H9 at `:455`.
   - `apply/lifecycle.ts:512-525` pushes a state selection into every plain q0 query on the entity. Its selection ID depends only on the query type.
   - Scenario: publish the calendar, then add a status workflow to Delivery work order. The detail get gains the state field, so "one title selection" and H9 stop holding, and item 1's check then refuses the next revision.
   - The detail get also receives the same selection ID as `<own>_get`. I infer the compiler refuses that duplicate (`normalize.ts:3180-3188` flattens the IDs); I did not trace the uniqueness check.
   - §1.4 has no refusal row for a changed detail get (`:147-148` cover windows only).
   - Fix: have lifecycle skip gets behind `ownerBookingsIds(entity).permissionId`, add `lifecycle.ts` to 4a's files, and add a control "lifecycle after calendar leaves one selection".
   - The other enumerators I opened (`targets.ts:347-366`, `map-revision.ts:73-90`, `apply/editor.ts:39-52`, `apply/field.ts:373-383`) key on a record surface or the plain ID and are safe.

## Wording and sequencing

3. **Base mismatch.** `X17-S4.md:3`, record `:7`, record-claim `base`.
   - The branch sits directly on `0d25576a1`; `de0df95c2` (UNIT-DOWN-1 merge, 17 commits ahead) is not an ancestor of the head.
   - Citations in `booking.ts`, `booking-slot.ts` and `booking-rules.ts`, and every `0131:*`, resolve only at `de0df95c2`. On `0d25576a1` they are 3 to 32 lines off, `0131` does not exist, and `booking.resourceBlocked` is `0090:42`.
   - `surface-runtime.ts` and `0126` are identical on both, so those citations are good on either.
   - Builders must branch from `de0df95c2` or later; §2.4 relies on UNIT-DOWN-1's block code.
4. **Amendment 6 is half-deferred.** The Hold-button gate is in 4b.2 (`:332-333`, `:497`), though the read wanted it before 4b.1. Between the two slices, a person without See {Owner} bookings gets a Hold that returns 422. Move it to 4b.1 or say so.
5. **§6 step 6 is 4b.2 behaviour** (`:486-489`). After 4b.1 alone the race returns 422, not the "Truck: T-14…" sentence.
6. **"Superseded view revisions are skipped on replay"** (`:125-126`) is wrong; see item 1.
7. **"`bookingRuleTargets` therefore excludes" roots** (`:305-306`) reads as existing behaviour. It is a 4b.1 change; today every operation on the resource is an anchor.
8. **A retired set and `addRoles`.** `:241-243` lets a predecessor equal to the retired revision pass lineage, which would re-activate Hold. Add one sentence refusing it.
9. **O1 understates its cost** (`:569`). Cancel never retires, so the last covering calendar of any retired set can never be retired, with or without live groups.
10. **§6 step 2 and DS02** (`:381-382`, `:479-481`). The served Rental order has only the Equipment role, so "equipment, a truck and a technician" may hit another refusal before `tracked`. H18 covers `tracked` deterministically.

## Owner rulings

| Ruling | Folded exactly? |
| --- | --- |
| Tracked roles refused in 4b.1, plain sentence, Truck + Technician example, Equipment alone on the rental order | Yes (`:213-215`, `:266`, `:276-279`, H18) |
| Guard counts any set with any active root, H11 retired-set case, owed "Cancel/Confirm must not depend on a view" | Yes (`:155-159`, `:457`, `:567-569`); see item 9 |
| Detail get excluded from offers, minimal selections, control | Folded (`:105-113`, H9, H15), but not robust: item 2 |
| Append-only order, predecessor, drafter `addRoles` | Yes (`:226`, `:241-251`, `:361`, H5); see item 8 |
| Every grant the Task needs named | Yes (`:388-390`, `:533-535`, §6); the list matches the writer and Task reads |
| Refuse above 20, revise the existing calendar | Yes (`:143`, `:179-181`) |
| Related-interval form dropped from 4a | Yes (`:79`, O3) |
| Amendments 7-12, 14, 15 | 7, 8, 9, 10, 12, 14, 15 yes; 11 folded but introduces item 1 |

## New-harm check

- **Partial set, side door without a person, cross-company, second writer:** none introduced. No writer or migration changes.
- **Positions changing meaning:** closed by the exact-prefix rule.
- **Roots without rules:** safe.
  - Blocks are read once per resource type from any active operation (`0131:14-35`).
  - Eligibility is enforced by the row trigger (`0091:124-148`); that the rule lookup keys on the member binding is inferred.
- **`noView` on replay:** holds, because superseded calendar revisions are still applied.

## Not re-checked

`current-policy.ts:137`, `render.ts:306/:326`, `ai-draft-kinds.ts`, `booking-task.ts`, `booking-capability-executor.ts`, `semantic-operation-gateway.ts`, `compiler.ts`, `resource-timeline*.ts`, the `dispatch-definition.ts` lines, the discovery test and the docs line cites.
