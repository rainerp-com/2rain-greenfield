# BATCH 268, notes for its joining lane (hiring, the rest). Base: BATCH-266 (264 + DELIVER-UNIT-1, EVERY-LINKED-1, PAUSE-RENT-1, CREDIT-AHEAD-1, FORM-GAPS-1)
Order: PRICE-KIND-1, REPEAT-BILL-1, HIRE-RIGHT-1, JOB-RIGHT-1 (when BATCH-266 holds BATCH-265), HIRE-CORRECT-1 last (JOIN NOW).
## 4. PRICE-KIND-1: JOIN NOW at 92ee1f3ca or later (ACCEPTED with its merge of BATCH-266); FIRST in this batch
## 5. HIRE-CORRECT-1: JOIN NOW at 842043439 or later (ACCEPTED round 5, with BATCH-266 merged), LAST; points below
   Prove on the joined tree: with PAUSE-RENT-1, B3 (210.00) on the merged `booking_fulfil` and `booking_owner_live`, also for down time corrected or entered late after the return (it may stop following it), and the four new read keys kept. With CREDIT-AHEAD-1, the by-hand note and both reviews never ask for the same amount twice, hand-made credits are still said, B2 and both round-2 examples again. With both, B1 (150.00) where the booking taken back had an early bill or a bill ahead.
## 7. REPEAT-BILL-1: ACCEPTED, record BUILT at b113aa8c7: JOIN NOW, after PRICE-KIND-1; `unitThrough` must use `pricedInside(...).comes`, test 1,578.00
- FEE-28-1 (in 264): billing-generate.ts conflicts. In `chargeReasons` keep BOTH sides (quantity words and percentage words). Test a percentage with fewer and with more units.
- PAUSE-RENT-1: same function; join the quantity, early and pause words before this packet's `continue`, and keep `!paused.size` in the early way out. With CREDIT-AHEAD-1, in quote.ts and billing-generate.ts keep the `used`/`ended` block and `settled = unused !== undefined || ...`, or the daily run is refused on units that came back early; the run shows unused time as a reason, never bills it, and lists drafts for time ahead as "not issuable yet". Its daily run shows the "reading is needed" refusal and goes on until nothing is due. Test: 3 units invoiced, a pause entered later for those days, then 1 unit.
- PRICE-KIND-1, THE DANGEROUS ONE, git does not show it: this packet's `unitThrough` must rate a price agreed mid-hire as `pricedInside` does. Otherwise 840.00 is set against 789.00 invoiced, 51.00 a unit wrong once a unit is taken away. It must use `pricedInside(...).comes` up to that end, or else today's way with `offered`; `mayAddUnits` calls it too. Percentage `parts` are split by stretch and multiplied by that stretch's quantity. Tests: price agreed mid-hire with 2 units throughout = 1,578.00; the same with one unit taken away. The automatic issue passes the same supplied-line fence.
- Its migration 0272 is renumbered; also booked-record-draft.ts, component-registry.ts, staff-design-screen.ts by hand.
## HIRE-RIGHT-1: JOIN NOW at 2893fced0 or later (ACCEPTED with its merge of BATCH-266), after REPEAT-BILL-1; its control hire-right-dates-under-the-row-lock goes
`booking_apply` and `booking_owner_live` with PAUSE-RENT-1 and HIRE-CORRECT-1; `booking_guard_fixed_unit` with HIRE-CORRECT-1; `booking_linked_state` with DELIVER-UNIT-1; `booking_fulfil` (restated by PAUSE-RENT-1 and HIRE-CORRECT-1) keeps its start from "no show". HIRE-CORRECT-1's "Change dates" changes the booking BEFORE the record, or the new date refusal stops it. Renumber 0272; reader 215 if free.


## HIRE-CORRECT-1 next to PRICE-KIND-1 (review of a960900e0)
The one sum's cost follows a price agreed half way: the difference is never called "too much" or "by hand". A hand-over made again freezes its price anew, a corrected time keeps the first. Keep both `whole` and `soFar`, and `agreed` in the fence. `comesTo` leaves out an earlier booking's lines and counts the button's credits. PRICE-KIND-1 restates none of HIRE-CORRECT-1's functions; its migration takes a number after it. One test to the cent: a price agreed from day 8, then the return corrected by two days.

## JOB-RIGHT-1: JOIN NOW at 6a3b59231 or later (ACCEPTED with its merge of BATCH-265); this batch holds BATCH-265 now

## From the last review of PRICE-KIND-1 (7259cc66d), for the join
- New migration numbers for REPEAT-BILL-1's 0272 and HIRE-CORRECT-1's 0273. **Both still draft with `useFences: ... reviewed.use ? [...] : []`: put the agreed-price fence back there**, also for bills prepared or issued by themselves, or a draft at an old price can go out. One test each.
- REPEAT-BILL-1: `unitThrough` and `mayAddUnits` know only the opening's prices: use `pricedInside(...).comes` and `offered`; split percentage `parts` by quantity stretch. Two units come to 1,578.00.
- HIRE-CORRECT-1: `quote.ts`, `billing-generate.ts`, `billing-quote.ts` merge WITHOUT a conflict: read them by hand. `wholePrice` says 789.00 with 10 % off from day 8.
- A hand-over taken back and done again moves `frozen_at`; the issued invoice and its prices stay. Test.
- Listed limit: a rule priced by period, a hand-over more than a period late, a rise in between: "10 % off" is taken from the first period's price (81.00, not 90.00), shown before the yes.

## HIRE-CORRECT-1 with HIRE-RIGHT-1, by hand (review of 884eadef0)
- `booking_apply`, `booking_owner_live`, `booking_guard_fixed_unit` start from HIRE-RIGHT-1's migration, `booking_fulfil` from 0278 (PAUSE-RENT-1's), keeping the start from "no show"; then HIRE-CORRECT-1's marked lines. Its migration comes after HIRE-RIGHT-1's; controls that name these three move to the last one.
- `booking_guard_fixed_unit`: no status check when the old state is `returned` (HIRE-CORRECT-1), nor when the plan begins later and the status allows it (HIRE-RIGHT-1).
- "Change dates": the booking first, then the record's edit in the same transaction, or the date refusal stops it. Then the sentences of `booked-dates.ts` and the form name that button.
- New test: a hand-over taken back after the hours are over becomes "no show" again; it is open to a late hand-over and keeps the dates.

## HIRE-CORRECT-1, from its last review (842043439): do these in the join
1. **F1, closed for a signed-in owner everywhere.** Only SQL refuses its tick today; the signed-in form draws it (component-registry.ts:2649, staff-design-screen.ts:266) and the worker takes it (`matchesBookedRecord`, customization-service.ts:4802). Close it in the worker and the form, and add it to both closed-part lists (STAFF_PARTS_CLOSED and `staff_member_closed_part`, in a migration of this batch). One test each.
2. **`billedQuantities` skips lines from before a take-back.** 2 units x 7 days at 30.00: 420.00 issued and credited; the hand-over is taken back; then 1 unit for 5 days: 150.00 is owed, not 300.00. Test with these amounts.
3. **`billingPlannedPrice` gets the same `billedQuantities`.** 2 units x 7 days issued, 1 unit from day 8, the return corrected from day 10 to day 9: Generate and the plan both say 480.00 (never "150.00 too much"). Test with these amounts.
4. Its migration comes after HIRE-RIGHT-1's (0287 or later); every control that names 0284 moves with it, PAUSE-RENT-1's too.
5. "Prepare what is due" never shows a hire as settled while a person still has something to do there.
6. A goodwill credit given before the take-back (30.00 of 210.00) is billed again; that follows from the ruling, but not silently: one sentence with the amount on the draft or before the yes. If that needs more than a sentence, list it as a limit in the record and say so.
7. Control `hc1-delivery-on-the-first-way-out` accepts eight words: name the one it dies on.
After the last piece push `merge(BATCH-268): all pieces joined`. One reviewer reads the join.

## New heads (05:20Z): BATCH-265 01089c465, BATCH-266 4d1e237a9 or later
Merge the newest BATCH-266 before your last push (it holds 265's). GitHub found one thing you must check in your own pieces: **a read that a page shows joins the page's read snapshot (`withTrustedRequestRead`), never a transaction of its own (`withTrustedRequestTransaction`)**. One such read on Today cost 1 transaction and 5 statements and turned the page budget red. Run `test/performance/page-budget.test.ts` (name pattern "SPEED-1 page budget", about 4 minutes) once on your last tree, and never raise a ceiling to pass it. Controls: a declared text with a migration number from before the join, or with the words a test had earlier, fails on GitHub "for a different reason": look for both.

## JOIN REVIEW: REVISE at 3c62f03b2 (05:45Z). What is left, in this order
Full text: claude/review-BATCH-268. The amounts, the four booking functions and both fences are right: do not touch them.
1. **B2, a credit that was given is still asked for** (prepared-bills.ts:281 with 0285:244). 210.00 issued, 150.00 owed, Ann credits 60.00: from that moment "Ready to check" no longer names it and "Prepare what is due" calls it done. A credit for a part (40.00) leaves 20.00 named, not 60.00. Test: Bob, who presses after Ann, is offered nothing; the customer pays 150.00.
2. **B3, the goodwill sentence** (billing-generate.ts:1167 and 1401). It is said ONCE: on the first bill that takes the time up again after the take-back, with the amount (30.00 of 210.00), not on later ones. It is said on EVERY way that first draft is made: by hand, by the daily run and by "Prepare what is due". Tests: the second bill is silent; a draft made by itself says it.
3. **DECIDED: `pricedBy` and `fillGaps` are closed for a signed-in owner** in the worker, SQL, form and both lists, like every new money part, until a named ruling. Their journeys open them by name. A price rule without them stays as it is.
4. Point 7: `hc1-delivery-on-the-first-way-out` names the ONE word it dies on. `batch-268-prepared-closed-for-staff` expects its own kind's name.
5. "Change dates" and Generate lock in opposite order (not new): list it in the record.
Push `fix(BATCH-268): join review, code final`.
6. **Then merge origin/packet/BATCH-267** (2b5dbb23b or later: it is being read for the last time, wait for "record BUILT" there at most 30 minutes, else take its head). 267 lands before you. This cures B1 (its split of the evidence downloads; no download above 32, repack if needed). Your migrations and every control that names them move behind 267's last number. **Git does not show:** customization-service.ts merges cleanly into `every(readyFormMember) && (... approvalWithStock ...)`, and the worker then refuses the approval with Take stages that the owner opened: `approvalWithStock` goes outside. `corrections` and `dates` go into 267's `staff_part_waits` and `onNoForm`. The conflicts git does show are listed in the review.
7. **B4, the picture:** make db/schema.snapshot.json anew on a cluster made with `initdb --locale=en_US.utf8`, after that merge: the overload of `attest_booking_approval` with `released uuid` stands FIRST in functions and in privileges, as on BATCH-267.
8. The page budget once (name pattern "SPEED-1 page budget"), then the record docs/execution/packets/BATCH-268.md.
Push `merge(BATCH-268): BATCH-267, code final`; the reviewer reads points 1 to 7 once; then `docs(BATCH-268): record BUILT`. Do not end before that commit.

## One more, before your last push
9. `test/integration/semantic-gateways.test.ts` is red on GitHub for BATCH-266 and will be for you: the two gateway files and their adapters may not contain the words db, database, sql, table, storage, source, filesystem, shell, http, compiler, handler, route, transaction, patch, purge, activation, dispatcher, dispatch, also not in a comment. In semantic-operation-gateway.ts: line 3202 `const input = { recordId, expectedRevision, patch: { ...values } };` is yours: build that input in the file beside it that calls it, never weaken the test; line 3436 "in the host's transaction" is 266's and becomes "in the host's press" with its next head. Run that file on your last tree.
