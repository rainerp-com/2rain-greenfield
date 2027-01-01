Verdict: ACCEPT
a433a4578eb43f942b8ff4efed28501bc5ea192a

# STANDING-YES-1, slice 4: the second read of the money

Read: 332747ba24, d6c2a5667a, a826e127b4 and d681d3e34 as they stand at the commit above, against musts 1, 4, 5 and 6 of ffb8779bf6 and its shoulds about amounts, days, currencies and history. By git only: no test, type check or database was run. Rights and what is signed (musts 2, 3, 7) are the other reader's.

RULE ZERO: no breach found. The cures name roles of the ledger and acts of engines, no page, trade or document type.

## Musts
None.

## The four musts, cured in code
1. **The company's warning is read by who confirms a payment.** It stands first among the sentences (pay-whole-step.ts:323), at the button and at the waiting wish, and both are tested. For every other engine `warnedInside` puts a warning first that the engine left out of its parts, and adds none that is there already.
4. **A refund in cash is no plain bill.** 0514 reads the default role and every allowed role behind the paper and holds them against a list; cash, undeposited funds, held money and a role that nobody has looked at are refused. An account typed on a line is no way round it: the line is booked only to an account whose kind is among those same roles (0395). The judge test has the refund without the choice of its issue, and the control turns red for that.
5. **Another price, and a printed tax that is not our figure, are warnings.** Both go through `withWarnings`; a printed tax that agrees does not. The words are still in the text, so a person loses nothing.
6. **What was taken is what is done.** The version is compared at a review of the design's own act and at an engine's act; an engine that gives no version is refused, not let through. A program's payment is held under the locks of the party and the document as well.

## Amounts, days, two at once, a stop, a press twice
- The count is unchanged by the cures and right: a bill by its total with tax, an entry by its debit side, a payment by itself and used whole on the named bill. Of 120.00 with 50.00 paid, 70.00 is counted (tested). A second currency, a closed period and `alonePays` shut have their tests now.
- Another company has its own reason, asked before the day.
- Take, act, count and commit are still one transaction, and the new comparisons throw inside it, so nothing stays.
- The control on the document paid now uses another bill as the target.

## What changes for a person who has no program
- A bill with another price or another printed tax is left out of a job over many records, with the reason, and a booking made by a rule or a run that nobody reads stops there. A person who issues it on its page sees the same words and can go on. That is what was asked; the record says it.
- "Book its payment" names a needed approval, and gives the company's own sentence where a condition refuses.

## Shoulds
1. **History looks up receipts without an index.** `standing_yes_told` (0514:235) joins `semantic_operation_receipts` by `change_document_id`. That table has only its key (company group, environment, action, key), so opening the history of a payment made by a program may read all receipts of that environment. Where no program paid, the partial index on the proposals should end it early; the plan was not measured. Cure: go from `k.pairs` to the receipt by its operation and key, which is the primary key, and then compare the document.
2. **"One order" is not quite one.** Page and engine sort operation IDs by character; the database sorts by its own collation (0514, `ORDER BY o.type,a->>'applyOperationId'`, and `min` for the create). Where the two differ, a type with two ways to pay is refused, never paid wrongly. Cure: `COLLATE "C"` at both, and a test with two kinds of payment, which I did not find.
3. **A line changed at the same instant** moves no version of its bill, so the sentence "the version that was taken is the version that is done" does not hold for lines. The record says so, the changed total is counted and the limit holds. It belongs on the page that is signed too, in one sentence.

## At the join
- Nothing of slice 4's migration or engines changed between d681d3e34 and the commit read. The exchanges of 0514 each ask for exactly one place and stop the installation otherwise.
- The one conflict of the merge with BATCH-307 in the semantic gateway was settled for the later form of this packet (slices 3 and 4), which is right.

## For the owner's list
- New in the database by these cures: one internal function that no login may call (does this program also pay what it makes), and one index. No table, right or login.
- A supplier's bill whose price or printed tax differs now waits for a person wherever nobody reads, also in companies without any program.

## What reading cannot settle
- That the tests and controls ran as the record says; the commit read shows no check run of its own. The full run is owed before it lands.
- The time of the history in a large store (should 1).
