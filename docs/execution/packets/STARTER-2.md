# STARTER-2: the ready-made company does what the built-in orders do

Status: BUILDING
CI tier: pending full
Branch `packet/STARTER-2` from `packet/BATCH-276` `cbb12a54e`. Data and one generic reader of it; no migration, permission, role, account, tax rule, change kind or AI exception. Nothing built in is taken out.

**Missing blocks, named and not built around**
- **M1.** Price lists (customers of a list, dates, quantity breaks) price only a record type that is NEW and made for them; no form puts them on the lines of a type that is there. The step below takes the item's own list price. PRICES-HOME-1 (not on this base) moves the finder, it does not lift this.
- **M2.** Nothing holds a price for one item and one supplier. The buying list gives the preferred supplier and the last price paid; a purchase line typed by hand gets none.
- **M3.** A paper prints no name of a linked record (customer, item) and a slip's lines hold no words, so the packing paper prints the order's lines as they were typed, not what one slip took.
- **M4.** A line's Amount that must be typed cannot become quantity × price; the typed one stays.

| On the built-in orders and the customer's page | The block for own types on this base | Starter |
|---|---|---|
| Order, receive, bill, pay; sell, ship, invoice, collect | linked documents, settlements | was there |
| Goods held at Confirm, oldest first, let go | "What its lines are short of" + "How ... holds stock" | `hold-stock` |
| Price on a sales line | "What a field starts as" (M1) | `list-price` |
| Order from the Buying worklist, supplier and price | "Makes orders from the buying list" (M2) | `buying-list` |
| Amend an agreed order with approval | approval of edits while Open | `approve-changes` |
| Credit limit and hold on the customer | "Rule on an action": credit limit; a second action lets one through | `over-limit`, `credit-limit` |
| Invoiced and open per order | "Total of its lines", "Total of what its button made" | `billed-and-open` |
| Return and credit of a customer | part returns, credit note by line, "Draft a credit", refund | `customer-returns`, `credit-notes`, `return-credit`, `customer-refunds` |
| Return and credit of a supplier | "Goods can go back", supplier credit | `goods-back`, `supplier-credits` |
| Print an order, a slip, an invoice | document templates (M3) | `papers` |
| Average cost | takes at cost over own arrivals (COST-HOME-1) | was there |
| Today: to receive, to ship, not yet paid, to reorder | saved view + card on Today; to reorder counts own orders already | `today` |

**Reused.** Every draft comes from the function behind the form (`draftRecordAdditions`, `draftLineStockEdit`, `draftSettlement`, `draftMadeTotal`, `draftDocumentTemplate` ...); save, review text, approval and go-live are Customize's own.
**New.** (1) `StarterStep` kind `parts` in `customization/src/starter.ts` and `starter-parts.ts`: a step names its parts and the records of earlier steps in data; a part already in the design is left out. (2) The steps in `domain/src/starters`, written once for any order type, so a shop with other names uses the same. (3) A panel on the ordinary Customize page (`starterView`, `draftStarter` of the service): all steps; several that do not lean on each other go into one change, each read in words, one approval.
**Doors that change.** `/?customize` (panel, one more action), the signed-in Builder's panel (names the new steps as not open; a post is refused), `starters.json`.
**Progress.** The old six are recognised as before. A new step is live when all its parts stand in the live design, never by a tick.
**Real sign-in.** Closed: the Builder drafts no `parts` step, and the two walls (worker, SQL) are not touched.
**Protections:** a step sent twice makes one change; nobody without the right to customize sees or drafts it; the Builder refuses a new step; a step whose links are not live is refused.
