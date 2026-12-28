# CASH-BASIS-1 — Income and costs when paid, as a source of the report block

Status: BUILDING
CI tier: pull request
Branch `packet/CASH-BASIS-1` from `packet/BATCH-286` 83bd083259. Critical: money is read. Nothing posts and nothing is written.
**RULE ZERO, the test.** Which blocks make this? The report block (`addReportRevision`) over two more entries of `engine-sources.ts`. Can a company build the same without us? Yes: both ready reports are data that fill in its form; it can change, copy and take them off.

## For the owner's yes: new database functions (they only read; provisional migration 0402)
1. `north_star_internal.ledger_cash_lines`: tells, for one company and a period, the income and costs of each day by when they were paid.
2. `north_star_internal.ledger_cash_steps`: tells, paper by paper, why that differs from the profit in the books.
EXECUTE for `north_star_module_runtime` only, PUBLIC nothing; each asks the gate of the statements again inside. Helpers they share get no grant. No new table, role, right, account or tax rule. Provisional reader 284 for the saved choice about goods.

## What is reused
`BOOKS_COLUMNS`, `ACCOUNT_KINDS`, groups and rights (`books-sources.ts`); the readers of party and job (`books-source-read.ts` `partyJoins`, `jobJoins`); the gate `ledger_source_days` and the "who may read this type" of `ledger_source_lines` (0387); the days of settlements as `open-accounts.ts` `readApplications`/`readDays` find them; `ledger_recognition_schedule` (0198) for spread lines; `stock_accounting_companies` for the clearing account of goods.

## How a settlement is found, and its day
- One application record (`openItem.apply` of the running design) = one settlement: credit-side paper, debit-side paper, amount. Its company day is that of the change document that names it; undone: the day it was archived. If a paper's stored "applied" is not the sum of its live applications, the source is refused in words, as "Open accounts" does.
- Its day is that company day. Only when the money was itself entered on that same day, the day written on the money counts (entered and matched in one go), never before either paper's own day.
- Paper lines: the ledger lines of its issue entry without receivable/payable. Counted at settled S of total T: with C the running sum of the lines in their order, line i has `round(C[i]*S/T) - round(C[i-1]*S/T)`. It adds up to S always, and is the line itself at S = T. A settlement's rows are after less before.
- Money papers (an entry with a money account and an owed line): the owed part stands under "Not matched to a paper yet" from its own day, less what is settled, by day. Every row is credit less debit, so the rows with money or a settlement add up to the movement of the money accounts.

## Every way an entry is posted has one answer (h); a test reads the ways out of the database and fails on a new one
| Way (`entry_kind` / `reason_code`) | Answer |
|---|---|
| `openItem.issue`, `openItem.void` | a paper: by what is settled; a payment: money on its day |
| `openItem.carryIn`, `openItem.carryInVoid` | a paper of before: "Papers from before these books" |
| `recognition.run`, `.end`, `.reverse` | left out: the paper's line counts when paid, on the account the plan names |
| `stock.receipt`, `.receiptMirror`, `.release`, `.shipment`, `.shipmentMirror`, `.shipmentPartReturn`, `.supplierReturn`, `.supplierTakeBack`, `.difference`, `.differenceMirror`, `.opening`, `.openingMirror`, `.companyMove`, `.companyMoveMirror`, `.costAdded`, `.costUndone`, `.finished`, `.finishUndone` | goods. When paid for: left out. When sold or used: its cost as in the books |
| `bank.fee`, `bank.interest`, `bank.postReversal` | money without a paper: the other lines, on its day |
| `bank.deposit`, `bank.depositVoid` | between two own accounts: nothing |
| `fixedAsset.depreciation`, `.depreciationReversal`, `.disposal` | with money: its other lines; else "Written without money" |
| `postingRule.post`, `postingRule.reverse`; `manual`, `reversal`, `opening`, `repost`, `reclass`; `intercompany.*` | by shape: with money its other lines; else "Written without money", a reversal too, on its own day |
Goods received and not billed: no row until the bill is paid. A price difference on a bill is part of its goods. A bill's goods lines are those on the clearing, stock, cost of sales and price difference accounts.

## Careful answers (each can be changed by the owner or an accountant)
- Money lines with others on both sides: sorted when all others are income or cost (a sale less a fee), else "Not sorted" for the money that moved.
- "When paid for" or "when sold or used" is a new general part of a source, `chooses`: a choice a report must save, with no default. The form, the check and the assistant know it for every source.
- The proof's end is read from the first function; its steps come from balances at both ends, not from the rows; the rest is "Not explained".
- An invoice paid before it was entered counts on the day of matching.

## Questions
1. For the accountant: is a deposit already income when it comes in? It stands under its own name.
2. For the owner: money entered and matched on one day, but dated in a month that was closed in between those two presses, counts in that month. Rare; is that right?

## Where this stands
- Design pushed. Next: red tests with the figures, then the functions.
