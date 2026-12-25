# SHOP-RESULT-1A — The marks: which shop, department or place an income or a cost belongs to

Status: BUILDING
CI tier: pending full
Branch `packet/SHOP-RESULT-1A` from `packet/BATCH-273` c0bfd889f. Critical: money, one migration (0325, provisional). Design: SHOP-RESULT-1, slice 1a. "Shop" is only an example: the company names its own kind.

## What is built
- **Customize, "Result by..."** (`declareResultMark`): the name of the kind, the company's own list that holds it, and for each paper which link of a line and which link of the paper itself gives it. At most three kinds in a release, so for all companies together. A journal gets its two links from the change.
- **Order:** the line's own link, else the paper's, else no mark. Only income and expense lines take one. A link on a balance line itself is refused in words; the paper's link passes such a line by.
- **Kept with the entry:** the marks of ME-3a, through the one writer. No new store of marks.

## Every door that books income or expense, and what this slice does with it
| Door | Functions stated again from their last text | Mark |
|---|---|---|
| Journal by hand | `ledger_manual_plan` 0317 | chosen: line, else journal |
| Its reversal | none | copied by the writer |
| Invoice, bill, plain credit note | `open_item_post_saved_facts`, `open_item_post_counter_plan` 0188 | derived: line, else paper |
| Credit that names invoice lines | the same facts | copied from the invoice's entry |
| Void of each | none | copied by the writer |
| Months of a bill or an invoice | `ledger_recognition_*`, the scheduled plan, the run, the post 0319 | copied from the schedule, whose one column is widened |
| Supplier's credit for goods sent back, bill that clears received goods | none | none: balance accounts and the price difference (slice 2) |
| Stock, assets, bank, posting rules, two companies, opening | none | none (slices 2 and 3) |
| The writer | `ledger_write_entry`, `ledger_mark_copied` 0319 | asks and holds only a chosen mark (`FOR KEY SHARE NOWAIT`) |

- **Derived** is worked out by the database from the saved paper, never told by the application. Company and existence are checked, not the poster's right and not an archive.
- Without a mark no key is added: one digest of each writer is pinned before and after.
