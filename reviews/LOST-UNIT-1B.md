Verdict: ACCEPT
e48c1aab91fc180395f88b008c16a4ddb4b16268

Round 3, against round 2 (b6dfef17a02b1229e72294b427f94d75351279b7) and round 1 (81e287370). The full text of both is in
the earlier versions of this file. All of this comes from reading the code. Nothing was run. The branch has a later
commit, 1ca861e6b3, which changes only the evidence file; I stayed on e48c1aab91.

# Round 3

## Counts for this round
- Money or stock faults: 1, not blocking (it was there in round 2 and I missed it).
- Other blocking faults: 0.
- Smaller points: 6 (4 left from earlier rounds, 2 came with the repair).

The three money faults of round 2 are repaired, each with a test on the amounts asked for and a control. The one money
fault left needs an order priced by its own dates that also books something nobody hands over. It doubles nothing, and
the total it ends at is the rent up to the loss, so I do not block on it. It is a small correction and worth making.

## Money or stock fault, not blocking
**R3-1. A booking that nobody hands over (a "scheduled" role, such as an operator) counts while it runs and is
forgotten once it is over.** db/migrations/0294_lost_unit.sql:715-724, `booking_others_until`.
- The function means to count such a booking until its end (line 720), but only in the state 'confirmed'. When its hours
  are over the engine sets it to 'completed' (0059, `booking_finalize_due`), and that state is not in the list (line 724).
- Example: 100.00 a day by the order's dates, billed every seven days, agreed for 10 days, operator booked for days 1 to
  8, loader lost on day 5 and reported during day 8. The page says the price goes on, and week one is billed: 700.00.
  Once day 8 is over the end jumps back to day 5: 500.00 is owed, and the page calls 200.00 too much. By the record's own
  rule ("ends with the last of them") it is 800.00.
- Fix: treat 'completed' like a past 'confirmed' one, in both lines.
- Test: the example, asked before and after the operator's hours are over: the same end both times.

## The points of round 2
| Point | Now | Where, and my own calculation |
|---|---|---|
| R2-1 rent in advance | done | arrears.ts:423 ends the agreed time at the loss. 900.00 for 30 days, lost on day 10: 10/30 = 300.00. Invoiced before: 900.00 stays, 600.00 named with its number, nothing netted. Lost on day 40: 900.00 + 300.00 |
| R2-2 other unit back early | done | the time ends at the later of the loss and the last return: spare back on day 3, lost on day 5: 500.00; spare back on day 8: 800.00. "Goes on" is said only while something is out or to come |
| R2-3 minimum of an ended month | done | quote.ts:751 (`floorOf`): 25.00 a day, at least 1,000.00 a month, 10 days into month two: 1,000.00 + 250.00 = 1,250.00 |
| Smaller 1, two invoices refused | left | unchanged; the record now says so, and that no ordinary case reaches it |
| Smaller 2, Gates | not done | still only the word "GATES" beside "gates green in lane" |
| Smaller 3, tax and second company | in part | see points 2 and 3 below |
| Smaller 4, exchanged unit | done | billing-corrected.ts:131: 400.00 billed, 300.00 owed, "CAD 100.00 too much" is named; only a price that differs by unit still says compare by hand |
| Smaller 5, lost before the agreed start | left | refused with what to change; acceptable |
| Smaller 6, undo after a restore | done | the steps are read from the release of the press, no longer from the transaction number |

## Worked out by hand
- **Lost on the day itself:** out ten days ago at 09:00, read at 10:01: 11 started days, 400.00 + 4 x 100.00 = 800.00, the
  same after a 70-second wait. The page names the hour.
- **Days later:** lost three days ago: 7 days 15 hours, 500.00; with delivery and replacement 11,825.00; cost 9,400.00.
- **Minimum term:** 14 days at least, lost after 7 days 15 hours: 500.00, and the page says the minimum is not charged. A
  minimum duration that had already ended by the loss stays, which is right.
- **Order over by its dates before the loss:** agreed for 4 days at 100.00, lost on day 7: 400.00, with its minimum.
- **Draft already standing:** 400.00 appears once; the replaced line goes, a person's own line stays.
- **Billed past the loss:** 700.00 issued for the week, lost on the third day: 300.00 owed, 400.00 named, not netted.
- **Undo, then report again:** first invoice void; the second is 11,300.00 + 200.00 + 25.00 = 11,525.00; cost out again at
  9,400.00.

## Smaller points
1. Left: the Gates section is empty, so nothing in the record backs "gates green in lane".
2. Left, now explained: Customize offers "bill lines" on no taxed invoice (document-generation-draft.ts:1129, the same on
   main). A company that taxes its invoices therefore cannot compose "Bill losses" with the form, although settled 3
   expects the tax code of the rent. The packet did not cause this, but the owner should know before relying on it.
3. Left: the test for another company only asks with a company that does not exist.
4. Left: the refusal where charges and losses stand on two invoices.
5. Came with the repair: at this commit five controls expect words that are not what is seen when they break. The later
   commit 1ca861e6b3 corrects the five texts only, so take that commit too.
6. Came with the repair: for a price by the order's dates, the page can say "charged until the end of that day" or "until
   then" although the order was over earlier and is charged only to its agreed end. The amount shown is right.

## Shared code, guards and tests
- New `pressed_steps` runs with the owner's database rights and is open to the runtime. It reads only the caller's own
  company space (`ledger_release_projection` binds tenant and environment) and returns step names only. It is no new right
  for a person.
- The changes in the billing calculation act only when a loss is recorded (`noMinimum`); without one, `floorOf` asks the
  same as before. Other designs are not changed.
- No older test was made weaker. The re-pointed controls BILL-AT-CAP-1 and BILLING-1 still break the same thing. The
  dates cases now use a plain 100.00 a day, which is stricter about the end than the weekly price was.

## Not verified
- Nothing was run: no tests, controls, build, browser or CI. Full CI still has to pass.
- Deposits, a rule that gives unused time back, and the words for a later booking the person may not see.
