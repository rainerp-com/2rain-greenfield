# STARTER-2: the ready-made company does what the built-in orders do

Status: BUILDING (code final; the last gates run)
CI tier: pending full
Branch `packet/STARTER-2` from `packet/BATCH-276` `cbb12a54e`. Data and one generic reader of it; no migration, permission, role, account, tax rule, change kind or AI exception. Nothing built in is taken out.

**Missing blocks, named and not built around** (M1, M2, M4: PRICE-LIST-ANY-1; M3: PAPER-NAMES-1)
- **M1.** Price lists (customers of a list, dates, quantity breaks) price only a record type made new for them. The step takes the item's own list price.
- **M2.** Nothing holds a price for one item and one supplier. The buying list gives the preferred supplier and the last price paid; a purchase line typed by hand gets none.
- **M3.** A paper prints no name of a linked record and a slip's lines hold no words: the packing slip prints the order's lines as typed, not what one slip took.
- **M4.** A line's Amount that must be typed cannot become quantity × price. A person types 60.00.

| On the built-in orders and the customer's page | The block for own types on this base | Starter |
|---|---|---|
| Order, receive, bill, pay; sell, ship, invoice, collect; average cost | linked documents, settlements, takes at cost (COST-HOME-1) | was there |
| Goods held at Confirm, oldest first, let go | "What its lines are short of" with "How ... holds stock" | `hold-stock` |
| Price on a sales line | "What a field starts as" (M1) | `list-price` |
| Order from the Buying worklist, supplier and price | "Makes orders from the buying list" (M2) | `buying-list` |
| Amend an agreed order with an approval | an action back to the draft, with an approval | `approve-changes` |
| Credit limit that stops, or lets through | "Rule on an action"; a second action with a reason | `over-limit`, `credit-limit` |
| Invoiced and open per order | "Total of its lines", "Total of what its button made" | `billed-and-open` |
| Return and credit of a customer | part returns, credit note by line, "Draft a credit", refund | `customer-returns`, `credit-notes`, `return-credit`, `customer-refunds` |
| Return and credit of a supplier | "Goods can go back", supplier credit | `goods-back`, `supplier-credits` |
| Print an order, a slip, an invoice, a purchase order | document templates (M3) | `papers` |
| Today | saved view with a card on Today; "To reorder" counts own orders already | `today` |

## How
- **Steps as data** (`domain/src/starters/trade-steps.ts`), written once for the names a starter gives its records. `customization/src/starter-parts.ts` looks the names up, leaves out what the design has, and hands each part to the function behind its form.
- **The panel** stands on the ordinary Customize page: a tick and names for each open step; what is ticked is one change, each step in words above one approval. The credit limit is reviewed by itself, as every rule on an action is.
- **Progress** is read from the live design and the recorded changes. The six older steps are recognised as before.
- **Real sign-in: closed.** The Builder names the fifteen steps as not open and refuses a post; the full page there has no panel. Worker and database are untouched.
- **A change after opening is an action.** An approval of edits does not go with held stock: the edit of an open line is refused, in words nobody can read (Filed 1). "Change" takes the order back to a draft with an approval and lets the stock go; opened again it holds and asks for the limit as a new one. An order whose invoice is issued stays; the platform refuses it.
- `blank`, a third seed of the local server: a company nothing is entered in.

## Proof, all figures by hand
- **`starter-complete`, clicked from a blank company, green:** 21 steps in five approvals; 20 at 2.50 in 12 and 8, billed 50.00 and paid; 6 at 10.00 hold 6, 16 hold 14 and 2 are still to order; 60.00 invoiced and collected; one back, credit 10.00; stock 15 at 37.50; 100.00 limit and 160.00 on order: stopped, 60.00 over; trial balance 110.00 and 110.00.
- **`starter-complete-trades`, 8/8:** a repair shop with a counter, own names, the same figures; also a change of 16 to 10 with another person's yes, one let through with a reason, two back to the supplier with a credit of 5.00 (13 on hand, 32.50, still balanced), an order from the buying list, two papers.
- **`starter-complete-rights`:** a step sent twice is one change; without the right to customize no panel, and a post is refused.
- **`starter-install-guard`:** the fifteen steps are refused in the signed-in Builder.
- Unit: two trades in five changes that compile; an older company is offered only the new steps; steps left out; holding, changing and the limit in all six orders end in the same design.
- The one step not clicked: the accounts stock posts to. The local server has no owner seat, so a test fixture sets them.

## Controls (`test/evidence/STARTER-2.expected-red.json`), all five red and restored
`starter2-builder-closed`, `starter2-author-only` (permissions), `starter2-change-asks` (signing), `starter2-second-way-holds` (stock), `starter2-credit-not-payment` (money: a credit note was read as the step that takes payments). No older control lost its text.
