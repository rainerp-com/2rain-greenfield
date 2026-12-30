# FIT-1, lane SEEN: what a new company really sees (measured)

## For the owner
I started the real app with an empty company, clicked through it as you would, and counted.
- **A cleaner cannot just send a bill.** Invoices appear only after six set-up steps that must go in order, four of them about buying and stock: 99 clicks and 6 approvals. Then the first paid invoice takes 22 more clicks at best.
- **And the bill cannot be handed over.** An issued invoice has no print or download button. The app says it does not send it; you send it yourself.
- **Every screen is the big company's screen.** A blank company has 19 menu entries, 28 after the ready-made set. A new item asks in 16 boxes, among them three currencies of price, three of cost, and lot tracking. A new customer has 10, among them credit limit and credit hold. The company page has 24 buttons for books, bank, equipment and business between companies.
- **Stock traps.** A stock correction is refused with a code nobody can read unless a box that is not marked required is filled in. In a correction, choosing "from location" with a plain 8 showed, before confirming, that it would *add* 8; to take away you must type -8.
- **Lots later: no.** An item that has ever moved can never be followed by lot. The only way is a second item and moving the stock across (8 bars went from "Soap bar" to "Soap bar by lot").
- **The one-job person** (a stock counter) sees 5 menu entries, one of which refuses them, and a first page that says there is nothing for their role.
- **The biggest company:** not measured here. This lane only looked at small ones.

**What I would do first**, in plain words:
1. Let a company add "invoices" by itself, without buying and stock, with a paper it can print.
2. Keep every box, menu entry and button of a thing the company has not added off the screen (cost, other currencies, lots, books, bank, between companies).
3. Fix the two stock traps before anything else; they can make stock wrong or stop work.

**Worked example.** Today a cleaner adding one customer meets "Credit hold" and "Default tax code". As proposed they would type a name and save; on the day somebody owes too long, the app would offer "credit limit" once.

---

## How this was measured
- Code: main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. PostgreSQL 16, Node 22.22.2, locked packages, the Chromium on the machine at 1280 x 720.
- The app: the deployed staff ERP, sign-in service and staff worker with passkeys (`test/helpers/staff-browser-fixture.ts`, `blank: true, deployed: true`), as `test/postgres/starter-install.test.ts` runs it. Four fresh companies were used.
- The scripts are outside the repository (a harness that boots the fixture and runs command files). Start it with:
  `PATH=/tmp/fakebin:<node22>/bin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx harness.ts <dir>`, `/tmp/fakebin/docker` being `scripts/dev/fake-docker.sh`.
- Commands behind the numbers: `python3 -I count.py <dir>` (menu, rights, fields), `python3 -I tally.py <dir>` (walks), `python3 -I build.py <dir>/snaps docs/design-notes/fit/SEEN.json` (rows), `python3 -I check.py <dir>` (each quoted word of the last table is on its page).
- Counting: a click is a real click on a link, button, tick box or picker choice; a value is a box typed in or a list chosen; a page is a page load; fields shown are the boxes visible on each load (not those folded away); a yes-step is Confirm, Approve or "for good". Sign-in is not counted.
- Everything here is `RAN` unless it says otherwise. `SEEN.json` has 4420 rows, one for each thing seen (menu, page, column, field, choice, button, link), for owner and stock counter, blank and with the set.

## 1. Blank company
**Owner, menu (19, `count.py`):** Today, To reorder, Inventory value, Warehouse, Buying worklist, Stock by item, Stock by location, Stock counts, Companies, Customers and suppliers, Contact roles, Items, Price lists, Tax codes, Locations, Books, Stock movements, Period locks, Inventory transactions.
**Stock counter, menu (5):** Today, Inventory value, Warehouse, Stock counts, Companies.

Seen as owner:
- First page: "Start with a ready-made app", "First add a location. Then open it and choose Customize". Customize is only reached through a location's page, under "… More".
- Customize: the ready-made set (6 steps, plus "Not open here yet: 22 more steps": "The owner can ask whoever set this system up to open them."), New field, New record with lines, New supplier bills and payments, Bookings that move stock, New record with a booked period, Staff role, Approval of a move, "Lot and serial numbers".
- "Staff role" lists **125 tick boxes of rights** on a blank company, **235** with the set (`count.py`). Many are internal names ("bookkeeping draft line restore", "inventory_period_lock reopen_period").
- "Approval of a move" offers the approvers "Anyone who may approve it", "Admin", "Mechanic/Driver" in a company that has no staff.
- "Show archived" shows made-up records nobody entered: 91 customers and suppliers in that list, and 143 rows in "Stock by item" (one item of mine among them), named like `V-hinhdcom…`. They look like leftovers of the release check. Whether a production install has them: `NOT CHECKED`.
- Location "Type" and price list "Status" refuse an empty value but carry no required mark.

Seen as stock counter (role: read item, location, company; create, read, change, start counts):
- Today: "Nothing here for your role yet. Use the menu."
- The menu offers "Inventory value", which answers "Not yours to open".
- Stock counts: "Location is not shown to you, so this list cannot be searched, or sorted by it.", although the role reads locations.
- "New Legal entity" opens as a form, and the company page says "Access denied".
- The new count still shows "Lot or serial number", "Several numbers", all reasons and counting modes.

## 2. With "Buy, stock and sell goods" installed
The set is six steps, installed one at a time in a fixed order: Purchase orders, Goods receipts, Supplier bills, Supplier payments, Sales orders, Customer payments. Customize offers only the next one. The staff worker took 34 to 97 seconds to prepare each step (`harness.log`, "PREPARED").
**Owner, menu (28):** the 19 above plus Customer invoices, Customer payment uses, Customer payments, Goods receipts, Purchase orders, Sales orders, Supplier bills, Supplier payment uses, Supplier payments.
**Stock counter, menu (5):** unchanged, the same five.

Fields / buttons / columns by page (distinct rows in `SEEN.json`; a list page counts its filter boxes as fields):

| Page (surface) | owner, blank: fields / buttons / columns | owner, set installed | stock counter, set installed |
|---|---|---|---|
| stock_count_form | 11 / 6 / 5 | 11 / 5 / 5 | 11 / 5 / 5 |
| legal_entity_form | 6 / 1 / 0 | 6 / 1 / 0 | 6 / 1 / 0 |
| party_form | 10 / 1 / 0 | 10 / 1 / 0 | not seen |
| party_role_form | 3 / 1 / 0 | 3 / 1 / 0 | not seen |
| item_form | 16 / 1 / 0 | 16 / 1 / 0 | not seen |
| price_list_form | 5 / 1 / 0 | 5 / 1 / 0 | not seen |
| tax_code_form | 3 / 1 / 0 | 3 / 1 / 0 | not seen |
| location_form | 4 / 1 / 0 | 4 / 1 / 0 | not seen |
| bookkeeping_draft_form | 7 / 4 / 4 | 7 / 4 / 4 | not seen |
| custom_customer_invoices_form | not seen | 6 / 4 / 3 | not seen |
| custom_customer_payments_form | not seen | 5 / 1 / 0 | not seen |
| custom_goods_receipts_form | not seen | 16 / 5 / 9 | not seen |
| custom_purchase_orders_form | not seen | 10 / 4 / 7 | not seen |
| custom_sales_orders_form | not seen | 9 / 4 / 6 | not seen |
| custom_supplier_bills_form | not seen | 12 / 4 / 9 | not seen |
| custom_supplier_payments_form | not seen | 5 / 1 / 0 | not seen |
| inventory_transaction_form | 9 / 5 / 7 | 9 / 4 / 7 | not seen |
| legal_entity_detail | 0 / 25 / 0 | 0 / 25 / 0 | 0 / 0 / 0 |
| location_detail | 0 / 2 / 0 | 0 / 2 / 0 | not seen |
| item_detail | 0 / 4 / 0 | 0 / 4 / 0 | not seen |
| party_detail | 0 / 8 / 0 | 0 / 8 / 0 | not seen |
| price_list_detail | 0 / 4 / 0 | not seen | not seen |
| stock_count_list | 48 / 12 / 0 | 48 / 12 / 0 | 42 / 12 / 0 |
| item_stock_list | 52 / 8 / 0 | 60 / 8 / 12 | 0 / 0 / 0 |

Further on these screens:
- A primary step can be folded away: "Issue" for a draft invoice or payment sits under "… More", while "Post" for stock is out in the open.
- "Take order lines from stock" and "Bill lines" are under "… More" too.
- "Take from stock" asks for a yes on a table with "Cost object", "Coverage: unknown · receipt cost absent", "Frozen value: Unstated", "Uncovered quantity: -2/1".
- The service "House cleaning" (marked Non-stocked) is in Stock by item as Committed 1, Projected -1, and in Inventory value.
- A received payment has a "Sent" panel: "Not sent yet. The app does not send it for you."
- An invoice made directly, with no name, is listed as `f6bf8d46`, a raw id, and its page title is "—".
- A new contact role is headed "Edit northstar.app:option.customer".

## 3. The three walks (`tally.py`)
| Walk | Pages | Fields shown | Marked required | Values given | Clicks | Yes-steps |
|---|---|---|---|---|---|---|
| Set-up: place plus the six steps (needed by A and by B's sale) | 83 | 102 | 56 | 3 | 99 | 6 |
| A: item, customer, sales order, bill, issue, payment, apply | 31 | 88 | 28 | 22 | 40 | 5 |
| **A total by that route** | 114 | 190 | 84 | 25 | 139 | 11 |
| A: customer, invoice made directly (amount only), issue, payment, apply | 19 | 44 | 11 | 13 | 22 | 3 |
| **A total, shortest route** | 102 | 146 | 67 | 16 | 121 | 9 |
| B: item, +10, customer, sales order of 2, take from stock, see 8 (without the refusal) | 23 | 84 | 25 | 18 | 32 | 4 |
| B: the same as it really went, with the refusal | 25 | 93 | 28 | 18 | 37 | 5 |
| B with no set: item, +10, -2 as a second correction, see 8 | 10 | 52 | 12 | 13 | 19 | 2 |
| B lot: change the item, switch lots on, change it again: **stops** | 16 | 71 | 15 | 2 | 18 | 1 |
| B lot: the same plus the way round (new item, move 8 across) | 24 | 127 | 28 | 15 | 33 | 2 |

**Walk A.** No set-up of books was asked: issue says "Books have not started. No journal entry." It ends Settled, balance 0.00. Where it falls short: no way to print or send the invoice from its page (no such button or words; checked on two companies). On the sales-order route "Amount" is typed by hand although Ordered and Unit price are filled, and "Location" and "Currency" are asked in a company with one place.
**Walk B.** Stock by item shows Soap bar: On hand 8. Opening stock is entered under **Settings > Inventory transactions**. The post was refused with "The provider refused this operation for a reason this application cannot yet present in plain language … INVENTORY_ADJUSTMENT_REASON_REQUIRED" although Reason "Opening stock" was chosen; filling "Narrative" (no required mark) cured it. The dialog's way back says "Back to order". Without the set no reason in the list means "sold".
**Walk lot. Stops here, in these words:**
1. Save "By batch": "Turn on "Track lots and serial numbers" for a company before giving an item a lot or serial tracking mode." The message does not say where; it is at the foot of Customize.
2. Switch on: "Only the owner can turn it on, and it stays on", with a tick box "This setting cannot be turned off."
3. Save "By batch" again: "Tracking cannot change once the item has stock movements, a live hold, or a line on a stock document or stock count." **No way to keep the item and its history.**
4. Way round (works): new item with "By batch", one correction with -8 of the old and +8, lot L1, of the new. Two items remain, both listed.
In a first try with +8 and "From location" the preview read "On hand 8 → 16" (not posted: that post was refused with "Something that was filled in is missing or cannot be read", cause `NOT CHECKED`).

## 4. On the screen, never needed
A is one person who cleans houses; B a small shop with simple stock. "never" is this lane's judgement against the brief's table; that the words are on that page is `RAN` (`check.py`). 78 rows: this is the leak count, ordered by place, not by rank.

| Page | Words as shown | A never needs | B never needs |
|---|---|---|---|
| Menu, every page | Inventory value | never | never |
| Menu, every page | Warehouse | never | never |
| Menu, every page | Buying worklist | never |  |
| Menu, every page | To reorder | never |  |
| Menu, every page | Stock by item | never |  |
| Menu, every page | Stock by location | never | never |
| Menu, every page | Stock counts | never |  |
| Menu, every page | Companies | never | never |
| Menu, every page | Contact roles | never | never |
| Menu, every page | Price lists | never | never |
| Menu, every page | Tax codes | never | never |
| Menu, every page | Locations | never | never |
| Menu, every page | Books | never | never |
| Menu, every page | Stock movements | never | never |
| Menu, every page | Period locks | never | never |
| Menu, every page | Inventory transactions | never |  |
| Menu, set installed | Goods receipts | never | never |
| Menu, set installed | Purchase orders | never |  |
| Menu, set installed | Supplier bills | never | never |
| Menu, set installed | Supplier payments | never | never |
| Menu, set installed | Supplier payment uses | never | never |
| Menu, set installed | Customer payment uses | never | never |
| Menu, set installed | Sales orders | never |  |
| New Item | Price (USD) | never | never |
| New Item | Price (EUR) | never | never |
| New Item | Standard cost (CAD) | never | never |
| New Item | Standard cost (USD) | never | never |
| New Item | Standard cost (EUR) | never | never |
| New Item | Reorder point | never |  |
| New Item | Reorder up to | never |  |
| New Item | Preferred location | never | never |
| New Item | Inventory policy | never | never |
| New Item | Reorder rule | never | never |
| New Item | Tracking | never | never |
| Item page | Add alias | never | never |
| Item page | Merge into another item | never | never |
| New Party | Default currency | never | never |
| New Party | Payment terms | never | never |
| New Party | Default salesperson party | never | never |
| New Party | Default ship to address | never | never |
| New Party | Default tax code | never | never |
| New Party | Credit limit | never | never |
| New Party | Credit hold | never | never |
| Customer page | Set default salesperson | never | never |
| Customer page | Put on credit hold | never | never |
| Customer page | Add ship-to address | never | never |
| Customer page | Linked to | never | never |
| Company page | Review Recognize revenue | never | never |
| Company page | Set up stock accounting | never | never |
| Company page | Close books through | never | never |
| Company page | Set intercompany accounts | never | never |
| Company page | Post intercompany step | never | never |
| Company page | Start bank reconciliation | never | never |
| Company page | Put asset in service | never | never |
| Company page | Depreciate fixed assets | never | never |
| New Legal entity | Lists only | never | never |
| New Legal entity | Reorder point percent | never | never |
| New Location | Parent | never | never |
| New Location | Type | never | never |
| Locations | Inventory status | never | never |
| Location page | Change status | never | never |
| New inventory transaction | Lot or serial number | never | never |
| New inventory transaction | Effective date (UTC) | never | never |
| New inventory transaction | From location | never | never |
| New stock count | Lot or serial number | never | never |
| New stock count | Several numbers | never | never |
| New stock count | Counting mode | never | never |
| New stock count | Count type | never | never |
| New goods receipts | Lot or serial | never | never |
| New goods receipts | Unit cost | never | never |
| New goods receipts | Origin | never | never |
| New sales orders | Currency | never | never |
| New sales orders | Location | never | never |
| New sales orders | Amount |  | never |
| New purchase orders | Currency | never | never |
| New customer invoices | Currency | never | never |
| Sales order page | Take order lines from stock | never |  |
| New journal draft | Account code | never | never |

### The five worst, by how often A or B meets them
1. **The menu**, on every page: stock, books, locks and movements for a cleaner; buying and supplier pages for both (seen on two companies).
2. **Item form**, every new item: three prices, three costs, rules and lot tracking (16 boxes, seen on two companies).
3. **Contact form and page**, every new customer: credit, tax code, salesperson, ship-to (10 boxes).
4. **"Lot or serial" boxes and columns** on every stock correction, count and goods receipt although no item is tracked (seen on two companies).
5. **Company page**: 24 buttons of books, bank, equipment and intercompany (seen on two companies).

## New parts on their way
`NOT CHECKED`: this lane measured main only and read no open branch.

## Handed over (left to the lane named)
- STOCK: the unmarked required Narrative; "From location" with a positive quantity adds stock; lot tracking closed for a moved item.
- RECORDS: required fields not marked; raw ids and codes as titles.
- PEOPLE: the counter's refusing menu entry, empty first page, and 125 to 235 rights boxes.
- PAPER: no paper for an invoice in the set an owner can install ("Papers to print" is among the 22 closed steps).

## Not checked
The 22 closed steps; phones and tablets; one-job roles other than a stock counter; the assistant (no model was configured); pages for outside people, emails and the books reports; record pages that need work the walks did not do (received goods, supplier bills, a reviewed count); whether a production install holds the hidden check records. One automation note: in a long pick list the bar fixed at the foot of the stock form lay over a choice; a person can scroll, so it is not counted as a finding.
