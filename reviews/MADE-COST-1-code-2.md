Verdict: REVISE
a116f093647d8a1c7755317cf71801765553b0cb

Read: the difference 2b49a8710..a116f0936, and the texts of TAX-IN-COST-1 (eb603675e) and BILL-FIRST-1 (fc5f3327b) for the join. Git only: the amounts below are worked out by hand from the code, nothing was run. "0402" is `db/migrations/0402_made_cost.sql`.

F2 and F3 are cured. F1 no longer gives a wrong amount in silence, but its cure, which I proposed, opens a new dead end. One fault, one small cure. **No third read is needed:** the cure is one condition and one sentence, and the test named below shows whether it holds.

## Blocking

**B1. After the currency of an amount an hour is put right, jobs with older hours can never be finished.**
- Case: from 1 June the overhead is chosen as 15.25 **USD** an hour, by a slip. A job has 653.17 CAD of parts and 4.50 hours on 10 June. On 15 June "Put the cost so far on its account" is refused: "more than one currency (CAD, USD)". The person opens "How cost is gathered" and changes USD to CAD. The form offers **today** as the day (`gathered-cost-step.ts:327`), so the new choice counts from 15 June.
- The hours of 10 June still follow the choice of 1 June, in USD (`cost_hours_of`, 0402:416, takes the choice of the day of the hour). Put and finish stay refused (0402:485).
- A new choice from 1 June is refused too: "Something else is chosen from 15 June. Name that day or a later one." (0402:1093 and `gathered-cost-step.ts:367`). The same happens when June is closed before anybody notices.
- What is left: take the overhead line out of the design for the whole type, for every job, or move the day of the hours. At 2b49a8710 this job could be finished, 68.63 too low and unsaid.
- What already waits can still go back (F2), so nothing is stuck on the waiting account; the goods cannot be made.
- The new test does not see it: it chooses USD and then CAD from the same day.
- **Cure:** refuse only when the choice **in force on the day of the press** (`way`) has the other currency. Hours under an older choice in another currency are left out and named, as hours with a rate in USD are: "4.50 hours stand under an older amount in USD and are left out." In the query for `other` (0402:481 to 483) that is one more condition on `way`; the seconds of the rest go into `hours`, and `costTold` gets the sentence.
- **Test:** USD from 1 June, 4.50 hours on 10 June, CAD from 15 June, 2 hours on 16 June. The press puts 653.17 + 30.50 = 683.67 and names 4.50 hours; after the finish 683.67 is in stock and 0.00 waits.
- Beside it: the refusal could say where to look ("Change it under How cost is gathered, from the day of its first hour"). That alone is not enough: it does not help who has chosen already, or after a closed month.

## The three cures, worked through

| | Steps | What waits at the end |
|---|---|---|
| **F1**, job in CAD | 653.17 of parts, 12 h 20 min at 15.25 CAD = 188.08 (188.0833). Put: 841.25 waits. Finish: 841.25 in stock. Finish undone: 841.25 waits again. Take back: 653.17 and 188.08 to where they came from | 0.00 |
| F1, other way round | parts 653.17 USD, overhead 15.25 CAD: refused, "CAD, USD". A job without hours is not stopped | 0.00 |
| **F2** | 500.37 waits, a bill of 80.19 USD names the job. Take back 200.18: 300.19 waits. Take back the rest: cost has 500.37 again, the record can be archived. USD bill voided, put again, finished: 500.37 in stock | 0.00 |
| F2, after part was finished | 3 of 5 took 300.22, 200.15 waits, then the USD bill: 200.15 goes back. The finish is undone with the bill still there (the undo asks no currency): 300.22 waits and goes back | 0.00 |
| **F3** | grinder 450.37 becomes equipment at Main, goes to North, comes back the same day: a receipt at North, 450.37 in stock, equipment 0.00, one piece for one unit there, none for none at Main | nothing waits |
| F3, other ways | moved to North and back to Main first: the exact opposite, as before. After 30.03 of wear: 420.34 at North. In stock again, its place follows its piece. It can become equipment again at North | nothing waits |

- F2 takes the amounts, the currency and the decimals from what waits alone; which hours are in the waiting cost is kept only by a put, so a take-back cannot spoil it.
- F3 keeps the older questions about hired out and booked, before the new line.

## The points to take along
All ten are done. Checked with amounts:
- **Two corrections that cancel:** 20.37 and 30.50 wait; they become 35.62 and 15.25, both times 50.87. The finish is refused, the press says the way out, and back and put again end at 50.87, then 0.00.
- **A merged item** comes back as the one that stayed, with its amount. The review and the lock take the same item, because a merge is refused while a live record still names the old one.
- Archived place, later costs in their own decimals (5000 JPY), the name of a cost that left the design, the company's own word for the hours, the merge of a record whose asset was withdrawn: right.

## Did a cure open something else
- **Locks:** same rows, same order. The place change reads the record under its lock; a press compares place, item and record version again, so a change in between is refused as a changed review.
- **Company separation and rights:** unchanged. The new texts read only the company of the record.
- **Grants:** still the seven functions of the owner's yes, nothing else.
- **For the owner to hear, no new yes to a function:** two older functions now allow a little more. `unit_place_rests` lets the place of own equipment change without stock, for whoever may change that link today. `require_record_archivable` lets a record be merged once its asset was withdrawn.

## Controls
- The three re-pointed ones of MOVE-IN-BOOKS-1 break the same lines of the same function in its newest text: same proof. `merge-asset-in-the-books` still proves that an asset in the books stops a merge.
- The eight new ones break the line they name, and their red is the claim itself. `mc-last-step-never-alone` really shows a used yes being used again.
- No control for the merge after a withdrawal; a test covers it. Enough.

## Small
1. **The item of own equipment is changed by hand** (where the company lets that link change) and not merged: the piece comes back as the old item while the record names the new one, and its next hand-over finds no piece. Cure: refuse `backToStock` when `u.item` is not `goes_as`: "This record names another item now."
2. While another currency stops the figures, the job's page gives the reason but not the amount that waits (`stock_finish_standing`, 0402:877). "Take waiting cost back" shows it.
3. The record says that unclaimed tax must go into the counted amount of `stock_finish_lines`. It is there already, see the table; I said the same in my first review and it was wrong.

## The join

All three migrations carry 0402. **Order: TAX-IN-COST-1 and BILL-FIRST-1 before MADE-COST-1.** MADE-COST-1 renames two functions and builds on them, so what it renames must be TAX-IN-COST-1's text.

| Function | Restated by | What must stand |
|---|---|---|
| `ledger_mark_copied` | TAX, MADE | TAX's text first; MADE renames it to `ledger_mark_copied_before_cost_waits` and wraps it. The other way round TAX's text would replace the wrapper, and the marks of a waiting entry (job, shop, department) would be asked of the presser again: refused for whoever may not open them, or once one is archived. |
| `stock_finish_plan` | TAX, MADE | TAX's text first, renamed to `stock_finish_plan_of_parts`; MADE's text wins under the old name. The other way round the finish forgets what waits: 841.25 stays on "Being built" and is not in the goods. |
| the check `stockFinish.taxed` | TAX takes it out | Also out of MADE's `stock_finish_plan` (0402:683) and `cost_wait_plan` (0402:958). Else a job with 52.50 (2.50 not claimed) is refused only where a company chose its costs. `stock_finish_lines` needs no change: the entry on the job already carries the tax, and TAX reaches 172.50 without touching it. |
| `open_item_post_claimed` | TAX, BILL | Put together: TAX's `claims`, `taxMinor` and records in `taken_from`, and BILL's column `movements` in the same INSERT. |
| `bill_issue_exact_review` | TAX, BILL | Put together: TAX's lighter refusal of a part of an arrival, and BILL's branch for an arrival without an order with `receiptId`. |
| `ledger_entry_planned`, `bill_claim_posted`, `stock_book_document_v7` | BILL only | BILL's text. |
| `stock_books_send_back`, `stock_cost_plan`, `bill_price_plan` and TAX's others | TAX only | TAX's text. |

- **Reader number 285 is taken twice:** `RATE_ASKS_OPERATION_READER` (MADE) and `NO_OTHER_OPERATION_READER` (BILL). One gets a new number, and MADE's 286 stays above its own first.
- **MADE and BILL restate no function in common.** They meet in how things behave: a bill made in one press must still pass `stock_finish_held_guard`.
- If the numbers put MADE first, its two names must be written out: TAX's texts then go to `stock_finish_plan_of_parts` and `ledger_mark_copied_before_cost_waits`.
- Tests owed at the join: a job with unclaimed tax whose cost waits (172.50, then 0.00 waits after the finish) and its undo; a bill first with unclaimed tax for goods a job took after its cost was put aside: 3.36 comes with the next put.
- BILL-FIRST-1 is not accepted yet (REVISE at fc5f3327b); compare the two shared functions again with its last text.

## Not read
Everything that passed at 2b49a8710; the rest of the two other lanes; `ci.yml`; the snapshot beyond which functions changed. No test, browser or CI was used.
