Verdict: REVISE
7c293e97ec7cb1b9381084ddd340bc7007f6c776

Only the design is pushed; there is no code yet. "Design" = docs/execution/packets/CASH-BASIS-1.md. Read against the code, nothing was run.
The base is right and may go on: one application = one settlement, the split by running sums, the undo by `archived_at`, two sources, ready reports as data. RULE ZERO holds: no page of ours, `chooses` is general, a company can change, copy and take off both reports.

## Blocking

**B1. "When sold or used" loses the cost that a bill itself books.** Design lines 28 and 33: all cost of sales, stock, clearing and price difference lines of a bill are "goods", and only `stock.*` entries bring "its cost as in the books". But a bill at another price books cost of sales in its OWN entry, `openItem.issue` (db/migrations/0348_bill_price.sql:15-17, 1400-1412), and a supplier credit for returned goods books `purchase_price_variance` in its own entry (posting-kernel-guarantees.md, "Price difference").
Example: 10 pieces come in at 10.00, 4 are sold (cost 40.00). The bill says 110.00: clearing 100.00, stock 6.00, cost of sales 4.00. The books say cost 44.00; the design says 40.00. The 4.00 is in no row.
Cure: for "sold or used", cost of sales and price difference lines count as in the books on their entry's day, WHATEVER entry holds them, also the void. Only clearing and stock lines are the purchase. Then the paper's settlement leaves those lines out. Red test with these figures.

**B2. "When sold or used" makes profit out of nothing when a bill's cost is moved into stock.** Design line 28 counts `stock.costAdded` and `stock.finished` "as in the books". These entries CREDIT the expense account the bill charged (0261_stock_cost_additions.sql:4-10; 0288/0330 for finished goods), paid or not.
Example: freight bill 50.00, not paid, spread in December: stock 30.00, cost of sales 20.00, expense -50.00. December shows 30.00 of profit although no money moved and nothing was earned. When the bill is paid in January, 50.00 of cost: right in the end, both months wrong.
Cure: the credit on the expense account counts only as far as that bill line was already counted as paid. The rest lowers what later settlements of that line count. `stock_cost_additions.source_entry_id/source_line_number` names the exact line, `undoes` its undo. For `stock.finished` there is no such line: give the credit a kind of its own ("Costs moved into stock"), outside the profit, and a step in the proof. Test unpaid, paid before, half paid, undone.

**B3. Accruals count as a cost when nobody paid. Rule g of the brief is itself wrong here.** Design line 32: every entry without money is "Written without money", which the ready report puts in the profit unless a company takes it off. Right for depreciation; wrong for costs owed, income received ahead and prepaid costs written by hand, which cash basis exists to leave out.
Example: 31 December journal, costs 500.00 against `accrued_liability`, turned back on 1 January (`reverseOn`); the bill of 500.00 is paid on 20 January. Cash basis: December 0.00, January 500.00. Design: December 500.00, January 0.00. The total is right, both months are wrong: exactly what rule h forbids ("a journal with its reversal").
Cure: an entry without money whose other side is accrued_liability, deferred_revenue, prepaid_expense, other_current_asset or other_current_liability gets a second kind ("Owed or spread by hand, no money"), NOT in the profit and a step of its own in the proof. Depreciation, disposals and entries between income and cost accounts keep the first kind. Say also what a paid bill line on such an account is (bill of 500.00 booked on accrued_liability, journal never turned back): today no line of the design answers it, and that cost would never appear.

**B4. The proof can hide a fault, and its steps are not written down.** Design line 38 says "steps come from balances at both ends, not from the rows", without saying which balances. Lines 9-11 let both functions share helpers. If the paid part of a paper comes from the same helper on both sides, a wrong split cancels.
Example: a bill of 1,050.00 (1,000.00 and 50.00 tax), 525.00 paid, wrongly split 525.00 and 0.00. Cash profit is 25.00 too low; the step "not paid yet" from the same helper is 475.00 instead of 500.00; "Not explained" reads 0.00.
Cure, in the record before the function is written:
 1. The list of steps, each with its own source: unpaid papers at start and end; unused credits; papers settled before their own day; spread income and costs (from the schedule and its postings); goods (clearing and stock balances, B1, B2); no-money entries of B3; papers from before; the income and cost lines of "Not sorted" entries. "Not sorted" and papers from before are missing today, so the proof cannot close with them.
 2. The unpaid part per line in the second function worked out by a second way (the open share from the paper's stored total and balance, not the shared split helper), or the plain row by row model as the test's only judge.
 3. Two ties to the ledger that read `ledger_source_balances`, shown under "Not explained" when not 0.00, each with its amount: all rows with money or a settlement = movement of the money accounts; open papers by side = the receivable and payable accounts at both ends.
 4. Both functions take the goods choice and refuse NULL or an unknown word; the ready pair must carry the same choice, or the proof ends at another profit than the report beside it.

**B5. The day of a settlement can be before the money.** Design line 18: "never before either paper's own day" stands only with the exception for money entered the same day. Papers may be dated ahead: the writer refuses closed and too early days, not later ones (0326_result_marks.sql:593-600), and a void is dated `greatest(today, own day)` for that reason (0348:492).
Example: a payment of 100.00 dated 2 February is issued on 30 January and matched on 31 January. The design counts 100.00 of income in January; the bank moves in February.
Cure: day = greatest(day by the rule, day of both papers' entries), always; undo day = greatest(day of `archived_at`, that day). "Entered" must mean ISSUED (posted), not when the draft was typed.

**B6. A line spread over months can hold several accounts.** Design line 27: "on the account the plan names". The issue posts ONE holding line for all dated lines of a paper (0375_line_accounts.sql:672, `INTO STRICT account`), while the schedule keeps an account per bill line (:684), which may be empty.
Example: one bill, insurance 700.00 and software 500.00, both for a year: one ledger line of 1,200.00 on prepaid costs, two accounts in the plan. One of them would get 1,200.00, or the join would count 2,400.00.
Cure: replace the holding line by one line for each `line_id` (`line_total_minor` once, not for each period), refuse in words when they do not add up to the ledger line. Where `account_id` is empty, use the account the run posted to, else show the kind alone: today's account map would change a finished month when somebody remaps it.

**B7. Papers issued before the books began have no answer in the table.** An issue can have no entry (`not_posted` 'booksNotStarted' or 'zeroTotal'; 0375:204) and can later be adopted for its OPEN BALANCE only (0155_open_item_carry_in.sql:512-513, 623).
Example: invoice 1,000.00, 400.00 settled before the books, adopted with 600.00, then 600.00 paid. The stored settlements are 1,000.00, the entry's T is 600.00, so S passes T, "S = T is the lines themselves" fails, and 400.00 that never was in the books gets a row.
Cure: a settlement counts only when it was made while both papers had an entry; for an adopted paper S starts at 0 with T = the carried amount. Always check T = the owed line of the entry, S between 0 and T, and never divide by a T of 0. The test on "ways" reads `open_item_post_dispositions` as well as the entries.

## Asked and found right
- Payment, payment run, card, credit note, write-off, held deposit, money ahead and refund all settle through one kind of record; a paper with something applied cannot be voided first. A deposit is a "hold" paper on `other_current_liability`, not `customer_deposits`: the kind "Deposits" must know that account by the paper, not by the role.
- The split adds up to the cent, below zero and after an undo too. A posted end is never matched with an unposted one (0155:496-501).

## Filed, not blocking
- Rule b, for the owner and an accountant: money of 28 December matched on 6 January is January income. By cash rules it is December's. The line "Not matched to a paper yet" makes it visible; the ready report should print a warning when it is not 0.00.
- Order of splitting: take settlements in the order they were RECORDED, not by day, or a late entry with an earlier day moves cents between lines of a later one.
- Line 31 and line 36 disagree on a machine sold for money (both sides, not all income or cost): say one; suggested: proceeds under "Fixed assets", the gain a step of the proof.
- Wages with withheld tax (5,000.00 cost, 3,800.00 bank, 1,200.00 owed) end under "Not sorted": honest, but common; say it in the report's words.
- A paper or application type taken out of the running design: its settlements must be refused or named, never dropped.
- Goods moved between own companies and paid by journal never count as goods "when paid for": name it as a limit.
- Rights: row ids and the paper and payment columns must hold no record id or number of a type that reads `hidden`; the steps, paper by paper, need the same rule as `ledger_source_lines` (0387:41-56). Ask the right to every settled paper's type, also the credit note's.
- A saved report without the goods choice (copied, imported, drafted by the assistant) must be idle and say so.
- Speed is not in the design: every settlement since the start is needed, with its day out of JSON events. Measure 10,000 payments a year with three years behind them, and only open papers and those that moved in the period.
