# COST-HIDDEN-1 — Who may not see costs does not see an item's standard cost

Status: STOP (being built; this is the first commit of the lane)
Branch `packet/COST-HIDDEN-1` from `packet/BATCH-258` `6a683b6d7`. Decided by the owner, 2026-12-23. Critical: permissions.

## Exists, missing, slice
- **Exists:** the item's standard costs (CAD, USD, EUR) are plain fields. Eight item queries select them and all ask for "item read" alone, so whoever reads items reads the cost: item page, "Stock by item", "Buying worklist", pickers.
- **Exists, the cost right:** there is no single permission. "Inventory value" (average cost and value of an item) asks for a set of reads in the company, beside "item read": stock movements, receipts and their lines, supplier bills and their lines, purchase orders and their lines (`valuation.ts`, `inventory-valuation-read-model.ts`). A job's costs ask for another one, "journal read" (`ledger_may_read`).
- **Taken as the right:** the set "Inventory value" asks for, read from the release, not listed again. It is the one that shows what an item costs. "Journal read" is not taken.
- **Missing:** a field that is withheld for want of a right. Totals have it (`withheldFieldIds`); plain fields do not.
- **Slice:** at the query gateway, where every item field is read, the three fields leave the query for a person without the right, before searching, sorting, filtering and reading, and are named as withheld. Pages say "not shown to you" once. Who may write purchase prices keeps the price a purchase line starts from.
- **Not in the slice:** a general "hide this field" for any field in Customize.
