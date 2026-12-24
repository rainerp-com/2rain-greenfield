Verdict: REVISE
09bed181706e1b39742e3e713d57d24c96161e23

COUNT-BOOKS-1, first full review (critical: money and stock). Base 28e63b0b0. Read only: nothing was run, every figure
below is worked out by hand from the code. The branch has since moved to 8d367e2a6, which adds one test and one control
and changes no product code; I looked at that difference only. Migration line numbers are those of 0294 on this commit.

In short: the amounts booked for a count, a find, a scrap and a reversal are right in every sequence I worked through,
and no older guard was lost inside the twelve restated functions, apart from the closing in point 1. Three things need repair.

## Blocking

### 1. Closed is one word in one program; the database no longer refuses (lost guard)
Where: 0294:622 `stock_check_fresh`; `capability-operation-executor-factory.ts:38` and `stock-difference.ts:142,255`;
`apps/api/src/staff-main.ts:632`.
- On main the database itself refused a count, correction or adjustment in a company with stock in its books
  (`stockAccounting.valuedRefused`). Now it accepts each one that has an account and an attested yes. It does not know
  whether the part is open.
- The program setting is open unless somebody writes 'closed': a composition that leaves it out posts. Only the pilot
  root sets it. `composed-application-runtime.ts` (demo, terminal assistant) and the staff drafting and publishing
  programs do not.
- `STAFF_ERP_COUNT_BOOKS=on` names no ruling, leaves no record of who opened it and when, and opens every company of the
  realm at once. The other parts that touch money or records are stricter: change kinds, the chat and the assistant limit
  are opened by the installer's command with a typed ruling that is stored; housekeeping names its ruling in the setting.
Example: the setting is off, a company has 7 at 2.67 and an account 5200. A count of 6 posted through any program that
does not pass 'closed' books 2.67. On main the same call was refused in SQL. I found no way through the signed-in pages
themselves while the setting is off; the loss is the second lock, not a proven hole.
Smallest repair: a stored opening per company, written only by an installer command with a ruling (the pattern of
`open-kinds` or `assistant-chat`). The new arm of `stock_check_fresh` and `stock_difference_preview` refuse without it. Drop
the setting, or keep it as a second lock that is closed when absent.
Test: no opening stored, no setting passed, post a count of 6: refused, no movement, no entry.

### 2. The figures can be booked without anybody having been shown them (false claim, ruling D2)
Where: 0294:798 compares the digest only when one was sent; `packages/operations-agent/src/session.ts:2955-2970`.
The record says "The yes is bound to a digest of them". It is bound only when the Post dialog is used.
- The assistant plans `stock_count_post` or `inventory_transaction_post` like any other step. Its card names the action
  and the document, with no amount and no account, and it sends no digest. The signed-in chat uses the same session.
- The packet's own tests post this way: `c.confirm(counts, null)` in `count-books-together.test.ts:114` succeeds.
Example: 7 at 2.67, counted 6. The person says yes to the assistant's card, which names no money. 2.67 is booked. Had a
receipt moved the average to 4.00 a minute before, 4.00 would be booked, also without a word. The amount is correct each
time; the yes is not a yes to it.
In the demo root an AI employee whose "money moving" choice is "run" would book it with no press at all. The signed-in
chat has no AI employees.
Smallest repair: in `stock_finish_difference`, before the first fact is written (beside 0294:886), refuse with
`stockDifference.changed` when the person may read costs, the document is not a reversal, some line differs and no digest
was sent. Then either show the preview on the assistant's card and carry its digest, or have the assistant say: open
the document and press Post there. A person without the cost right has no digest and must stay allowed; for that person
the card should at least say that an entry on Stock differences is booked and that amounts are not shown.
Test: a person with the cost right posts a count of 6 of 7 without a digest: refused, nothing written.

### 3. Late freight on goods that were short here and found there goes to cost of sales (wrong money)
Where: `stock_cost_trace`, left unchanged, reading the restated `stock_cost_movements` (0294:415). This is question 5.
The posting treats the two lines as the same units (ruling D3: the very cents come back). The freight trace does not: it
takes the missing line as gone for good and gives the found line nothing.
Example: one machine received at 5,000.00. A stock document moves it: -1 north, +1 south. Net 0, value 5,000.00, right.
Then 300.00 freight is put on its receipt:
- missing line first: held 1 to 0, all 300.00 "gone"; found line: nothing back. Cost of sales 300.00, Inventory 0.00;
- found line first: held 1 to 2, then half leaves. Cost of sales 150.00, Inventory 150.00.
Which of the two happens depends on the random ids of the lines (`ORDER BY ... source_line_id`). Right is Inventory 300.00
and a machine worth 5,300.00: nothing left the company. The ledger and the value page agree with each other, so no check
finds it, and the later sale shows 300.00 too much profit in one period and too little in another. The freight dialog
does show the split before the yes.
Smallest repair: in the trace, the missing and the found lines of one item in one document count as one movement of their
sum; a sum of 0 is no movement. Its reversal is summed the same way.
Test: the example, with the line ids in both orders: 300.00 on Inventory both times, 5,300.00 on the value page.
Say in the record what happens when the find is on a later, separate document; I would accept cost of sales there.

## Checked and right
- 7 at 2.67, counted 6: 2.67 out, 16.02 left; reversed: 18.69 again. Three for 10.00: 6.67 for two, 3.33 for the last, 0 left.
- A pool of one unit at 9.99, short and found in one document: -9.99 and +9.99, one unit at 9.99, in either line order.
- Found beyond what was missing: at the average before the document. Several lines of one item: the cents add up.
- After a merge: the average holds the merged value and the freight. The merged-away item has no units, so a cost is asked.
- Goods sent back to the supplier after a count: held by the pool check. A receipt reversal after a counted loss: refused.
- Reverse: whole mirror, each line once, no reversal of a reversal, refused when found stock left, closed day refused.
- Two presses: same key gets the same receipt; another key or person is told it is posted. Item rows are locked in item
  order before the average is read, so two counts of one item cannot use the same average twice.
- The count's lines are now locked in line order, header first as on main. A line edit that locks the line before the header
  could meet it the other way round; that ends in a refusal by the database, not in wrong stock.
- Twelve restated functions: each starts from the last definition on main; only additions. New functions have a fixed
  search path and are closed to PUBLIC; three are granted. No permission, role, table grant, tax or other account.
- Amounts: a person without the cost right gets no amount, digest or entry number from preview, refusal or the page's history.
- The new account accepts no journal, bill or rule. The company is bound in preview, read and post.
- A company without stock in its books: old path, one extra read, no new text.
- Older controls: every moved one keeps its mutation on the live definition; two were widened to the new kinds and still
  remove the protection they name. No older test is weaker.

## Smaller points
1. A stated cost with a wrong currency is accepted: "USD 3.25" in a CAD company, for an item with CAD history and no
   units. After that the item has two currencies and every shipment, count or scrap of it is refused, and Reverse does not
   cure it. The dialog shows USD before the yes. Better: refuse a currency other than the item's own.
2. A company whose release has no valued receiving action of its own (only the built-in receipt): nobody, the owner included,
   counts as able to read costs. A find without a cost says "ask somebody with that right" and there is nobody. Safe, but stuck.
3. `stock_accounting_outcomes_check2` now allows "posted" with amount 0 for every kind of movement, and `stock_legacy_receipt`
   lets an empty set match for every kind. Limit both to counts, corrections and adjustments.
4. Kernel table and record say the entry is dated on the day of the press. True for counts. Scrap keeps the date the
   document states, and its dialog does not name the booking day. Say it in both.
5. `stock_units_gone` asks whether a unit was ever counted out, not whether that still stands. A unit counted missing,
   reversed, and later out through a stock issue would read as gone and could not be booked. I found no such hire today.
6. `differenceApproval` checks the confirmation and then writes a random grant id, not the checked one as the older path
   does: the stored yes cannot be traced back to the confirmation.
7. A comment about RETURN-CREDIT-1 now stands above `stockDifferences` in `apps/web/src/surface-runtime.ts`.
8. Scrap dated before a freight cost takes an average that holds it, or is refused; same as shipments today.

## Controls
The fourteen are genuine by reading, each `original` in the migration occurs once. Weaker or missing:
- `amounts-withheld` is seen through a question being asked, not through an amount being shown.
- `closed-in-sign-in` removes the refusal at Post only; nothing proves the same line in the preview.
- No control or test for: no digest sent, closed in SQL, late freight or labour on counted units (claimed in "Decided here"),
  the day an entry is booked, and the ledger check (`stock_books_reconcile_movements`) for a changed difference line.

## For the join
- Renumber 0294 to 0304 also in: `test/unit/stock-difference.test.ts` (reads the file by name), comments in
  `stock-difference.ts`, `posting-kernel-guarantees.md`, the record, the schema snapshot, and the `file` of the fourteen
  older and own evidence lists that name it.
- Main is at b2e761bc9 (new shard lists): regenerate `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`
  and the hygiene count; do not merge by hand.
- Any piece of the batch that restates one of the twelve functions must carry the count, correction and adjustment arms.
  Afterwards compare the twelve with the snapshot again. Any older control moved on main since must point at 0304.
- `STAFF_ERP_COUNT_BOOKS` stays off at the join. After repair of point 1 the ruling is the owner's yes of 24 December.
- The run that counts is the batch's own: gates and controls of this commit were still running when I read it.

## Not verified
Nothing was executed: no test, control, database or browser. Not confirmed: whether a plain operation page (without the
preview) can be opened for Post; printed or downloaded papers of a count; booking a unit in the same second as it is
scrapped; the real order of locks between a line edit and a review; speed with many counted lines.
