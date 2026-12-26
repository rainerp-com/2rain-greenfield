# BILL-PRICE-1 — A supplier's bill at another price than the goods came in at: the difference follows the goods

Status: BUILDING
CI tier: pending full
Branch `packet/BILL-PRICE-1` from `packet/COST-HOME-1` a17fc4750. Critical: money, stock, one migration (0328). No new account, role, right or tax rule; no question for the owner stops a part.

## Exists, and is reused
- 0261: value-only facts at the end of an item's book (`stock_cost_additions`, `stock_cost_shares`), `stock_cost_trace` (moving average through every take, return and merge), `stock_cost_allocate`, `stock_cost_place`, `stock_cost_lowest` (each day), `stock_cost_waiting`, the guard on takes dated before a cost. Every replay reads these facts already.
- 0317: the bill's Issue clears an arrival at its own cost (`bill_issue_exact_review`, `open_item_post_claim_plan`, `open_item_post_claimed`); the settlement row has a column for a price difference that was always 0. 0182: its exact void. 0248: goods sent back leave at the billed cents of their line.
- "Add cost to stock": a change kind on a supplier bill type (`declareStockCosts`) and its right, given by name only.

## New
- **The choice.** `declareStockCosts` takes `billPrice: true`: a bill of this type at another price is issued, and its difference follows the goods. Only on a bill that is compared with arrivals. Without it: same bytes, same refusals.
- **Issue.** One entry: clearing at the arrival's cost, tax claimed back as today, stock and cost of sales (on the job each take named) for the difference, payable as the bill says. One value-only fact per bill line, either sign. A part of an arrival may be billed (6 of 10); the rest stays open.
- **Review.** Each line: price received, price billed, difference, what goes to stock, to cost of sales and to which job. All of it is in the digest: what moved since is shown and asked again.
- **Void.** The entry's mirror and the facts' mirror together; refused in words when goods left since with their part, were merged or went back, or when a day since could not bear it.
- **Goods sent back** after such a bill leave at the billed price of their line (13.00).

## Doors and functions that change (0328, each from its last text)
- Restated: `bill_issue_exact_review`, `open_item_post_claim_plan`, `open_item_post_claimed` (0317); `bill_void_exact` (0182); `bill_claim_complete`, `bill_void_complete`; `bill_goods_returned`, `stock_receipt_position` (0248); `stock_cost_movement_guard`, `stock_cost_source_guard`, `stock_cost_facts`, `stock_books_reconcile_additions` (0261); `staff_member_closed_part` (0325, one row more).
- Wrapped: `stock_cost_undo_plan` and `stock_cost_review`: a price difference is no "added cost" that "Undo" can take out; only the bill's void does. A trigger says the same for every writer.
- New: who may (`bill_price_choice`), the plan (`bill_price_plan`), what a void asks (`bill_price_void_ready`), the writer (`bill_price_book`, `bill_price_unbook`).
- Doors: Issue, Issue and use a credit, Void, Send goods back, Take in again, every take (guard), "Undo cost added to stock", the value page. Not touched: built-in supplier bills.

## Locks (ADR-0094 point 9)
Bill row, bill lines, order lines, order, arrival lines (as today); **then the items, ascending**, then the clearing rows, then the company's books (the writer). A take holds its own rows, then the items, then the books; sending goods back takes items, then clearing rows, then books; the void takes items before clearing rows. So no two of them wait for each other. Plan and digest are read again after the locks.

## Refused
- As today, in the same words: no choice, no right to add cost to stock, costs hidden from the person, another currency, tax not claimed back, a closed month, another unit, a line without an arrival; a part of an arrival on a bill type with sales tax.
- New, in words: stock would fall below zero on a day since; the bill is dated before the goods came; some goods of the arrival went back before the bill; movements wait for the books; no cost of sales account.

## Questions
None that stop. For the owner later: a bill dated before its goods, and an arrival of which goods went back first, are refused at another price.
