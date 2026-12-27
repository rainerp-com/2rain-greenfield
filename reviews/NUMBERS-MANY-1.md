Verdict: ACCEPT
7d305a50df3656589b3da7063e9b307d7b62deab

The one full code review was made at 39f860b5e against 13bc904ac (BATCH-277); this update adds only the difference 39f860b5e..7d305a50d. Read with git show, diff and grep only; nothing was run by me. The record is now BUILT, with the lane's gates filled in; hosted CI and the whole PostgreSQL suite are still open, and the ACCEPT counts with a green full CI run.

## The commits since 39f860b5e: right
- **A count.** `inStock` is no longer asked where the number field is the count's; goods that come in are still checked. Test in a browser: K-1 and K-2 in stock, K-1 and K-3 listed on one line, K-2 on its own: stock 2 to 3, one of each.
- **An amount of the whole line.** Any quantity, decimal or money value on the line stops the split by its name, at the list and again at the save, except the quantity, the document's own price of one, zero, and a field filled from a linked record. Test: Freight 100 beside 2 numbers is refused, typed again before the save it is refused there too with 1 line saved; emptied, 2 lines. A control breaks it.
- **A hidden value.** The note says that a value the person may not see stays on the first line only, and does not name it. The words are tested; no test uses a role with a hidden field.
- **The owed test of the order line.** 5 split: the order says 5, 0 after Reopen, then received 5 at 40.00 = 200.00.
- **Anything else.** One small thing on the Receive page: a refused list keeps what was typed and no longer shows the series twice. Changed older tests expect the new sentence in place of the kernel's code. No migration, provider, runtime, right or lock changed.

## Blocking
None.

## What holds (traced in the code; the figures are the lane's tests or worked by hand)
- **As many units as numbers.** 5 frames with 4 numbers, or one number twice, are refused in the form and again before the yes. The kernel refuses a unit line whose quantity is not 1.
- **All or nothing.** One press is one transaction and one entry. 201 lines are refused in words, 200 go through, and the undo's reader no longer stops at 101 lines.
- **A number that exists, or is taken at the same moment.** It is named before the yes and checked again under the item's lock. Of two people with F-005, one wins and nothing of the other's press stays. The check is per item and per company.
- **Cents.** 484.50 over 5 is 96.90 each. 100.00 over 3 is 33.34, 33.33, 33.33. Leftover cents go round account by account, so each account gives exactly its part and the lines add up to the entry. The review and the booking use the same lines in the same order.
- **Books equal to stock.** The restated reconcile functions group several additions under their one entry; the job's own list counts the entry once. The readers I followed (cost of a line, cost plan, finished so far) work per movement or by EXISTS, so none counts an entry five times.
- **Undo.** All lines together give the exact mirror. A part gives an entry over its own cents, account by account. The same line twice is refused, and finishing again works. Finishes booked before the migration (no line named) still undo.
- **A part finished earlier.** The plan is untouched: this press takes only what the plan gives for its quantity. Second press: refused as before.
- **By lot, or without numbers.** Unchanged: a lot line keeps its quantity, and a list on an item without numbers is refused.
- **Rights.** The finish still asks for both rights, at the review and at the booking. The several lines are saved by the ordinary line action, and the records of the pieces by their own type's actions, both as the person. No new role, right, account or tax rule.
- **Real sign-in.** Finished goods stay closed. No new kind of change. The boxes on Receive and on a count are on pages already open.
- **Locks (ADR-0094 point 9).** Record, item, stock period, books row, then all is worked out again. Nothing new is locked before these.
- **Migration.** Every restated function starts from its last text (0288, 0299, 0330, 0348); nothing is dropped.
- **A receipt line that came from an order line.** I looked for a silent loss here: every link a company's design adds to a line is one the form knows, so the new lines keep "Origin", and the order counts 5 of 5. A line entered in another unit (1 case of 5) cannot come out as 5 cases: the server refuses a write with both quantities.
- **General.** Finish, built-in receipt, receipts a company built, and counts use the same reader. A company that follows no numbers sees nothing new.

## Filed (no round)
1. A line with another REQUIRED number (a company's receipt with a required "Weight 2.5") cannot follow the sentence "Empty Weight here first": the save then asks for it. Typing 0, saving, and giving the weight on each line works. Nothing is saved wrongly. Let the sentence say "Empty it, or put 0" at a later touch.
2. Whole numbers without decimals (a field "Boxes" 4) and texts are still copied to every line, as the note says.
3. When the cents are too few for several accounts, the refusal comes at the booking and not in the review. Nothing is booked.
4. The higher limits (200 rows, 256 KB form) apply to every page that uses them.

## Tests owed at the join
- With ROLE-LINE-1: a role with only its own lines saves five numbers on its own finish, and is refused on another's.
- A role that may not see an optional value of the line: the note is shown, and the first line keeps the value.

## Join notes
- **278** owns 0353 to 0355, and pieces of 280 and 281 use 0353 too. Take the next free number, after 0348. The six controls and the older ones that now name `0353_numbers_many.sql` move with it. In the branches I scanned no other piece restates a `stock_finish*`, `stock_book_document` or reconcile function; repeat that scan at the join.
- **278** also touches app-server, surface-composition, docgen-capability-executor, document-stock-executor, the interpreter and the gateway. LOST-SAYS-1 writes the moment in the company's words beside this summary: keep both. A repeated press must name all the pieces opened, not the first.
- **279**: LINES-FOLLOW-1 (document-editor, stock executor, gateway, opened-record-run), LINES-MOVE-1 (document-generation: keep 200 for lines that go back and 100 for the others), CLOCKS-1 (opened-records). A kept hold must not be asked for goods that come in.
- **280**: number of the migration only, as far as I saw.
- **281**: ROLE-LINE-1 (interpreter, opened-record-run), STEP-REQUIRED-1 (gateway), BILL-ACCOUNT-1 (document-editor, document-generation, gateway; it restates only `inventory_document_immutable`).
- TASKS-MAKING's test of today's refusal for task 33 ("one line at a time") must turn into one press: 5 at 96.90, 484.50, work order 0.00.
- Make the schema snapshot, the pins and the part pairs anew; the shard numbers 729 to 733 may be taken.
