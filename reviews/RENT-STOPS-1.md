Verdict: ACCEPT
212e007a63c27b6b7df2e335c594ad4cba6f57bb

Second read: only the difference since 05627f515 (REVISE there, bde0d959d). Reading only (git show, diff, grep); nothing was run. Examples: 30.00 a day, out on day 0.

## The four points
1. **A planned stop is never lost: cured.** `booking_stop_taken_off` is the one question (taken off by a return or by a collection); `booking_stop_passed` asks it too, and only where no collection still stands before that stop. Collection taken back first, then the return taken back or moved to day 14: 330.00, both tested, one control.
2. **The page prices what is billed: cured.** The read gives the stop that was taken off (`off`), the review names it and prices with it: 330.00 while the unit is out and once it is back, for the undo and for "collected on day 12"; "collected on day 9" stays 270.00 and says nothing of a stop that counts again. The bill is the same 330.00.
3. **A mistake can always be taken back: cured.** A stop comes back only where no stop recorded since stands: 210.00 for the collection, the return taken back and the return moved to day 13. If that later stop is taken back too: 330.00.
4. **Another company: cured.** `booking_places` returns the company of the hire and the right is asked there, else "With the customer"; tested, one control.

**One moment:** `north_star_internal.booking_charge_ended(booking)`: stopped, else collected, else back; a planned stop gives its day to come; null while the charge goes on. A stop after which the charge went on again does not count. Right for the ruling on included hours.

**Does a cure break anything?** Not for a company without the choice: the new `booking_stop_passed` answers as 0293 did in every state it can reach. Locks, rights and migrations are otherwise untouched; `booking_stop_passed` is replaced by its own signature, so the grants stay.

## Filed (no round; small, best taken at the join)
- **A sentence, not an amount:** planned day 11, collected on day 8, then a stop entered for day 7. Undoing the collection reads "The charge was to stop on day 11 ... It counts again", though the stop of day 7 stands and day 11 stays off. The price beside it is right (210.00). Cure in `momentReview`: `again` for a collection only where no stop stands; then the older sentence, "The charge still stopped on", is said.
- **Old planned stops:** the question looks at the whole booking. (a) Where the hand-over itself was taken back after a collection and the unit went out again later, for example on day 12, a stop planned for day 11 of the first time is offered again; it lies before the use, so undoing a later mistaken collection or return is refused. (b) Two planned stops taken off one after the other can both come back and overlap: refused. Both need five or more corrections on one booking, and no wrong amount is billed unseen. Cure: only the one taken off last, and not before the hand-over that stands.
- 75 of 134 neighbour files have run; the 58 re-pointed controls are validated, not run. The full run of the batch decides.
- The button makes no second job after a done one (ruling (d)); the page says so.

## Join notes: merges without a conflict and is wrong
- **277 and 278, database:** 0348 to 0353 are taken there, so this one goes behind them. `staff_member_closed_part` and `staff_part_waits` here are 0347 whole: run last as they are, they silently open again what 0348, 0349, 0350 and 0352 of 277 closed for a signed-in owner. Take the newest text and add the three marked lines. The same between every 279 piece that restates them (STAGE-BILLS-1, LINES-FOLLOW-1, LINES-MOVE-1, FACTS-OF-DATES-1).
- **Readers:** 256 is the bill price in 277, 257 to 261 are taken in 277 and 278; CLOCKS-1, STAGE-BILLS-1, LINES-FOLLOW-1 and FACTS-OF-DATES-1 say 256 too. With one number for two things an older runtime would accept a release it cannot read.
- **LOST-SAYS-1 (278), money:** it makes the undo of a list work and refuses what has no way back, but its question skips every step with `acts` (`!step.acts` in `whatStays`). "Picked up" with this piece's step `collect` would be undone, the collection would stand, and the charge would stay ended without a word: collected day 9 by mistake, home day 14, 150.00 not billed. `collect` belongs among the steps it names, or it takes the collection back too.
- **LOST-SAYS-1, gateway:** the new branch for "done already" (`own.input === null`) must take its `stepName`, or two steps read "A step".
- **KIND-COUNT-1 (277):** one that is on its way back must stay counted as out there; a test with one collected unit of a kind, 0 free, then 1 after the return.
- **LINK-SET-LATER-S3 (278):** rewrites the frame of a press with followers; `dayOfOwnStop` sits inside `pressed`, so it holds. Prove the hand-pressed button once more after the join.
- **FACTS-OF-DATES-1:** its months, weeks and days run from hand-over to return and leave stops out, and it says the join changes that. Out on 3 June, stopped on 10 July, home on 20 July: 264 hours allowed, but the charge ended on 10 July. Ruled: until the charge ended. The join calls `booking_charge_ended` for the end of `booking_moments_for_records`, for the last booking that stands, and writes the figure as a test: 3 June to 10 July, not 20 July.
- **STAGE-BILLS-1:** "waits until all is back" must go on meaning the return, not the collection; as it reads the booking's state, it does. One test.
- **LINES-MOVE-1, LINES-FOLLOW-1, CLOCKS-1, SHOP-PLAN-2:** no rule of theirs meets this; a booked line is refused there. Only the frame of `record-follows-press.ts` and the lists meet.
- **Lists:** shards 675 to 682 and the count of classified controls (2364) are taken by others as well.
