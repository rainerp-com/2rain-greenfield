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
