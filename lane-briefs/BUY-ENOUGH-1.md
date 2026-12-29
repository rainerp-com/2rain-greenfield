YOUR ID: BUY-ENOUGH-1
BUY ENOUGH AND NOT TOO LITTLE: smallest order, pack size, need during delivery, and a spare amount. Short design in the record, no wait. Migration 0465 if any.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

STANDS TODAY: the buying list and the plan of what to make propose what open orders need (packages/canonical-model/src/buying-orders.ts, buying-needs-source.ts, made-plan.ts; packages/postgres-provider/src/buying-orders.ts). Delivery days come from the item and set only the day. Price breaks "from how many" exist. No smallest order, pack size or spare amount.
BUILD in the one engine that proposes, for bought and for made things, reading any types a company told it:
- **Smallest order and pack size** for each supplier and item (else the item): a proposal is rounded up to it, says so ("12 needed, sold in packs of 10, so 20"), and an order a person writes below it is FLAGGED, never refused, unless the company makes it a rule.
- **Need during delivery and spare amount:** what is used in the days until goods can be here, plus a spare amount a person set. The sum is shown line by line: in stock, on the way BY WHEN, promised, needed, spare, proposed. What comes too late does not count as there.
- How much is used each day: from what left stock in a period the company names, said openly; "too little history" is an answer.
- Leave the place for expected need from any dated list (a later lane, DEMAND): one more source of needs with a day, and a second set of numbers beside the real one.
Quantities exact in the item's unit; units converted only where a conversion was declared; places kept apart as the company set it. A person can always choose differently, and the assistant only proposes.
DONE WHEN: a made-up thing with 7 days delivery, 3 used a day, spare 5, pack 10, 8 in stock and 10 that come on day 9 gives the right number, with its sum in words; the same for a thing that is made.

THE ORCHESTRATOR'S READ OF THE DESIGN at c8b06e8a9: go on building, with one correction of the sum.
- **Use and promises are not added.** What was used in the past went out for orders like the ones promised now, so adding both buys twice. For each day looked at, take the LARGER of (a) use a day times the days until then and (b) what is promised and needed for made parts by then; add the spare once. Say in the sum which of the two counted: "3 a day for 7 days is 21; 12 is promised in that time, so 21 counts". This is also the rule the later lane for expected need uses.
- Test: 7 days, 3 a day, spare 5, pack 10, 8 in stock, 10 coming on day 9: with 12 promised by day 7 it proposes 20 (21 + 5 - 8 = 18), with 30 promised it proposes 30 (30 + 5 - 8 = 27). Without use, spare, smallest order and pack nothing changes from today.
- A thing that is only bought for an order (no spare, no use counted by the company) stays as today: use counts only where the company switched it on.


## THE CODE READ, 29 December: REVISE at 37f5a41a0, two faults that buy twice, then the small ones
The whole read: claude/review-BUY-ENOUGH-1-code. The arithmetic is right; what is fed into it is not.
B1. An order the list made is later counted as too late. One draft for a supplier has one expected day, that of its slowest item. Cure: each line has its own day where the day stands on the line; where it stands on the order, one draft for each delivery day, said in the review before the yes. Test: clay 7 days and glaze 30 days from one supplier, sent, and the list then proposes 0 clay.
B2. "What to order" does not see what is being made. Cure: the open and draft jobs go to the one engine there too, as in the plan for made parts; the two pages can never say different numbers for one item. Test: 20 on a job, "missing 0" on both, "on the way" names the job.
RULING on the 2,000: no such wall. A list over more items used in the period works in portions and stays whole, sorted and paged; it never shuts itself and never tells somebody to archive items. The same for the plan of made parts. Show it on 10,000 items, 5,000 of them used, with its time.
The four smaller points of the read, all. The tests it misses: a return, a voided shipment, a move and a count stay out of use; a real person without the right to movements reads "withheld".
NOT YOURS: the 18 to 20 seconds of the two older stock lists; lane LIST-SPEED-1 has them. Push CODE FINAL AGAIN BUY-ENOUGH-1.


## ROUND 2 IS READ at ca9621d9c, 29 December: two cures (claude/review-BUY-ENOUGH-1-code-2)
The bought goods, both lists, two people at once and the 2,000 are cured. Left:
- R1: a job from the plan with a part that has no day is due on the first day it can be ready; what is missing without a day is counted once and never proposed again when the job is opened. The example of the read as a test (7 days, 3 a day, spare 5, 26 there, 30 without a day, 40 on day 40: 49 made, not 58), and the same shape for bought goods.
- R2: the minimum is judged by the corrected figures; where they cannot be known (an open order in another unit) the item stays on the list and is named, as before. Test with use and with spare set.
- Small: a made item's minimum gives the same number on both lists.
- RULING for the join: this packet's `listRows` is the only way to read whole lists; LIST-SPEED-1's wider ask becomes its portion (2,000 in place of 100), never a bound on the whole. Leave that to the join; say in the record what `maximumResultCount` needs.
Push CODE FINAL AGAIN BUY-ENOUGH-1; the same reader looks at R1 and R2 alone.
