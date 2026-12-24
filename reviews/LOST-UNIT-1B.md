Verdict: REVISE
b6dfef17a02b1229e72294b427f94d75351279b7

Round 2, against round 1 (81e287370d72a94c83ca7919ef663ce085d85a5c, whose full text is the earlier version of this
file). All of this comes from reading the code. Nothing was run.

# Round 2

## Counts for this round
- Money or stock faults: 3 (1 was there in round 1 and I missed it; 2 came with the repair).
- Other blocking faults: 0.
- Smaller points: 6 (3 left from round 1, 1 missed in round 1, 2 came with the repair).

The four blocking points of round 1 are repaired, and the ordinary hire is right. The three money faults need a rarer
price rule or an order with two booked units. In each one the amount is wrong, and what the page says does not show it.

## Money or stock faults
**R2-1. Rent billed in advance does not stop at the loss, and nothing says so. Missed in round 1.**
domain/src/billing/arrears.ts:401 keeps the record's agreed end; quote.ts:1038 and 1127 charge every opened period up
to it ("an early end never reduces an opened cycle"). `noMinimum` does not touch this.
- Example: price by the booked unit, 900.00 a month in advance, "keeps the paid period", 30-day month, agreed for the
  whole month, lost on day 10. Up to the loss it is about 300.00 by days. The full 900.00 stays, or is billed now if it
  was not yet. The page says time is charged until the end of day 10 and does not name 600.00 as too much.
- Against rule 2 (rent up to that date) and settled 5 (name the invoice and the amount). The same price by the record's
  own dates does stop, because there the agreed end itself becomes the loss.
- Only a listed rate plan has this timing; the plain price form does not offer it.
- Fix: end the agreed interval at the loss when `noMinimum` is set; what was issued is then named as too much. If the
  paid period is meant to stay, that needs a ruling, and the page must say it with the amount.
- Test: one month in advance, issued, lost on day 10: 600.00 is named with the invoice number; and once not yet billed.

**R2-2. When the other unit of the order came back before the loss, rent by the order's dates runs to the agreed end.
Came with the repair of M2.** 0294_lost_unit.sql:714 (`booking_loss_alone`) counts a returned unit as something that
goes on; billing-quote.ts:1307 (`endOfLosses`) then gives no end.
- Example: 100.00 a day by the order's dates, agreed for 10 days. The spare came back on day 3, the loader was lost on
  day 5, reported on day 12. Nothing is out after day 5, so 500.00 is right; 1,000.00 is billed. In round 1 it was
  500.00. The page says "Something else of this record goes on", which is not true.
- Fix: end at the later of the last loss and the last return of the other roles, once nothing is out or booked.
- Test: spare returned on day 3, unit lost on day 5: 500.00; spare returned on day 8: 800.00.

**R2-3. The minimum of months that ended before the loss is dropped as well. Came with the repair of M3.**
quote.ts:605 takes the minimum out of the whole rule, for every month, not only for the one the loss falls in.
- Example: 25.00 a day, at least 1,000.00 each month. Month one (30 days, 750.00) was billed at 1,000.00. Lost after 10
  days of month two: 1,250.00 is owed in all. The code reckons 750.00 + 250.00 = 1,000.00, so nothing is billed for
  month two: 250.00 too little. Settled 20 stops a minimum from running past the loss; month one ended before it.
- Only a rule with a minimum per month, from a listed rate plan, is hit.
- Fix: drop the minimum only in the period that holds the loss. Test: the example above, issued and not yet issued.

## The points of round 1
| Point | Now | Where, and my own calculation |
|---|---|---|
| M1 undo at price 0.00 | done | press-steps.ts:774: the invoice is found by the Issue step's own receipt; 525.00 void, 9,400.00 back; a payment on it is named; tested |
| M2 one of two units lost | done in part | both out: 1,000.00, right; other one back early: wrong, R2-2 |
| M3 minimum term | done in part | 28 days at 25.00, lost day 10: 250.00, and the page says it; R2-3 remains |
| O1 minute between reading and yes | done | press-steps.ts:271: the moment that was read is used if it is on that day and not in the future |
| O2 undo beside a booking that began | done | 0294:295: only bookings made after the report, or a unit that is out, stop it; tested |
| O3 edited draft | done | billing-generate.ts:2540: 400.00 + 100.00 once, the hand-written 15.00 stays |
| O4 dates rule billed past the loss | done | billing-generate.ts:1163: 400.00 issued, 300.00 owed: 100.00 named with its invoice |
| O5 lock order | done | press-steps.ts:1005: read first, then locked in order, then compared |
| O6 booking that is over but may go out late | done | 0294:806, named and marked; tested |
| O7 amount too much bound by the yes | done | gateway:4286; the record says it has no test |
| O8 a step removed since | done | press-steps.ts:744: refused in words |
| O9 0.00 press repeated | done | answered as before; tested |
| O10 "Found" by hand | done | the page now says to take the report back |
| O11 two invoices refused | not done | gateway:7844 unchanged; I found no ordinary case that still reaches it |
| O12 Gates | not done | the record still holds only the word "GATES" beside "gates green in lane" |

## Worked out by hand
- **Lost on the day itself:** out ten days ago at 09:00, read at 10:01 today. 11 started days: week 400.00 + 4 x 100.00 =
  800.00, plus delivery and replacement. A yes 70 seconds later gives the same. The page names the hour (settled 21).
- **Days later:** lost three days ago: 7 days 15 hours, 400.00 + 100.00 = 500.00. The page says 24:00 of that day.
- **Minimum term:** 14 days at least, lost after 7 days 15 hours: 500.00, and the page says the minimum is not charged.
- **Draft already standing:** its stale rent line is replaced, not added to; 400.00 appears once.
- **Billed past the loss:** 400.00 issued, lost on the third day: 300.00 owed, 100.00 named, nothing netted.
- **Undo, then report again:** first invoice void; second is 11,300.00 + 200.00 + 25.00 = 11,525.00; cost out again at
  9,400.00. Tested, with a second undo after it.

## Smaller points
1. O11, left from round 1.
2. O12, left from round 1: no list of what was run, so nothing in the record backs "gates green in lane".
3. Left from round 1: the replacement line's tax code and a second company have no test (the record now says so).
4. Missed in round 1: for a unit that came by an exchange, rent billed past the loss is not worked out. The page names
   the invoice and says to compare by hand; settled 5 asks for the amount (billing-corrected.ts:128).
5. Came with the repair: a price by the order's dates refuses the report when the unit was lost before the agreed start.
   It says what to change; a hire that went out early and was lost at once is the only case.
6. Came with the repair: the check for removed steps (press-steps.ts:1044) finds the parts of one press by the database's
   internal transaction number. After a restore from a dump, all receipts share one number, and every undo of an older
   press would be refused with "steps were changed". Refused, never wrong.

## Shared code, guards and tests
- `booking_fulfil`: the old hand-over check stays for every other correction; only the take-back of a loss is different.
- The new function is closed to PUBLIC, and there is no new right. Pause rules now ignore losses; no other design changes.
- The three older controls that were re-pointed still break the same thing. No test was made weaker. Thirteen new controls
  match their claims by reading. None covers R2-1 to R2-3.

## Not verified
- Nothing was run: no tests, controls, build, browser or CI.
- Taxed invoices, deposits, a second company, and the words for a later booking the person may not see.
- Whether taking over an emptied draft leaves a receipt that would make a later undo refuse; no case undoes after a draft.
