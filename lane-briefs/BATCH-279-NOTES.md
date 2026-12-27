# BATCH-279: what the join must watch (grows with each review)
## SHOP-PLAN-2 with CLOCKS-1
1. CLOCKS-1 adds running time in the same function (`readWorkPlan`): ends move, and a forgotten clock makes written dates "no longer fit". Work with a running clock HAS BEGUN: its start is neither compared nor written. Test: a clock that runs since Monday, plan read on Tuesday, the start stays Monday.
2. SHOP-PLAN-2's sentence on running clocks becomes untrue: correct it.
3. `company-rule-pins.json` and `staff-kind-fields.json` are made again; never pick one side.
4. Reader 248 and shard 675 are provisional.
5. SHOP-PLAN-2, second read: keep `clocking` and the order "unseen first, then the stage" in `readWorkPlan`; run the begun-work test again on the joined text; add a test of `clockedBy` with two running clocks. Page reader 248 and shards 675, 676 are provisional.

## FACTS-OF-DATES-1 (ACCEPTED at fcf5f4564)
Merges WITHOUT a conflict and is wrong:
1. Migrations 0348 and 0349 are taken by 277 and 278, 0348 also by RENT-STOPS-1 and CLOCKS-1: next free numbers.
2. `staff_member_closed_part` and `staff_part_waits` are stated again here, in 278 and in RENT-STOPS-1. The last text wins and drops the others' rows: ONE last file holds every row of all of them. Test each row.
3. Operation reader 256 is claimed four times: take the next above 278's. Query reader 256 is free, look at the tip.
4. RENT-STOPS-1: "booking time" goes until the charge ended (ruling, see the last FACTS-OF-DATES-1 note below).
5. 278 lets more links be set later: run the customer / ourselves test that way too.

## CLOCKS-1 (ACCEPTED at 9c6f98df5)
Merges WITHOUT a conflict and is wrong:
1. Migration 0348 (277, 278, FACTS-OF-DATES-1, LINES-MOVE-1 and STAGE-BILLS-1 have it too): next free number; the controls that point at its text move with it.
2. Operation reader 256: the next one above the tip.
3. MONEY, silent: with LINK-START-1 (277) `selfPricedBy` needs three steps or named work is charged with nobody pricing it: (a) in `starts`, ask each place in the rule's `next` as `otherwise` is asked; (b) in the loop, a rule that fills a link adds it to `links` too, not only to `given`; (c) skip rules with `suggest: true`. Four tests: the item from the job, then the price from the item; the same with a price list; an item only suggested (allowed); a price whose second place is the job.
4. `time_running_for_records.seconds` leaves out forgotten clocks now: "has begun" of SHOP-PLAN-2 asks `clocks > 0`, and "not seen" comes before the running seconds are added.
5. A later statement of the three time functions starts from this text. Remake pins, staff kinds, part pairs and the schema picture on the joined text; shards 675 and 676 are claimed several times.

STAGE-BILLS-1 states `staff_member_closed_part` and `staff_part_waits` from 0347: at the join start from the LAST text on the tip (0352 or later), or rows of 277 are lost in silence.

LINES-MOVE-1 BUILT 28cbbc639, JOIN IT NOW (review 7781bc229, section join): last text of staff_member_closed_part / staff_part_waits with every row, its migration after 0353; STAGE-BILLS-1: neither a covered task nor the line with the agreed total may move (150.00 billed beside, 214.00 freed); LINES-FOLLOW-1's memory on released holds stays with the old record; 277: a moved line fetches no new price; 278: repeat 950.00 / 1,051.25.

RENT-STOPS-1 (review bde0d959d, section join): its closed-part texts are 0347's: marked lines go into the newest text; reader 256 claimed by CLOCKS-1, STAGE-BILLS-1, LINES-FOLLOW-1, FACTS-OF-DATES-1 too; LOST-SAYS-1 (money): undo of a list that holds `collect` must take the stop back or be refused in words (day 9 collected by mistake, home day 14: 150.00 must be billed), with a test; FACTS-OF-DATES-1's included hours count until the charge ended (out 3 June, stopped 10 July, home 20 July: not 264); one test each with KIND-COUNT-1, LINK-SET-LATER-S3, STAGE-BILLS-1. Shards 675-682 collide.

FACTS-OF-DATES-1 ACCEPT fcf5f4564 (2fbd464f0): included hours until the charge ended: `back_at` in its 0348 uses `north_star_internal.booking_charge_ended` in a migration AFTER RENT-STOPS-1's. MY ruling: a stop still to come does not count before its moment. The words "to the last return" change. Test: out 3 June, stopped 13 July, back 20 July: 224, not 264.

RENT-STOPS-1 ACCEPT 212e007a6 (3505825bb). To cure AT THE JOIN: (a) `momentReview`: "counts again" for a collection only where no stop stands; (b) an undo after five or more corrections on one booking is never refused: bring back only the stop taken off last, never one before the current hand-over. `booking_charge_ended(booking)` goes into `booking_moments_for_records` (FACTS-OF-DATES-1).

LINES-MOVE-1 ACCEPT dcb424926 (e112a282f); take its head once it says BUILT (one small correction comes with its gates). MONEY at the join: `still` in lines-moved.ts knows only prices billed in shares: it must also ask STAGE-BILLS-1's agreed total (150.00 / 214.00 / 80.00), or a covered line is billed twice.

LINES-FOLLOW-1 ACCEPT and BUILT at 93ce2c361: JOIN IT NOW (review origin/claude/review-LINES-FOLLOW-1, 440dc454c; all nine join notes in its file still stand): closed-part text from the LAST one on the tip plus its two rows; 277 (money): choosing the item treats the price as an edit does (typed stays, untyped asked again); 278: "change this link later" stays closed for a line's item; LINES-MOVE-1: the move passes `requireOwnLine`, and when the last held line leaves, the old record keeps its FOLLOWED row; STAGE-BILLS-1 (money): lowering, putting back and choosing an item also refuse a line covered by a stage bill or an agreed total.

STAGE-BILLS-1 (REVISE at bf8a085d1, six points, 6f3ab1aa9; join it LAST, when it says accepted here), MONEY, all join notes in its file: LINES-MOVE-1: `still` asks `standingOf`, the receiving record passes `requireOneTotal`, both records pass the credit limit; LINES-FOLLOW-1: lowering, putting back and choosing are refused on a covered or billed line; RENT-STOPS-1: the freight waits for the real return, not the stopped rent; the undo of a list that holds a collection; CLOCKS-1: the time key stands after the total's; 278: a link set later may be the one a line waits for; the two staff functions from the last text on the tip.
- RENT-STOPS-1 is BUILT at 91f158e2e since you joined it: merge it once more (its record and one type in billing-quote.ts, nothing else).

STAGE-BILLS-1 ACCEPT cd35628c0 (review ff2cfffd8): JOIN IT NOW, the last of the seven; its lane writes two small cures (J1 undo asks by the bill lines the press made; J2 the withheld part) on its own branch meanwhile: merge them behind it. MONEY, read the review's join section first, both sides change these:
- `press-steps.ts`: your `whatStays` would refuse EVERY undo of this piece, because "Bill costs" leaves a receipt and has no `acts`: pass over only the steps that `draftsOf` takes back. `keysOfTakeBack` also names the draft lines and their bills.
- `unbilled-lines-read.ts`: 279's `lines()` drops `waits` when a line has no item yet. `credit-limit-kept.ts`: keep both `marked` and `moved`. `docgen-bill.ts` and the gateway: keep both `nothingLeft` and `onDraft`. `step-locks.ts`, `record-follows-host.ts`: 279's order, keys sorted with `billKeyOrder`.
- Migration 0348 becomes 0362, both staff functions from 0361's text plus `kind=rules`. Operation reader 267, surface reader 259, shards behind your highest.
- Nine joined tests are owed, listed in the review; none may be left out.
After it: the last push `merge(BATCH-279): all pieces joined`, then the quick checks. BATCH-280 and BATCH-281 wait for this tip.
