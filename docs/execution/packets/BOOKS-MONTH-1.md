# BOOKS-MONTH-1 — A journal that repeats, a payment run, and a cash flow statement

Status: DESIGN (building)
CI tier: pending full
Branch `packet/BOOKS-MONTH-1` from `packet/BATCH-270` 50bda0f31. Critical by content: money, one migration (0310; 0304 on its branch), the posting kernel's plan.

## Question for the owner (built without it)
May a journal draft be MADE by the daily run with nobody pressing? ADR-0073 lets a run carry out only Generate charges. Until a yes: on its day the journal stands ready with every line on "Journals that repeat", and a person's press makes the draft.

## Exists
- The journal draft, its lines, Ready and Post: `packages/domain/src/bookkeeping/draft.ts`. "Reverse on" is the only later day it knows. No block and no unmerged branch repeats one.
- Repeating bills (REPEAT-BILL-1): `calendar-recurrence.ts` (the one date rule) and "Prepare what is due" in `ready-to-check.ts`. Both are reused.
- A supplier payment is an owner-built open item: issue, then apply to each bill, one at a time (`draftSupplierSettlement`). Several operations in one commit: `commitConfirmedSteps`; the same undone for a review: `rehearseConfirmedSteps`; several entries in one commit: `ledger_plan_entries` (0272), today for slips and customer invoices only.
- Income statement and balance sheet: `ledger_statement_page` (0187) under `ledger_report_access`. No cash flow statement.

## Smallest version
One change kind `declareMonthlyBooks` {part, entity, show}: `repeatingJournal` on the journal draft, `paymentRun` on a supplier payment type an owner built, `cashFlow` on the company's books. One key `monthlyBooks`. Without it no byte of a release moves and every new address answers 404. Closed in the real sign-in (list "after its own review").
1. **Repeats.** On a journal: "Repeat this journal", first month, last month. Table `ledger_journal_repeats` keeps versions (never overwritten), `ledger_journal_repeat_drafts` one row for (repeat, month). Change and stop count from a month on; earlier months keep their version.
2. **Payment run.** From the list of supplier payments: "Pay several bills". Open bills due by a day; tick; one review from a rehearsal of the very press; one yes; each supplier's payment made, issued and applied in ONE transaction. 0310 lets a plan hold supplier payments (payable against cash, nothing else).
3. **Cash flow.** From the income statement: money = accounts of kind cash and undeposited funds. Each entry's net on them goes to the kind of its other side.

## Who
Repeats: who may create journal drafts (and lines); reading them: who may read drafts. Posting stays Post. Payment run: who may create, issue and apply that payment type and read the bills. Cash flow: who may read posted books. No new permission, role, account kind or tax rule.

## Worked amounts
- Rent 2,000.00, January to March, day 1: on 1 January one draft of 2,000.00; two presses, one draft. Changed to 2,100.00 from March: 2,000, 2,000, 2,100. Stopped from March: two. February closed: "February 2026 is closed: the books are closed through 28 February", no draft; January and March are made.
- Bills A 100.00, A 50.00, B 25.00: totals 150.00 and 25.00, two payments, two entries, 175.00 out of the bank. A's 50.00 paid meanwhile: nothing is made, the page says so and shows 100.00 and 25.00 for a new yes.
- Opening 1,000.00; customers in 300.00, suppliers out 175.00, rent out 100.00, 400.00 from one own account to another: movement 25.00, closing 1,025.00.

## Undo
A wrong draft is archived like any other; its month is not made again (listed as made). A payment: take it off its bills and void it, as today. The part is taken off with the same form; what was made stays.

## Out
A bank file or any sending; the built-in vendor bill (no books); part payments and discounts in a run; other rhythms than monthly; the daily run; a prior period beside the cash flow.
