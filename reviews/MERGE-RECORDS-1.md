Verdict: REVISE
2a352527d68c9c164655157dc190d518e76376c8

# Round 1. Read: the packet's own commits (2d9771a8b..2a352527d), the record as claims
Everything here is by reading, plus pure functions run in my own folder. No test and no database was run.
What holds: the stock move itself is exact, the database functions lose no clause, the older controls are intact, and companies and rights are kept. What does not hold is claim 2 ("what is open refuses") and the decision "a customer or supplier with anything owed refuses". The check asks "has this record a further stage?", and that is not the same question as "is anything still open?". Each case below passes with NO word on the preview.

## Blocking
**1. A held deposit is not seen.** `record-merge-references.ts:84` (`state.terminal`) and the balance term of `openReferenceSql`.
- A deposit that is held is stored Settled with balance 0 (`customer-credit-refund.ts` ~340-352; `owner-clicks-deposit.test.ts`), so it counts as finished. The 300.00 is still owed to the customer.
- Scenario: Alder (duplicate) paid a 300.00 deposit, its rental order is Closed (the page only warns about held money). Merge Alder into Alder Ltd: "nothing blocks". Afterwards a release makes a 300.00 credit under an archived customer, and a refund or an invoice that names it is refused. The same happens when the rental order that the deposit is "held for" is merged.
- Fix: a document in the held-money role that is not Void (also released but not yet voided) blocks, for its customer and for the record it is held for.
- Test: hold 300.00, close the order, preview: the deposit is named. Return it: the merge goes through.

**2. Work done and not billed, and goods received and not billed, are taken for finished.** Same line 84, `finished-documents.ts`, `open-item-capability-executor.ts` `writeSuppliedDraft`.
- An approved time entry, a consumed part, a delivered delivery and a posted receipt are in their LAST stage exactly when they become billable.
- Scenario A (Collect): a delivery of 5 x 100.00, Delivered, not billed, names the duplicate. The merge passes. Collect for the kept customer looks for the stored customer (`docgen-collect.ts`: `party = $3`) and never finds it. 500.00 is never billed and nobody is told.
- Scenario B (Bill lines, Generate charges): on an order that is closed but not billed, where the button has no stage condition, `writeSuppliedDraft` inserts a NEW invoice naming the merged-away customer. It checks nothing about that customer. After Issue no payment can name that customer.
- Scenario C: goods received, bill not yet in. The bill cannot name the archived supplier or part, and the received-not-billed amount stays open.
- Fix: a record that a declared collect, bill, charge or receipt-clearing block reads, and that is not wholly billed or cleared, blocks and is named. `writeSuppliedDraft` must also read the customer live and locked.
- Test: one for each of A, B and C. The packet's own stock tests merge parts with posted, unbilled receipts, so they need a bill first or an explicit ruling that a receipt may pass.

**3. The merged record's own stage and lines are never judged.** `record-merge.ts` `readSides` (184-207) reads only revision, archived and company. `record-merge-references.ts` `namingColumns` (118-153) leaves out the duplicate's own lines, and nothing says so on the preview.
- "Merge duplicate" is on every record page with Archive and Edit, so also on orders, jobs and rentals. An ordinary archive refuses while live lines exist; the merge skips that rule.
- Scenario: an Open order with 10 ordered and 4 shipped is merged into another order. "Nothing blocks". The 6 still to ship, the unbilled lines and a job's finished, unbilled hours leave every list with it.
- Fix: judge the duplicate itself like any record that names it (not finished, or not wholly billed = refuse), and name its live lines. Or leave types with stages and lines out of the block and say so.
- Test: open order with a line left to ship, and a job with unbilled time.

**4. A line with its own stage hides its open order.** `record-merge-references.ts:191-212`: the climb stops at the first type that has a stage.
- Scenario: part D is on a line "Fitted" of an OPEN repair order. I generated the check's own SQL for this shape: it judges the line only and never reads the order. D is merged; putting the part back, changing or billing the line on that open order then meets an archived part.
- Fix: a line is finished only when the record it belongs to is finished too. Test: this shape, order open and order closed.

**5. Stock that comes back later is stranded for good.** `inventory-posting-service.ts:4974-5054`: a return does not ask whether the part is archived (right in itself).
- Scenario: 2 of D went out at 10.00 each, D is merged into K, the customer sends them back. D now holds 2 pieces and 20.00. D cannot be restored (its stock moved), merged again (archived), issued, adjusted or counted. There is no way out in the product.
- The record lists half of this as a gap. The preview says nothing, and "no way out" is not in the record.
- Fix: let a merged part's later stock be moved on to the kept part by the same posting (or lead the return on), and say so on the preview. Test: merge, return, move on; quantity and value to the cent; the books agree.

**6. (medium) A document being written at the same moment is missed on at least one path.**
- Links declared as links are safe: the writer holds the target FOR SHARE and the merge's lock waits for it. `writeSuppliedDraft` takes no such lock on the customer: a draft invoice inserted but not yet committed is invisible to the merge's check, both commit, and the live draft names an archived customer.
- Built-in purchase orders and orders without a customer price rule hold the party and the part as text; I found no lock there either (by reading, not proven). The packet's test covers only an order committed BEFORE the confirmation.
- Fix: each writer that stores such an id locks the live target. Test: two connections, the document held open while the merge confirms.

## The added list of probable duplicates (666b51a0b): nothing blocking
- Unreadable records: names are read as the person and an unopenable one is dropped, not counted. Another company: compared with the asking record's own company. Archived: left out. It is a suggestion only: a link opens the ordinary preview, and nothing is written by looking.
- It compares ONE field: the code, or the title when the type has no code. No phone, email or address is read.
- When the person may see the title but NOT the code, records are still grouped by the hidden code, so the page tells them two hidden codes are nearly the same. Skip the list when that field is withheld from the person.
- For customers and suppliers the code is the party number, so "Acme" and "ACME Inc" are never listed. The record says so, but this is the common case of the packet's own example. Compare the names as well.
- "PIPE-1.5" and "PIPE-15", "ROD-1/2" and "ROD 12" are listed as "Almost the same code" (I ran the rule). For parts those are different things; keep a dot, slash or plus between digits as a difference, or change the words.
- Speed: every live record of the type is read and stripped on each opening of the merge page and on each search there. No index and no statement time limit in this code. Not measured on thousands of records; measure at 50,000 or give it a time limit and leave the list out when it is late. It then reads up to 50 names one by one.
- Ten groups are taken BEFORE unreadable ones are dropped, so readable groups after the tenth can be missing. In a group of three, only the first can be merged into the third from here.
- It has a test, but no control and none for an unreadable record or for another company.

## Checked and right
- Stock to the cent, by my own arithmetic: 10 at 1.0001 over 3/3/4 = 3.00/3.00/4.00 on both sides; 3 at 0.33333 = 0.34/0.33/0.33; a zero-cost layer moves 0.00; 5 at 0 with 5 at 1.01 over 7/3 = 3.54/1.51 (5.05). Valued and unvalued stock stay apart. An unequal pair is refused by the database at commit.
- "No journal": right today. The books setup has one inventory account per company, not one per part or category. It must be asked again the day an account is set per category or part.
- All 13 functions replaced in 0232, and `require_record_archivable` in 0231, keep every clause of their last body; no grant is added and new functions are closed to PUBLIC.
- Chains, loops, opposite merges, a second press, another company, archive + edit rights, the stock right asked again in the posting, cost hidden from a person who may not read every cost: right by reading.

## Tests and controls
- The 9 new controls are genuine and each fails for its own reason. The re-pointed older ones: same mutation, none weakened; each text occurs exactly once in the new files, and no control is left on a body that 0231/0232 replaced. The five reworded ones say the same.
- The 42 re-pointed controls not re-run in the lane must run before the join.
- Missing: controls for blocking 1 to 5, and one named for "stock moved twice".

## Clashes with BATCH-254 and BATCH-255 (functions)
- Numbers 0231 and 0232 are taken by BATCH-254. BATCH-255 goes to 0239 and SUPPLIER-CREDIT-1 to 0240: take the next free number at the join.
- BATCH-254 `0231_document_stock_part_return` (also in BATCH-255) restates `inventory_reviewed_movements`, `stock_book_document`, `stock_require_receipt_returnable` and `stock_books_reconcile`. Joined as they stand, this packet's older bodies silently UNDO part returns. Rewrite these four from BATCH-254's bodies plus the merge branch, point the controls again, and test part return and merge together. BATCH-255 adds no further restatement.

## Join notes (I read only the file lists and migrations of these branches)
- SHARED-NAMES-1: `namedBlockers` hands a document's number to the label as a fallback, and that packet lets a names-only holder read labels. The number must be held back for them, also in the probable list. Both change `record-labels.ts`.
- LOT-SERIAL-2: parts with different tracking must refuse; tracked stock must move with its numbers or refuse.
- BOOKED-STOCK-1: restates `stock_movement_complete`, also replaced here; stock promised to a booking must block.
- SUPPLIER-CREDIT-1: restates `stock_books_reconcile`, renames and wraps `inventory_reviewed_movements` and `stock_book_document`, and replaces the check on movement effects, which must keep `mergeOut` and `mergeIn`. A supplier return of goods received under the old part is blocking 5 again.
- FILL-FROM-FILE-2: a file with the old code must find the kept record, and say so.
- GREEN-TAG-1: tags and booked units that name the duplicate must block. Both change `record-writer-transaction.ts`.

## Not blocking
- The preview says that finished documents keep the old name, but not what follows: sales history, statements, ageing and the credit limit of the kept record do not include them. One sentence more.
- Late freight on a receipt of D without a stored cost (5.00 in my run) stays as value on D with quantity 0; K misses it.
- Undoing the payment of an old invoice opens a balance again under the archived customer (a customer can be restored).
- A closed built-in order can be reopened after the merge and then names an archived customer or part.
- An open record that names the duplicate's site, address or contact is not asked.
- Not asked: approvals waiting, signatures waiting, card payments in progress, waiting workflows, saved filters.
- Types that no operation writes are skipped without a word; the preview could count them.
- Only the first refusal of the database is shown at a time; a closed period shows only at Confirm.
- `finished-documents.ts` (built-in names in generic code): acceptable for now as stated debt, not as an end state. Each type should declare its end.
- Every search reads all merge documents of the type: fine for hundreds.
- `owner-clicks-merge-part` takes 189 s of a 200 s limit and will turn red on a slow runner.

## Not verified
Anything on a database; the two-connection races; the 42 controls; speed of the probable list; whether the merge's own stock posting can be reversed by the ordinary reversal; the regenerated record pages beyond the added link.
