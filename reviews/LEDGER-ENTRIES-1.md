Verdict: REVISE
6d3d3d75b63bdcf6a6aca1aeef89735ff7ed3c67

DESIGN READ, not the code review. In the words of the question: **GO WITH CHANGES**. Keep building.
Your two questions: (1) yes, lock the company's books row whole; it is right and simpler than guessing balance rows. (2) yes, a closed list of two kinds.
I looked at 0ee68d2799 only to see what it already answers. That is no review of it. Paths without a folder are in packages/postgres-provider/src; line numbers are at 6d3d3d75b.

## Changes, in order of weight

### C1. Rows that a step only NAMES are locked after the books row. This is a real deadlock.
The list locks the records it acts on. It does not lock those it names, and two steps take such rows FOR SHARE after the plan:
- "Bill lines" takes the customer: `requireLiveNames`, open-item-capability-executor.ts:4450.
- "Make a record" takes every link of the new record and of its lines, items included: `requireRelationTarget`, module-runtime-interpreter.ts:10506, called for each link of a create at 10327.

Example 1 (item). "Finish" raises a follow-up whose line links item B, takes item A, bills and issues.
1. Ann presses Finish. The plan holds item A, the stock period row and the books row.
2. Bob confirms a costed slip of item B for another job. He holds item row B FOR NO KEY UPDATE and waits for the period row (Ann).
3. Ann's follow-up line wants item B FOR SHARE and waits for Bob. Deadlock.
A goods receipt, a transfer by quantity, or freight added to B does the same (freight waits at the books row). The plan has only the items of the slips, so "against freight on the same item" passes and this one does not.

Example 2 (customer). Bob's list has one posting step (take) and also sets a field on the job's customer. He holds the customer FOR UPDATE and waits for the period or books row. Ann's bill step wants that customer FOR SHARE. Deadlock.

Smallest answer: before the plan, collect what the list's steps will name.
- Customers and other named records join `lockStepRecords`.
- Named items join the plan's item set, in one ascending order with the slip's items.
The kernel cannot check this class, so it needs the test under "Test first".

### C2. A plan over two companies misses one lock.
Every stock movement takes one exclusive key for the whole tenant and environment (0020, `advance_semantic_aggregate_generation`). Inside one company the stock period row hides it. The plan at 0ee68d2799 takes the period row only of companies that have items.
Example: the plan is company 1 with a slip and company 2 with only an invoice.
1. Bob's slip in company 2 holds its period row and the tenant key, and waits for the books of company 2.
2. The planned slip in company 1 wants the tenant key and waits for Bob. Deadlock.
Smallest answer: as soon as a plan has any item, take the period row of EVERY planned company. Or allow one company in a plan and refuse a second; neither known case needs two. Say which in the design.

### C3. "The records and the stock keys stand before the plan" is assumed, and nothing checks it.
The list reads the host's lines for the stock keys BEFORE it locks the rows (`#lockListStock`, then `#lockStepList`). A line whose item or place changes between the two gives a slip whose stock key is first asked for after the books row. The kernel compares items only, so a changed place passes it. A slip by hand that holds this key and waits for the period row closes the ring.
Smallest answer: once the rows are locked, read the lines again and take the plan's items from that reading. If an (item, place) is not among the keys already held, answer "try again" before the plan.

### C4. The table of callers is not complete. The next kind will be added from it, so complete it.
Callers of the writer that are missing:
- **Void** of an invoice or credit: customer key; for a credit also its host records and origin keys; supplied rows; the document.
- **Carry-in** (`open_item_carry_in`, kind opening): the document, then the books row. "Manual and opening" does not say it.
- **Hosted card page** (`card_complete`, `card_book`, 0117): the collection row, then the number series ROW without the series key, then the books row.
- **Release of a held stock entry** (`stock_release_hold`, 0231): obligation, release pointer, clearing rows, then the books row.
- **Part return** (`stock_books_return_part`).
Transactions that take the books row and write no entry are also missing:
- the deferred trigger `stock_movement_complete` (0258), at COMMIT of every stock movement, also by quantity only;
- merge of costed parts (`stock_book_merge`), stock enrolment, the cost of sales account, the intercompany accounts.
The Issue row misses the **origin keys** (`open_item_lock_origins`, 0262) and the supplied rows. They come before the number.
One sentence is wrong: not everybody takes the books row before an account. `bank_account` (0199) takes the cash account FOR SHARE first. True is: nobody holds an account row EXCLUSIVELY without the books row. That is enough for you.
None of these closes a ring with the two kinds today, provided C1 to C3 are done and the origin keys stay unreachable (C5). The card page would close one only if a receipt type and an invoice type shared one number series; I did not find a rule that forbids it. Taking the key inside `open_item_allocate_number` would settle it.

### C5. Origin keys: let the kernel refuse, so that a later packet cannot forget.
An invoice line that bills a quantity taken (`origin_line_id`) locks its origin key at bill and at Issue. Issuing or voiding a credit note by hand holds the same key and then waits for the books row. That would be a ring with a planned list. It cannot be reached now, because a list may not bill what was taken (linked-step.ts). TAKE-AND-BILL-1 would open it without a warning.
Smallest answer: such an invoice is not "in the plan" until the plan has a class for origin keys. One NOT EXISTS on `open_item_supplied_lines`, and one test.

### C6. State three things in the design that the text leaves open.
- **Lock strength.** Item rows and period rows FOR NO KEY UPDATE, as the stock kernel takes them (inventory-posting-service.ts:5740 and 6215). With FOR SHARE two lists would each hold a share and then wait for each other. 0ee68d2799 has it right; add the control.
- **Credit notes and receipts** carry the same reason `openItem.issue` on a receivable. The kernel must test the debit side, not the word "receivable". 0ee68d2799 does; add a refusal test for a credit and for a receipt whose series IS in the plan.
- **In a transaction with a plan, an uncovered entry is always refused**, also when the marker was cleared. The marker is a setting that any session can clear, and the intercompany pair clears it. The brief asks for a check on stored rows. One EXISTS on the plan table does it. Without a plan the marker stays as it is today.

### C7. Which lists plan, and which warnings stay.
- "Two or more posting steps" is not the same as two entries. In a company WITHOUT stock in its books, take plus issue is one entry and works today. The plan would now stop all posting in that company during every review, for nothing. Count entries: invoices, plus slips only where the company is enrolled. If it is enrolled in between, the tripwire refuses, which is safe.
- Still impossible, so the warning and the words must stay: take plus a CREDIT note, and take or issue on an action whose record has its own POSTING RULE (that is one more entry, of a kind not in the plan). The design does not say this.

## Answers to the other questions
- **Order against single entries:** with C1 to C3 I found no other ring. Identity keys, records, series, items, period, books agrees with a slip by hand, receipt, transfer, freight, Close, books start, chart, map, stock setup, recognition, bank, assets and the intercompany pair. Dimension targets are NOWAIT: they refuse and do not wait.
- **One ring stays, and it is known (STEPS-2):** Issue by hand of an open draft that the list bills onto. It holds the draft and waits for the job's lines or the series key; the list holds those and wants the draft. Nothing is written. Say so in the design, and test that the person pressing by hand ALSO reads "try again": PostgreSQL may end either one.
- **Savepoint, retry, nested call:** right. The locks, the plan row and the marker go back together at a rollback to a savepoint. A new transaction has a new number.
- **Known only after entry 1:** cost, accounts, balances and entry number all lie behind the books row, so nothing must be guessed. Items and series are known before. What still turns up unplanned is refused in words; never lock wider.
- **Held slip:** if the stock entry is held, the invoice is the first and only entry. This is right and as by hand. Test it.
- **Isolation:** READ COMMITTED. Entry 2 reads entry 1's counter and balances in the same transaction. Accounts, cost and period cannot move once the plan is held, and they are compared with what was read after that. No finding.
- **Forbidden changes:** none in the design: no amount, account, rounding, tax, date, right or choice.
- **Not needed for the two cases:** several companies in one plan.

## Test first
1. C1, example 1 and example 2, with the real list and the real slip. Red before the change.
2. One general probe for the whole class: let the list reach the end of its plan, then let other sessions hold each row the list's steps name. After the plan the list must wait for NOBODY (`pg_blocking_pids` stays empty). Every wait is a missing class.
3. The real pair: list against costed slip by hand, Issue by hand (same series; and the open draft), goods receipt, transfer by quantity, freight on the slip's item and on a named item, Void, Close, and advancing the stock period. `pg_stat_database.deadlocks` stays 0, except for the open draft.
4. C2, two companies with a slip in one of them, or its refusal.
5. Refused kinds inside a plan: credit, receipt, supplier bill, void, posting rule, intercompany pair; and an uncovered entry after the marker was cleared.

## Controls that are missing
The kernel test at 0ee68d2799 plans `items: []` everywhere, so the item rows, the period row and the `stock.shipment` branch are not proven there. Needed, one each: policy epoch, series key (also that its text equals issue-locks.ts), item rows, period row, books row, company order, FOR SHARE in place of FOR NO KEY UPDATE, named rows (C1), the (item, place) check (C3), the debit side.
The first red (two entries each over the same balances, tripwire off) is the real R4 deadlock. Good.

## Not checked
Nothing was run; every ring above is read from the code, not observed. I did not check how long a list may wait for the books row when posting never pauses (new FOR SHARE holders can pass a waiting list): give the plan a bounded wait. I did not check whether two item types may share a number series. The code at 0ee68d2799 gets its own review at "code final".
