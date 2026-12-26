# BATCH-279: what the join must watch (grows with each review)
## SHOP-PLAN-2 with CLOCKS-1
1. CLOCKS-1 adds running time in the same function (`readWorkPlan`): ends move, and a forgotten clock makes written dates "no longer fit". Work with a running clock HAS BEGUN: its start is neither compared nor written. Test: a clock that runs since Monday, plan read on Tuesday, the start stays Monday.
2. SHOP-PLAN-2's sentence on running clocks becomes untrue: correct it.
3. `company-rule-pins.json` and `staff-kind-fields.json` are made again; never pick one side.
4. Reader 248 and shard 675 are provisional.
5. SHOP-PLAN-2, second read: keep `clocking` and the order "unseen first, then the stage" in `readWorkPlan`; run the begun-work test again on the joined text; add a test of `clockedBy` with two running clocks. Page reader 248 and shards 675, 676 are provisional.

## FACTS-OF-DATES-1 (REVISE at 3b8c2ea82, two small points in its lane)
Merges WITHOUT a conflict and is wrong:
1. Migrations 0348 and 0349 are taken by 277 and 278, 0348 also by RENT-STOPS-1 and CLOCKS-1: next free numbers.
2. `staff_member_closed_part` and `staff_part_waits` are stated again here, in 278 and in RENT-STOPS-1. The last text wins and drops the others' rows: ONE last file holds every row of all of them. Test each row.
3. Operation reader 256 is claimed four times: take the next above 278's. Query reader 256 is free, look at the tip.
4. RENT-STOPS-1: "booking time" stays "out to back" unless its text is changed on purpose; say which in the record.
5. 278 lets more links be set later: run the customer / ourselves test that way too.

## CLOCKS-1 (ACCEPTED at 9c6f98df5)
Merges WITHOUT a conflict and is wrong:
1. Migration 0348 (277, 278, FACTS-OF-DATES-1, LINES-MOVE-1 and STAGE-BILLS-1 have it too): next free number; the controls that point at its text move with it.
2. Operation reader 256: the next one above the tip.
3. MONEY, silent: with LINK-START-1 (277) `selfPricedBy` needs three steps or named work is charged with nobody pricing it: (a) in `starts`, ask each place in the rule's `next` as `otherwise` is asked; (b) in the loop, a rule that fills a link adds it to `links` too, not only to `given`; (c) skip rules with `suggest: true`. Four tests: the item from the job, then the price from the item; the same with a price list; an item only suggested (allowed); a price whose second place is the job.
4. `time_running_for_records.seconds` leaves out forgotten clocks now: "has begun" of SHOP-PLAN-2 asks `clocks > 0`, and "not seen" comes before the running seconds are added.
5. A later statement of the three time functions starts from this text. Remake pins, staff kinds, part pairs and the schema picture on the joined text; shards 675 and 676 are claimed several times.

STAGE-BILLS-1 states `staff_member_closed_part` and `staff_part_waits` from 0347: at the join start from the LAST text on the tip (0352 or later), or rows of 277 are lost in silence.
