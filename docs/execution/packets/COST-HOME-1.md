# COST-HOME-1 — What goods cost comes from the movement that brought them in, whoever's record it is

Status: BUILDING (design and measurement; no product code before the orchestrator's note)
CI tier: pending full
Branch `packet/COST-HOME-1` from `packet/BATCH-274` 610cd3762. Critical: stock figures, who sees a cost, one migration in slice 1.

## For the owner (slices 1 to 3 do not wait for it)
**Q1. A bill at 13.00 for 10 that came in at 12.00: where do the 10.00 go?** Today an owner-built bill at another price is refused (`billClaim.priceVariance`, 0317); a built-in bill is accepted, and no cost reads its price. ADR-0093 (2026-12-22) lists this difference as *not approved*. (a) All 10.00 to "Price difference": the account exists, stock stays 150.00; this is the method of the 2026-12-11 amendment. (b) Into the goods, like freight: with 15 of 20 still here 7.50 to stock and 2.50 to cost of sales; needs that amendment changed. Recommended: (a). "A bill line that corrects the cost" is (b), so **that half of the brief stops here**.

## The finding
Owner-built goods do not need the built-in records for their cost: each movement of an owner's arrival, take and return stores its own (`inventory_cost_components`), and the average is replayed from those. The wire is a fixed list of seven types in `stock-cost-inputs.json`: `costReads` demands a list and a read right for each, or no costed action compiles.
**Measured with a throwaway prototype (about 5 changed lines in 4 files, not pushed): ask only for the types the release has.**
- Without both modules 20 steps of the three-in-one company fail today; with it 1 does ("Technician", whose test role names `goods_receipt read`), and the rest compiles.
- PostgreSQL, one history of owner-built documents, once with and once without the two modules: 10 at 8.00 and 10 at 12.00 = 200.00; 5 out = 150.00; one of the 12.00 sent back = 138.00 on 14. The same figures; the stock check names no difference, only checks without rows.
- **The trap:** cut so simply, a take at cost asks only for the right to read stock movements. Today the seven reads guard the cost. Slice 1 must put the owner's own arrivals in their place.
- Taking out purchasing alone fails 23 steps: four sales queries (cost of a shipment, an invoice, an order) name receipts and bills too. Slice 2.

## Every place that works a cost out from the built-in receipt or bill
| Place | What it asks | Owner-built today | Missing |
|---|---|---|---|
| `document-stock-dependencies.ts` `costReads`; `hasStockCostInputs` | seven lists and rights | asked although unused | the cut, slice 1 |
| `document-stock-cost-inputs.ts` `readCostBook` | the rows of all seven | own cost stored on the movement | absent types read as none |
| `domain/inventory/valuation.ts`, `inventory-valuation-read-model.ts` (value page, return review) | receipt lines, live bills with charges | stored costs, `inventory_value_costs` | same; the page's list of sources |
| same files, cost of shipment, invoice, order | the same, plus sales | own slips store their cost | slice 2 |
| `inventory-landed-cost.ts` | charges of a built-in bill, spread by receipt value | "Add cost to stock" (0261), with a journal | only where stock is in the books, slice 3 |
| `stock_read_held` (0311), `role-choices.ts` | the "take stock" tick stands in for the seven reads, by name | not covered | slice 1, migration |
| `stock-accounting-routes.json`, `order-action-routes.json` | the built-in post, send back, order actions | `documentStock` v5, v8, routes per release | nothing; they go with the module |
| `stock_cost_movements`, `stock_require_append`, `stock_ship_relief_average`, `stock_require_receipt_returnable` | `goodsReceipt` only as a sort word for effect `receipt` | `documentStock` beside it | nothing; stays for old rows |
| goods received, not billed (`bill_clearing_reconcile`), `stock_books_reconcile` | entitlements and facts, no type by name | the same tables | nothing |
| reconciliation, rebuild, `module-storage-materializer` | received quantity per order line, if the type is there | item flows (On order) | nothing |
| `conformance.ts` | rules for a family that is there | none needed | nothing; compiles without |
| `workflow-execution.ts` | trigger `goodsReceiptPosted` | a trigger on the record's step | nothing for cost; goes with the module |
| grant of 0234 (send back) | a right on `goods_receipt` | own right per return type | the row goes with the module |

## Smallest design
One function, "what brings goods in at a cost in this release", answers for compiler, reader and value page. Stock movements always. The six built-in types all together if any is there: some of the six without the rest is refused, never read as none. **Only when none is there**, the header and lines of every owner-built arrival at cost, with the list and right that arrival uses itself. With the built-in ones present every byte and every right stays as today.
A movement from a built-in receipt that the release can no longer read refuses the press, as now. No new role, right, account, change kind or reader; nothing new opens in the real sign-in.

## Slices, each safe alone
1. **The cut.** The function, `readCostBook`, the value page, the tick (0327 restates `stock_read_held` from 0311: it finds an arrival's types in the release's own plan). About 250 lines and tests; risk high, for who sees a cost. The exit list drops from 20 steps to 0; the Technician test then names no built-in read. Proof: 200.00, 150.00, 138.00 in both releases; the shipped app and the three-in-one byte for byte; a person without the arrival's read neither sees nor presses a costed take, with the tick presses and sees none; company B reads nothing.
2. **Costs on sales pages without purchasing.** The four queries take the same function. About 100 lines, no migration, risk middle. Proof: a built-in shipment of 5 costs 50.00 with purchasing out; margins equal as before.
3. **Freight, proof only.** 20.00 after 5 of 20 left: 15.00 stays, 5.00 to cost of sales, 165.00 on 15 (11.00 each); one of the 12.00 back: 153.00 on 14. Tests without the modules, no code expected; risk low. These two figures ran through the cost engine only, not yet on PostgreSQL.
4. **Price difference.** After Q1. (a) one migration, middle; (b) larger, touches every later replay.

## What changes when the built-in ones go (not this packet)
- Built-in freight is only an estimate on the page, put back to the day of arrival: the 5 sold then cost 55.00, not 50.00. The owner-built way books 5.00 later. A company without stock in the books has no owner-built freight at all: filed, blocks no slice.
- Where stock is not in the books, a built-in receipt's cost stands only on its line and goes with the module. Pre-tenant that is a re-baseline (ADR-0066); with a tenant it needs a copy first.

## Controls (slice 1)
`cost-shown-without-arrival-read`, `tick-shows-cost`, `half-a-module-read-as-none`, `unread-receipt-valued`, `other-company-arrival`. Older ones on `stock_read_held` follow it to 0327.
