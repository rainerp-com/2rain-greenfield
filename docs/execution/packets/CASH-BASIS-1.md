# CASH-BASIS-1 — Income and costs when paid, as a source of the report block

Status: CODE FINAL
CI tier: pull request
Branch `packet/CASH-BASIS-1` from `packet/BATCH-286` 83bd083259. Critical: money is read. Nothing posts and nothing is written.
**RULE ZERO, the test.** Which blocks make this? The report block (`addReportRevision`) over two more entries of `engine-sources.ts`. Can a company build the same without us? Yes: both ready reports are data that fill in its form; `when-paid-real.test.ts` builds a third on types a test made, with its own lines.

## For the owner's yes: two new database functions (they only read; migration 0402, provisional)
1. `north_star_internal.ledger_cash_lines`: tells, for one company and a period, the income and costs of each day by when they were paid.
2. `north_star_internal.ledger_cash_steps`: tells, paper by paper, why that differs from the profit in the books.
EXECUTE for `north_star_module_runtime` only, PUBLIC nothing; each asks the gate of the statements again inside. The seven they share (`ledger_cash_share`, `_settled`, `_parts`, `_papers`, `_sound`, `_seen`, `_rows`) have no grant; they hand the settlements on as one row type, `ledger_cash_settlement`, which holds nothing. No new table, role, right, account or tax rule. Reader 284, provisional, for the saved choice.

## How a settlement is found, and its day
- One application record = one settlement: two papers and an amount. Its day is the company day of the change document that names it. Money posted on that same day counts from the day written on it. Always the latest of that and both papers' days; undone: the day it was archived, never before that.
- A paper's lines are those of its issue entry without receivable or payable. With C the running sum of the lines and S settled of T: line i has counted `round(C[i]*S/T) - round(C[i-1]*S/T)`; a settlement counts after less before. Settlements go in the order they were written down.
- A payment waits under "Not matched to a paper yet" from its own day, less what is settled. The rows of money and settlements are the movement of the money accounts; a difference is a row "Not explained".
- Nothing is told (in words) while a settlement has no act that names it, a paper's own "applied" is another sum, more counts than was owed, a spread line is not the sum of its plan, or a kind of paper left the design.

## Every way an entry is posted has one answer; `when-paid-ways.test.ts` reads the ways out of the database and fails on a new one
| Way | Answer |
|---|---|
| `openItem.issue`, `.void` | a paper: by what is settled; a payment: money on its day |
| `openItem.carryIn`, `.carryInVoid` | "Papers from before these books", for what was carried in; what was settled before is not told |
| a paper without an entry | counts nowhere |
| `recognition.run`, `.end`, `.reverse` | left out; each bill line counts when paid on the account its plan names, else the one its months went to, else the one they will go to; what shares the line's account without dates is "Paid now for other months" |
| `stock.*` (18 ways) | when paid for: left out, but goods to or from an own company count on their day. When sold or used: cost of sales, price and stock differences as in the books |
| the same accounts on a bill or a supplier's credit | when paid for: goods, once paid. When sold or used: cost on the entry's day; what is paid for it is "Goods bought for stock" |
| `stock.costAdded`, `.costUndone`, when sold or used | that part of the bill's line becomes a purchase from that day, with what was paid of it; back when undone |
| `stock.finished`, `.finishUndone`, when sold or used | the credit on a cost account: "Costs moved into stock", inside the profit: it takes off what the bills count, and the goods count it when they are sold |
| `bank.*`, `postingRule.*`, `intercompany.*`, `fixedAsset.*`, manual, opening, reversal, reclass, repost | with money: its other lines on its day; without: see below |
Without money, line by line. Some accounts wait for their money: costs owed, prepaid costs, income of later months and, when goods count when paid for, stock and the account goods wait on.
- The lines on them are exactly the opposite of the entry's income and costs: nothing counts now, "Owed or spread by hand, no money"; it counts when paid.
- They are not: every line counts by itself, once. Income and costs under "Written without money", the waiting lines beside them with their own sign, taken back when paid. Wages 5,000.00 against 1,200.00 costs owed and 3,800.00 other debts: -5,000.00 and +1,200.00 now, -1,200.00 when paid.
- Another debt or another current asset (wages to pay, a company card, an own company) is no such account: the cost counts once, on the day it is written; paying the debt is "No income and no cost".
- Opening balances stay out: they were paid before these books.

Paid on an account of costs owed: "Costs booked earlier, paid now"; on prepaid costs or income of later months: "Paid now for other months"; both in the profit. A fixed asset that is sold: the money stands on the asset, gain or loss is written without money.

## The proof (`ledger_cash_steps`): each step from its own place
Books: income and cost lines of the ledger. Not paid yet, and paid or taken back now: what is open of each paper at both ends, by arithmetic of its own (`round`, not `ledger_cash_share`). Spread: plan and postings. Goods: stock entries, and bill lines that are no cost yet. By hand; not sorted: their entries. "Not explained" is the profit of the first function less all that. Two ties beside it: money rows with the money accounts, open papers with receivable and payable. They read the ledger's own lines, not `ledger_source_balances` (half a second each time, twice); the drawn cases hold the first against that function.

## The review of the design (REVISE at 7c293e97e), all seven done
B1 and B2: above, with their figures as tests. B3: by hand. B4: the steps above, both ties in the source. B5: latest day, order of writing. B6: one line for each bill line. B7: carried papers.
Filed points done: order of splitting, proceeds of an asset, wages named on the line "Not sorted", a type that left the design, hidden types (row IDs are digests), a saved report without the choice, speed.

## Careful answers (the owner or an accountant can change each)
- Money paid or taken on other current assets and debts stays outside the profit: a deposit given back is no cost.
- Money entries with lines on both sides are sorted when all are profit (a sale less a fee), else "Not sorted" for the money that moved.
- `chooses` is a new general part of a source: a choice a report saves, never a default. Form, check, page and assistant know it for every source (`source-report-choice.test.ts`, on an invented one).

## The review of the code (REVISE at 4353b7c76): C1 to C4 done, each red first
- C1 and C2: above. The same rule holds for goods written against another debt and for goods from an own company (`stock.companyMove`): in the first version they never counted when paid for.
- C3: "when all is paid, matched, turned back or sold in the end, both profits are the same to the cent": 300 drawn cases over more than 25 ways to post an entry, both answers about goods. The draw has other debts, own companies, finished goods, mixed entries and a sold asset now, also in the comparison with the plain model.
- C4: a dated and a plain line on one account are two lines, no refusal; the proof reads the settlements once; a line whose months have not begun names the account they will go to.

Filed by it: settlements read the change documents of every company of the tenant; wages paid with tax kept back stay "Not sorted"; question 2 stays a limit; the proof costs about 0.6 s for each year of history.

## Limits
- When sold or used: a bill still unpaid when the goods are finished moves the month, not the total.
- A cost owed that is written on "other current debts" and turned back next month counts in the first month and leaves in the second. "Costs owed" is the place for it.
- A machine or stock written against costs owed shows its amount there and back: plus now, minus when paid, together nothing.
- The two ready reports carry their choice apart: made with two different ones they end at two profits.

## Speed (this sandbox, 4 cores; the limit of a report stays 5 s)
10,000 payments on 12,000 paper lines a year, three such years behind them, on a loaded machine: the year 2.5 s, its proof 3.8 s (4.4 s before C4, same machine, same minute); one month 1.5 s and 2.5 s. Two such years side by side can meet the limit and are refused in words.

## Questions
1. For the accountant: is a deposit already income when it comes in? It stands under its own name.
2. For the owner: money entered and matched on one day but dated in a month that was closed between those two presses counts in that month. Rare; is that right?

## Gates so far, in this sandbox (4 cores, no real docker)
- Own PostgreSQL files: when-paid-cases 22, -real 9, -ahead 2, -ways 1; source-rights-everywhere 2 (both sources, every column, every right to a list). Unit: source-report-choice 4, -form 7.
- The three hundred drawn cases, ten periods each (five, for both answers about goods): same rows as a plain model, money rows = movement of the money accounts also by `ledger_source_balances`, nothing left over.
- **The proof over books other tests left** (scratch copy, not committed): after eleven older tests of bills, bill prices, finished goods, returns, prepaid costs and their credits, carried papers, assets and companies, both functions were read for the whole time and each month. Nine tests left 29 sets of books: all closed at 0.00. One names a kind of bill its design does not know: nothing is told. The one of the bank was not read (its database is another one).
- Older PostgreSQL files green: source-report-books, -sql, cash-flow, application-grants, engine-grants-explicit. `migrations`: 3 red here and the same 3 on the base (this sandbox sorts one pair of functions the other way).
- Controls red and restored: the five of `CASH-BASIS-1.expected-red.json`, and `br1-paper-type-as-zero` of BOOKS-REPORT-1, whose line moved.
- Types, eslint, prettier, `regen-shared --check`, boundaries, application release, language coverage, all manifests: clean. `company-rule-pins.json`: four digests moved; compared piece by piece with the base: additions only.
- Red without this lane too: `ai-builder-parity`, `bill-rules-draft`, `combined-business-compose`, `learn-tour`; `test-lock-observability` needs docker.

## Where this stands
- The code review's C1 to C4 are written and green in the own files; the gates of what they touch are running. Then "CODE FINAL AGAIN" for the read of the difference.
