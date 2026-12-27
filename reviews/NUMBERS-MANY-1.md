Verdict: ACCEPT
39f860b5e243f6083b53beae4eef8b27ebbe97c7

The one full code review of NUMBERS-MANY-1, against its base 13bc904ac (BATCH-277). Read with git show, diff and grep only; nothing was run by me. The record names no code that is still missing. Its Gates section is still an empty placeholder and its status is BUILDING, so this ACCEPT stands only with the lane's gates and the full CI run green on this code.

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

## Filed (no round; the first is worth a small commit before the join, without a new read)
1. **A count refuses numbers that are rightly there.** 38 jacks are in stock and the counter pastes 40 numbers, 38 known and 2 found. The form says the 38 "are in stock already" and stops, though the kernel lets a count name a unit where the ledger has it and moves nothing. No figure goes wrong, and one number typed on each line still works. Cure in `document-editor.ts`, `numbersOf`: do not ask `inStock` when the number field is the count's (`COUNTED_NUMBER`).
2. A split line copies every value. An amount typed for the whole line (freight 100.00 on a line of 5) becomes 5 times 100.00 on the draft. Prices for one are right. Say so in the note beside the list.
3. A value the person may not see is empty on the new lines while the first line keeps it. A required one is refused; an optional one is left out without a word.
4. When the cents are too few for several accounts, the refusal comes at the booking and not in the review. Nothing is booked.
5. The higher limits (200 rows, 256 KB form) apply to every page that uses them, not only to these.

## Tests owed (with figures by hand)
- With the cure of 1: 2 known and 1 found in one list on a count give 3 lines, and stock goes from 2 to 3.
- A receipt line of 5 from an order line of 5, split into 5 numbers in the form: the order says 5 of 5, and 0 again after Reopen.
- After the join with ROLE-LINE-1: a role with only its own lines saves five numbers on its own finish, and is refused on another's.

## Join notes
- **278** owns 0353 to 0355, and pieces of 280 and 281 use 0353 too. Take the next free number, after 0348. The six controls and the older ones that now name `0353_numbers_many.sql` move with it. In the branches I scanned no other piece restates a `stock_finish*`, `stock_book_document` or reconcile function; repeat that scan at the join.
- **278** also touches app-server, surface-composition, docgen-capability-executor, document-stock-executor, the interpreter and the gateway. LOST-SAYS-1 writes the moment in the company's words beside this summary: keep both. A repeated press must name all the pieces opened, not the first.
- **279**: LINES-FOLLOW-1 (document-editor, stock executor, gateway, opened-record-run), LINES-MOVE-1 (document-generation: keep 200 for lines that go back and 100 for the others), CLOCKS-1 (opened-records). A kept hold must not be asked for goods that come in.
- **280**: number of the migration only, as far as I saw.
- **281**: ROLE-LINE-1 (interpreter, opened-record-run), STEP-REQUIRED-1 (gateway), BILL-ACCOUNT-1 (document-editor, document-generation, gateway; it restates only `inventory_document_immutable`).
- TASKS-MAKING's test of today's refusal for task 33 ("one line at a time") must turn into one press: 5 at 96.90, 484.50, work order 0.00.
- Make the schema snapshot, the pins and the part pairs anew; the shard numbers 729 to 733 may be taken.
