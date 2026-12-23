Verdict: REVISE
81dd8b6e32bc7bc13e7ad8ca1ca3425c2bc04d51

DESIGN READ, not the code review. In the words of the question: **GO WITH CHANGES** (line 1 uses the only other word the publishing script accepts). Keep building.
Read only, against packet/BATCH-263 088454c48; nothing was run. `M/` = db/migrations/.
The shape is right: one balanced entry, existing accounts, the parts' cost of sales is moved and not counted a second time, the last finish takes the rest. The question about a "work in progress" account is asked and not decided: correct. But as written, four things give a wrong value silently (1 to 4).

## Changes, in order of weight
**1. The figure takes too much: "every posted line that names the order on a cost of sales or expense account".** Two silent errors:
- *A finished unit sold on the same order.* Five to make, 400.00 of parts. Finish two: 160.00 goes in, 240.00 stays. A slip that names the same order takes those two out for the customer: 160.00 cost of sales on the order (M/0202 does this for any slip with a cost record). The order now "holds" 400.00, so the last three go in at 400.00 instead of 240.00 and the two that were sold cost nothing.
- *Own hours.* A journal or an owner's posting rule may name a record on an expense line (M/0102, M/0210). Hours posted that way would go into stock, which is exactly what the owner has not decided.
Answer: a closed list of sources: takes of parts for this order, of any item EXCEPT the one it makes, and their returns; issued bill lines that name it, with their voids and credits; late cost that 0261 put on those takes. Everything else on the order is shown as "not counted: 60.00, journal 12" and stays where it is.

**2. The share is wrong when parts are taken in turns.** Five to make; parts for ONE are taken (80.00) and one is finished: the rule gives 80.00 x 1/5 = 16.00. The frame stands at 16.00 and can be sold at that cost; the other 64.00 falls on later ones. The total is right in the end, the profit of the month is not.
Answer: the person states for how many the cost so far was used: from "finished now" up to "still to finish", preset to the latter. The share divides by that number, the page says both, the yes binds it. If the parts list shows that less was taken than all of them need, the page says so beside the number. Test: 80.00 taken, 1 of 5 finished for 1 gives 80.00; 400.00 taken, 2 finished for 5 gives 160.00.

**3. Freight on a PART that arrives after the last finish has no way into the finished stock.** 0261 puts the gone share in cost of sales on the record the take was made for, so on this order, and uses up the bill's charge. "Add cost to stock on its bill" (design 7) then has nothing left to add, and nothing more will be finished. The cost stays on the order unseen.
Answer: a late cost on a fully finished order is named on the order's page, and either an "add what came in later" act on the finish uses the same figure and the same undo, or the page says in words that it stays in cost of sales. Test it with freight on the bars, not only with a late outside bill.

**4. The guard "no route can count a cost twice" must be one exact rule.** `stock_cost_sources` counts as used only what 0261 took from a bill's own journal line. After a finish took the 45.00 of the outside job, "Add cost to stock" on that bill still offers 45.00.
Answer: behind the company's books row, for every order that has a standing finish, no entry may bring what the order holds on an account (counted by the list in 1) below zero, whatever its kind. Tests: add cost after a full finish; void and part credit of the bill; parts put back; a scheduled reversal. Each refused by name, nothing written.

**5. "0261's facts" cannot hold a finish as they are.** `stock_cost_additions` has ONE source entry and line, one row per entry (`UNIQUE entry_id`) and one per press (`invocation_id UNIQUE`). A finish has several sources and two accounts. Do not name one of them as "the" source: `stock_cost_source_guard` and "used" would then be wrong for the others.
Say what 0288 adds: a finish as its own kind of source, with one row per account and amount, and the sum checked against the entry in `stock_books_reconcile`. Every 0261 reader that joins on the source must be named in the record: sources, undo plan, source guard, names, reconcile.

**6. Whose right.** The design says receiving is enough. The same entry through 0261 needs a right given by name only, and shows no cost to a person who may not read it (`stock_cost_right`). A storeman who may receive goods would move any order's expense into stock and read its bills.
Answer: Finish and its undo each have the permission of their own document type, given by name only (never part of "all"), as "Add cost to stock" has, and the page follows the cost rule. If the orchestrator counts that as a new right, it is a question before the code is final, not a choice.

**7. Undo.**
- A unit handed to a customer moves by transfer, and 0261 leaves transfers out of "stock left since". Refuse by name while finished goods are out on hire. Test it for an item WITHOUT serial numbers with another unit still on the shelf: the undo must not take that one.
- State the order inside the one transaction: first the cost comes off, then the goods go out at 0.00. The other way round `returnLeavesCost` refuses.
- State the day: 0261's (the day of the cost, or the day it was all back), refused when that month is closed.
- Undoing the first of two finishes puts its cost and its count back on the order. Test it.

**8. A dead end to name.** Finished, sold, and then the supplier's bill proves wrong: the void is refused (design 7) and the undo is refused too. Say the way out in the refusal. If there is none with today's documents, list it for the owner beside "leftover parts".

**9. Cents.** With 100.00 of parts and 100.00 of outside work for three, one finished is 33.33 + 33.33 = 66.66, not 66.67. State that the entry is the sum of the figures per account, and that the page shows that sum. Test three finishes of one: 66.66, 66.67, 66.67 or whatever the rule gives, 200.00 in all, each account at 0.00.

**10. Locks, in this order:** the order record, the finished item, the stock period row, the books row FOR NO KEY UPDATE; only THEN read what the order holds. The entry writer takes a named record FOR SHARE NOWAIT, so a bill issued at the same moment can fail on the order's lock: that must read "try again".

**11. LEDGER-ENTRIES-1.** One finish is one entry, so no plan is needed. A press that takes parts AND finishes would be two; that plan admits only a slip at cost and a customer's invoice. Refuse it in Customize in words (a Finish step in a list with a posting step).

## Smaller
- Number: the migration stream must be contiguous (`migrations.ts:248`). Take the next free number in the lane, not 0288; the integrator moves it.
- Slice 3 decides nothing about fixed assets: right.
- An older release with standing finishes: the guard in 4 and "Undo" must still work or be refused by name after a rollback.
