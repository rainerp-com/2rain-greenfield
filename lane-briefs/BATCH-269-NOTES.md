# BATCH 269, notes for its joining lane. Base: main b2e761bc9
Order: SMALL-FIXES-269, PREPAID-SPREAD-1, LINK-DAYS-1, WHOLE-SHOPS-1, then SALES-TAX-T1, T2, T3A if they are JOIN NOW in time.
## SMALL-FIXES-269: JOIN NOW at 0dfd6c1b2. No migration.
## PREPAID-SPREAD-1: JOIN NOW at d68c44e4c or later. Code accepted; the lane is on its last gates. A later head is welcome if `git diff d68c44e4c..<head> -- packages apps db` is empty; otherwise take d68c44e4c and say so.
Reader 219. ADR-0093 paragraph 4 gets one sentence: costs paid ahead are split in EQUAL months (333.33, 333.33, 333.34), income by days.
## LINK-DAYS-1: JOIN NOW at b74577062 or later, same rule with b74577062. Reader 219 clashes with PREPAID: the next free one.
`staff_part_waits` is restated by PREPAID and LINK-DAYS: ONE merged final text in the later migration, every clause of both and of main, checked clause by clause; the same for the worker's `onNoForm` list. Run both "closed for a signed-in owner" tests and their controls on the joined tree.
## WHOLE-SHOPS-1: JOIN NOW at 5dd12ef59, after the three above (its journeys then run on the joined tree). You also do, from its review:
1. Its record says plainly: hireClock also moves "today" in 16 ledger functions, the posting-date guard and the trial balance; stock dates over 33 days are not proven; two ids are copied by hand; the bill is "ready to bill" and a person presses.
2. Appliance test, about line 267: press "Bill lines" again and expect no second draft.
3. Rental journey: `waitToDecide(t, f, 2)` before `linkOwnContact`.
4. The stock control that proves little is reworded or replaced, as the review says.
5. The unused `customize` option of visitCompany goes.
6. A control for the 1,000.00 taken off the last invoice; the signed-price gap stands in the record's Answer.
## JOIN REVIEW: ACCEPT at ba06c2b80 (claude/review-BATCH-269). PR 371 is open; its first full run goes on.
Your record names: the red and restored run of the new 1,000.00 control and of the four closed-part controls on the joined tree; the measured time of the appliance journey (its tag says 1,000 s, the packer refuses above 1,068 s: if it is above 900 s, split the file, never raise the limit).
## PUSHES: every push to this branch cancels the full run on GitHub (the first one was lost at 248 green, 0 red). From now on keep your merges and corrections LOCAL (commit often) and push ONCE, when T2 is in or at 23:45Z without it. Exception: your machine is about to end.
## PREPAID-SPREAD-1 again: take efab57ea4 (BUILT; record, tests and controls only).
## LINK-DAYS-1 again: take 249c73681 or later as well (only its control file changed: two controls without a doubled dollar sign). Keep your renumbered file names in it.
## SALES-TAX-T1: JOIN NOW at fecad92b8 (ACCEPT, round 2)
Its 0294 becomes 0296 by hand (or renumber-migrations.mjs with THIS branch as base, never origin/main). Never replace a bare "0294": PREPAID-SPREAD-1 and DEFERRED-REVENUE-1 name 0294_prepaid_costs. 70 controls in SALES-TAX-T1, TAX-EVIDENCE-1-s1, TAX-2 and ACCOUNTING-1-s1a-ii move with it.
Conflicts: ci.yml shard lists (take this branch's, then repack: tax-settings.test.ts says postgres-355, which holds two files already); CLASSIFIED in expected-red-live-target.test.ts (let the count decide, about 2053).
Merges in silence, read by hand: ledger-capability-executor.ts (both the ACCOUNT_PUT and the RECOGNITION_RUN changes), merge-points-at.test.ts (NO_RECORD), tax-catalog.test.ts (shard line), db/schema.snapshot.json (made anew; 344 tables).
Then run on the joined tree: the tax PostgreSQL files, T1's controls, ledger-recognition and prepaid-costs. Push `merge(BATCH-269): SALES-TAX-T1 fecad92b8`.
## SALES-TAX-T2 and T3A: NOT in this batch, both go into BATCH-270. DECIDED 23:00Z: BATCH-269 IS CLOSED at 170bca64a plus your corrections.
Join review of T1: ACCEPT at 170bca64a.
## THE LAST STEP, without disturbing the full run that tests the newest head of packet/BATCH-269 now
1. DO NOT PUSH to packet/BATCH-269 any more. Push your last commits (PREPAID efab57ea4 and LINK-DAYS 249c73681 if they are not in, the record docs/execution/packets/BATCH-269.md, line 4 `CI tier: pending full`) to the branch `packet/BATCH-269-final`. Merge that branch first (it holds 66f1afd12: the robot test of tax_granted, red on GitHub). Only documents may change between 66f1afd12 and your last commit; if one must, say so in the commit title.
2. The record names the runs on the joined tree of: the new 1,000.00 control, the four closed-part controls, as many of T1's 70 moved ones as your time allows (list which; the orchestrator runs the rest on GitHub).
3. Finish with `docs(BATCH-269): record BUILT` on that branch, by 23:40Z.


23:4xZ: `packet/BATCH-269-final` now also holds LINK-DAYS-1 72295d82d (two controls corrected, tests and evidence only), merged by the orchestrator as 32059d91d. Fetch and merge that branch before your last push; leave these two files as they are; besides them only documents may change. What is still missing is the record: docs/execution/packets/BATCH-269.md, last commit titled `docs(BATCH-269): record BUILT`. Push it as soon as it is written: the merge waits for it.
