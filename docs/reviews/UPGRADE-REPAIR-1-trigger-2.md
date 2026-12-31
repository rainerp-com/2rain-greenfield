# Second read of SLICE 2 TRIGGER of UPGRADE-REPAIR-1, at c9d4b5d630, by the same reader

ACCEPT WITH MUSTS

Read at c9d4b5d630 with git show/grep/diff only; nothing was run. Both musts are small and need no new ruling.

MUSTS

1. GOING FORWARD AGAIN IS TAKEN FOR A STEP BACK.
   - `release_was_live` (0447:90-94, used at 116 and 99) asks only whether the release was ever live. A version that was live, was stepped back from and goes live a second time is therefore never checked.
   - Scenario: our new version leaves the Delivery clock out and goes live. The company steps back. People clock in on a Delivery. The same version is approved again, which `approve` allows (customization-service.ts:6918-6943). Nothing refuses it, and they stand on a clock that nobody can stop. Bookings and sets go the same way.
   - Before the press the page then says the wrong thing: "cannot clock out until the newer version is live again", while this IS the newer version (under-way.ts:79).
   - A version whose first go-live failed its check and was reverted is not checked on its second try either, because its receipt exists.
   - Cure: a step back is a release that was live BEFORE the live one ever was. Compare the first fence of both in the switch receipts, and count `previous_release_id` as one fence earlier. `recover('revert')` still passes. Test: live, step back, clock in, approve again is refused with the number.

2. SOMEBODY IS TOLD "NOBODY DECIDED ON IT" ABOUT A YES THAT WAS GIVEN.
   - 0447:111-116 also takes back APPROVED requests. `move_approvals_taken_back` returns them without their status, and record-approvals.ts:81 says "Nobody decided on it" for every one. With steps in order, step 1 can have its yes while step 2 waits: false as well.
   - The packet claims "a yes that nobody used" is taken back. No test has an APPROVED request; under-way-kept has only PENDING ones.
   - Cure: return whether somebody had said yes, and say "The yes that was given was not used". One test with a yes, one with steps in order.

SHOULDS
- refusal-words.ts:1325 still says "or a record waits for a yes. End it first."; that stops nothing now.
- "Never given up" ends when the approval lapses (staff-decisions.ts:421; a day by a comment in the code, and prepared storage is kept 23 hours). A clock forgotten over a weekend still closes the change. Say so in the packet, and the time in the owner's sentence.
- The "Taken back" note stays on the record for good, also after the person did the step. End it when the stage changes, or after some weeks.
- Real sign-in: I found no use of `underWay` on Decisions, and a staged change is not refused at the yes. The second approver learns it only later; the requester sees it on Customize.
- Every record page now makes one more database transaction, after the approvals and not beside them. Run them together.
- `status()` asks for every approved change, the 8 newest drafts and the step back, one after the other. While anybody works, each question reads two whole designs, the live one again every time. Read the live one once.
- Not shown by a test: `recover('revert')`, places of a class, things out of order, and another action's request staying open while one approval goes.

YOUR SEVEN QUESTIONS
1. Musts of the first read:
   - Sets: cured. Counted and ended by the set id, also in an upgrade that carries one. A loose kit is ended by any kit's Cancel; I found no Customize change that makes one.
   - Requests: cured.
   - Waiting: cured, apart from the time limit above.
   - Tests for each sort: there. Two versions back is not possible; one step is the limit. `recover('revert')` passes, since its target is in the receipts.
2. The writing:
   - Taking back an APPROVED request is right: `move_approval_consume` wants the exact release and fence, so after any go-live it can never be used, and it would hold the record's lines (0360:64).
   - It is matched by the action's id and only where the next design asks no yes there. A new name, another approver or other steps leave it open; an approval moved to another action takes the old one back, rightly. Move and change approvals have their own actions.
   - Only the company of the pointer row is touched.
   - One in use at that moment is safe: the press holds the pointer, so the switch waits and finds it used. The callers I followed (submit, propose, decide) take the pointer first; the switch takes the pointer, then the requests. I see no deadlock.
   - Written as done by the release, never by a person. The decision log gets no row, and the history says "Ended". Whoever asked is told, nobody else. Only must 2 is false.
   - Rights: the page's function answers only for the company of the request and is granted to the runtime login alone.
3. The index: two at once still collide, only what was taken back is left out. Requests are inserted with ON CONFLICT DO NOTHING without naming an index, no application code names it, and no function changed its arguments, so an older server goes on. Applying a taken-back change ends as "stale", because the fence moved.
4. parts-that-run.ts reads the same acts as `release_ends`; the names are right for each sort. Small: "Return" and "Cancel" are cut off only in our own wording, so a button "Give back" gives "1 booking of “Give back”". Shown only on Customize and in the owner's notice: counts and names, no person.
5. Older tests:
   - booking-set-customize proves what it did, plus the words before the press.
   - expected-red-live-target: +2 fits the two new controls. The packet says that test is red on the base because of three controls of BATCH-296; that is not from here, but it must be green to land.
   - approval-steps-closed still finds its sentence.
6. Claims:
   - "Counted once" is true and shown.
   - "13 ms": plausible, the partial index of 0080 fits. It is the count alone, without reading the designs, no script repeats it, and that index holds the live bookings of all companies.
   - "Never given up": true up to the approval's end; shown for seven passes, with the two designs set by hand, as the test itself says.
7. Landing: 0447 is complete in itself and needs nothing of 0448; slice 1b does not touch it. The branch also carries 0448, which by your note de9be71c45 still owes three corrections, one waiting for the owner. So the branch waits for those, or 0447 and 1b land without 0448.

NOT CHECKED: any run, timing with a large design, the shard lists in ci.yml beyond 912 to 915 being there, 0448 itself, and whether every engine that changes a stage holds the pointer (I saw it for approvals, clocks, bookings and three writers of records).
