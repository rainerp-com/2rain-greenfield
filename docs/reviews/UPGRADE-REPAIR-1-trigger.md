# Read of SLICE 2 TRIGGER of UPGRADE-REPAIR-1 at 17c0d0706c, by a reader who wrote none of it

ACCEPT WITH MUSTS

Read at 17c0d0706c with git show/grep only; nothing was run. The trigger, its locks and its rights are sound. What it counts is wrong in two places, and the real sign-in handles its refusal badly. Two of the musts need a ruling from you, marked RULING.

MUSTS

1. BOOKINGS MADE AS A SET ARE STILL STRANDED.
   - A company adds a set (for example a crew: truck + technician), holds and confirms it for a later day, and steps back past the set. Each booking keeps the slot of its role. The role's own Cancel refuses it (`booking.groupOperationRequired`, 0397_going_out.sql:250), so only the set's Cancel ends it, and that is gone.
   - 0447:20 counts these bookings under the role's slot. 0447:34 reads the set's Cancel by `booking.slotId`, which is copied from the first role (booking-set.ts, `...terms`). The role's own Cancel is in both designs, so nothing is refused.
   - An older test does exactly this and expects the step back to pass: test/postgres/booking-set-customize.test.ts:38-88, confirmed, 2030-11-05. By the code it stays green.
   - Cure: for a booking with `binding.exactSet`, use its set id as the part. In `release_ends`, use `booking.setId` for the Cancel of a set.
   - RULING: that test and X17-S4.md:489 (H13) record the opposite as intended ("rollback past the set keeps the confirmed group occupied; re-activation offers Cancel"). Either the test changes, or bookings still to come do not block a step back.

2. REQUESTS FOR APPROVAL: THE RULE RESTS ON A WRONG STATEMENT AND STILL STRANDS THEM.
   - 0447:14-15 says an older request "can be answered by nobody any more (0119)". Not so: `move_approval_decide` (0419:282-288) compares release and fence only for a yes. An older request can still be sent back while its approval is in the design.
   - Once the approval leaves the design, `approvable()` throws (move-approval-service.ts:198), so nobody can even send it back. 0447:24 counts only the live release and fence, so these rows go through uncounted and stay PENDING for ever.
   - Harm: `lines_move_facts` (0360:64) still reports them, and lines-moved.ts `still()` says "it waits for an approval", so that record's lines cannot be moved. The unique index on one pending change per record would also block a new change request if the approval comes back (from the index, not tried).
   - The new test creates such a row itself: request, publish "Shelf", take the approval off.
   - Refusing gains little. EVERY go-live already ends the chance of a yes, also where the approval stays. Publishing any other change first gets round the refusal. A company where requests come in all day may never find a moment to take an approval off.
   - Cure I advise: do not refuse for this sort. In the trigger, set `withdrawn_at` on every PENDING request, of any fence, whose approval the next design does not have.
   - RULING: point A says "stays refused". If you keep that, count all PENDING, not withdrawn requests whatever their fence. In both cases correct the comment, the packet page and the test comment.

3. REAL SIGN-IN: THE APPROVED CHANGE IS CLOSED FOR GOOD AFTER ABOUT 2.5 MINUTES.
   - Point B says "it is refused in words and the row waits". But CUSTOMIZE_UNDER_WAY is not in `WAITING_CODES` (apps/api/src/staff-decisions.ts:654), so it counts as a failure. Five passes (line 271) of 30 s and the worker gives it up.
   - One person on the clock at that moment is enough. The change must then be drafted again "with some difference", sent and approved again (docs/operations/staff-signin.md:164). Only a given-up upgrade can be approved again on Decisions.
   - Cure: add the code to `WAITING_CODES`, and let `waitingReason` show the refusal's own sentence. The neighbour CUSTOMIZE_STOCK_UNITS_OUT has the same fault.

4. TWO OF THE THREE SORTS ARE NEVER RUN. No test has a booking that is out or still to come, though commit and packet claim both. Must 1 sat exactly there. Add both, and a set: refused with the number, then ended, then it passes.

SHOULDS
- Bookings to come on a step back: before, they stayed and got their Cancel back when the change went live again. Now real customer bookings must be cancelled first, with no operator override. In an emergency that is worse; consider a warning only.
- Clock: only the person clocks out. Anyone else needs "Correct time" in the live design, given by name. Without it somebody who left blocks the way back; adding it is a new go-live, and only one step back is possible, so the old design is then out of reach. Say "somebody who may correct time" only where that act exists.
- `recover('revert')` also passes the trigger. While the failed release is live nobody can write, so an older orphan could block the way back with no way to end it. Skip the check when the live generation was never verified. Narrow case.
- The refusal is not asked in `status()`, before `rollback()`, or at approve: the page offers a step back, or a second person approves, and the no comes only at the go-live.
- `underWayRefusal` never passes a label, so two blocks give the same sentence twice and nobody is told which.
- Counting: places of a class booking count beside their parent, outages count as bookings, and so do lapsed holds not yet swept. Use `parent_id IS NULL`, leave out `recordOutage`, check the deadline.
- `upgrade-stands.ts:27` and `STAFF_REVIEW_DETAIL_SENTENCES` do not know the new code.
- Cost: one open clock is enough to read the whole design twice per release while the pointer is locked. Read it once, and only when a request is open. Bookings have no index on company + state (not measured).
- `release_ends` counts an act that is active but on no page or held by nobody. It answers "exists", not "somebody can".
- Title and packet say "something under way"; custody, record holds and open signature requests have no such check that I found. Name the three sorts, and correct "No new … migration" in the packet.
- Tests: the trigger is proven only on a step back, the first question only on a go-live. Removing the first question from the step back would stay green, since the trigger gives the same words.

CHECKED AND FOUND RIGHT
- Races: the switch runs read committed (asserted) and locks the pointer FOR UPDATE before anything is counted. Clock-in (`time_apply`), booking (`booking_apply`) and approval requests hold it FOR SHARE. The trigger's statement therefore sees everything committed before. It takes no locks, so it adds no deadlock.
- Rights: SECURITY DEFINER, owner postgres, fixed search_path, nothing granted. It uses only the company of the pointer row. The refusal tells only counts.
- The first question runs on the `admin` login that already calls the neighbour's function. If that login could not see past row security, the first question would be empty and the trigger would still catch it.
- First yes, then no from the trigger after storage changed: the switch rolls back, the old release stays live, and the same approval can be pressed again. In the real sign-in it can be tried again until the give-up of must 3.
- Clocks: here the refusal is better than before. A stranded open clock would stop that person from clocking in anywhere.
- Single bookings: Return and Cancel by slot are the right acts. Intervals always have an end, and past bookings are finished by a timer without the design.
- RULE ZERO: no named type or trade. The snapshot adds 4 routines, their privileges and 1 trigger, as expected. The CI entries are there.

NOT CHECKED
- Any run: tests, control, timing, 100,000 bookings, and whether the older rollback tests stay green. I read four of about 60; full CI must answer that.
- Which login production uses for `admin`.
- Workflows waiting, repeating bills, tours, bank matching and daily runs: I found no pointer trigger for them, but did not follow each to its end.
- Loose kits (`booking.kit/v1`): same reading fault as must 1, but I found no Customize change that writes one.
