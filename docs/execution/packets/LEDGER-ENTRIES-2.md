# LEDGER-ENTRIES-2 — one press that takes back a press with two entries

Status: DESIGN (ready to read)
CI tier: pending full
Lane 2026-12-23, `packet/LEDGER-ENTRIES-2` from `packet/LEDGER-ENTRIES-1` 31f9ebb60. Tier: Critical (the posting kernel). Migration 0273, no reader. No right, account, tax, screen or Customize choice. Used by at least two trades: a rental company that takes back "unit lost, billed", a repair shop that takes back "parts taken, job invoiced".

## Searched first
No branch, record or migration has it. 0272 refuses every mirror in a plan (`original IS NULL`); without a plan the marker refuses the second mirror. `ledger_intercompany_reverse` is its own pair over two companies and stays as it is.

## What is built
`platform.ledger_plan_mirrors(release, company, invoices[], slips[], items[])`, and one door in `entry-plan.ts`, `planJournalMirrors`. The caller names the DOCUMENTS (invoice records, stock transactions of the slips); the database finds the one entry of each and stores those IDs in the plan. No caller can name an entry that is not theirs. It counts entries, as 0272: fewer than two is no plan, and the single undo runs under today's guard.

## Locks, all before the first entry
| step | what | how | who wants it otherwise |
|---|---|---|---|
| caller 1 | stock identity keys of what comes back | waits | every stock movement |
| caller 2 | the customer's key | waits | payment, credit, Void by hand |
| caller 3 | records in the one order of 0056 (`lockStepRecords`): the pressed record, the invoice, the slip, its put-back, the record the slip was for | waits | everybody |
| plan 1 | customer's key; invoice row; its supplied lines; its recognition rows | asks, never waits | Void by hand takes the supplied lines BEFORE the key: waiting here would be a circle |
| plan 2 | number series of the invoice; the original entries by ID | waits, 4 s | Issue; another undo |
| plan 3 | items by ID (the slip's, and `items[]`: the part a merged one leads to) | waits, 4 s | slips, freight |
| plan 4 | the stock period row; the books row | waits, 4 s | all posting, Close |
"Asks" means: held already, or free and then held, or somebody else has it: 55P03, which is "try again" today. So a caller that forgot 2 or 3 is safe, only less patient. Void draws no number; the series is taken because the brief lists it, and costs nothing: whoever has it waits for the books anyway.

## The tripwire
A plan that names mirrors accepts only: `openItem.void` of the invoice whose entry it names; `stock.shipmentMirror` whose every movement is a return of a movement of the slip whose entry it names, items in the plan. Each named entry once: a stored mirror of it refuses a second one. Everything else in that transaction, a new invoice too, is `ledger.oneEntryPerTransaction`. A plan without mirrors reads word for word as in 0272. Not covered, refused as today: a credit note, a receipt, a supplier's bill, a part return, a carry-in, a slip whose entry came from the release of a held one.
At commit, each named entry must have its undo (a void's entry; a put-back's stored outcome, which may be "held" as by hand): both or neither, also when a caller forgets one.

## Unchanged
Accounts, amounts and lines of a mirror (the writer derives them), its day (the void: today, or the invoice's day when later; the put-back: the day on the put-back), its digest, balance and closed-period check; the two single undos; everybody who does not call the door.

## Tests
Kernel file: circles, order, tripwire, commit check. Journey file, real engines in one transaction: 9,400.00 and 11,300.00 with every figure; pressed twice; two people; a payment, a credit, a closed period between; racing Issue, a slip, a transfer. An older release beside it. Digests of releases before and after.

## Questions
None that stop the work. One company; the door is called by nobody yet.
