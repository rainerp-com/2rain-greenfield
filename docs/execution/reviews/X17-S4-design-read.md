**Verdict: BUILD WITH AMENDMENTS.** The design holds: no second writer, every compile output targets merged runtime, and all three set verbs are person-confirmed by compiler and writer. But it would strand Cancel on live sets and regress role drafting as written, so 15 amendments follow.

Checked against `origin/main` `0d25576a1` from an archive; nothing was edited, committed, pushed or built. "Verified" means I read the cited lines; "inferred" means I reasoned from them without tracing every path.

## What holds
- **Set writer:** exact slot set, common owner, stored pin, unit-only and prepared company are all enforced as claimed (`0126:313-330`, `:361-364`). Cross-company members are refused at `0126:297-300`.
- **Person on every set action:** the compiler requires `humanRequired` on all three verbs (`booking.ts:543`) and the writer re-checks it (`0126:28`, `:335-339`).
- **Partial set by the side door:** individual Confirm, Cancel and Change hours on a group member are refused (`0126:200`).
- **Slot swap under a set:** a slot cannot be revised or retired on `main` (`booking-slot.ts:807-812`, `:143`).
- **Booking timing and billing:** publishing books nothing, nothing is tied to a lifecycle move, and billing is untouched.
- **§0.1 order finding:** correct (`surface-runtime.ts:5985-6003`); the Task sees only active surfaces (`:3573-3575`).

## Production-harm amendments

1. **Cancel stranded through the view (verified).** `sourcesFor` runs for every verb (`surface-runtime.ts:6031`), but `inUseBySet` and H11 guard only an "active set" (§1.4, §3). Retire leaves only Cancel active (§2.4).
   - Scenario: retire "Delivery crew" with R-204 confirmed, then retire the calendar. Cancel throws "The resource choices are unavailable", and individual Cancel is refused (`0126:200`), so three diaries stay occupied.
   - Fix: the guard counts any set with any active root, and H11 gets a retired-set case.

2. **The new detail get becomes a second "owner read" (verified).** `bookingClassTargets` offers every plain Q0 get whose permission is a read on the entity (`booking-class.ts:93-112`). `<own>_booking_detail` under `<own>_bookings` qualifies.
   - Scenario: publish the calendar, then ask for another role on the same owner. `oneRead` throws "Choose one offered detail query" (`booking-slot.ts:431-433`).
   - Fix: exclude the minted get from offers and add a control.
   - Related (inferred): "copied from the owner get" makes See {Owner} bookings a full record read. I did not trace whether the usage Q2 already does this. The gateway asks the detail get for no fields (`semantic-query-gateway.ts:1691`), so mint it with minimal selections.

3. **Tracked roles in a set have no release door after the first hand-over (inferred).** Group Cancel needs every member held or confirmed (`surface-runtime.ts:5920-5924`), individual Cancel is refused (`0126:200`), and v3 roles write no swap or no-show (`booking-slot.ts:29-36`).
   - Scenario: unit handed over at 08:00, truck breaks at 08:05; T-12 cannot be released and T-14 cannot take the role.
   - Fix: refuse tracked roles in slice 4b.1 with a sentence, or prove a recovery path in a PostgreSQL test. The fixture exercises only scheduled members plus swap.

4. **Positions can change meaning on a revision (verified shape, inferred harm).** The Task keys its fields by index (`resource{i}`, `start{i}`, `surface-runtime.ts:6197-6210`). §2.2 allows adding a role anywhere.
   - Scenario: a role is inserted at position 1 while a Hold form is open; the truck's 07:30–11:30 lands on the technician. Review still shows it, so this is bounded.
   - Fix: prior slots must be an exact prefix, which also keeps slot 0's root terms stable.

5. **Revision is not buildable as specified (verified).** The patch has no predecessor, the drafter has only declare and retire (§2.6), and `declared` collides with revising the same `setId`.
   - Scenario: two stale drafts of one set key; the second silently becomes a revision.
   - Fix: add `predecessor: setRevision | null` and a drafter `addRoles` action.

6. **Grant list is incomplete, giving a Hold button that always fails (verified).** The Task reads `<own>_bookings` for every verb including Hold (`surface-runtime.ts:6025-6028`), but the Hold button does not check it (`:5956-5959`).
   - Scenario: follow §6 4b step 2, "grant the three permissions"; Hold returns 422, and Confirm/Cancel silently vanish (`:5971`).
   - Fix: §2.7, Q4 and §6 list owner read, See {Owner} bookings, and each resource read plus availability; `noView`-style honesty applies here too.

## Buildability and control amendments

7. **§2.5 misreads the refusal path (verified to the gateway call).** The executor throws refusals (`booking-capability-executor.ts:83-87`) and the gateway returns `execute()` directly (`semantic-operation-gateway.ts:1621`); its result type has no refused outcome (`:356`). The Task's caller turns any throw into a 422 (`surface-runtime.ts:2456-2457`). So `:6127` is not the writer-refusal path and "entered values are kept" is not existing behaviour. I did not trace an outer catch.
   - Slice 4b.2 needs a catch using `bookingCode` (`booking-task.ts:137`) and should reuse `BOOKING_REFUSALS` (`:601-676`) rather than add a second table.
   - "You no longer have permission" for `endpointUnavailable` is wrong: the writer raises it for company and kind mismatches (`0126:297-300`, `:314-315`).

8. **§6 4b step 4 and H10 cannot go red for their stated reason.** The review step's availability check refuses a sequential conflict first (`surface-runtime.ts:6292-6333`), so the "Truck: T-12…" sentence needs a race between Review and Approve. H10's control has nothing to render, because the reader withholds a hidden owner server-side (`semantic-query-gateway.ts:1690-1696`).
   - Also add: one resource picked for two positions (fixture positions `[0,0,1,2,2]`) passes review, fails in the writer, and the re-read finds no overlap. Refuse it at review, naming both roles.

9. **An eligibility rule on slot 0 breaks the set at compile (verified).** The root copies slot 0's booking, but `eligibilityIsReadable` rejects any non-commitment binding (`booking.ts:223`, `:419-428`). Strip `resourceEligibility` from the root. Decide `resourceBlocks` explicitly: the fixture copies it (`dispatch-definition.ts:232-235`, `:406`) and `bookingRuleTargets` treats set roots as anchors (`booking-rules.ts:111-116`, `:181-184`). Test block-then-set, set-then-block, and set retire with a block.

10. **Surface ID prefix (verified).** `custom_rows_` misses the retired-view page regex (`surface-runtime.ts:493`), so a retired calendar link is a bare 404. Use `custom_timeline_`; the ID is permanent.

11. **Mint-or-verify under superseded revisions (inferred).** Superseded view revisions are skipped on replay (`upgrade-replay.ts:630`), so "first view mints" can differ between live apply and replay. Define it by catalog presence, fix row order, and record the metric ID in `minted`.

12. **Missing mandated controls.** `X17-DISPATCH.md:75` (rebind a worker slot to a vehicle on replay) and `:76` (rollback with a confirmed booking) are absent from §5. So are controls for `noView` and for amendment 2.

13. **Related-interval form is under-specified.** It has no drafter choices, no relation refusal (`resource-timeline.ts:83-93`) and no preview sentence. Drop it from 4a or specify it.

## Wording amendments

14. **Agreed versus possession dates.** State that slot bars are agreed hours with occupied or overdue time shown separately by the X17-S1 reader, and that related-interval bars are the owner's own date fields, not bookings.

15. **Citations and small claims.**
    - `calendar-revision.ts:278-315` runs past the file's 310 lines.
    - `BOOKING-SLOT.md:169-216` runs into §3.6.
    - `current-policy.ts:86-90` is a comment about receipts.
    - The 3-role example is 12 patches, not 11 (the owner type is missing).
    - The fixture already uses one permission for usage and detail (`dispatch-definition.ts:165-166`, `:365-368`), so §1.3 misdescribes it.
    - Fixture labels are "Hold resources", so H4 needs a label map.
    - §2.7 says roles with every permission receive the new ones; §2.8 says publishing grants nothing.
    - `notUnit` and `slotNotUnit` look unreachable, since member-declared slots are always unit (`booking-slot.ts:64`).
    - The preview should say a single role's Hold still needs no person (`booking-slot.ts:975`).
    - The slot-retire guards are owed by BOOKING-SLOT; name the owner.

## Owner questions

| Q | Recommendation |
| --- | --- |
| Q1 | Yes for now, only with amendment 1. File "Cancel and Confirm must not depend on a view" as an owed runtime item, not a one-line note. |
| Q2 | One grant. It matches the fixture. Conditional on amendment 2. |
| Q3 | No dropping, plus append-only order and a predecessor (amendments 4, 5). |
| Q4 | Agree, but name every grant the Task needs (amendment 6). |
| Q5 | Every unit role, but refuse rather than truncate above 20. When a set gains a role, revise the existing calendar instead of adding a second. |
| Q6 | Out of scope. The audit already marks S32 closed (`RENTAL-CUSTOMIZE-GAPS.md:59`); cite that. |

## Must land before slice 1 (4a)
Amendments 2, 10, 11, 13 and 14. Amendment 1 must be decided before 4a ships because it sets the meaning of `inUseBySet`. Amendments 3, 4, 5, 6, 9 and 12 land before 4b.1; 7 and 8 before 4b.2.
