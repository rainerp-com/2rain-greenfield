# LEDGER-ENTRIES-1 — more than one journal entry in one confirmed transaction

Status: BUILT (joined by batch 264; its full CI run is named there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51490789579
Lane 2026-12-23, `packet/LEDGER-ENTRIES-1` from `packet/BATCH-263`, merged again at 044fefa81 (its code final). Tier: Critical. Migration 0272 (see Decisions), no reader. No permission, change kind or option. One EXECUTE for the runtime login, on `platform.ledger_plan_entries`: it takes locks and gives no right.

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
3. After its plan a list waits for no row of a record, an item, the period, a series or the books: E3.p locks every row of the application the list does not hold, and the list still finishes. What is left is one key every stock movement of the environment takes (0020); its holder has its own rows already. Corrected at the join (BATCH-264): also a stale line it takes off the open draft, and the key of each source line billed whole (0262); beside somebody who has one the database may end one of the two, nothing written.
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
Run in the lane's sandbox (PostgreSQL 16, not GitHub's image), on the code after the last merge unless said.
- Typecheck, eslint and prettier on touched files; `regen-shared --check`; the schema snapshot written again without a difference; every control still names live text (6295).
- PostgreSQL: `ledger-entry-plans` 10, `step-posting-locks` 26, `step-posting-books` 9, `step-posting` 7. Before that merge: `step-posting-words` 9, `step-posting-approval` 5, `step-actions` 11, `step-list` 8, `step-edges` 13, `step-edges-locks` 5, `step-field` 7, `docgen-bill` 21, `line-stock-hold` 8, `migrations` 10, `application-grants` 4, `engine-grants-explicit` 6, `ledger-journal-core` 41, `ledger-intercompany` 11, `ledger-document-post` 24, `posting-rule-step` 4.
- Unit, all 377 files, before that merge: 4396 of 4401. One was ours (the merge list, cured), one ran while files were edited, three need Node 22.22.2; all five pass now, and the unit files touched were run again after the merge (92).
- Architecture: 420 of 426. The six others need Docker or a user that is not root, and fail on BATCH-263 alone too.
- Review: design read (go with changes, all seven taken), code read ACCEPT at 658869c28; its small rest is done here and has not been read again: the open draft locked first, the warning for an action's own rule, four more controls.

## Controls (all red as declared and restored)
- New, 22: entry-outside-the-plan, plan-books-row-left-out, plan-books-row-shared, plan-series-key-left-out, plan-series-key-beside-issue, plan-second-company, plan-after-a-hidden-entry, planned-credit-side, planned-supplier-bill, planned-series, planned-origin-key, planned-slip-item, second-entry-balance, plan-item-row-left-out, plan-item-row-shared, plan-period-row-left-out, plan-period-row-shared, named-item-left-out, named-records-left-out, open-draft-not-first, stock-key-not-asked-again, loser-at-the-invoice.
- `step-number-series-first` (STEPS-2) on its new test, and the 51 older ones that mutate `ledger_write_entry`, now in 0272.

## Not verified
No run on GitHub. No transfer by quantity and no real freight button beside a list, only freight's own lock function. `lockDrafts` with lines of another record on the same draft has no test: a list makes no such draft.

## Test it yourself
1. In a company with stock in its books, give a job's “Finish” the steps: make the slip, take it, bill, date and issue.
2. Press Finish on a job with one part. You read the cost posting and the invoice; confirm once.
3. The journal shows two entries, one after the other. Void the invoice: the parts stay out. Put the parts back: the void stays.
4. Close the period and try another job: nothing is taken, nothing is issued, and the next numbers follow on.
