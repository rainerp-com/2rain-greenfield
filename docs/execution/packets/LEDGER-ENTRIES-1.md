# LEDGER-ENTRIES-1 — more than one journal entry in one confirmed transaction

Status: DESIGN (ready to read; building goes on)
Lane 2026-12-23, `packet/LEDGER-ENTRIES-1` from `packet/BATCH-263` b783863fe. Tier: Critical. Migration 0275, no reader. No permission, change kind or option.

## Design
**The fault.** Entry 1 keeps the company's counter row to commit. Entry 2 then waits for a row (account, balance, item, period, record, series) of somebody who waits for that counter. The live text of `ledger_write_entry` is 0210's; its rows were read there and in a statement log of one slip, one Issue and one list.

**Who calls the writer, and what each locks before the counter, in order** (all: release pointer, own grant, policy epoch first)
| caller | locks before the writer | in a plan |
|---|---|---|
| slip at cost: `stock_books_write` | stock identity keys; host and slip records; item rows; the company's stock period row; company books row; its two accounts | yes, `stock.shipment` |
| Issue of a customer invoice: `open_item_post` | invoice and lines; the records its lines came from; number series key and row; company; account map | yes, `openItem.issue` on a receivable |
| credit naming an invoice | the customer's key, the invoice, its recognition rows, then as Issue | no |
| supplier bill or credit; goods receipt, return, send back, merge | origin keys and clearing rows besides the above | no |
| freight: `stock_cost_journal` | bill, item rows, company books row FOR NO KEY UPDATE | no |
| intercompany pair | both companies, lower ID first; one entry in each | no, keeps its own exception |
| posting rule, manual and opening, scheduled reversal, recognition, bank, fixed asset | its own record or obligation; company | no |

The writer itself: company books row FOR SHARE; accounts; dimension targets (NOWAIT); dimension sets; balances; counter. **Only this one function writes sets, balances and counters, and it, Close, books start, the chart, the map, stock setup and freight all take the company books row first.** So whoever holds that row FOR NO KEY UPDATE (freight's mode; it excludes FOR SHARE) can never wait for one of those rows again: period, map, accounts, sets, balances and counter are one lock class, "the books of company X".

**The plan.** `platform.ledger_plan_entries(plan)`, once per transaction and before its first entry, for all its entries together, merged and sorted: policy epoch FOR SHARE; number series keys; item rows; stock period rows; books rows of all companies, lowest ID first, FOR NO KEY UPDATE. It stores what it locked, per company, in `north_star_internal.ledger_entry_plans` under this transaction's number; no role may write there. Records and stock identity keys are locked before it by the list, as today (`step-locks.ts`, `lockListStock`): the plan stands after the rows and in the place of the list's own series lock.

**The tripwire.** One entry outside a plan is allowed, as today. Any further entry is refused with `ledger.oneEntryPerTransaction` unless EVERY entry of the transaction is in the plan. The kernel decides that from stored rows, not from what the caller says: this transaction planned this company; the kind is one of the two above; every item of the slip's movements is among the locked items; the series of the invoice's allocated number is among the locked series. A plan after an entry, or a second and different plan, is refused. A kind not in the table's "yes" rows needs a new migration that names its rows.

**First caller.** A list with two or more posting steps plans the items of the slips it takes and the series of the invoices it issues, in its own company. The review's rehearsal does the same and is undone. A list with one posting step takes no plan and is as it was.

**Unchanged.** Each entry's number, date, digest, balance check, closed-period check, claim and mirror. A refusal of the second undoes the first and its number, because it is one transaction without a savepoint.

**Cost, said openly.** While such a list or its review runs, nobody else posts in that company; since the counter is held to commit, that is so today from the first entry on. Close and freight wait for it as for any posting.

**Asked of the reader.** (1) Locking the books of the company whole instead of single balance rows: fewer rows, no guess before the entry exists. (2) The closed list of two kinds.
