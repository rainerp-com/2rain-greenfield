# DIST-CUSTOMIZE-GAPS · a wholesale distributor built only through Customize

Gap discovery, 2026-12-10, from `origin/main` `1875077fb`. **No product code changed.** The record is `test/unit/dist-discovery.test.ts` (71 steps, all pass, about 25 s). Method copied from `rental-customize-discovery.test.ts` ([RENTAL-CUSTOMIZE-GAPS.md](RENTAL-CUSTOMIZE-GAPS.md)) and the fab project audit (FAB-PROJECT-AUDIT-1, PR #250, open): every step runs through the real parser (`parseCustomizationPatch`) and the real apply path (`applyCustomizationPatches`, publish-time link check on). Every accepted step is also compiled **in process** (`compileCustomizationCandidate`; the isolated worker is not used, it is at its 90 s limit), so "accepted" and "compiles" are reported apart. A refusal is asserted with its exact current text; the packet that closes it flips one assertion and one row here.

**Rule used: a step that only works by hand-typed JSON is NOT closed.** "Drafter" = the AI drafter's registry (`packages/customization/src/ai-draft-kinds.ts`). First-party steps (`F..`) assert that the screen and move exist in the shipped release (`apps/web/release/app.authored.json`).

**Owner rule applied:** each gap is closed by one GENERIC Customize block reused by fabrication (F), rental + repair (R), distribution (D), logistics (L) and handyman (H); never a one-off. "Critical" below means a distributor cannot run a normal day without it.

## What blocks a distributor (2026-12-10)

Ordered by what the owner hits first, walking: set up items, set up contracts, take an order, buy and receive, ship, return, count, sell at the counter, message the customer. Step IDs are the test's.

1. **Cases and each (units of measure).**
   - Tries: buy in cases of 24, sell in each, keep stock in each (M05b, M06). A plain "Each per case" number can be added to the item (M05), but nothing uses it.
   - Refusal: an exact decimal on the item: `Add these fields to your own record types for now.` (M05b: only text, whole number, date, yes/no and choice can be added to a built-in record). A conversion: `This version does not support patch kind "declareUnitConversion".` (M06; a plausible name, no such member).
   - Block: **UNITS** (X39-UNITS, design on `main`: one declaration of base unit and conversions, exact arithmetic, first-party lines adopt it). Parked by the freeze ruling R2 (current-plan.md); un-park it. Size L. **Critical.** Needed by F (tube lengths), R (drums), D, L (pallets), H (boxes).
2. **Fields on the records a warehouse touches.**
   - Tries: carrier and load condition on the goods receipt (P06), a back-ordered quantity on the order line (S02), area on a stock count (I01), card last four on the payment (K05), contract number on the price list (M12), lot or serial on the receipt, shipment and count lines (M07-M09).
   - Refusal (same for all eight): `CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: northstar.app:entity.<record> is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.` Only item, location, party, purchase order and sale order *headers* take fields (F: `CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS`, `canonical-model/src/layout.ts`). Those work: M01-M03, S01, P01 (accepted, compile).
   - Block: **SIDE FIELDS on built-in records** (a one-to-one extension the platform capability never reads as a whole, shown on the record's form, detail and lists). Nearest open work: X23-LINE-RESIDUALS PR #155 "built-in extension kinds" (old; its scope must be re-read first). Size L (touches first-party storage: Critical-path files and a migration). **Critical** (receiving and payments). Needed by all five.
3. **Lot and serial numbers.**
   - Tries: an Item "Tracking" choice (M01, accepted) and a Lot record (item, number, expiry, quantity; M10, accepted). Stock by lot or serial: `This version does not support patch kind "declareStockDimension".` (M11). Lot on the receipt, shipment and count lines is refused as in item 2.
   - Block: **STOCK IDENTITY for Customize**: let an item be tracked by lot or serial and carry it on receipt, ship and count lines (the stock dimension set exists in the kernel, ADR-0016; no Customize member). Size L, kernel (Critical set). **Critical only for lot- or serial-tracked items** (water heaters, wire by lot); not for a first day on untracked items. Needed by F (heat numbers), R (serial units), D, L (pallet lots).
4. **Tie an order to its contract.**
   - Tries: build a Customer agreement (customer, price list, valid dates, lines with item, quantity, agreed price, Propose / Accept / Decline lifecycle, staff approval, line values, committed value; C01-C04, accepted, compile) and a Release record (C06); then link the sale order to the agreement (C05), the purchase order to a supplier agreement (P04), a till session to the payment (K04). The custom side can link *to* first-party records (agreement to customer and price list, C01; supplier release to the purchase order, P03; exception to the goods receipt, P07).
   - Refusal: `A link can be added when a record type is first created, or later to a record type or line table you built (optional only); links on built-in record types are not supported yet`.
   - Block: **LINK ON BUILT-IN RECORDS** (an optional link from a first-party header to a record the owner built, same family as item 2; LINK-SET-LATER, PR #230/#233, sets one on old records afterwards). Size M. **Critical** for blanket orders (without it a release is a typed order number, C06 "Order number"). Needed by all five.
5. **Credit control and rules that read another record.**
   - Tries: stop confirming an order when the customer is on credit hold or over the limit (S05); refuse a release that passes what the agreement has left (C10); the order line takes its price from the agreement (C11, P05).
   - Refusal: S05 and C10 are accepted by apply, **the compile refuses** them: `Bind the rule to active create and update operations for this record type.` (S05: a rule must bind to create and update, not to Confirm order, and the sale order's customer is a plain ID field, not a link, so no path reaches the customer's credit limit or hold) and `Choose a visible field of the same type, currency and unit through one declared relation.` (C10: a rule cannot compare to a computed "Remaining"). Both are JSON only (the drafter's validation is literal checks). C11/P05: `This version does not support patch kind "addPriceSource".`
   - Block: **CROSS-RECORD-RULES** (design PR #239; slice 1 PR #260, `guardMove linkedIn`, covers "a move waits for a linked record"). The credit hold check and a value-against-a-total check are not named in either title; add them to the design. Size M-L. **Critical** for the credit hold (S05); C10/C11 are Critical only for blanket orders: per-customer prices already work first-party (F04). Needed by F (change order against contract), R (deposit), L, H.
6. **Back orders and partial shipments on the order.**
   - Tries: add Back ordered and Partly shipped states to the sale order (S03); a Back orders list (S06); a back-ordered quantity per line (S02).
   - Refusal: `CUSTOMIZE_TARGET_NOT_FOUND: There is no tenant record type northstar.app:entity.sales_order.` (S03: a lifecycle can be extended on a record the owner built, not on a first-party one). S06 only accepts a list of *Released* orders (no back-order meaning). Partial shipments and receipts themselves exist first-party (F06: shipment and receipt lines point at order lines; the shipped and received progress records), and no back-order list or return move was found under the obvious names (F09; the shipped-progress list `sales_order_shipped_list` is the nearest, and whether it shows what is still owed was not walked).
   - Block: **EXTEND A BUILT-IN LIFECYCLE** (states and moves on a first-party machine) plus a **remaining list** (ordered minus shipped, from the progress record). Size M. **Critical** (the daily back-order list). Needed by R (order Out), F, L, H.
7. **Raise one record from another, and move stock from a record the owner built.**
   - Tries: a sale order line raises a purchase order, drop ship (S10); a special order raises one (S11); a supplier release raises one (P08); a return raises a customer credit (S09); receiving a return puts stock back (S08); a warehouse transfer moves stock (I04); low stock raises a purchase order (I05).
   - Refusals (the kinds have a form and drafter entry since CUSTOMIZE-FORMS-1/2, but these variants are refused): S10 is accepted and compiles since BUILTIN-LINKS-2 (the built-in sale order is a Raise source; its lines are copied into the purchase order's own create); (the record to *create* is also refused when it is a first-party credit: S09, "...as the record to create."; since X5-DOCGEN-3b admits the built-in purchase order, S11 and P08 are refused for its missing back link: "Choose a link on Purchase order to Release, so the new record points back." (TRAIN-9)); `CUSTOMIZE_LINE_STOCK_INVALID: Customer return's lifecycle is also moved by an approval, so stock cannot be kept in step with it. Remove that, or choose another record type.` (S08; a return with staff approval, the normal shape, is refused); I05 `This version does not support patch kind "addReorderTrigger".` I04 is accepted and compiles but only *takes* from the From warehouse: nothing adds to the To warehouse.
   - Block: **GENERATE AND MOVE** with first-party targets: X5-DOCGEN `create` allowed to target a first-party document, a stock move in both directions (take and put in at a second location), and approval allowed beside a stock move. Open: X5-DOCGEN-2 (PR #234, Bill), LINKED-STEP-S2 (#237, rental return), LINKED-STEP-MOVE (#235/#242, move the linked record's lifecycle), CUSTOMIZE-FORMS-1/2 (forms and drafter for line stock and raise; on TRAIN-6, own-type targets only). None names first-party targets. Size L. **Critical** (returns, drop ship, special orders and transfers are daily; these are the parked RETURNS and SPECIAL-ORDER + DROP-SHIP). Needed by all five.
8. **Counter sale: receipt and card.**
   - Tries: a receipt for a counter sale (K01); card payment through Stripe (K02); cash drawer total (K03/K04); card last four (K05). The counter sale screen, "Counter sale" flag, cash / card / cheque payment method, invoice, payment and credit posting exist first-party (F01, F05).
   - Refusal: `documentKind: Invalid option: expected one of "quote"|"purchaseOrder"|"invoice"|"workOrder"|"contract"|"customerStatement"` (K01: no receipt kind). `This version does not support patch kind "declareCardCollection".` (K02; X15-CARD-PAYMENTS design is on `main`, not built). K04, K05 are item 4 and item 2.
   - Block: **CARD COLLECTION** (X15, slice 1: pay link and counter tap, verified callback issues the receipt). Size L, money (Critical set). **Critical** for card payments. A **receipt** document kind (S, one enum value and a narrow layout) is the smaller first step, Critical for the counter. Needed by R (repair counter), F (progress invoice), L, H.
9. **Customer messages per message type.**
   - Tries: tell the customer an order shipped, was back ordered, an invoice is ready (N01).
   - Refusal: `This version does not support patch kind "declareCustomerMessage".` (a plausible name). A workflow's actions are `now, query, operation, requestApproval, waitForEvent, sleep`: none sends a message. The customer links (view and decide, N02, N03) work and compile.
   - Block: **CUSTOMER MESSAGES** (a message type per event on a record, the words, the channel, per-customer opt out). Not named in any open PR; PORTAL-KIOSK-DESIGN (#238) is the nearest. Size L. Not Critical for day one; the owner listed it. Needed by all five.
10. **Statements for account customers.**
    - Tries: look for a customer statement or account balance screen (F08). The statement document kind exists in the template list (K01 text), and the receivable invoice and credit are first-party.
    - Refusal: nothing to click: `not in the shipped release: surface.customer_statement_list, surface.customer_account_detail` (the obvious names; no statement or account surface is in the shipped release's 122).
    - Block: X38-STATEMENTS (design on `main`), REPORTS-HOME (PR #34, aging, customer accounts and statements). Size L. **Critical** for contract (account) customers. Needed by F, R, L, H.
11. **Totals the owner expects.**
    - Tries: committed value, released value and remaining on an agreement (C04, C07, C08: accepted and compile, in plain decimals); the same in money (C04b: accepted, compiles once the Currency field is fixed with `createOnly`; C04c: left editable, compile refuses `The currency field this value reads must be declared create-only and required.`); a money total over linked records (C07b: `A total's amounts read their currency from a field of the totalled record, through the totalled relation.`); only the live releases (C09: `CUSTOMIZE_TARGET_NOT_FOUND: No field northstar.app:derived_state_field.machine.custom_release to filter on.`).
    - Block: **ROLLUPS** (PR #247, a total may add a total of the records that link to it) for the money-over-links and the stage filter (G13 filter on a state; CROSS-RECORD-RULES slice 2). Size S-M each. Not Critical (decimals work; the first-party invoice does the money). Needed by F, R, L, H.
12. **Approval before an order is confirmed.**
    - Tries: staff approve a sale order before Confirm (S04). The purchase order's version compiles (P02).
    - Result: S04 is accepted by apply and **the compile refuses**: `COMPILER_PERMISSION_EVALUATOR_UNBOUND`, "a declared permission that no evaluator binds is refused unless it is explicitly acknowledged as unbound" (permission `sales_order_approve_confirm_order`). P02 on the purchase order compiles. Unexplained difference; first thing to check. Size S. **Critical** if the owner wants order approval; workaround: approval on a custom quote record. Needed by all five.
13. **Not probed, will be next.** The customer portal (reorder, order history, price list view) and the warehouse handheld / receiving kiosk: PORTAL-KIOSK-DESIGN (#238). Shifts for warehouse staff: SHIFTS-DESIGN (#236) and SHIFTS-S1 (#246), not needed to run a distributor. Rebates and volume discounts beyond price-list quantity breaks: BILLING-RULES (#240, #259). The date an agreement ends (C12: `This version does not support patch kind "addDateTrigger".`, a plausible name; the drafter registry has `saveWorkflow`, which this audit did not walk). Typo-forgiving search on a 20,000-item list: the list search block (LIST-SEARCH-1) is on `main` and automatic; LIST-SEARCH-2 (#231, fuzzy matches) STOPPED on the 150 ms budget.

## What a distributor can do today (use, adapt, or build)

**Use first-party as shipped (F01-F07):** sale order, shipment (partial), customer invoice, payment, credit; purchase order, goods receipt (partial), supplier bill and payment; inventory transactions (receipt, shipment, transfer, adjustment, count correction), posted balances, reservations, stock counts (cycle, annual, blind) with start, review and post; price lists by customer with quantity breaks, valid dates and priority; counter sale; customer payment terms, credit limit and hold; reorder point and up-to; supplier part numbers; many warehouses with types and parents.

**Adapt through Customize (accepted and compile together):** extra fields on item, party, location, sale order and purchase order headers (M01-M03, M05, S01, P01); a Bin record per warehouse (M04); a Lot record (M10); the whole Customer agreement and Supplier agreement shapes with lines, line values, committed and released totals, staff approval, customer view and decide links and an agreement document template (C01-C08, P03, N01b-N03); a Release record; a Customer return record with lines, condition, restock flag, lifecycle and approval (S07); Receiving exception (P07), Count schedule (I02), Transfer request (I03), Till session (K03); PO approval (P02); a list of Released orders and of Active agreements (S06, L01).

## What this says in plain language

A distributor does **not** have to build the everyday buying and selling: ordering from suppliers, receiving goods (even partial deliveries), selling and shipping (even partial), invoicing, taking payments, price lists for each customer, credit limits, counting stock, many warehouses and a counter sale screen all exist already. The owner can add their own extra boxes (pack size, hazmat, aisle, customer's PO number) to items, customers, warehouses and the two order headers, and can build whole new things beside them: customer contracts with their lines, totals and approval, supplier contracts, customer returns, bins, lots, till sessions, transfer requests.

What the owner **cannot** do, by screens or by the assistant: (1) sell by the case and stock by the each; (2) add boxes to the receiving, shipping, counting and payment records or to order lines, so a carrier, a lot, a serial number or a card's last four digits has nowhere to go; (3) tie an order to its contract, so a blanket order's releases are typed in by hand and nothing checks what is left; (4) stop an order when the customer is over their credit limit; (5) add "back ordered" to an order or get a back-order list; (6) make a return put goods back on the shelf, or a customer order raise a supplier order (drop ship, special order); (7) print a counter receipt or take a card through Stripe; (8) send the customer a message when an order ships. Several of these are close: the blocks are named above and most are one block shared with the other four businesses. Two of them (credit control and approving an order) *look* accepted but fail when the application is built; that is worse than a plain refusal and is why they are items 5 and 12.

## Step table

Businesses: **F** fabrication, **R** rental + repair, **D** distribution, **L** logistics, **H** handyman. "Accepted" = parse + apply; compile is reported next to it. "Drafter": yes = the AI drafter proposes it; kind only = the kind is in the registry but not this variant (needs hand-typed JSON for the step); no = no entry (JSON only).

| Step | What the owner tries | Result | Drafter |
|---|---|---|---|
| F01 | first-party selling: sale order, shipment, invoice, payment, credit screens and moves | **first-party, as shipped** | n/a |
| F02 | first-party buying: purchase order, goods receipt, supplier bill and payment | **first-party, as shipped** | n/a |
| F03 | first-party stock: receipts, shipments, transfers, counts (cycle, blind), balances, reservations | **first-party, as shipped** | n/a |
| F04 | first-party price lists: a list per customer, quantity breaks, valid dates, priority | **first-party, as shipped** | n/a |
| F05 | first-party counter sale, account terms and credit limit | **first-party, as shipped** | n/a |
| F06 | first-party partial shipments and receipts against an order line | **first-party, as shipped** | n/a |
| F07 | first-party reorder point, reorder-up-to, alias (supplier part numbers), multiple warehouses | **first-party, as shipped** | n/a |
| F08 | first-party customer statements / account balances screen, under the obvious names | **not shipped** | n/a |
| F09 | first-party back-order list and a return (RMA) move, under the obvious names | **not shipped** | n/a |
| M01 | item: pack size, hazmat, tracking (None / Lot / Serial) | accepted, compiles | yes |
| M02 | customer: account type and tax exempt | accepted, compiles | yes |
| M03 | warehouse: a bin / aisle note | accepted, compiles | yes |
| M04 | a Bin record type linked to its warehouse (created with its link) | accepted, compiles | yes |
| M05 | units: how many each in a case (a plain number on the item) | accepted, compiles | yes |
| M05b | units: an exact decimal (a pack quantity such as 0.5 kg) on the item | unsupported | yes |
| M06 | units: sell by the case, stock in each (declare a conversion) | unsupported | no |
| M07 | lot number on the goods receipt line | refused | yes |
| M08 | serial number on the shipment line | refused | yes |
| M09 | lot on the stock count line | refused | yes |
| M10 | a Lot record type (item, lot number, expiry, quantity received) | accepted, compiles | yes |
| M11 | stock kept by lot (stock balance split by lot or serial) | unsupported | no |
| M12 | a field on the price list (contract number) | refused | yes |
| C01 | Customer agreement: customer, price list, valid from / to, committed quantity, lifecycle, with Lines (item, quantity, agreed price) | accepted, compiles | yes |
| C02 | staff approve an agreement before it is proposed to the customer | accepted, compiles | yes |
| C03 | agreement line value = committed quantity x agreed price | accepted, compiles | yes |
| C04 | agreement committed value = sum of its line values | accepted, compiles | yes |
| C04b | the same line value in MONEY on a Price quote (quantity x unit price; the Currency is fixed once saved) | accepted, compiles | yes |
| C04c | the same, with the Currency left editable (the owner forgot to fix it) | accepted, **compile refuses** | yes |
| C05 | the sale order says which agreement it releases against (a link on the built-in sale order) | accepted (BUILTIN-LINKS-1) | yes |
| C06 | Release record: an order released against an agreement (agreement link, order number, quantity, value) | accepted, compiles | yes |
| C07 | agreement released value = sum of its releases (a total over records that link to it) | accepted, compiles | yes |
| C07b | the same total over a MONEY field of the releases (Currency fixed once saved) | accepted, **compile refuses** | yes |
| C08 | agreement remaining = committed - released (a computed value over two totals) | accepted, compiles | yes |
| C09 | only releases still Planned or Shipped count (not the cancelled) | refused | yes |
| C10 | a release cannot be saved when it would pass the agreement remaining (a rule across two records) | accepted, **compile refuses** | kind only |
| C11 | the sale order line takes its price from the customer's agreement line | unsupported | no |
| C12 | agreement ends by itself on its Valid to date | unsupported | no |
| S01 | sale order: customer PO number, ship via, drop ship, special order | accepted, compiles | yes |
| S02 | sale order line: back-ordered quantity, lot, drop-ship supplier | refused | yes |
| S03 | sale order lifecycle: add Partly shipped and Back ordered | refused | yes |
| S04 | staff approve a sale order before it is confirmed | accepted, **compile refuses** | yes |
| S05 | an order cannot be confirmed when the customer is over the credit limit or on hold (a rule that reads the customer) | accepted, **compile refuses** | kind only |
| S06 | an open-orders list (Released); there is no back-order state or quantity to filter on | accepted, compiles | yes |
| S07 | a customer return (RMA) record: customer, original order, reason, lines, Requested -> Approved -> Received -> Credited | accepted, compiles | yes |
| S08 | receiving the returned goods puts them back in stock (a stock move from the return) | refused | kind only (CUSTOMIZE-FORMS-1) |
| S09 | the return raises a customer credit (a credit note from the return) | refused | kind only (CUSTOMIZE-FORMS-2) |
| S10 | drop ship: a sale order line raises a purchase order to the supplier | accepted + compiled | BUILTIN-LINKS-2 |
| S11 | special order: a custom Special order record raises a purchase order | refused | kind only (CUSTOMIZE-FORMS-2) |
| P01 | purchase order: ship via, confirmed ETA, supplier acknowledged | accepted, compiles | yes |
| P02 | staff approve a purchase order before it is released | accepted, compiles | yes |
| P03 | Supplier agreement (blanket purchase order) with Lines and a Release record linked to the purchase order | accepted, compiles | yes |
| P04 | the purchase order says which supplier agreement it releases against (a link on the built-in purchase order) | accepted (BUILTIN-LINKS-1) | yes |
| P05 | the purchase order cost comes from the supplier agreement price | unsupported | no |
| P06 | receiving: carrier, condition of the load, packing slip photo (fields on the goods receipt) | refused | yes |
| P07 | receiving exception: short, damaged, wrong item (a record linked to the goods receipt) | accepted, compiles | yes |
| P08 | a supplier release raises the purchase order (Supplier release -> purchase order) | refused | kind only (CUSTOMIZE-FORMS-2) |
| I01 | a field on the stock count (counter name, area) | refused | yes |
| I02 | a Count schedule record: warehouse, how often, next due | accepted, compiles | yes |
| I03 | a stock transfer request between warehouses: from, to, Lines (item, quantity), approved, then moved | accepted, compiles | yes |
| I04 | moving the stock when the transfer request is Moved (a stock move from the request) | accepted, compiles | yes (CUSTOMIZE-FORMS-1) |
| I05 | low-stock alert: raise a purchase order when stock falls under the reorder point | unsupported | no |
| K01 | receipt for a counter sale (a document template on the built-in sale order) | invalid | yes (DRAFTER-COVERAGE-S1) |
| K02 | take a card payment through Stripe on a counter sale or an invoice | unsupported | no |
| K03 | a Till session record (opening float, closing count, difference) | accepted, compiles | yes |
| K04 | the till session totals the cash payments taken in it (a link on the built-in payment) | unsupported (the payment is not customizable; BUILTIN-LINKS-1 admits sales and purchase orders only) | yes |
| K05 | a field on the built-in payment (card last four, terminal) | refused | yes |
| N01 | tell the customer when an order ships, by message type (order confirmed, shipped, back ordered, invoice, statement) | unsupported | no |
| N01b | agreement document template (what the customer sees) | accepted, compiles | yes (DRAFTER-COVERAGE-S1) |
| N02 | customer approve / decline link on an agreement | accepted, compiles | kind only |
| N03 | customer view link (order / agreement status page) | accepted, compiles | yes |
| L01 | an Active agreements list | accepted, compiles | yes |
## Blocks, sizes and who needs them (summary)

| # | Block | Existing packet or design | Size | Critical | Also needed by |
|---|---|---|---|---|---|
| 1 | UNITS (cases and each) | X39-UNITS design (main), parked R2 | L | Yes | F R L H |
| 2 | Side fields on built-in records | X23-LINE-RESIDUALS #155 (old, re-read) | L | Yes | F R L H |
| 3 | Stock identity: lot and serial | none (ADR-0016 dimension set exists) | L (kernel) | Tracked items only | F R L |
| 4 | Link on built-in records | LINK-SET-LATER #230/#233 (sets later, not adds) | M | Yes | F R L H |
| 5 | Rules reading another record (credit hold, within remaining) | CROSS-RECORD-RULES #239, #260 (guard only) | M-L | Credit hold: yes | F R L H |
| 6 | Extend a built-in lifecycle + remaining list | none | M | Yes | F R L H |
| 7 | Generate and move with first-party targets | X5-DOCGEN-2 #234, LINKED-STEP-S2 #237, LINKED-STEP-MOVE #235/#242, CUSTOMIZE-FORMS-1 #254 | L | Yes | F R L H |
| 8 | Card collection; receipt document kind | X15-CARD-PAYMENTS design (main) | L; receipt S | Yes | R F L H |
| 9 | Customer messages by type | none; PORTAL-KIOSK-DESIGN #238 nearest | L | No | F R L H |
| 10 | Statements | X38-STATEMENTS (main), REPORTS-HOME #34 | L | Account customers | F R L H |
| 11 | Money rollups, stage filter | ROLLUPS-S1 #247, CROSS-RECORD-RULES slice 2 | S-M | No | F R L H |
| 12 | Approval on a built-in confirm | none | S | If wanted | F R L H |

Order of attack, by what unblocks the most with the least: 12 and the receipt kind (S), then 4 and 2 together (one first-party extension mount), then 6, then 7, then 5, 1, 8 (card), 10, 3, 9.
