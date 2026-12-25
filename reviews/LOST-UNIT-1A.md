Verdict: ACCEPT
6146bf3d82016421cff7b3b69e2ee2d957c0e49a

# Round 3 (this SHA)

Read only; nothing was run. Diff read: 20cbac50ef to 6146bf3d82 (nothing later on the branch). Migration 0294 and the schema
snapshot did not change in it. Rates used below: 100.00 a day, 500.00 a week; replacement price 2,000.00.

## The points of round 2

- M5 done. billing-generate.ts (afterLoss) now measures what stands billed above the rent until the loss, and loss-report.ts:1326
  names every issued invoice of that price rule, whatever its period. Minimum 14 days, 1 to 8 December issued at 1,000.00, lost
  9 December: 9 days, 700.00 owed; the page names the invoice and 300.00 too much, and says nothing of "not charged" (1,000 - 700 = 300 the
  minimum adds, less 300 billed above = 0). Lost 3 December: 300.00 owed, 700.00 too much, one sentence. On a draft: 700.00 is issued
  and "it would add 300.00, not charged" is true. A minimum in money goes the same way.
- M6 done. quote.ts (untilLoss) asks the end of the minimum from the window in which the price counts it (durationEnd, taken out of
  durationFloor with the same arithmetic). Agreed 1, out 3, lost 6 December, five days: they end on 8 December, so 400.00, and the page says
  100.00 is not charged. Under windows of the calendar the minimum counts from the window, as the engine prices it.
- O6 done for a rule by agreed dates and one that charges from the agreed start: reported with no rent; 500.00 on a draft is withdrawn, 500.00
  already issued is named as too much. Refused in words that say what to change: a price with a fee or meter, and the choice
  "ask for the start to be changed first". That is a fair reading of the owner's own choice; see M7 for one hole in it.

## Blocking

None.

## Not blocking, MONEY OR STOCK

M7. Under "Ask for the start to be changed first" (what a price rule has when nothing is chosen) the outcome depends on the day of the press.
readServiceUseArrearsCycle (billing-quote.ts) answers "nothing due" before the agreed start is reached, so the refusal is never asked.
Example: agreed from 12 December, handed over 8 December 09:00, lost 9 December. Pressed 13 December: refused, "change the start"; then
2 days, 200.00, are billed. Pressed 10 December: reported at once without rent, and the page says "No rent is owed until then: its price rule charges
no time before it was lost." That rule does not say so; it leaves it open. A fee rule by use has the same gap.
It does not stay hidden: from 12 December the record's own charge says that the start must be changed. The missing rent was there in earlier
rounds (missed then); the untrue sentence came with the repair.
Fix: with a standing loss, ask serviceUseRefusal and the fee question also before the agreed start; or say in that case that the rent is open.

## Not blocking, OTHER

O7. The "Already billed" part has one fixed heading and ending for every message of the engine. When the engine says something is OWED, they
contradict it. Example: the week of 500.00 is issued and 300.00 of it credited, then lost on day 3: 300.00 owed, 200.00 stands. The
page reads "HI-1 already bills more than the rent ... bill CAD 100.00 by hand ... give the customer a credit note afterwards". Amounts are right.
The ending was there in earlier rounds (missed then); the heading came with the repair. Also: where all rent billed before the agreed start is too
much, the page still says "Rent is charged until the end of" that day beside "costs CAD 0.00".
O8. The record's gate figures are those of round 2; it says the gates of this commit still run. The two new test files and four new
controls have no result in it yet. Write them in before the batch.

## Worked out by hand and right

- Lost today, out 8 December 09:00, pressed 10 December 08:00: 200.00, "until 08:00"; pressed the next day: 300.00, "until the end of" the 10th.
- Minimum one week, lost on day 2: 200.00, pressed early or late. Ran out before the loss: kept.
- Draft of 800.00 by agreed dates, lost on day 3: withdrawn, 300.00 issued. Drafts of a week: the ended one stays an amount, the open one is cut.
- Rent billed past the loss: 500.00 issued, lost on day 3: 200.00 named, not netted. In advance: the same.
- Undo: invoice void, slip put back at its cents, booking open, drafts stale again; report again: same amounts, one new slip. A voided invoice
  is not named the second time (released lines are left out).
- A price changed in the middle of a hire: the component without its minimum goes into that calculation too, and into earlier periods.
- Other companies: untilLoss, floorIn, chargedComponents and endedBeforeStart return the old value unless a report stands. Without one,
  dates in the wrong order are refused as before (tested). No right, role, posting, lock or SQL changed in this round.
- Guards: only the additions of round 1 in the five restated functions; the trigger stands.
- Tests: none weaker. Controls: every text in 0294 is found once; the three older entries that changed only got one more
  test that must turn red. Every shard number of the CI list is still there, with 365 and 366 added.

## Not verified

- No test, control, browser, snapshot or type check was run. M7 and O7 are worked out from the code.
- A rule that gives unused paid time back together with a loss; a due date typed on a draft that the press takes over; lock order under load.
- The merge gap the record names (a lost unit merged into another can be booked): known, not counted.

## Count, round 3 only

Money or stock: 0 blocking, 1 not blocking (M7: missed earlier, its sentence came with the repair).
Other: 0 blocking, 2 not blocking (O7: missed earlier, its heading came with the repair; O8: new this round).

# Round 2 (20cbac50ef7cec67235e80a488914c2a696c9f2f), REVISE, in short

Money or stock: 1 blocking (M5, a minimum already billed was called "not charged"), 1 not blocking (M6, a minimum counted from the
agreed start). Other: 0 blocking, 1 not blocking (O6, lost before the agreed start). M1 to M4 and O1 to O5 were found done.

# Round 1 (280d8d92ebdbfba979c4cbaed50006ecd47cd8cb), REVISE, in short

Money or stock: 3 blocking (M1 the commit guard booking_stock_paired dropped; M2 a minimum charged after the loss; M3 a draft under a
rule by agreed dates issued whole), 1 not blocking (M4 the loss of today). Other: 0 blocking, 5 not blocking (O1 a broken
sentence; O2 sight of cost; O3 four older controls without text; O4 one read for every record; O5 proofs missing).

In round 1, by accident, a search showed one line of the orchestrator's notes saying that hidden examples exist and how many. No example,
and nothing of any other packet, was opened. In rounds 2 and 3 nothing of the kind was seen.
