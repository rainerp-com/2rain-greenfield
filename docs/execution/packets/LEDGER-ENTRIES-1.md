# LEDGER-ENTRIES-1 — more than one journal entry in one confirmed transaction

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-23, `packet/LEDGER-ENTRIES-1` from `packet/BATCH-263` 088454c48. Tier: Critical. Migration 0272 (see Decisions), no reader. No permission, change kind or option. One EXECUTE for the runtime login, on `platform.ledger_plan_entries`: it takes locks and gives no right.

## What it does
One press may take parts at their cost and issue the customer's invoice in a company that keeps its stock in the books (STEPS-TWO-ENTRIES-1). Entry 1 keeps the company's counter to commit, and entry 2 used to wait for rows of somebody who waits for that counter (ADR-0093 R4). Now one plan takes, before the first entry and for all of them: number series keys; item rows ascending; the stock period row; the company's books row, all FOR NO KEY UPDATE. Behind the books row no account, map, balance, dimension set or counter can be held by another. Records and stock keys come before the plan.

## Who calls the writer, and what each locks before the counter
| caller | locks before the writer (release pointer, own grant, policy epoch first) | in a plan |
|---|---|---|
| slip at cost | stock keys; its records; items; stock period; books; two accounts | yes |
| Issue of a customer's invoice | invoice, lines; sources of its lines; series; books; map | yes |
| Issue of an invoice that bills what was taken | also the origin keys (0262) | no |
| credit naming an invoice; void | the customer's key; the invoice or credit, recognition rows, origin keys, supplied rows; books | no |
| supplier bill or credit; receipt, return, part return, send back, merge | origin keys and clearing rows besides the above | no |
| release of a held stock entry | obligation; pointer; clearing rows; books | no |
| hosted card page | the collection; the series ROW without its key; books | no |
| freight | the bill; items; books FOR NO KEY UPDATE | no |
| intercompany pair | both companies, lower ID first, one entry in each: its own exception | no |
| posting rule, manual, opening, carry-in, scheduled reversal, recognition, bank, asset | its own record or obligation; books (`bank_account` takes an account FOR SHARE first) | no |
| no entry: the check at commit of every stock movement, stock enrolment, cost account, Close, books start, chart, map | books | - |

## Claims
1. The deadlock is real, and with the plan it is gone (kernel test, first two cases; L1).
2. In a transaction with a plan every entry must be in it, read from stored rows: each item of the slip, the series of the invoice's own number, the debit side, no line that bills what was taken. Any other entry gets `ledger.oneEntryPerTransaction`, also when the marker was cleared. Without a plan nothing changed.
3. After its plan a list waits for no row of a record, an item, the period, a series or the books: E3.p locks every row of the application the list does not hold, and the list still finishes. What is left is one key every stock movement of the environment takes (0020); its holder has its own rows already.
4. Both entries or neither, and no number is used up (E5). The same press twice writes each once (E2). Each is undone on its own later (E6). Each is what its own button writes (E1).
5. Beside freight (its own lock function), a slip by hand, a goods receipt, Issue by hand, Void, Close and the stock period, both sides finish and the database ends nobody (E3, B1 to B4).
6. A line that got another item meanwhile, or books not free for four seconds: "try again", nothing written (E3.s, E3.w).
7. Issue by hand of the very draft the list bills onto: the list locks the open draft before every other row, as Bill and Issue do, so the second waits, reads that it changed, and does nothing; the database ends nobody (B5). At the invoice he used to read "Access denied".

## Decisions
- One company in a plan; a second is refused by name (`ledger.planOneCompany`). More is LEDGER-ENTRIES-2.
- Entries are counted, not steps: without stock in the books, or with one entry, a list or its review holds the series and nothing else. An action whose own posting rule posts, and a list with a credit or a supplier's document, take no plan and are as before; Customize warns of both, and the refusal names it.
- The policy epoch is not in the plan: whoever changes it waits for no books row.
- Two document types cannot share a number series: `field-numbering.ts` refuses it, so the card page meets no plan.
- The number is 0272, not 0275: the migration stream must be contiguous (`loadMigrations`). The integrator moves it behind the last one of batch 263.
- `lockIssueNumbers` stays for lists without a plan; STEPS-2's control `step-number-series-first` now proves it there (B8).
- Tests moved between shards to stay at 301: three `invoice-words-*` files and `ledger-intercompany`.

## Listed
- Undoing both entries in one press is refused: a void and a put-back are mirrors, which no plan covers (LEDGER-ENTRIES-2).
- An entry written inside a savepoint is not seen by the check that finds a plan coming late when the marker was also cleared; no product path clears it.
- `ledger_entry_plans` keeps one row for each such press; nothing cleans it.
- While such a press runs, nobody else posts in that company. Its review holds the books too, for its own transaction only, which ends before a person reads anything; never while a person reads. Under posting without a pause it may wait, at most four seconds.
- A transfer by quantity is not raced: this test company has not enabled it. It holds the same rows as the receipt of B4.
- LOST-UNIT-1 calls `planJournalEntries` itself; the header of `entry-plan.ts` gives the order.

## Gates
@@GATES@@

## Test it yourself
1. In a company with stock in its books, give a job's “Finish” the steps: make the slip, take it, bill, date and issue.
2. Press Finish on a job with one part. You read the cost posting and the invoice; confirm once.
3. The journal shows two entries, one after the other. Void the invoice: the parts stay out. Put the parts back: the void stays.
4. Close the period and try another job: nothing is taken, nothing is issued, and the next numbers follow on.
