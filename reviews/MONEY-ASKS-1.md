Verdict: REVISE
7b6c3bcd428c585cb9a0080d1b4583fb6134245c

# MONEY-ASKS-1, round 3 (Critical: money)

Read only, 4bd64944d..7b6c3bcd4; nothing was run. R2 is done. R1 is done for the bill that follows, but the same 60.00 is lost again one or two bills later. One blocking point, with a small repair.

## Blocking

**R1b. After one correction in a week the customer does pay for, the waived week counts in full again.**
- `packages/canonical-model/src/let-go.ts:93-96` (`waivedCounts`): when another live line covers waived days AND other days, the answer is "cannot be told" (null). `packages/postgres-provider/src/billing-generate.ts:1181-1186` (`countsAs`) then counts the waived line at its full old amount, and the next bill is drafted from that.
- Such a line is ordinary, not rare. `runningCover` (`packages/canonical-model/src/billing-cover.ts:122-172`) gives a bill "every day since the start" as soon as it also corrects an earlier bill, for instance by one down day entered after that week was invoiced.
- Example at 30.00 a day:
  1. Days 1-7 = 210.00 waived. Days 3 and 4 were down: it counts 150.00. Right.
  2. Days 8-14 = 210.00 issued. Right.
  3. Day 10 was down too, entered afterwards. Bill 3 on day 21: 18 days = 540.00, less 150.00 and 210.00 = 180.00. Right, but it is stored as covering days 1-21.
  4. The waived week meets that line: "cannot be told", so it counts 210.00 again. Bill 4 on day 28: 25 days = 750.00, less 210.00, 210.00 and 180.00 = **150.00 instead of 210.00**. The 60.00 of round 2 is gone after all.
- The page does say "no amount is named: look at the bills of this record by hand", but the bill is drafted with the lower amount all the same.
- The same without any down time in the waived week: the money is right, but from bill 3 on that sentence stands on the record for good. It hides what is really too much on other bills (`billing-generate.ts`, `untold ? WAIVED_UNTOLD : ...`), and `unused-time-plan.ts:369` refuses a rightful credit.
- Second way in: down time entered, week 2 drafted at 150.00, and only then B-1 voided "not billed again". Week 2 stays at 150.00 instead of 210.00.
- Repair: a line whose stored days are wider than its printed period is taken for its PRINTED period here (`periodStart` to `periodEnd`). Bill 3 is then days 15-21, does not meet the waived week, and it counts 150.00: bill 4 is 210.00. In the second way in, 60.00 more is billed, which is right. Only where the printed periods overlap too is it "cannot be told", and then the next bill must not be lowered by the unknown amount: draft nothing and say why.
- Test: the lane's own test "down time inside a week that was let go" already enters day 10 at its end; go on two bills from there: 180.00, then 210.00. The unit case with a line over days 1-14 needs one more with a narrower printed period.

## Round 2, point by point

- **R1, the examples: done.** A (week 2 not billed): 12 x 30.00 = 360.00 less 150.00 = 210.00. B (week 2 issued): 360.00 = 150.00 + 210.00, no credit asked. C (later start, 11 days = 330.00): 120.00 waived + 210.00 issued, nothing owed. Ends sooner, 8 days = 240.00: 210.00 + 60.00 is 30.00 too much, on the live bill. All four are in PostgreSQL tests. Claim 6 and the "newest line first" decision are corrected. What is left is R1b.
- **R2, rule J: done** (`held-worth.ts:480`). 300.00 on a 150.00 repair goes through, with "comes to CAD 150.00. With this CAD 300.00 is held for it, CAD 150.00 more than it bills". The guess from the Return is gone. Refused only where the company marked that kind of held money as part of the price; a security of another kind then does not count against it. The mark is a new choice in Customize, off until taken, read by the approver, no permission.
- **Smaller 1** (`charge-so-far.ts:230`, only drafts reads "nothing"): not done, not recorded. Harmless.
- **Smaller 2** (rent tests with down time and a later start): done.
- **Smaller 3** (the control `waived-rent-by-hand` names only the unit test): not done.
- **Status line:** not done. `MONEY-ASKS-1.md:3` still says "BUILDING (code final comes next)", third round.
- **Lists of holds that cross may deadlock:** recorded as a known limit. Fine.

## New smaller points

1. `let-go.ts:67`: a waived 28-day bill made early (day 21) counts in full until day 28. If down time is entered in between, the page says "The next bills are smaller by it" until then. The words are wrong, the money comes right on day 28.
2. `heldAboveWorth` is written into the action's own data and shown on no page. An owner cannot find it. One line on the hold's page, under the same reading rights, would do; it can wait.
3. After a rule or a start was changed under a weekly fee, two old refusals still say "void" for a void invoice (the record says so). The way out, "Bill it again", is not named there.

## Checked and found right

- Migration 0304 is unchanged since round 2; both restated functions still come from their last text. No issued paper is written to: only what a waived line COUNTS as is lowered, in memory.
- "Bill it again" after down time: 150.00 for the 5 days, once, then 210.00 for week 3 (tested). Two presses at once run the same review under the same locks. Two holds at once: unchanged, one lock per record.
- Another company and rights: `letGoLines` stays inside the tenant, the new mark is on the company's own type, and a release without it keeps its bytes. Whoever may not read the prices gets the sentence without figures.
- Tests: none weaker. The deposit test keeps all its amounts in a company with the mark; the hire test now proves the ruling. The old unit case for "comes back" was turned, as ruled.
- Controls: all 16 match exactly once, and so do the 678 checked, those of others on changed files included.

## For the join

`HELD_PRICE_OPERATION_READER` 227 is provisional. The rest as in rounds 1 and 2: BILLED-STANDS-1 must leave out lines on a VOID invoice; two migrations are called 0304.

## Not verified

R1b is worked out from the code, not run. Rules billed by meter readings with a waived line have no test, and I could not settle them by reading.

---

# Round 2, at 4bd64944d (for reference; round 1 is commit 23715c378 of this branch)

Read only, dcc805b93..4bd64944d; nothing was run. Paths are under `packages/postgres-provider/src` unless said otherwise.

B1, B2, B4 and B5 are cured. B3's own example is cured, but a neighbour of it still gives waived rent back in real money (R1). Rule J, new since round 1, hits the refusal of a deposit (R2).

## Round 1, point by point

- **B1 time: gone.** Both the time button and the credit button ask `letGoLines`. 182.00 let go, 2 h to 1 h: nothing to credit. Up to 3 h: 91.00. Billed again: 91.00 / 182.00. With a live correction line beside the waived one, only the live 91.00 goes back.
- **B2 parts: gone.** 10 at 20.00 let go, 3 back, 5 more: 100.00. Billed again: 140.00, once. Rule 3 in 0304 is 0280's text plus one condition (compared line by line). The same without the void is still refused, and a test says so. The stock pages use the same rule.
- **B3 rent: the example is gone** (two months of 600.00, first waived: nothing by hand). Rent billed ahead and let go is no longer given back. What is left is R1.
- **B4 deposit: gone.** The void bill asks for nothing, and 120.00 is named as free.
- **B5 tests: there.** Time, parts, rent, rent billed ahead, shares and a collected charge, each with amounts and with "Bill it again".
- **Smaller points 1, 2, 3, 5 and 6 (words) are done;** 4 now names the way out; 7 is said in the review of a hold and put to the owner; 9 is open (line 3 still says BUILDING); 8 stays, rare.
- **Doors.** Page, assistant, API and spread run the same executors, so they get the same answer. No unchanged reader of billed lines was found that gives money back for goods, time, shares or charges. A lost unit was judged only as a collected charge; the LOST-UNIT branches were not read.
- **Controls.** All 15 match their file exactly once. So do the 508 checked in all: this packet's own, and those of others that point at files it changed.

## Blocking

**R1. Rent: days taken off INSIDE the waived period are given back out of bills the customer does pay.**
- `packages/canonical-model/src/let-go.ts:29-42` (`overOnLetGo`) lays what is too much on the newest line first. That is right when the hire ends sooner. It is wrong when the change lies in the waived days: down time entered later, or a later start. While the hire goes on it is not asked at all: `billing-generate.ts:1346-1358`, last branch, passes the sum on untouched.
- Example A, hire goes on. 30.00 a day, days 1 to 7 = 210.00 on B-1, voided "not billed again". Down time for days 3 and 4 is entered afterwards. The page says "Billed 60.00 more than the time costs so far ... The next bills are smaller by it" (`packages/customization/src/pause-words.ts:89`). Days 8 to 14 are used in full, 210.00, but the bill is 12 x 30.00 - 210.00 = 150.00. The customer gets 60.00 off for days nobody charged him for.
- Example B, hire is over. The same with days 8 to 14 already issued on B-2 = 210.00: 60.00 is too much, it is laid on B-2, and the person is told to credit 60.00 there.
- Example C, 28-day bills. Period 1 = 600.00 waived, period 2 = 600.00 issued, start corrected so that period 1 costs 300.00: 300.00 is asked back from B-2. The record lists this result as a decision (`MONEY-ASKS-1.md`, "newest line first"). It is against its own claim 6: a waived line is 0.00 for whatever gives back. Goods already do it right: `stillBilled` counts such a line as at most what is still out.
- Repair: the same rule for rent. A waived line counts as billed for at most what its OWN days cost now, both in what the engine takes off the next bill and in the ended sum. Where that cannot be told, name no amount: "look at it by hand", never "credit" or "the next bills are smaller".
- Tests: A bills 210.00; B and C ask for no credit; a hire that ends sooner still credits the live bill (the existing 30.00 case). The control `waived-before-invoiced` then has to be aimed at that last case.

**R2. Rule J: the refusal of a deposit rests on a guess.**
- `held-worth.ts:184-196`, `:249-262` and `:510-524`. That money is part of the price, and no security, is concluded from the record type having no Return. The code says so itself ("a hold itself does not say which", file head), and so does the record ("so the type of record decides"). That the lines are complete is guessed too.
- Example: a repair of 150.00 for which 300.00 is held as security for a unit lent by hand: refused, and "add the missing line first" would be a false line. A job whose first line of 500.00 is in and the rest is still being priced: 2,000.00 is refused.
- Repair: where the design does not say that this kind of held money is part of the price, do not refuse. Show the same words before the yes ("comes to 150.00; this is 150.00 more") and let the person decide. Refuse only where the company's design says it plainly, as a mark on the kind of held money.
- Note for the orchestrator: the lane's brief asked for the refusal (MAKE 32) before Rule J. If you rule that the brief stands here, R2 falls away; R1 does not.

## Smaller points

1. `charge-so-far.ts:230`: a sum that is too high with only drafts, none issued, now reads "nothing" where it read "credit". Probably harmless; one line in the record would do.
2. The rent tests hold no down time and no later start, which is why R1 was not seen.
3. The control for B3 is a unit test of the sum only. The PostgreSQL rent test would also turn red with it; name it there.

## For the join

As in round 1, and the record now carries it: BILLED-STANDS-1 must leave out lines on a VOID invoice and run its shares check for "not billed again" too; two migrations are called 0304; `open_item_supply_lines` and `open_item_mark_supplied` are both to be carried from here, and eleven older controls point at 0304.

## Not verified

No test was run; R1 comes from reading the engine (`packages/domain/src/billing/arrears.ts:547-598`), its words and the down-time function in 0282, which refuses invoiced time only when a stopped charge is started again.
