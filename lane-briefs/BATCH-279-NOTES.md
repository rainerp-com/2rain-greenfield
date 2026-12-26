# BATCH-279: what the join must watch (grows with each review)
## SHOP-PLAN-2 with CLOCKS-1
1. CLOCKS-1 adds running time in the same function (`readWorkPlan`): ends move, and a forgotten clock makes written dates "no longer fit". Work with a running clock HAS BEGUN: its start is neither compared nor written. Test: a clock that runs since Monday, plan read on Tuesday, the start stays Monday.
2. SHOP-PLAN-2's sentence on running clocks becomes untrue: correct it.
3. `company-rule-pins.json` and `staff-kind-fields.json` are made again; never pick one side.
4. Reader 248 and shard 675 are provisional.
5. SHOP-PLAN-2, second read: keep `clocking` and the order "unseen first, then the stage" in `readWorkPlan`; run the begun-work test again on the joined text; add a test of `clockedBy` with two running clocks. Page reader 248 and shards 675, 676 are provisional.
