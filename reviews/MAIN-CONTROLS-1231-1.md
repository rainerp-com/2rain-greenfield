Verdict: ACCEPT
aaa153171b627de9b11a439ca97298850098486e

Read by git only, the difference since 9918e64e14, with the logs and results of runs 52960913020 and 52963862346. Nothing was run by me.

## Musts
None.

## Shoulds
1. **Three more second copies of a rule have no control, and "Left" names only one gap.** The record says it of `open_item_consume_leg` (0183). The same holds where the other controls stood until now:
   - `0406_made_cost.sql`, the new `stock_finish_plan`: `divisor:=coalesce(used,remaining)` and `stockFinish.partsWait`. This is the way taken when the company chose what a cost is made of (`cost_by_choice`); only the other way goes on to the function of 0405 that the controls now stand on.
   - `0348_bill_price.sql`, `bill_price_void_ready`: `billPrice.notBooked`, the wait for goods that are back but not in the books, when a bill is made void.
   The planted fault in each of them turned nothing red in the test it was given, so what is known is that this test does not reach it. These are rules of money and stock. Nothing got worse here: the old controls proved nothing. Cure: add the three to "Left", and an open note for a test and a control of each.
2. **The new case in `together-reports.test.ts` does not ask for the name.** It looks for 77.77 and "Not everything is shown to you", not for `Isle`. The case before it does. Cure: `/Isle|77\.77/u`, if the name is not to be told to somebody who may read that company's list; otherwise a line that says so.
3. **The record's numbers.** 21 red are seven survivors, one cut off, and thirteen others, not twelve: twelve entries were changed and `bulk-owner-alone` is the thirteenth, cured by the test alone. "CI tier: pending" has to be "pull request" before the pull request. The second run (52963862346) can be named: both bulk controls green at this commit.
4. **`be-busy-books` will be red again on the last day of each month.** The record says why and leaves it. It needs an open note, or the next one on watch looks for it anew. Cure: a clock in that test.

## What was asked
- **RULE ZERO:** no program, page, block or engine is touched.
- **The four moved controls plant the fault their claim speaks of.** Each text stands exactly once in the file named, and I followed each function to the end of the migrations. 0153: renamed to `open_item_consume_leg_v1` by 0183 and called for every binding but v2. 0299: `stock_cost_undo_plan`, renamed by 0348 to `stock_cost_undo_plan_added` and called at its end. 0405: `stock_finish_plan`, renamed by 0406 to `stock_finish_plan_of_parts` and called where the company made no choice. The places they stood on before were another function, or another branch.
- **`row-asked-once`** still takes the uniqueness off the index. `row-make-walls` writes a second row past the page and names that very index; its second test is red because the row that should have been refused is then there.
- **`t1-right-asked-in-every-company`.** The companies come in the order of their code, so the first is always one the person may read, and the fault lets the third in by the first one's rights. The database's own gate then refuses the whole report, which is why it shows nothing and no foreign amount. The new test is the right one: the person lacks only the right to the books in the third company, so the list cannot hide the fault.
- **`bulk-rest.test.ts`.** Leaving out the jobs that were there before does not weaken it: the job that is paused in the case itself still has to be missing from what is due, so a sweep that forgets the state is still seen. The two entries that no longer name this case keep the tests that speak of their claim.
- **The added tests and changed words** follow from the fault that is planted; no fault was made smaller, no claim reworded, and no test taken out but the case above and the two that were replaced (`row-asked-once`, `t1`).
- **Runs.** 52960913020 at 23e8b4933b: 19 of 20 killed for the declared reason and restored; I saw the twentieth fail as the record says. 52963862346 at this commit: `bulk-rest-only-what-was-not-done` (4 killed) and `bulk-owner-alone` (1 killed), both restored green. Between the two commits only that test, its two entries and the record changed. That `be-busy-books` is red with the clock at 15 January is the record's word.

## For the owner
Nothing.
