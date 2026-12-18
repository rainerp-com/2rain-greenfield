FIX LANE RESOURCE-ALLOCATION-1. Continue branch packet/RESOURCE-ALLOCATION-1 from its current tip (git fetch origin; git switch packet/RESOURCE-ALLOCATION-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L28.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
The 'cannot leave bookable states while booked' rule must hold for EVERY writer of record state (ordinary moves, stock, posting, settlement, fulfilment, purchasing, archive): enforce it at one place all writers pass through (preferably in the database) and prove it per writer. Add a real concurrency test (two sessions booking the same resource and range) and make the guarantee hold under the isolation levels the runtime actually uses. Fix the failing test/architecture/expected-red-live-target.test.ts (classify and pin the 0088 control). Then build what was left out, each through Customize with form and AI drafter: a working calendar with blocks (days off), capacity greater than one, find-first-available, and an overbooking permission (separate, granted to no role by default). Correct the record: it adds a GRANT EXECUTE to the runtime login.

===== REVIEW =====
VERDICT: REVISE ec193a1bc626f7fee5fb1efda141fbaf6a861819

Reviewed: origin/packet/RESOURCE-ALLOCATION-1 at ec193a1bc626f7fee5fb1efda141fbaf6a861819, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Read-only review; nothing below was changed. You (the fix lane) have not seen this review: do each item, in order.

Framing check: the template's "one question" did not steer the main finding; it came from reading where the new guard is called from, not from the listed harms.

## What the packet really is

It adds ONE rule ("a record cannot leave its bookable states while its booking is live") on the existing `limitBookingStates` kind, plus a proof test that three owner-built pairs use the existing booking engine. Everything else in the brief already existed or is not built: working calendar, date-range unavailability, overbooking permission, capacity-N through Customize and find-first-available are NOT built (the record says so). The brief's fourth control (allocation outside the working calendar) is absent because the feature is absent.

Reachability: real, not a library. Caller: `module-runtime-interpreter.ts:2686-2702` calls `requireBookingsReleased` -> SQL `north_star_internal.booking_release_due` (migration 0184). Customize change kind: `limitBookingStates` widened with `release` (`booking-states.ts`). Screen form: a checkbox in `customize-screen.ts` `bookingStatesForms`. AI drafter: `BookingStatesDraft.release` + guidance + targets (`ai-draft-kinds.ts`, `ai-draft.ts`). PostgreSQL test: `test/postgres/resource-allocation.test.ts` (3 tests) — note it builds the release by applying patches to a fixture world, NOT through draft -> independent approval -> activate, and not through the form.

## Silent defects

### 1. (medium) The guard covers only one of the eight writers of a state column
`packages/postgres-provider/src/module-runtime-interpreter.ts:2690-2702` runs the guard only when `request.definition.effect.kind === 'transitionStateEffect'`. The repository's own census of state writers (`assertRecordStateMove` callers) is: `module-runtime-interpreter.ts:7884` (generic move — covered), and `document-stock.ts:389`, `line-stock-draft.ts:153`, `fulfillment-lifecycle.ts:710`, `purchasing-order-lifecycle.ts:173`, `open-item-capability-executor.ts:1129`, `settlement-capability-executor.ts:1621` and `:1679` (capability moves — NOT covered). `archiveRecordEffect` is not covered either. `ownerLifecycle` in `packages/customization/src/booking-states.ts:116-134` offers the rule on ANY record type with exactly one active state machine; it does not exclude machines a capability or block moves.

Failing scenario: owner builds a Work order with a Technician role limited to "Open, In progress" with the release box ticked, and the Work order also has a stock or posting action that moves it to "Completed" (a capability move), or the owner archives it. The work order leaves its bookable states, the technician's confirmed booking stays live, nobody is told, and the technician shows as unavailable for that time. The approver was shown "A Work order cannot move to another state while its Technician booking is held, confirmed or in use" — that sentence is then false. The record's decision line "every move out of the limit is covered, including moves added later" is false as written.

Fix expected (pick one, say which in the record):
- (preferred) call the release check from the single state writer path so every writer gets it: after each state UPDATE whose record type has `bookingReleaseGuards(...)`, in the same transaction; and decide archive explicitly (refuse archive while a released role is live, or state in the record that archive is out of scope and add the sentence to the approver's text); or
- refuse at compile (`bookingDeclarationProblem`) and in `applyBookingStates` a `release` on a role whose owner's state machine is moved by anything other than generic transition operations, with a plain sentence.
Add a PostgreSQL test that moves a releasing owner through one capability writer and through archive, and an expected-red control for it. Correct the record's "every move" sentence.

### 2. (low) The race argument is true only under READ COMMITTED, and nothing tests it
`db/migrations/0184_booking_release_guard.sql` is `STABLE` and reads with the calling statement's snapshot. If the move's transaction ever runs REPEATABLE READ, a Hold that committed while the move's UPDATE waited on `booking_apply`'s `FOR SHARE` (0141:41) is invisible to the guard and the move goes through with a live booking. I did not find the move path forcing an isolation level (`request-context.ts:243-246` uses `beginStatement(run)` unless writerMode/readCommitted). Fix: assert `current_setting('transaction_isolation')='read committed'` inside `booking_release_due` (raise otherwise), and add one concurrent test (Hold and Cancel-move racing on the same work order, both orders). The brief asked for "no double-booking under concurrency"; the new test file has no concurrent case at all — the claim rests on the pre-existing exclusion constraint.

### 3. (low) Records already outside the states when the rule goes live
Activating `release` does not look at existing rows. A work order already Cancelled with a confirmed technician keeps it, and from then on every further move of that record is refused until someone cancels the booking. Fix: say so in the approver's sentence, or refuse/report at activation when such rows exist.

## Announce-themselves issues (one line each)

- `test/architecture/expected-red-live-target.test.ts` FAILS on this tip (I ran only that file against an archive of the tip; base passes): `allocation-overlap-capacity-one` targets the unnamed `ADD EXCLUDE` in 0088, which the gate cannot classify; it is not in `PINNED_UNCLASSIFIED`. Two migration entries were added but `CLASSIFIED` rose by one. Pin it (with the hand-review note) or retarget the control; rerun the architecture file — the lane's gates did not run it.
- Record says "No permission or grant widened" beside a new `GRANT EXECUTE ... TO north_star_runtime` on a new SECURITY DEFINER function that reads booking rows. The brief said STOP if a grant is needed. The lines themselves are correct (`REVOKE ALL ... FROM PUBLIC`; `GRANT EXECUTE` to `north_star_runtime` only; `SECURITY DEFINER SET search_path = pg_catalog, pg_temp`; every object schema-qualified; tenant and environment from the trusted settings, never from arguments). Reword the record so the owner sees a grant was added.
- Migration number 0184 and operation reader rung 127 are the packet's claims; both are renumbered at integration.
- Changing only the release box on an existing limit is refused as `limitActive` (open, then limit again); the form shows the box pre-ticked as if it could be edited. Either allow it or say so on the form.
- A class role cannot carry the rule (refused with a sentence) — fine, but list it under follow-ups.
- `requireBookingsReleased` reports only the first due role.

## Controls

- `allocation-released-before-cancel`: genuine (disables the refusal for the one-role case; the test supplies its own message, so the declared red is the right one).
- `allocation-other-company-resource`: genuine mutation of the live `booking_apply` (0141:123), but the protection is pre-existing; it certifies nothing this diff wrote.
- `allocation-overlap-capacity-one`: mutates the pre-existing 0088 exclusion; same remark, and it currently reds the architecture gate (above).
- Missing: no control for defect 1 (a non-generic move or archive leaving the states), none for the Hold-versus-move race, none for the working calendar (not built).

## Generic?

Yes for what it is: one flag on an existing kind, usable by any owner-built record through the form and the AI drafter by the same path, no industry words in runtime code. It is a small slice of the brief, not "universal resource allocation".
