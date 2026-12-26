Verdict: ACCEPT
5c234d349d17ec2399f4d886119cb6e794738f56
Fifth read: only `b2635504e` to `5c234d349`, the cure of B1 (`8e46dfc98`) as money code. Git texts and figures by hand, nothing was run. The earlier reads stand below.

## Blocking
None. B1 is cured.

## Checked
1. **The three cases, by hand.** The review of a hire that is over now goes on to its last period (`arrears.ts`, `reviewCharges`):
   - 840.00 stands, every 7 days, back after 10 days: 330.00 + 270.00 = 600.00, **240.00** back.
   - 1,550.00 stands, every 7 days, back on 10 July: 620.00 + 270.00 = 890.00, **660.00** back.
   - June freed, 930.00 stands, every 28 days, the same return: **40.00** back.
2. **When is a hire over?** My cure named the service's end; the button asks whether every unit is back. They could differ for a rule that charges to the agreed end, or with a minimum term that still runs. There the time after the return is charged on, and a bill can be issued only for days that have passed, so nothing is over-billed by an early return. For "only until it is returned" both are the same moment. No gap.
3. **Unchanged.** A running hire: the condition is then the one read before. One rhythm: an ended hire is reviewed at its last period already. A period that adds something or comes to zero never enters.
4. **Beside other rules.**
   - *An earlier end entered later:* the amount too much is now that of the whole hire. A rule that gives nothing back by itself still refuses until a credit covers it.
   - *Down time:* its own loop went on to the last period already; the result is the same.
   - *A freed month beside a real over-billing:* the third case.
   - *Prices changed on the way, a minimum charge:* the last period's quote is the whole running total under the same kept prices, the same sum that says whether anything is over-billed.
5. **Never more than billed, never twice.** Each credit is capped by its line less what was credited on it. While a draft credit stands a second press is refused; once it is issued it counts as not billed, the difference is zero, and neither the button nor Generate makes anything more.
6. **Days, digest, end.** At Issue the same review gives the same last period. The loop moves forward through ended periods and stops at the last.
7. **Tests and controls.** The unit test holds the three cases, and 19 return days under five rhythms against the whole price. The PostgreSQL case presses the button: 240.00, then nothing more from Generate. The controls' text stands once. `rc-earlier-bill-freed-under-another-rhythm` runs only its own test. `rc-given-back-by-the-whole-hire` runs the whole unit file, but by reading only its own test goes red (-510 instead of -240).
8. **The rest of the difference.** `result-report.test.ts` takes only ids out before it looks for 777 and 333, and asks for the other shop's id apart: not looser. PARTS-BY-SECTION-1 brings its record only.

## Filed
- The PostgreSQL case does not issue the 240.00 and press again; point 5 says by reading what happens then.

## Still owed before the pull request
Both controls red and restored, `billing-rhythm-ahead`, `batch-275-rhythm` and `result-report` green on this tree, and `result-unmarked-stays` again; what the third read lists and is not done; the record, which still says BUILDING, with this round in it.

---
# Below: the fourth read, as it stood
Verdict then: REVISE
b2635504ed64f315f8c25de09f4dd9115d93e6a4
Fourth read: only the commit `b2635504e`, as money code. Git texts and figures by hand, nothing was run. The earlier reads stand below.

## What I had wrong in the third read
- **"June freed, then every 28 days: 620.00 more" did not hold.** I read that the review starts at the last ended period. It starts at the period the last kept bill reached into: 11 June. 860.00 is less than July's 930.00, so June was never billed again. This commit cures it.
- **The July case does make two bills**, 240.00 and 690.00, also on 1 August. The comment in the test is right; my "one bill" and the filed line about that comment are not.

## Blocking
**B1. With the hire over and really billed too much, the credit is worked out at the wrong period.** `packages/domain/src/billing/arrears.ts:746-759`, used by `unusedTimeOf` (`billing-generate.ts`) and `unused-time-plan.ts`.
The new loop is left out when `overBilledOf` finds a real over-billing. The review then stays at the first period of the new rhythm, and all that this one period costs less than the bills is offered as "paid and not used". Time after that period is forgotten.

| Case (return written down late, as the tests do) | Costs | Stands | Owed back | Credit drafted |
|---|---|---|---|---|
| 90.00 / 330.00 / 840.00; 28 days ahead from 1 June, issued 29 June; then "every 7 days", not ahead; back on 11 June after 10 days | 600.00 | 840.00 | **240.00** | 330.00 - 840.00: **510.00** |
| 930.00 a month from 11 June, both months ahead and issued; then every 7 days; back on 10 July | 890.00 | 1,550.00 | **660.00** | period to 2 July, 650.00: **900.00** |
| the same, June credited and freed; then every 28 days | 890.00 | 930.00 | **40.00** | 860.00 - 930.00: **70.00** |

- The check at Issue asks the same review, so it lets the credit through. The next presses of Generate bill the difference again (270.00, 240.00, 30.00), so the sum comes right only if somebody presses once more on a hire that is over. Until then that money is missing, and the customer holds a wrong credit note.
- It is older than this commit: it came with RHYTHM-CUSTOMER-1, it is not on main, and **I missed it in three reads**. The commit cures the same cause only where nothing is over-billed. The tests miss it because their early returns end inside the first period ("when it is done", or the same number of days).
- The rule "as soon as the 28-day price is reached" has it right already: its loop (`:722`) goes on to the last period, "only the whole service, once it has ended, can say that something has to be given back".

**Cure:** pass on also when the service has ended (`serviceEnd` not after `asOf`), over-billed or not. When no later period is left: not over-billed, `notDue` as now; over-billed, keep the last period's quote. Its shortage is the true one. A hire that still runs and is over-billed stays as it is.
**Tests, red first:** the three rows in `billing-rhythm.test.ts`; the first one also in `billing-rhythm-ahead.test.ts`, with the button: 240.00 given back, and then nothing more to bill. One control on the new condition.

## Checked, and right
1. **No period is passed that should be billed, none billed twice.** A period is passed only when no line of it adds anything. Time is one running total less what stands, so the next period that costs more bills all of the rest. June freed, July 930.00 standing: every 28 days, by the month and once at the end 620.00; through the 15th 140.00 + 480.00; every 7 days 140.00 + 210.00 + 210.00 + 60.00; always 620.00.
2. **Nothing over-billed and no later period:** `notDue`. Before, Generate refused, or told of money "paid and not used" that later time had used. Right.
3. **One rhythm only.** The new code is entered only when a period costs less than what stands and adds nothing. Everything that bills, or comes to zero, runs as before, with the same periods and digests: time billed ahead, minimum charge, deposits, prices changed on the way. Under one rhythm the review of an ended hire is at its last period, so its credit is exact. The 28-day rule with "as soon as its price is reached" does not enter it (`!early`).
4. **Down time.** `laterPeriod` is the old text, word for word in effect. One difference: where nothing is over-billed and no later period is left, the answer is now `notDue` instead of `due` with `waits`; Generate makes nothing of either.
5. **`periodStart`, days and digest.** It moves with the period, as in the two older loops. The 620.00 line is for 11 to 30 June exactly. The first period that adds is the same at Issue as at the draft, so the digest holds.
6. **It ends:** each later period starts at or after the end of the one before, and there are finitely many.
7. **Speed.** The copy and the second calculation are made only for a record whose period costs less than its bills. An ordinary order pays nothing.
8. **Test and control.** Without the condition the unit test reads -70.00 and is red with the declared words. The control's text stands once. The PostgreSQL case now says exactly 620.00 and 930.00, stricter than before.

## Filed
- Freed June billed again through the 15th or every 7 days: the amounts are right, but the first line prints "11 to 30 June" beside 140.00, and the later ones print July days for what is June's money.

## Still owed before the pull request
B1 with its tests, then what the third read lists. The next read is only that change.

---
# Below: the third read, as it stood
Verdict then: ACCEPT
3042aa2e404525e5ce45298f4455132b74343ecc
Third, short read: only what came after `4ada79e3f`. Git texts only, nothing was run. The second and the first read stand below.

## Two corrections of the second read
1. **Two moments I asked for cannot happen.** An invoice for time billed ahead can be issued only once that time has passed (CREDIT-AHEAD-1, `credit-ahead-issue`). So July, billed ahead, cannot be issued and credited before 1 August, and on 8 July it is at most a draft, which comes off when the hire is no longer billed ahead (`billing-rhythm-ahead`). "240.00 on 8 July, then 690.00" after a freed July, and "nothing on 8 July" after a freed June, are therefore no cases. The totals were right. The lane tested the form that can happen; nothing more is owed there.
2. **Point 5 of "Still owed"** is done: 273 and 274 are merged in.

## Blocking
None.

## Checked
1. **No product code.** Outside `docs` and `test` not one file differs from `4ada79e3f`: no migration, no package, no app, no workflow. The four final heads bring, after their accepted commits, only records, manifests and one test (`credit-frees-rules`, already in at the last read).
2. **The merge of main loses nothing.** Its tree is exactly what git makes of both sides, no hand edit. It brings records **and two test files**, not records only: `test/helpers/postgres.ts` and `dependency-boundaries.test.ts` (`2b9e9fda4`). A test database is fetched from the mirror also when the registry cannot be reached: the same digest, never once the image has arrived, never for an error of the database; the test proves both sides. A failed `docker run` now says its last line. Not a loosening.
3. **The joined cases** (`batch-275-rhythm.test.ts`), against figures by hand:
   - July freed, back after nine days of it: exactly 620.00 and 270.00, in all **890.00: asserted**.
   - July freed, then every 28 days: 620.00 stands and all together is **1,550.00: asserted**. How the other 930.00 is split is not asserted. By reading it is one bill, since the review starts at the last period that has ended (`arrears.ts:149`).
   - June freed, then every 28 days: 930.00 stands and all together is **1,550.00**, so 620.00 more: asserted as a sum. A line below zero cannot be drafted (`billing-charge-set.ts:559`), so the sum hides none.
   - **860.00 + 690.00** after a freed June bill, and the void of that credit refused: asserted, pressed twice.
   - By the day: 840.00 + 180.00 + 990.00 = 2,010.00, and 840.00 + 510.00 = 1,350.00 after 37 days (840.00 + 330.00 + 2 x 90.00): asserted, pressed twice.
   - The cases that stood there before are all kept, with the same figures.
4. **Controls.** `clock-fix-credit-waits-in-sql` names `0332_linked_facts_closed.sql`, and its text stands there once. `pbs-margin-without-parts` names one more test it stops; that test exists and holds the figure 578.25. All 127 controls of the five manifests looked at find their text exactly once.
5. **Nothing loosened.** No test, case or control deleted or skipped, no expected figure changed.

## Filed
- The comment in the rhythm test, "240.00, then 690.00", describes bills that are not made there (see correction 1). Wording only.
- PARTS-BY-SECTION-1's record says "migration 0327" again under "How" and "Filed"; its head rightly says 0334. The join took the lane's text back.
- BATCH-275's record still says BUILDING, and does not give the result of the new cases. The suite's estimate (400 s) is older than the third database and the five new cases.

## Still owed before the pull request
1. The announced change of `result-report.test.ts` (ids taken out before the search for 777 and 333), and `result-unmarked-stays` again at the final SHA. It is not in this read.
2. `batch-275-rhythm` green on the final tree, written in the record: this read cannot say that it ran.
3. The runs and controls of the second read's list that are not done yet (points 2 to 4 below), and the record's status.

---
# Below: the second read, as it stood
Verdict then: ACCEPT
4ada79e3f273ff5d2a6d60dff8626f3125c140b9
Second read: all eleven pieces are in, PARTS-BY-SECTION-1 with them (`f17525114`). Only what came after `a1630cc48` was read; git texts only, nothing was run. The first read stands below.

## A correction of the first read
Its "Filed 2" was wrong. PRICE-DAYS-1's two sentences were **already right** in the joined commit `560e15878`: I had quoted the older half of that review. `shareChargeWords` leaves a month out only where live lines cover its own days ("February 1 to 28", not March), and a price charged whole is told as whole ("4-week rate 980.00"). `price-days.test.ts` holds both. **Nothing is to be changed there;** the lane should leave those sentences alone.

## Blocking
None.

## Checked
1. **0334.** `staff_member_closed_part` is 0332's text with exactly one row more, `('guardMove','$.**.throughLines')`; the worker's list says the same four parts. 0334 does not state `staff_part_waits`, so 0332's stays the last text, unchanged. Beside its number, 0334 differs from the accepted migration only by the ten rows of 275 it had to keep. Database picture: 9 new functions, 2 tables and their trigger, no function gone, no other one changed; both tables with forced row security and no grant.
2. **The trigger beside 0330 and 0331.** 0330's later cost still writes all its shares in one statement after the entry, and so does its finish. With marks an entry has one cost line for each record and mark; the trigger adds all of a record's lines, whatever their mark, and divides that sum over the movements. So the sections come to the record's cents, none twice or lost; an undo mirrors the kept parts. 0331 touches none of these functions. The joined test by hand: 1.00 on nine, three gone, 0.33, 0.11 each: frame 20.22, gate 10.11, North 20.22, South 10.11, together 30.33; undone 20.00 and 10.00.
3. **`module-runtime-interpreter.ts`.** Number mode kept at both callers, `verifying` worked out from it (`:12924`). A line is inserted at three places, and each asks `withCostFor` before the numbers and keeps the place after it: the copy (`:2261`, `:2317`), the create (`:3639`, kept by `partsOutKept`), and the lines a press fills in (`:3995`, `:4058`). In the linked move only an existing record is written. Every other changed product file has the piece's own change to the letter, but for the reader, the migration's number and the closed list.
4. **Reader 245** is used once, by this part. A line with stages of its own asks for no newer reader and compiles as before.
5. **`clock-fix-credit-waits-in-sql`** names 0332, which is right: it breaks `staff_part_waits`, and that function's last text is 0332. It must **not** go to 0334 with the closed list. The eight older controls that do break the closed list name 0334. Every changed or new control finds its text exactly once.
6. **Nothing dropped or weakened.** No test or control deleted, no skip. `ci.yml`: only shards 615 to 617; 648 evidence names, each matched by exactly one pattern, 25 at most in one.

## Not there yet
The two joined cases are not in `4ada79e3f`. Figures by hand, for the lane (930.00 a month, out 11 June, back 1 August unless said):
- **Billed ahead, freed, early return:** June 620.00 and July 930.00 billed, July credited whole and freed, back after nine days of July: 270.00, in all 890.00. The same under another rhythm.
- **Calendar-month price freed, then every 28 days:** July freed: 240.00 through 8 July (860.00 - 620.00), then 690.00; in all 1,550.00. June freed instead: nothing is due at 8 July (860.00 is less than the 930.00 that stands), then one bill of 620.00; in all 1,550.00, never a bill below zero.

## Filed
- The joined test of the later cost divides evenly (0.33 over three), so the odd cent is not tried with two marks. By reading: 1.00 over three parts, all gone, is 0.67 and 0.33 by shop and 0.34, 0.33, 0.33 by part. The record stays 1.00; one shop and its parts may differ by a cent, as the piece's review says.
- SMALL-GAPS-275's last head `a6d2d5668` is not joined: only its record, and the control of point 5. Take the record; keep the control at 0332.
- The record still says BUILDING and "Shards @@SH@@" (now 617). The gates of PARTS-BY-SECTION-1 on this tree are not written down.

## Still owed before the pull request
1. The two joined cases above.
2. PostgreSQL on this tree: `parts-by-section*` (5 files, `-both` first), `batch-275-sections`, `-joined`, `-rhythm`, and the list of the first read below; also `cost-plan`, `link-set-later`, `line-host*`, `line-rows`, `record-stays`, `billed-stands`, `stock-cost*`, `stock-finish*`.
3. Unit part 3 whole, `parts-by-section`, `record-facts`, `staff-review-kinds`, `credit-limit`, `merge-points-at`; the full unit, compiler, integration, agent and architecture lists; both database pictures compared with a fresh install; `regen-shared --check`.
4. Controls on GitHub: the 16 of PARTS-BY-SECTION-1 (two never seen red), the eight moved to 0334, SHOP-RESULT-2's 29 older ones, and the rest of the first read's list.
5. `origin/main` merged again if 273 and 274 have landed there (today it is still `1e669d8c2`, contained).

---
# Below: the first read, as it stood
Verdict then: ACCEPT
a1630cc48ca2c0beb64a9014233867c78362c6f5
PARTS-BY-SECTION-1 is not in this read; it comes as a second one. Ten of eleven pieces are.

Join review, read only: git texts, nothing was run. Base: `3fbac7a9d` (the merge base; 2b9e9fda4 is one commit of tests further). `origin/main` is wholly contained.

## Blocking

None. No wrong money, stock, booking, right or data was found where the pieces meet, and no weakened check.

## Checked

1. **Migrations 0327 to 0333.**
   - Each restated function starts from its last earlier text (database pictures of base and join compared, and the texts pairwise, also with 0323 to 0326). 25 routines changed and 31 are new; only `stock_cost_journal` with 8 arguments is gone, replaced by the one with 9. Owner, search_path, security and volatility are the same.
   - 0327, 0328, 0330 and 0333 are the accepted texts to the letter. 0329, 0331 and 0332 differ only by the lines of the pieces before them.
   - `ledger_mark_copied` (0331) holds the three proofs of 0330 and the search by key.
   - `staff_member_closed_part` and `staff_part_waits` (0332) hold the rows of every piece: `mark`, `moments`, `rhythm`, `closingDay`, the ready list, a number by an action, `linkedActive`, `linksAgree`. `staff-review-kinds.ts` says the same. The mark-up, numbering and result kinds cannot be opened there at all.
   - `open_item_freed_lines`: forced row security by tenant and environment, no grant, rows that cannot change. No grant to PUBLIC anywhere.
2. **Conflicts.** Every merge was compared with both sides (generated lists by script). No product line is lost or doubled. Readers, each used by its own part: pages 240 rhythm, 241 started days, 242 ready; operations 240 records apart, 241 goods marks, 242 mark-up, 243 linked record, 244 number by an action. Pages and operations are two families, so the same number in both is right.
3. **Where rules meet, by hand.**
   - 930.00 a month, 11 June to 1 August: 620.00 + 930.00; every 28 days 860.00 + 690.00; through the 15th 155.00 + 915.00 + 480.00; always 1,550.00.
   - Credited and freed: 840.00 back, then 1,020.00 + 990.00 = 2,010.00. The first of two credited, then monthly: at the end of June 1,020.00 - 840.00 = 180.00, then 990.00; again 2,010.00. Billed ahead (June 620.00, July 930.00 credited and freed), back after 9 days of July: 270.00. Time is one running total less what stands, so no rhythm bills a day twice. The void of the credit is refused while its days stand on a new bill.
   - Units and shops: 930.00 + 300.00 + 30.00 = 1,260.00 and 930.00.
   - Mark-up: a line credited and freed no longer counts as on an issued bill (`standsOnIssued` reads live lines only), so its price may be made again and is billed once.
   - "Ready to bill" reads live lines: a freed line is back on the list, one credited without that answer is not.
   - Marks: a credit copies the invoice's; goods keep the one they went with; what comes back copies its movement's.
   - Locks: a credit takes coverage, customer, documents by ID, then origin keys, the order of Generate. "Change dates" and a removed line take one sorted list of keys, number series among them, before any row. 0330 and 0331 lock no record row in a new order, so ADR-0094 point 9 stands.
4. **Older designs.** The new question of MARKUP-1 is asked only of the change being saved (`apply.ts:434`), not of a recorded design (`compiler.ts:1314`). The second pass in `apply.ts` runs once at most, and no other refusal of `roleReadsProblem` is loosened. Every new part and reader needs its own new choice; plans approved before keep their amounts. Of the pins only the four about words, offers and schema moved; the difference of a release did not. No release file changed.
5. **`ci.yml`, commit `d8c7feecf` alone.** Only the download steps of "Executed-file reachability" and their comment. All 645 evidence names of the run, and every number 0 to 1,279, are matched by exactly one of the 41 patterns; no pattern is empty; the largest group has 25. The pinned action, SHA and attempt parts, permissions, secrets, triggers, needs and conditions are the same. A missing file still fails: every upload has `if-no-files-found: error`, and the comparison with discovery and its test are unchanged. In the whole batch only the three lists of shards differ besides: 1 to 614, each once, 205 at most in one matrix.
6. **Tests.** No test file is deleted, no skip added; all 1,134 PostgreSQL files have one shard. Changed amounts follow the owner's decision of 25 December (425.00 to 450.00, 940.00 to 930.00, months by the calendar), and the old amounts are kept for rules approved before. The "TODAY WRONG" cases that went were replaced by the cured behaviour. Deleted controls, all outside the five areas and named in the record: `executed-file-prior-attempt`, `evidence-download-gap`, `evidence-download-twice`, `evidence-download-unbounded`. `rc1-week-after-month-price` now declares one kill instead of 15; the one that is its claim stays. Every changed or new control finds its text exactly once.
7. **The joined tests prove meetings,** not only that pieces run: four jobs and never five, 1,550.00 under each rhythm and after a change, 2,010.00 after a credit with the refused void, the shops adding up to the income statement.

## Filed (no round)

1. Read, not proved by a joined test; the first two are worth one case each, since they are money: (a) billed ahead by the month, July credited and freed, then another rhythm or an early return (270.00 above); (b) the price per calendar month freed and billed in another rhythm (only a daily price is tested); (c) several units with one freed line; (d) a marked-up line credited, freed and billed at a new price; (e) a followed action that gives a number (the record says "read, not run").
2. PRICE-DAYS-1's own filed points 1 and 2 are read by customers and are still open: a voided February billed again is told as "March 1 to 31", and 20 days at the whole 980.00 are told as "20 of 28 days". The amounts are right.
3. The record still says "BUILDING" and "Shards @@SH@@".
4. The comment in `ci.yml` says at most 32 files for up to 1,280 shards. By count the limit is passed at shard 1,202 (33 names ending in an even digit, an even digit, 2); `test-reachability` turns red then.

## To run before the pull request

- After PARTS-BY-SECTION-1 is in: both database pictures again, and its restated functions against 0332 and 0330 (second read).
- PostgreSQL: `batch-275-joined`, `batch-275-rhythm`, `proof3-long-run`, `proof3-cured`; the eight files the MARKUP-1 review names; the billing neighbours owed by SMALL-GAPS-275 with `ready-lines`; the `credit-frees*`, `billing-rhythm*`, `price-days*`, `goods-marks*` and `stock-speed*` files; `migrations`, `application-grants`, `engine-grants-explicit`, `staff-finished-goods-closed`.
- Unit part 3 whole (owed by PRICE-DAYS-1), the four unit files of MARKUP-1, `batch-275-older-price`, `line-host`, `test-reachability`, `expected-red-live-target`, and the full unit, compiler, integration, agent and architecture lists.
- Controls: the 29 older ones SHOP-RESULT-2 did not run, those moved to 0330, 0331 and 0332, the "Ready to bill" one, and `newer-rule-bills-the-days-twice`.
