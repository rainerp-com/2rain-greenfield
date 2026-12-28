Verdict: REVISE
4353b7c76595275ae24ffa4cad093136c684ad55

Read with git only, nothing was run; figures below are worked through the SQL by hand. "SQL" = db/migrations/0402_when_paid.sql.
Two points, both small, both the same fault: a cost is counted never, or twice, FOR EVER, and "Not explained" stays 0.00 because a step takes the amount. Both come from cures I ordered in the design review (B3 and B2). The rest is sound.

## Blocking

**C1. A cost booked against "other current debts" is never counted.** SQL:147 puts `other_current_asset` and `other_current_liability` among the accounts "owed or spread by hand", so the cost is left out when it is written (:197, `by_hand`). But when that debt is paid, its line is `apart` (:176), no cost either. Only `accrued_liability`, `prepaid_expense` and `deferred_revenue` come back when paid (:175).
Example: 31 January, a wages journal: cost 5,000.00 against "Wages to pay" (other current debts). 3 February it is paid from the bank. January: `by_hand` -5,000.00, outside the profit. February: `apart` -5,000.00, outside the profit. The books say 5,000.00 of cost, the profit when paid says 0.00 for ever. The proof says "Owed or spread by hand, counted when paid" 5,000.00, which is not true, and ends at 0.00 left.
The same happens to: a purchase on a company card written by journal; expense claims posted by a company's own posting rule (that account kind is allowed there); and our own `intercompany.post`, whose due-to account MUST be `other_current_liability` and due-from `other_current_asset` (0185_ledger_intercompany.sql:9-10, 141-143): company B's costs that company A paid never count in B.
A second form: one entry with 5,000.00 cost against 1,200.00 costs owed and 3,800.00 other debts is `by_hand` as a whole; later only 1,200.00 counts. And 100.00 cost with 5.00 tax against 105.00 costs owed counts 105.00 when paid.
Cure: (1) take the two `other_current_*` kinds out of `by_hand`: such a cost counts once, on the day it is written, as "Written without money"; paying the debt stays `apart`, so a deposit given back is still no cost. (2) Where the lines on costs owed, prepaid costs and income of later months are not exactly the opposite of the profit lines of that entry, the profit lines count as `hand` and those lines count beside them as `earlier` / `ahead` with their own sign (-5,000.00 and +1,200.00 now, -1,200.00 when paid). The step in the proof follows the same rows.
Price of the cure: a cost owed that is written on "other current debts" and turned back next month counts in the first month and leaves in the second. The total is right; the account "Costs owed" is the place for it. Say so in the record.
Tests: the wages example, an intercompany cost, the two mixed entries, each over both months and in all.

**C2. "When sold or used": costs that finished goods took over count twice.** SQL:196 calls the credit of `stock.finished` on a cost account `moved`, outside the profit (:329). The bill for that cost counted when it was paid, and the goods count again, that cost included, when they are sold. The record names it under "Limits"; it is a wrong profit, and making things is one of the first businesses this is for.
Example: outside work for an order, bill 50.00, paid in January. Parts 40.00 taken in January. February: finished, stock 90.00, credit 40.00 on cost of sales and 50.00 on the cost account. March: sold, cost of sales 90.00. Books: 90.00 of cost. Design: -50.00 -40.00 +40.00 -90.00 = 140.00, for ever; the 50.00 stands outside the profit.
Cure: `moved` counts in the profit (`counts` yes, inside the ready report's sum "Profit when paid", its step leaves the proof). All paid and sold, the total is then 90.00. What is left is timing: a bill not paid yet when the goods are finished gives +50.00 now and -50.00 when it is paid. If the lane can find the paid part in a few lines (the credited legs keep account and members of the bill lines, 0288), count only that; else name it as a limit. `stock.finishUndone` is the mirror.
Test: the example, month by month and in all, with the bill paid before and after the finish.

**One test that would have found both, and finds the next one:** in the drawn cases, let every paper be paid in the end, every debt by hand paid or turned back, every spread line run to its end and all goods sold; then over the whole time the profit when paid equals the profit in the books to the cent, for both answers about goods (without "Not sorted" entries and papers from before). Add entries on other current debts and finished goods to the draw: today 2400 is only drawn as a line of a paper (when-paid-drawn.ts:92).

## 1. The seven points of the design: cured, with tests that would be red
- B1: SQL:165-166, 172. Bill 110.00 for goods that came at 100.00, four of ten sold: 44.00 of cost in the bill's month, the 110.00 paid later stands outside the profit. Test there.
- B2: freight unpaid, paid before, half paid, undone: right (SQL:297-300). For finished goods see C2.
- B3: right for costs owed and turned back; see C1 for the rest.
- B4: the open part is worked out by `round` (:413), not by the shared rule; a wrong split now shows as "Not explained". Both ties are in the source, the control `cb1-left-over-hidden` holds the row.
- B5: SQL:72, 86-88; money dated 2 March and matched on 28 February counts in March. B6: one line for each bill line (:116-123). B7: `counts` (:70-71), T is the carried amount.
- The rulings: rule b's sentence stands on the line, "Costs booked earlier, paid now" is in the profit, order of writing decides the split, a report without the choice is idle and says why.
Worked by hand. Owner's example: December 30,000.00 income; January 30,000.00 income and 40,000.00 goods; proof 35,000.00 - 40,000.00 + 25,000.00 + 10,000.00 = 30,000.00, nothing left. Sold or used: December 30,000.00 less 25,000.00, January 30,000.00. Also right: 525.00 of 1,050.00 (500.00 and 25.00); three thirds with one undone (11.11 / 22.22 / 11.11 / 22.23 / 33.34); matched later and undone (three months, none changes); credit 20.00 and 80.00 paid; refund (waits 0.00 after); deposit (held in March, out and into the invoice in April); two currencies (never added); a prepaid year; a voided bill.

## 2. Can a cent go wrong unseen?
Apart from C1 and C2 I found none. The steps read the same settlements and the same sorting of lines (`ledger_cash_settled`, `ledger_cash_parts`) as the rows, so the proof fails on a wrong split, a line dropped, money or a debt without a paper, NOT on a line sorted into the wrong kind or a settlement on a wrong day. C1 and C2 are the first sort. The model and the test above are what guards those.

## 3. The two functions, for the owner's yes
- `ledger_cash_lines`: lets a person who may already read the company's statements see, for each day, which income and costs were paid, worked out from the books and from which payment settled which paper.
- `ledger_cash_steps`: lets the same person see, paper by paper, why that profit differs from the profit in the books.
- To know first: such a person can now also see of each journal entry how much of it was paid and when, also for papers they may not open. No name, number, customer or link of such a paper is told, only "Another kind of record". Nothing is written.
Checked: SECURITY DEFINER with fixed search_path, the 0387 gate asked first in both, unknown goods choice refused, tenant, environment and company in every read, PUBLIC nothing. The seven helpers have no grant, no definer right, and are held by when-paid-ways.test.ts.

## 4. RULE ZERO: holds
`chooses` is a general part of a source (engine-sources.ts), tested on an invented one; form, page, words and assistant ask the source, none knows this report. Both reports are data in ready-source-reports.ts; a company saves, renames, changes, copies and takes off its own.

## 5. Speed: right for now, not for a busy company's fifth year. Not blocking.
Measured with THREE years behind, so the third year passes. The proof of one month (2.3 s) is nearly all history, about 0.6 s for each year of 10,000 payments: a year's proof reaches 5 s in the fifth year. Two years side by side are refused already. It is refused in words, never a smaller figure. Smallest cure: the proof reads all settlements twice (SQL:387 and again inside `ledger_cash_rows`, :267); hand the first reading to the second as an array. That should take off about a second. Do it now if it is a few lines, else file it with the number.

## Filed, one line each
- SQL:53-55 reads the change documents of every company of the tenant before it keeps one: several own companies add up in the time.
- A paid spread line without an account shows the kind alone until its first month runs, then the account: a finished month keeps its amounts, but a line sorted by account moves.
- One bill with a dated line and a plain line on the same prepaid account is not the sum of its plan: the whole report is then refused for good. Let the rest be a line of its own ("Paid now for other months").
- Wages paid directly with tax kept back stay under "Not sorted" when the tax is on other current debts: visible, named, but the 5,000.00 is in no profit. The first thing an accountant will ask for.
- Question 2 of the record (a month closed between two presses): right as it is, rare, keep it as a limit.
