Verdict: ACCEPT
508600ce6055bc493adff5489566d4c6ffd3636f

Second read of the program half: the lane's own commits since `fcf3270dfc` and the settled conflicts of its merges.
Batch 286 (`0d9effdda6`) and the test half (`d7fd3d9f38`) are taken as accepted. Git only; nothing was run. No musts.

## 1. The points of the first read
- **B1, the hold: cured.** The hold is read in the one place that answers the credit rule (`credit-limit-fact.ts:95-102`), after the customer's lock and before the limit, so it counts with an empty limit too. "Let one through" is refused as well (line 263).
- **B2, costs as the reason: cured.** One test, `readsStockCost`, now stands in all four places. No place asks for the old list by itself any more.
- **B3, the rollback: cured.** Said before, only where the design has a finish. The refusal says the same. The right words come at the right time: a person who lacks a read is stopped earlier (`readCostBook`), and one who lacks the right to add a cost still reads that.
- **B4, a typed cost: right.** Only while the release names nothing that brings goods in at a cost, and only for the owner's seat or a person with every right to read. For an AI employee and scheduled work both sides must hold it. With the first such type today's rule stands alone. It opens no average cost and no stock value.
- **S1 to S6: cured,** or kept with a reason (S4 stored releases, S6 the old posting code). O1 and O2 are in the record; an old database is now refused in a sentence.

## 2. Does the hold stop every way an order opens?
Yes, where the company set the rule:
- Button, list of ticked rows, workflow, button of the assistant and linked step use the same write, which asks the rule under the lock of the row.
- An action added to the stages later, without the rule, is asked too when it leads into an agreed stage (`credit-limit-kept.ts:181-188`). So is a record brought back, one given to another customer, and one that becomes worth more.
- An import makes records in the first stage, which can never count as agreed.
- A customer's own yes through a link cannot lead into an agreed stage where the rule is set (CREDIT-LIMIT-2, line 45).
- Two at once: one lock for each customer. The second counts the first or is told to try again.
The page is true for a company without the rule: "Nothing reads this yet", and where to set it. With it, the page names the types by the names they have now. The words fit the limit of 240 characters with the longest names. There is no change that takes the rule off again except a rollback, which brings the old page back too.

## 3. Batch 286
Its engines were not touched here, and no protection was lost in the join. The two conflicts in the program:
- `stock-source-read.ts`: this packet's list of all posting roles was kept in place of the four fixed ones. Right: an own arrival and an own taking have their word, and a value kept from a person is still said to be a part.
- `package.json`: only which test runs in which shard.
Its new code names no document type of before and asks for no old list of cost records. It adds no other way to change a stage.

## 4. The question for the orchestrator
**No harm in landing first.** It fails closed: a count or an opening stock that needs a typed cost is refused whole, nothing is posted, no figure is shown. Two things for FINISH-COST-1:
- "The release names no type" is also true after a rollback, when goods did come in at a cost. The amounts of a count are then worked out from those goods. Decide it on purpose: ask `stock_cost_source_gone` too, or say that the owner may see them. The fresh company needs only the first case.
- B4 lets a person with every right to read see the typed cost; the plan speaks of the owner's seat alone. Use one meaning, or the installer of a trial reads the cost of an item and cannot open its stock.
Until then the owner of a new company reads "Ask somebody with that right" (`stock-difference.ts`, `costRight`), and nobody has it. The way round is to put the type that brings goods in live first.

## 5. What the owner must be told that the record does not say plainly
- **The hold stops only new agreement.** What was agreed before can still be handed out and billed. That was so with the old orders too.
- **A company must set the credit rule on each own type.** Without it neither the limit nor the hold stops anything. The ready-made set has it as a step that a company has to take.
- **Nobody can pass a hold,** also not who may let one through over the limit. Somebody has to release it first.
- **On the first day an opening stock with a cost cannot be entered** before the type that brings goods in is live. The record has this only as a question.
- **"+ New ..." beside a link in a form is gone** until a block for it is built. The record says it among the tests.
- **An old trial database goes on, but not whole.** The hand-made parts of its receiving and sales pages left the program (`receiving-section.ts`, `sales-section.ts`). Do not work in one; set it up again.

## Not read
Tests, except `cost-home-first-arrival`, `release-from-before` and the case names of `credit-hold-own`; the compiled release beyond its words on credit; batch 286 and the test half themselves. The full run is still owed.
