Verdict: REVISE
dca89dc4b48bfe6bda589dd6b645108319378754

The tests are honest work and almost every figure is the scenario's own. The LIST is not yet true enough to rank work from: seven money or stock faults are filed under "passes" or are not said. Each cure is a changed row and, where named, a renamed or added test. No product change. "List" is docs/execution/packets/PROOF-2-list.md. Read only; nothing was run.

## Blocking (money and stock first)
1. **REPAIR S13 (list line 118, "passes by its own button") is wrong today.** With 150.00 agreed and issued, the scenario expects nothing new to bill after half an hour more. The test itself bills 214.00 beside it (test/helpers/proof2-repair-hours-days.ts:139), so 364.00 can be billed for a job agreed at 150.00. Mark wrong today and give that part a TODAY WRONG test.
2. **MAKE 31 (list line 90, "passes") is wrong today.** The undo expects billing refused once the charge and the only work order are taken back. The row's last sentence says the section could still be billed. No test holds that: whenBilled gets its refusal by two extra moves, job back to quote and "take back the start" (test/helpers/proof2-make-deal-days.ts:464-465). Try "Bill up to" straight after the cancel, in a TODAY WRONG test.
3. **HIRE S29 (list line 39) leaves out a stock fault of 4,000.00.** After the lost pump is written off the scenario expects 2/0 and 8,000.00. The test asserts 2/1 (test/postgres/proof-hire-stock.test.ts:650-657) and its title speaks only of closing. Put expected and got in the row and the title. If a separate stock write-off can do it, run that and say so.
4. **HIRE S10 (list line 20) is counted as a pass on a changed figure:** 425.00 where the scenario says 450.00 (test/postgres/proof-hire-plans.test.ts, "S10 8 days and 12 hours"). The brief says never to change an expected amount. PROOF-1's reason (the plan charges by time used) may be right, but no owner has decided it. Mark it wrong today, or as a question for the owner, with both figures.
5. **REPAIR S12 (list line 117, "passes without a mark") proves nothing.** The test presses no bill button and then finds nothing owed (proof2-repair-hours-days.ts:106-109); it cannot go red. The scenario asks for a mark on the job; pressing Bill gives 182.00. The row does not say that no mark was tried, though a priced line can already be 0 when a box is ticked (`noChargeFieldId`, packages/canonical-model/src/line-pricing.ts:228). Try it, or write "not shown".
6. **REPAIR S7 (list line 112) hides its money part.** For a job on our own machine, Bill must be refused and no invoice made. That was not run (proof2-repair-record-days.ts:169 only saves the job), the row does not say so, and a comment suggests it is billed when pressed (proof2-repair-stock-days.ts:297). Run it.
7. **Sums done by the test, not by the program, in rows that say "passes" without saying it:**
   - HIRE S32, S33: quantity x price is worked out in the helper (test/helpers/proof2-hire-tasks.ts:55); 120.00, 36.00, 231.00 and 126.00 are typed amounts.
   - REPAIR S14: 40.56, 28.60 and 144.00 are typed (proof2-repair-stock-days.ts:50); the mark-up is never worked out. S33's 144.00 too.
   - MAKE 1: each section's share of the deposit is typed (proof2-make-deal-days.ts:51-52) and so is the odd-cent split 33.33, 33.33, 33.34 (line 138). PROOF-1's list said that a person types it; this one dropped it.
   Say "typed by a person" in each row, so that the missing sum can be ranked.
8. **REPAIR S30 (list line 135) states a wrong amount:** 13 / 64.00. The test asserts 13 / 64.13 (proof2-repair-hours-days.ts:327), which is right for the average of that moment.

## Smaller points
- HIRE S21 (line 31): "the job is done" is not checked. Any error is caught (test/helpers/proof2-hire-stock.ts:526) and the second job's stage is never read. Add the state check. `delivered-unit.test.ts` confirms a similar case.
- MAKE 19 (line 78): "all three cases pass", but for "A has started" only order and hours are compared, not days (test/postgres/proof2-make-plan.test.ts:220-230). Say so.
- MAKE 17 (line 76): "passes only as typed" is the same finding as MAKE 10, which is "cannot be set up". Use one word for both.
- MAKE 29: the "ready to bill" list was never looked at; the row says so only of the warning.
- REPAIR S33: cost before the shop's bill is 0.00, expected 120.00. The row has it, but as "part" and with no TODAY WRONG name. The same for MAKE 2: 551.00 in cost of goods sold while building sits in a test with a passing name.
- HIRE S7 (line 17): the ended own price is in `proof-hire-plans` (day price 80 against 90, not by kind), not in `proof-hire-rules`. The page does not name the kind that has no price.
- Parts not run and not named: HIRE S23 refusal when the time is on an issued invoice; S29 closing all the same with a reason; S31 writing off; S38 after payment, and its undo; S43 for a sale; S18 expected price; S25 moving the stop. MAKE 14 after 40 % is billed; 20 the undo. REPAIR S33 the cheaper bill.
- REPAIR S5: the quoted refusal is not the one its test checks (test/helpers/proof2-repair-refused.ts:118). Both exist in the code.
- REPAIR S27: the refusal of 5 is checked by /4/ only (proof2-repair-stock-days.ts:118); check the sentence.

## The five questions
1. **Figures.** I compared 70 or so scenarios, all the money ones with a test new in this branch. Changed to fit the program: only HIRE S10 (425.00 for 450.00). Different and said in the row: HIRE S22 (credit 60.00, not 330.00 and a new 270.00; owed 270.00 either way), HIRE S32 (270.00 and 60.00, not one 330.00). REPAIR S13's undo is 214.00, not 182.00, because the extra half hour is in it; fair, but not said.
2. **Would a pass go red?** Yes for nearly all. Not for blocking 5 and 7, HIRE S21's job, MAKE 19's days.
3. **TODAY WRONG tests** state today's result, and their expected values are right, among them 450.00 and 326.50 (MAKE 2), 387.50 and 473.00 (MAKE 28), 930.00 and 940.00 (HIRE S11). Missing: blocking 1 to 4.
4. **Older tests are not weaker.** proof-world.ts puts one more reader on the test's clock and changes no expectation; the two renamed tests keep every assertion. Shards 356 to 368 each have one file; ci.yml has 1 to 368, each once; package.json, run-matrix.sh and the unit list follow the pattern. All three controls remove what they name, and each original text occurs once.

## Count (each scenario once)
"Gap" means that a part is different, done by hand or not run. "Wrong" wins over the others.

| | HIRE 44 | MAKE 41 | REPAIR 41 | All 126 |
|---|---|---|---|---|
| **As the list words it:** passes whole | 23 | 11 | 16 | 50 |
| passes with a gap, or part | 13 | 12 | 10 | 35 |
| wrong today | 3 | 16 | 10 | 29 |
| cannot be set up | 5 | 2 | 5 | 12 |
| **As I read the tests:** passes whole | 17 | 10 | 15 | 42 |
| passes with a gap, or part | 18 | 11 | 9 | 38 |
| wrong today | 4 | 17 | 12 | 33 |
| cannot be set up | 5 | 3 | 5 | 13 |

Moved to wrong today: HIRE S10, MAKE 31, REPAIR S13 and S33. Moved to cannot be set up: MAKE 17. The line between "whole" and "gap" is a judgement; a few could go either way.

## For the join
- Shards 356 to 368, the generated lists of ci.yml, package.json, run-matrix.sh and `CLASSIFIED = 1998` clash with any other branch that adds database files or controls: pack and regenerate at the join, do not merge by hand.
- If a CLOCK-FIX, LOOKUP-KEEP, NUMBER-OWN or SALES-TAX row joins too, its TODAY WRONG and CANNOT BE SET UP tests here should turn red; turn them over in the same join.

## Not verified
Nothing was run: neither the green runs nor the three red controls. The step files behind PROOF-1's clicked repair tests (REPAIR S1 a to e and g, S2 a, b, f, S11, S25, the second case of S31) were not compared figure by figure. HIRE S37 and S42 rest on tests of other packets.
