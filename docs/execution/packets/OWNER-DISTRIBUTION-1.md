# OWNER-DISTRIBUTION-1 — An owner ships an order in parts, bills it and takes some back by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Base `origin/main` `817c849c7`. No migration, no permission or grant, no Critical-list file, no workflow dispatched. Shard 180 is provisional.

**Exists (file evidence, each step tried on the signed-in staff pages first).** Order with a per-slip limit, slip, whole-slip return (`apply/line-stock.ts`, `line-stock-draft.ts`); what is still owed per item, "Committed" on Stock by item (BUILDER-STOCK-REMAINDER-1); receipt at actual cost (BUILDER-SUPPLY-REMAINDER-1); customer bill, receipt, release, void; refund design and one-step refund (`component-registry.ts` "New customer refund"). Costs frozen per movement and a database read of them gated on the reader's own grants (`inventory_book_history`, 0101/0166/0168).
**Missing.** The Inventory value page knew built-in receipts only: owner-built stock showed "unvalued". A receipt dated before stock already shipped answered "Access denied". Billing what a slip took, and the other steps under Gaps.
**Slice.** The page reads the posted costs; the refusal says what to do; one clicked journey over the whole cycle; every gap listed.

## Claims

1. `owner-clicks-distribution`: an automated test, acting as the owner in a real browser, from a blank company and by clicking only, received one item in two lots (4 at CAD 2.50, 3 at CAD 3.25), opened an order for 10, shipped the 7 there, read 3 still owed, received 5 at CAD 3.10, shipped the other 3, was refused a slip past the order, billed CAD 35 and CAD 15, took payment of the first, put the 7 back at CAD 19.75 (what they left at, not the average), closed the order, voided that bill and refunded CAD 35 from the customer's own payment. The same hosting steps come first as in the sale (install, invitation, storage drafting on), and home and the invitation are opened by address. Request log one for one; debts exactly the two hosting steps.
2. After every movement Stock by item and Inventory value show quantity, what is owed, value and average cost; at the end the value page (CAD 25.95), account 1200 on the trial balance, and the stored movements are equal.
3. Inventory value shows the cost of owner-built stock only to a person who may read every input of that cost; otherwise the units stay "unvalued" (`staff-fresh-inflow`, priced: shown, then one read revoked, then withheld). Same database check as posting; nothing widened.

## Gaps (missing generic block; none built, each needs an engine block, a migration or money logic)

1. **Bill what was shipped.** "Bill lines" bills the full ordered amount whatever shipped. The journey types each bill by hand; nothing ties it to the slip, and "Bill lines" pressed afterwards, even on the closed order, still drafts the whole CAD 50 again (seen; a draft a person must still issue). Block: bill a slip's lines, quantity taken times the order line's price, once per slip, released by a return.
2. **Ship what is there.** A slip takes the whole remainder up to a limit typed when the order was entered; an open order cannot be edited, so an order entered with too high a limit can only be discarded and cancelled. Block: a quantity on the Take step (its input is the record alone).
3. **Still owed, per order.** The order page shows ordered quantities and slips, not shipped or left per line; only the per-item total is shown. Block: a read of `lineStockPosition` on the record.
4. **Return part of a slip.** Only a whole slip can be put back. Block: a partial mirror in the posting kernel.
5. **A return does not touch money, and still counts as owed** until the order is closed: release, void and refund are four separate steps, and no credit note exists for part of a bill.
6. **Every new design switches stock accounting off for each stock action** until the owner enables it again on the company page; meanwhile the value page says "unvalued" and stock actions answer "Access denied". Block: carry the enabled actions to the next release (migration).
7. **"Access denied" is also the answer when an action is not enabled**, because the database answers the same for both. Block: a named refusal from the read.
8. The starter chart has two cash accounts; a refund is refused until one is switched off by "Put account" (clicked in the journey).
9. Sentences left: Void's review names an internal capability (an existing test pins it); "Bill this Dispatch orders's lines onto an Customer bill" (stored in published designs); the refusal pages have no link back.
10. Built-in shipments, orders and invoices still cost owner-built stock as "unvalued" on their own pages (only the item page reads the posted costs).
