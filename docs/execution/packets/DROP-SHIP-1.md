# DROP-SHIP-1 — The supplier delivers straight to the customer: cost and delivery in one confirmed act

Status: IN PROGRESS (design; building)
CI tier: pending full
Branch `packet/DROP-SHIP-1` from `packet/BATCH-270` b07ff7aaa. Critical: stock, cost, books, one migration (0304).

## Design

**Exists.** "Order for this" makes an order line that names the customer's line (`apply/line-stock.ts` `addOrderedOn`, `ordered-for-facts.ts`, `ordered-for-read.ts`). A confirmed arrival counts goods in at their own cost, Dr stock / Cr to be billed (`document-stock-executor.ts`, 0169). "Take" makes a slip and its yes books cost of sales on the record (`line-stock-draft.ts`, 0202); "Bill what was taken" bills slips once (0262). "Goods go back" clears the supplier side (0248, 0250). Several confirmed operations commit as one, rehearsed for the review (`record-writer-transaction.ts` `commitConfirmedSteps`; `semantic-operation-gateway.ts` `#invokeActionList`, `#postMade`).
**Unmerged branch `packet/DROP-SHIP`** (October, before the posting engines): built-in orders only, off the ledger, no cost. Read for its cases; no code taken.
**Missing.** An arrival always lies on the shelf until somebody takes it, at the shelf's average cost, and holds and "Take" treat the line as shelf goods.

**Smallest version.** One optional choice, `direct`, on "Order what its lines are short of": owner-built types only, two trades by test (a wholesaler's order; a repair job whose part goes to the site).
1. The customer's line gets a yes/no, "Supplier delivers it". The owner names the field of the order that holds the delivery address; the purchase order gets "Deliver to", filled from it.
2. A line that says yes is never held, never offered by Take and never covered by the shelf. It is "still to order" until an order brings it. The mark cannot change while a live order line names the line or anything of it was delivered.
3. One purchase order that delivers straight serves one customer's order, and has no shelf lines: it has one address. Refused at the save of a line, and again at the press.
4. The act is the arrival's own **Receive stock**. For such lines its review runs the whole act and undoes it, then says to whom the goods go and that nothing is put in stock. Its yes commits: goods in at the arrival's cost, a slip on the customer's line for the same quantities at the same place and moment, and that slip taken at exactly the cents of its arrival line, never the average. All or nothing.
5. The slip's line names the arrival's line (a new link the server alone writes). A slip that names an arrival can only be taken in the transaction that received it.

**Undo.** The arrival's own "Goods go back", for everything the act delivered: its yes first puts the slip back, then sends the goods back at the same cents, in one commit. Refused when the supplier billed the arrival or a live invoice line bills the slip, naming which, and for a part only. The order line and the customer's line are open again.
**A customer's return** is the slip's Put back that exists: the goods come to our shelf at their cost.

**Who.** Nobody gets a right. The act asks the receive right, the prepare right and the take right of the person; the undo asks put back and send back. Who is not shown costs reads the act without amounts, as today. Off until a company adds it; closed in the real sign-in.

**Every door.** Page, assistant's confirmation and gateway call reach the one operation: the gateway runs the whole act or refuses. Take by button, by named quantity and by a list step; the hold at opening, at arrival and on a lowered line; the order form, the import and the line's own save; a second press; two people at once.

**Amounts.** 2 at 80.00, sold at 120.00; 5 of the same item on the shelf at 50.00.
| After | Shelf | Stock | To be billed by supplier | Cost of sales | Customer's line |
|---|---|---|---|---|---|
| nothing yet | 5 | 250.00 | 0.00 | 0.00 | 2 to order |
| 1 of 2 delivered | 5 | 250.00 | 80.00 | 80.00 | 1 to bill, 120.00 |
| the other one | 5 | 250.00 | 160.00 | 160.00 | 2 to bill, 240.00, profit 80.00 |
| the act taken back, nothing billed | 5 | 250.00 | as before the act | as before | open again |
| supplier's bill 160.00 | 5 | 250.00 | 0.00 | 160.00 | same |
| the customer returns 1 | 6 | 330.00 | 0.00 | 80.00 | says 1 is back |

**Migration 0304.** `ledger_entry_planned` accepts, in a plan, an arrival's entry and the entries of the undo, only for items the plan locked. No table, right or account.
**Stays out.** Built-in order screens; items followed by lot or serial number; an order line for several customers' lines; printing or sending the purchase order; carriage; a supplier's bill at another price (reserved for the owner).
