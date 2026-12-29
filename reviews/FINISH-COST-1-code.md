Verdict: ACCEPT
725747fea4fe557ccfaf8a54cf68328a300c9336

Read with git only: 2db8f127c3 to this head, the record, the order and its two rulings, batch 288. Nothing was run.
No must. Two texts have to change before the owner is asked (A, B). One choice is the orchestrator's (C).

## 1. Who may type and read an amount, and who sees a cost
- Before the first type: the owner alone, for amounts. No average and no stock value for anybody.
- A type live: its readers alone (header and lines). The seat opens nothing.
- After its rollback: averages, freight, finish and undo ask for the reads that type had. With no source left, amounts are for the owner, and only if they hold the read of every type a rollback took out.
- A second type: all live ones are asked, and each gone one by which goods came into that company.
- Part of the rights (header without lines, or the reverse): no figure. Tested both ways.
- Owner without a seat there: only by holding every right to read in that company. A seat in another company opens nothing.
- Two companies: goods that came in are looked up per company, rollbacks for the whole customer. The design is one for all companies, so a type is never live in only one of them.
- Can somebody see a figure they could not see the day before? Yes, in two cases, both older than this packet (C).

## 2. One answer
- Amounts, averages, freight, plan and finish: one rule, in the database, asked again at the press. The press holds the live design and refuses when it is not the one that was reviewed, so a type that goes live in between cannot slip through.
- The program decides one figure by itself: the standard cost typed on an item. Its owner is the same, but it does not ask for a type that is gone. So it is not the same rule after a rollback (C).

## 3. Finishing and undoing after a rollback
By hand: 10 at 4.00 = 40.00; four taken, 24.00 left; two frames in at 16.00, out again at 16.00; active again, four more taken, 8.00 left, frames 16.00. Carts: 78 parts 4,680.00, one more taken, 77 parts 4,620.00. It balances. The refusal names no figure, and somebody else's yes is not accepted.
The test keeps a second arrival type live. With the only arrival type gone, the finishing type itself counts as a source, so the same path holds. Read, not tested.

## 4. The migration
- Seven functions stated again. Four compared line by line with their last text (0299, 0331, 0309, 0346): only the new column lookup, and the reads of gone actions, differ. The other three (0342) read whole: older conditions kept. Same callers, no grant, new functions taken from PUBLIC. The dropped function has no caller left, in batch 288 neither.
- Batch 288 (tax in cost, made cost, bill first) states none of these seven again. Its `stock_finish_plan`, `stock_finish_review`, `stock_finish_standing`, `stock_finish_book`, `stock_finish_unbook`, `stock_books_reconcile_movements` and `own_equipment_may` are not stated here. Three of them call the changed rules by name, so they follow by themselves: `stock_finish_review`, `stock_finish_standing`, `own_equipment_may`.
- At the join: 288 uses 0405 to 0407, so this one is 0408 or later, with its manifests, snapshot and the test that finds it by name. Thirteen files are changed by both; `stock-finish.ts` and `refusal-words.ts` need both texts.

## 5. The owner's sentence
**A. True about the right, not whole.** To be changed before it is put to the owner:
- A truly new company still cannot use it: stock enters the books only while a type that brings goods in at a cost is live (`stock_enrol_company`). The record says so, further down.
- After a rollback the owner also needs the read of the type that is gone.
- The same function also decides the amounts of corrections and adjustments, and of goods moved between own companies (0384) where a design still names the quantity.
Proposed: "Once stock is in a company's books, and while no record type brings goods in at a cost, the owner (seat of that company, or every right to read there) may type and read what goods cost in counts, opening stock, corrections and moves between own companies; after a rollback only if they could read the type taken out. Putting stock in the books still needs such a type live once."
**B.** The record of BUILT-IN-OUT-1 says this packet cures the new company. It cures the right only. Correct that line in the same landing.

## C. For the orchestrator: two figures after a rollback
1. Standard cost of an item: the record says somebody with every right to read of today sees it. That is only so when no source is left. With another type live, any role that reads that type sees it, though the type taken out had hidden it. Correct the limit.
2. With another type live and nothing come in by the one taken out, averages show again to who reads the live one. The record says so.
Neither tells anything of the type that is gone, and both were so before. But the order said "no figure". Accept them in the record, or close them: the second needs only the lookup this packet already has, the first a grant.

## Should, no round for it
- The rollback sentence promises that finishing goes on whenever the running design finishes goods. If the same rollback takes finishing out too, it does not. Look at the design that comes back.
- "No record type brings goods in at a cost yet, so only the owner can state one" is also said after a rollback, and to an owner who could not read the type taken out. There it is not true.

## Rule zero and controls
No document type is named in an engine; the built-in receipt appears only in the older test for built-in orders. The six controls each take out one condition and name the case that fails.
