# FREIGHT-COST-1 — Freight and other costs of getting goods in become part of what the items cost

Status: BUILDING
Base `packet/BATCH-257` 0a19fed0e. Critical: one migration (number provisional).

## Start
- **Exists:** stored cost facts per stock movement, replayed as one moving-average pool per company, item and currency (`inventory-valuation.ts`, `document-stock-cost.ts`, `stock_ship_relief`); a replay that spreads a late charge over receipts and works out what is left of it (`replayInventoryValue(landedCharges)`), used only for the estimate of built-in bills; one journal writer with a claim for the stock accounts (`ledger_claimed_origins`); the stock check against the books (`stock_books_reconcile`); supplier bills built in Customize that post a freight line to an expense account.
- **Missing:** in a company with stock in the books a receipt keeps its posted cost for ever. The value page says so: "Freight and other bill charges are not included". Nothing moves a posted freight amount into stock, and nothing undoes it.
- **Slice:** one confirmed act on the company page, "Add a cost to stock", and its undo. It reads any posted supplier bill and any posted receipt, of any type an owner built, so there is nothing to switch on per type. It moves the amount from the account the bill charged to stock (what is still there) and cost of sales (what is gone). A stored value-only fact joins the same replay every later take uses. No new ledger account or role; no second costing method.
- **Left:** a button on the bill's own page; a setting that names a type's cost lines; costs with sales tax (refused in words); companies without stock in the books.
