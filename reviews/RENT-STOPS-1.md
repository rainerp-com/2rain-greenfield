Verdict: REVISE
05627f5159c868d1735a4ea84fcb629d66c75097

Code review, reading only (git show, diff, grep); nothing was run. The figures below are worked out from the code. Examples: 30.00 a day, out on day 0.

The base is right: one meaning of when a charge ends, the union of the stretches, the same bill to the cent for a company without the choice. My design blockers B1 to B4 and rulings (a) to (k) are kept, (d) in part as the record says. Four points remain. Three are small and sit around the planned stop that a collection takes off; the fourth is company separation.

## Blocking
**1. A planned stop is lost when the collection is taken back before the return (money, silent).**
Stop planned for day 11. The driver books the wrong hire: collected on day 8, back on day 10. The office takes back the collection first (the page offers it: the last of the two moments), then the return. The unit really comes home on day 14.
- `booking_correct_moment` puts the stop back only where it lies before the return (`x.effective_start<until`, and until = day 10), so it stays off.
- Then `correctActuals takeBack` asks `booking_stop_passed`, which wants a use written in the same booking revision as the stop was taken off. A collection writes no use, so the answer is no.
- Billed 14 days, 420.00, instead of 330.00: 90.00 too much, and nothing says so. In the other order (return first, tested) it is 330.00. The same loss where the return is moved from day 10 to day 14 instead.
- Cure: a stop that a collection took off, where that collection stands no more, counts as taken off by the return too; both the take-back and the corrected return then find it.

**2. The page tells a wrong amount before the yes (money).**
Stop planned for day 11, collected on day 8, home on day 14. "The stop or collection never happened": the database puts day 11 back, so the bill is 330.00. `momentReview` and `putRight` (`billing-quote.ts`) know only the pauses that stand, so the page says "Time is charged until it came back" and prices 14 days, 420.00. The same with "Correct when it was collected" to day 12: it reads 360.00, billed 330.00. While the unit is still out the price at the agreed end is wrong the same way. Down time that the collection ended is priced to the return too, not to the stop that comes back.
- For a corrected return this is solved already (`last.stop` in `booking-correction-review.ts`: "It counts again").
- Cure: the read of the pauses gives the stop that the collection took off; the review says that it counts again and prices with it, as there.

**3. A collection booked by mistake cannot be taken back (booking, dead end).**
Stop planned for day 11, collected on day 8 by mistake. The office hears that the customer called on day 7 and records that stop (allowed, your ruling "heard of after it"). Now the collection is taken back: day 11 is put back beside the open stop of day 7, two stretches of one reason overlap, `booking.inconsistentTimeline`. The page takes back only the last moment, the collection, so there is no way out: no exchange, no "Charge again", and the unit reads "On its way back" while the customer has it. After the return it is refused as well.
- The new late entry opens the same at the return: planned day 11, back on day 8 by mistake, stop of day 7 entered after it; taking the return back, or moving it to day 13, is refused. There the way round exists (undo the stop first), but nobody names it.
- Cure, one condition in all three places: a stop comes back only where no other stop stands.

**4. Another company's collection is told on a shared unit (company separation).**
Unit types may be shared by two companies; only what books must belong to one. Company B rents out the shared "Loader 7" and it is collected on day 9 at 15:00. A person of company A, who may read A's hires and not B's, opens the unit: "On its way back since ..., 15:00". `bookingPlacesRead.maySee` asks the right to the bookings for the company of the page, not for the company of the hire; `booking_places` does not return that company. On the same page "Who has it now" hides name and time exactly there, and the file's own header promises it. The unit list and the unit's page both do it.
- Cure: `booking_places` returns the company of the hire; "on its way" and "since" only where the person may read bookings in that company, else the plain "With the customer".

## Checked, in order
- **Money:** weeks, 28 days, calendar month, clock change, readings, a last bill already issued, more to bill and credit owed, billed ahead refused beside "collected" in both orders of Customize, loss before the collection refused. Early price on day 21, deposit and exchange go through the same union; nothing special needed. Nothing is billed twice.
- **Unit:** stays `inUse` until Return; swap, "Charge again" and a second collection are refused; neither moment moves stock; hand-over taken back voids both.
- **Locks:** a booking press with a follower takes diaries, company, series, rows; the driver's step takes the diary of the linked hire's unit before its rows. No circle found. A press sent again answers from its receipt.
- **Rights:** Collected asks Return, corrections ask the right that exists; assistant refused where a job would move; both Customize walls closed. No new role, permission, ledger role, account or tax rule.
- **Older hires and releases:** no such stretch, same answers; choice taken off while one is on the truck is tested; the reader floor stands also for a rule by the stop.

## Join notes: merges without a conflict and is wrong
- **277 and 278, database:** 0348 to 0353 are taken there, so this one goes behind them. `staff_member_closed_part` and `staff_part_waits` here are 0347 whole: run last as they are, they silently open again what 0348, 0349, 0350 and 0352 of 277 closed for a signed-in owner. Take the newest text and add the three marked lines. The same between every 279 piece that restates them (STAGE-BILLS-1, LINES-FOLLOW-1, LINES-MOVE-1, FACTS-OF-DATES-1).
- **Readers:** 256 is the bill price in 277, 257 to 261 are taken in 277 and 278; CLOCKS-1, STAGE-BILLS-1, LINES-FOLLOW-1 and FACTS-OF-DATES-1 say 256 too. With one number for two things an older runtime would accept a release it cannot read.
- **LOST-SAYS-1 (278), money:** it makes the undo of a list work and refuses what has no way back, but its question skips every step with `acts` (`!step.acts` in `whatStays`). "Picked up" with this piece's step `collect` would be undone, the collection would stand, and the charge would stay ended without a word: collected day 9 by mistake, home day 14, 150.00 not billed. `collect` belongs among the steps it names, or it takes the collection back too.
- **LOST-SAYS-1, gateway:** the new branch for "done already" (`own.input === null`) must take its `stepName`, or two steps read "A step".
- **KIND-COUNT-1 (277):** one that is on its way back must stay counted as out there; a test with one collected unit of a kind, 0 free, then 1 after the return.
- **LINK-SET-LATER-S3 (278):** rewrites the frame of a press with followers; `dayOfOwnStop` sits inside `pressed`, so it holds. Prove the hand-pressed button once more after the join.
- **FACTS-OF-DATES-1:** its months, weeks and days run from hand-over to return and leave stops out, and it says the join changes that. Out on 3 June, stopped on 10 July, home on 20 July: 264 hours allowed, but the charge ended on 10 July. Decide it once (I advise: to the moment the charge ended, named so) and write the figure as a test.
- **STAGE-BILLS-1:** "waits until all is back" must go on meaning the return, not the collection; as it reads the booking's state, it does. One test.
- **LINES-MOVE-1, LINES-FOLLOW-1, CLOCKS-1, SHOP-PLAN-2:** no rule of theirs meets this; a booked line is refused there. Only the frame of `record-follows-press.ts` and the lists meet.
- **Lists:** shards 675 to 682 and the count of classified controls (2364) are taken by others as well.

## Tests owed (figures by hand)
1. Planned day 11, collected 8, back 10; collection taken back, then the return, home on 14: 330.00. The same with the return moved to 14.
2. The page of both corrections names 330.00 and the stop that counts again, before the return and after it; the bill is the same figure.
3. Planned day 11, collected 8, stop entered for 7, collection taken back: goes through, 210.00. The same after a return on day 8 that is taken back, and moved to 13.
4. A unit shared by two companies: A reads "With the customer" while B's is on its way.
5. After the join: undo of a driver's action with `collect`.

## Filed
- The neighbours that ran out of time (44 of 134 run) and the 58 re-pointed controls are proven only by the full run of the batch.
- The button cannot make a second job after a done one (ruling (d)); said on the page, accepted for now.
- An order of three moves (collected moved past the planned stop, then back) asks to correct the stop first; the sentence helps enough.
