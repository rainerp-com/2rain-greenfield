Verdict: ACCEPT
45a17629f6fcde88dbfa080cff69334200a61cb3

Reread after REVISE at 34cdc1b44. By reading only: nothing was run by me, so "red" and "green" below are read from the tests, not measured. Both points are cured at the cause. No new fault in money, rights, data or behaviour blocks.

## B1 and B2
- **B1 cured** (`db/migrations/0327_credit_frees.sql:171-229`). Live charges for the same days are now looked for on the record, on its lines and on the record a line belongs to. The same rule and part is the same work. Another part counts where the design that drafted it no longer bills the old part (`billing_part_drafted`, read from that release's own design). Test `credit-frees-rules.test.ts`: 270.00 credited, 240.00 billed under version 2 with the part renamed; the void of the credit is refused and only 240.00 stands. The old text finds nothing there and leaves 510.00, so the test is red without the cure. Beside it: a version that keeps `days` and adds a fee of 10.00 holds nothing (10.00 and 270.00 stand after the void).
- **A rule moved from the order to its lines** (filed before) is cured too: refused both ways round, 270.00 stands. The old text compared the record, so this is red without the cure.
- **B2 cured** (`apps/web/src/surface-runtime.ts:11978`, `dueLines?.length`). The page of a 60.00 part credit must not contain `data-void-due`; the old line prints it, so the assertion is red without the cure.

## Read and right
All product code and SQL since 34cdc1b44 is that one line and 0327. The new function is closed to PUBLIC and reads only the own company's releases. Sibling lines of one order are not taken for each other. A credit of a part, a second credit and the undo go through the same comparison; nothing else in them changed.

## Filed
- **The new control declares one kill that will not happen (the lane's gate will say so).** `newer-rule-bills-the-days-twice` replaces the HAVING condition by `false`. The renamed case goes red. The moved case does not: its rule has the same ID (`Daily rate`) and the same part (`days`) on order and line, so line 224 (`m.rule AND m.part`) already answers yes. Cure: take the second kill out of `CREDIT-FREES-1.expected-red.json`, or move the rule under another ID in the test. The product is right either way.
- Two people at once, a moved or replaced rule: the void locks the coverage rows of the records named on the credited line (the order), Generate by the new rule locks those of the order's lines. Pressed in the same moment, a draft of 240.00 can stand beside the 270.00 taken back. Before, this was filed only for a replaced rule; for a moved one the lines' rows are not locked even if they exist. Very narrow. I did not check whether Issue would stop that draft.
- Too strict: a version that renames the part AND has a fee of its own: that fee alone (10.00) holds the void of the days' credit. No money is lost, the days stay billable by the button.
- The filed lines of the first review below stay, except the one on the moved rule.
- The packet's record does not yet name these filed lines or the new state.

---
# First review, at 34cdc1b44d76d04089c654b4bee2e485e2cc4ec3 (REVISE; both points cured above)

Code review against packet/BATCH-274 at 2d55460ef. By reading only: nothing was run. Two points block. Both cures are small. No question goes back to the owner.

## Blocking

**B1. Rent stands on two bills when the price rule got a new version with another part. Money.**
`db/migrations/0327_credit_frees.sql:188`: `CASE WHEN cs.plan_id=c.plan_id THEN l.component_id=c.component_id`. Under one rule ID only the same part counts as the same work. A later version of that rule may name its part otherwise, and nothing refuses that: `apply/rate-plan.ts:8` compares only ID and version. The repository knows this state: `unaccountedLines` (`billing-charge-set.ts:800`), the refusal `versionUnknown` (`billing-generate.ts:271`) and `billing-binding-rollback.test.ts:655` exist for it.
Example, hire 1 to 3 June, rule "hire":
1. Version 1 has the time part `days` at 90.00. B-1 270.00 is issued.
2. The price was wrong. Version 2 has the time part `hire_days` at 80.00. Generate refuses while the old charge stands.
3. C-1 credits B-1 whole, "Bill it again". The old line is released, so `unaccountedLines` no longer sees it, and Generate drafts 240.00 on B-2. B-2 is issued.
4. Void C-1. Same rule ID, `hire_days` is not `days`, so `open_item_same_work` finds nothing. The second half of the query is shut off for charges (`NOT EXISTS (SELECT FROM charge)`). The void is accepted.
Result: B-1 270.00 and B-2 240.00 stand, 510.00 for three days. No index stops it. A percentage (a waiver) under another part ID does the same.
The void of a bill never had this hole, for it takes nothing back. It is new here.
Cure: carry `cs.plan_version` in `charge`. The part alone decides only when rule and version are both the same. For another version: the same part, or, where the drafting version no longer has the old part, the test of the ELSE branch (the days). Do not use the ELSE branch for every newer version: a monthly fee drafted later under version 2 would then hold the void of a rent credit.
Red test on PostgreSQL with the four steps (step 4 refused, B-2 named, 240.00 stands), beside it a newer version that keeps its parts, where a later month holds nothing. One control: this is money.

**B2. Every credit of a part tells the person that work may be billed again.**
`apps/web/src/surface-runtime.ts:11978`: `const freed = dueLines ? await dueOfCredit(...)`. The review of a credit by line always carries `dueLines`, also `[]` (`open-item-capability-executor.ts:3056`), and `[]` is true in JavaScript. `due` then finds no line and says `none`, `dueOfCredit` turns that into `notShown` (`surface-runtime.ts:15052`), and the page prints: "Work on this document may become due to be billed again. Its lines cannot be shown to you: you may not read all of them, or they could not be read just now."
Example: 60.00 of 270.00. The confirmation page says "The credited lines stay billed" and, beside it, the sentence above, to a person who may read everything. That is false about money and about their rights. It stands on every part credit, on goods that are all back and on every button's credit, also in companies whose design did not change.
The test "Part on its page" (`credit-frees.test.ts`) only asks that the right sentence is there, not that the wrong one is absent.
Cure: ask `dueOfCredit` only when `dueLines` has at least one line. Assert that `data-void-due` is absent on the page of the part credit. No control.

## Checked and right
- **Design read.** B1 (any live bill of the same work, whenever made), B2 (lock order) and rulings 1 to 7 are followed. Income over months cannot meet a credit by line (0241): agreed.
- **Orders of events.** Whole, two parts, bill again, issue, void of the new bill with both answers, void of either part credit, second credit of the new bill, a removed draft: once each time. A credit by quantity beside a whole one, goods sent again and credited, 300.00 by the button and 700.00 by hand: right by reading.
- **Corrected hours.** A correction that a press drafts while a void takes the first line back can stand on a draft (the trigger leaves `corrects` out), but Issue refuses it: `linesOfMovedTime` compares `stands`.
- **Locks.** Coverage (record, then units by ID, rules in C order, as `membersOf` sorts them), customer, documents by ID, origin keys. Generate, Bill, Time, Issue and Void agree. Behind the keys the void reads again, twice.
- **`open_item_supplied_forward`** is 0280's text, the last on the base and on today's BATCH-274, with one condition more.
- **Rights.** Forced row security, no table grant, EXECUTE for the application's login only. Freeing needs the grant spent in this transaction. A refused void names a bill only to who may read it; else "a bill you may not read".
- **Books.** Freed after the entry, taken back before the mirror. No figure is written.

## Filed
- Shares: `open_item_same_work` takes every share of one job line for the same work. 40 % (4,000.00) and 60 % (6,000.00) both credited and freed, 40 % billed again: the void of the 60 % credit is refused and names the 40 % bill. Too strict, no money lost (void that bill or bill the 60 % again). Compare the ranges `share_from` to `share_from + share_percent`.
- `beside` knows only what was live at that moment: 128.00 of hours and their correction of 32.00, freed by two credits; void the first credit, then the second is refused for good. The 32.00 stays billable by the button.
- The deposit sentence (`docgen-bill.ts:1304`) comes again on each later share: at the 60 % share it still says that 400.00 "is billed again here".
- A rule moved from the order to its lines after the credit: the record differs, so the void does not see the new bill. Look at it with B1.
- A rule replaced by one with another ID, drafted for the first time at the same moment as the void: its coverage row is not there to lock yet. Very narrow.
- A typed credit used on the bill caps the line credits, so such a line never becomes whole and is never asked about.
- After "Do not bill it again" the review still shows the table "What would be due to be billed again".
- No control for the new condition of `open_item_supplied_forward`; several units are not tested (said in the record).
