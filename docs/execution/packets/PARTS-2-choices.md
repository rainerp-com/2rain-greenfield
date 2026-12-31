# PARTS-2: the table for the choices (PICK1, PICK2)

Status: DESIGN. Beside `PARTS-2-design.md`. Made from `PARTS.json` (155 parts, 30 December), from what the code says each kind of change holds (`taken-off.ts`, `change-kinds/`), and from judgement, part by part. READ: the acts, the kinds, the readers named with a file. Everything else is taken from `PARTS.json` and NOT CHECKED again.

**What changed since the list was made (READ).** The application ships no order, arrival, invoice, bill, payment or credit of its own any more (`built-in-orders-exit.test.ts`): a company makes these types, or takes them from the ready-made set. So for seven parts of buying and of what is owed there is no type of ours to put away; what is left of them are single acts and lists. Budget, result by department, due terms, held money, the plan for made goods, pay rates, the day clock and bills between own companies have a kind of change today; their `kinds` tell whether a company has them.

**State:** `T` there today · `R` pure registration, minutes for each once its gate is there · `C` other code first, no posting · `P` posting first · `N` no engine yet, named and not designed.
**Counted:** T 83 (67 declared parts, 7 more that a company makes itself, the 7 parts that are registered for the books, expiry, the core), R 54, C 6, P 7, N 5.
**Lets it be registered:** P1 = PARTS-1 (its slices 1 to 3; for a part of the whole customer), P2 = PARTS-2 (a company or an item), SA1 = STOCK-ADD-1. *Registration* is one call of `registerEnginePart`, its IDs, its sentences, one line in the test that asks "whole, away, back".
**A declared part** (an approval, a price rule, a view) needs no registration to be there or not: the company's own declaration is the part. It ends by CHANGE-1; the number is the slice of CHANGE-1 that opens its ending.

## What to offer first
What a small business (A, B, C, D and H of `PARTS.json`) would want gone first, and what each waits for:
1. **At once after P1, pure registration:** `cost.standard` (while empty), `trade.reorder`, `trade.buying-list`, `trade.usual`, `trade.addresses`, `trade.price-lists`, `trade.own-price`, `stock.units` (the box), `stock.items`. That is 12 of the 18 boxes of an item and 5 of the 10 of a customer.
2. **After P2 slices 1 to 3, pure registration:** `stock.counts`, `stock.papers`, `stock.closed-days`, `stock.core`, `money.currencies`, and the six other parts of the books by company.
3. **After P2 slice 7:** `trade.credit`, `tax.sales`.
4. **After P2 slice 4 and RESTATE-1:** `stock.lots`, `stock.serials`, `stock.expiry`.
5. **After an owner's word:** `stock.reasons` (question 5), `stock.below-zero` (later question 10).
Booking and billing need nothing registered: 24 of their 26 parts are declarations, there only where a company made one, and two have no engine yet.

## Each box of our own types, and its one part
PARTS-1 refuses a box of two parts. Three sorts need more; the words `and` and `or` come with PARTS-2 slice 5.

| Type | Core | Box: part |
|---|---|---|
| Item | SKU, Name, Description | Base unit: `stock.units` · Price (CAD): `trade.own-price` · Price (USD), (EUR): `trade.own-price` **and** `money.currencies` · Reorder point, Up to, Preferred supplier, Lead time: `trade.reorder` · Reorder rule: `trade.buying-list` · Standard cost (CAD): `cost.standard`; (USD), (EUR): **and** `money.currencies` · Preferred location: `stock.places` · Inventory policy: `stock.core` · Tracking: `stock.lots` **or** `stock.serials`, each with its own answer |
| Customer | Number, Name, Contact | Payment terms, Salesperson: `trade.usual` · Default currency: `trade.usual` **and** `money.currencies` · Default ship-to: `trade.addresses` · Default tax code: `tax.sales` · Credit limit, Credit hold: `trade.credit` |
| Place | Code, Name | Type, Status, Reason, Changed at: `stock.places` and `stock.setaside` |
| Stock paper, line | Number, State, Item, Quantity, Recorded at, Who, Source | Type, Effective date: `stock.papers` · Reason, Narrative: `stock.reasons` · From, To: `stock.places` · Unit: `stock.units` · Lot or serial: `stock.lots` **or** `stock.serials` |
| Count, line | all but the next | Reason, Narrative: `stock.reasons` · Unit: `stock.units` · Lot or serial: as above |
| Hold | Number, State, Item, Quantity, Reason, For | Place: `stock.places` · Unit: `stock.units` · Lot or serial: as above |
| Company | Code, Name, Status, Is default | Reorder point %: `trade.buying-list` · Lists only: `trade.own-price` |

**A box of a part of one company on a type that all companies share** (Item, Customer) is there for a person when one company they work in has the part (design, section 3). So `trade.credit` in one company shows the limit to whoever works there, and it stops nobody in the other.

## All 155
Goods, booking and billing first; inside each, what a small business would want gone first.

### Goods (stock) (16)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `stock.serials` Following each piece by its number | item in a company | answer By unit; several numbers at once | the same 16; one piece for each number | stock.core | as batches | P2 slice 4, then RESTATE-1 | P: as batches |
| `stock.lots` Following a batch by its number | item in a company | answer By batch; boxes Lot or serial number on lines, counts, holds; lists by number | the way an item is followed, 16 files | stock.core | numbers on movements; what lies there is restated | P2 slice 4, then RESTATE-1 | P: restating; a move with a number on one side |
| `stock.expiry` A last good day on a batch | item in a company | acts `dateLot`, `allowExpiredLot`, `datesForLots`, `expiredLotRule`; list Expiry dates; columns Last good day, Is it good | the dates (0306), at each shipment and slip | stock.lots | dates; each yes that was given | P2 slice 1 (carried over from 0306), then P1 | T: by table 0306; its acts are R |
| `stock.units` Bought or sold by the box, kept by the piece | item | list Unit conversion; box Base unit; Unit on lines | Base unit: the posting takes no other | stock.core | the unit on each movement | P1 puts the box away; another unit from a day on: RESTATE-1 | R for the box; P for the day |
| `stock.reasons` Everybody says why, in writing | company | boxes Reason, Narrative on papers and counts | both: the posting refuses an empty text (`adjustment_reason_requirement`) | stock.core | reasons that were written | P2 + SA1 (`codeOnly`) + the owner's question 5 | C: the setting of a company has no way in |
| `stock.places` More than one place, also places inside places | company | menu Locations, Stock by location; boxes From, To, Preferred location | From and To: every movement has a place | stock.core | places with goods; the one place that is filled in | P2 + SA1 (the only place) | C: other papers than those of SA1 do not fill the place in |
| `stock.papers` Stock papers, written now and posted later | company | type Inventory transaction with Save draft and Post; boxes Type, Effective date | Type, Effective date: the posting asks both | stock.core | posted papers; a draft is posted or dropped | P2, after SA1 (its act makes the same paper) | R |
| `stock.setaside` Goods that may not be used | declared: place | boxes Status, Status reason; act Change status | Status: what may be offered (`held-stock`) | stock.places | goods set aside | piece of its own: a part of one place | R as part and type, else C |
| `stock.counts` Counting with a list, also by one and checked by another | company | type Stock count, its lines, acts Start, Review, Post, Correct | counted quantity, counting mode | stock.core | posted counts; an open one is posted or cancelled | P2 | R |
| `stock.closed-days` Days of stock that are closed | company | list Period locks; acts Close, Reopen; how far back | the locks, at every posting | stock.core | closed days stay closed | P2 | R |
| `stock.kept` Keeping goods for somebody | declared: type | kinds `declareLineStock` | what the declaration says | stock.core | what is held or taken, until let go | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `stock.codes` Codes to scan | declared: type | kinds `declareRecordCodes` | what the declaration says | core | codes that were given | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `stock.other-numbers` Other numbers of an item, also what a supplier calls it | declared: type | kinds `declarePartnerCodes` | what the declaration says | stock.items | numbers that were typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `stock.below-zero` Sell first, enter the arrival later | company | nothing to see: the choice of a company | `negative_stock` of the company | stock.core | what is below is listed | piece of its own, after the owner's later question 10 | P: no page, no list of what is below |
| `stock.core` What I have: add and take off | company | acts `addStock`, `takeOffStock`; lists Stock by item, Stock movements; box Inventory policy | Inventory policy (cost plan 0315, `line-stock-draft`, `line-stock-hold`, `ordered-for-cost`) | stock.items | every movement; nothing below zero; one press once | P2 + SA1 | R |
| `stock.items` Things you buy, keep or sell | customer | menu Items; the type Item for buying forms | the item, by every engine of goods | core | items, and papers that name them | P1 | R |

### Booking and lending (12)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `booking.kinds` Book a number or a kind, name the thing later | declared: type | kinds `declareBookingClass` | what the declaration says | records.own | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `booking.returnables` Counted things a customer keeps and gives back | declared: type | - | - | records.own | - | RETURNABLES-1 | N |
| `booking.stock` Handing over moves stock | declared: type | kinds `addBookingSlotTasks` | what the declaration says | booking.handover, stock.core | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `booking.together` Several bookings at once or none | declared: type | kinds `declareBookingSet` | what the declaration says | booking.core | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `map.places` Addresses on a map | declared: type | kinds `addMapPlacement` | what the declaration says | records.addresses | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `booking.change` Change the dates of a booking | declared: type | kinds `addBookingSlotTasks` | what the declaration says | booking.core | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `booking.core` One record books one thing for a time | declared: type | kinds `declareBookableResource`, `declareBookingSlot` | what the declaration says | records.own | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `booking.exchange` Exchange it for another | declared: type | kinds `addBookingSlotTasks` | what the declaration says | booking.handover | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `booking.handover` Hand over and take back | declared: type | kinds `addBookingSlotTasks` | what the declaration says | booking.core | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `booking.limits` When and what may be booked | declared: type | kinds `limitBookingStates`, `declareResourceBlock`, `declareResourceEligibility` | what the declaration says | booking.core | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `booking.outcomes` Lost, down, collected, not charged | declared: type | kinds `addBookingSlotTasks` | what the declaration says | booking.handover | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `due.again` Due again after a time or after use | declared: type | kinds `declareDue`, `addMeterReading` | what the declaration says | records.own | bookings, and what is out until it is back | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |

### Buttons that make a paper (billing) (7)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `bill.collect` One invoice for many records | declared: type | kinds `declareDocumentGeneration` | what the declaration says | bill.lines | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |
| `bill.credit` Credit what came back or was not used | declared: action | kinds `declareDocumentGeneration` | what the declaration says | bill.lines, owed.credits | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |
| `bill.ready` What is ready to bill | declared: type | kinds `declareDocumentGeneration` | what the declaration says | bill.lines | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |
| `bill.shares` Bill in shares, up to a percent | declared: action | kinds `declareDocumentGeneration` | what the declaration says | bill.lines | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |
| `bill.time` Clocked time on an invoice | declared: action | kinds `declareDocumentGeneration` | what the declaration says | owed.invoices, time.clock | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |
| `bill.lines` Bill the lines of a record | declared: action | kinds `declareDocumentGeneration` | what the declaration says | owed.invoices, records.lines | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |
| `raise.core` A button that makes the next record | declared: action | kinds `declareDocumentGeneration` | what the declaration says | records.lines | papers that were made; one bill for one source | nothing: the declaration is the part. Ends by CHANGE-1, slice 6, 7, 8 | T |

### Prices and billing over time (7)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `price.meter` Price by use | declared: price rule | - | - | price.core, due.again | - | METER-PRICE-1 | N |
| `price.prepared` Drafts prepared on the day they are due | declared: type | kinds `declarePreparedBills` | what the declaration says | price.core | what was billed, and until which day | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `price.rhythm` Another rhythm, or billed ahead | declared: price rule | kinds `addRatePlanVersion` | what the declaration says | price.core | what was billed, and until which day | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `price.actual` The real time, from hand-over to return | declared: price rule | kinds `bindRatePlan` | what the declaration says | price.core, booking.handover | what was billed, and until which day | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `price.core` A price that repeats, or a price for time | declared: type | kinds `addRatePlanVersion`, `bindRatePlan` | what the declaration says | owed.invoices | what was billed, and until which day | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `price.differ` Prices that differ by thing or by customer | declared: price rule | kinds `addRatePlanVersion` | what the declaration says | price.core | what was billed, and until which day | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `price.several` Several prices for time, the cheapest is charged | declared: price rule | kinds `addRatePlanVersion` | what the declaration says | price.core | what was billed, and until which day | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |

### Buying and selling (16)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `trade.arrivals` Goods received, also in parts and without an order | customer | a type of the company that receives | quantity and cost of what came | stock.core | posted arrivals; drafts are posted or dropped | nothing: a company makes the type, or takes it from the ready-made set. Ends by CHANGE-1, slice 8 | T: a company's own type since BUILT-IN-OUT-1; nothing of ours to put away |
| `trade.buying-list` Make the orders from a list, with one rule for all reorder poi | customer | list What to order; acts `draftNeeds`, `takeSpare`, `keepExpected`; box Reorder rule; Reorder point % of the company | Reorder rule, the percentage | trade.orders, trade.reorder | orders that were made | P1 | R |
| `trade.credit` A limit on what a customer may owe, and a hold | company | boxes Credit limit, Credit hold; three acts; four columns | limit and hold, straight from the customer (`credit-read-model`, `receivables-capability-executor`, `credit-limit-fact`) | owed.invoices | what each customer owes; the values typed | P2 slice 7 | C: a condition that belongs to a part |
| `trade.direct` The supplier delivers to the customer | declared: type | kinds `declareLineStock` | what the declaration says | trade.ordered-for, trade.arrivals, cost.goods | what was taken, and its Return | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `trade.match` Compare a bill with order and arrival | customer | kind `declareMatching`; lists of what waits | the rule of the design, when a bill is issued | orders, arrivals, bills | what was compared | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `trade.ordered-for` Order what a customer order is short of | declared: type | kinds `declareLineStock` | what the declaration says | trade.lines-sold, trade.orders | what was taken, and its Return | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `trade.price-lists` Price lists | customer | types Price list, Entry, Assignment | the price at a day, on the line of an order | trade.own-price | prices on papers | P1, else P2 (ending) | R |
| `trade.sets` One line that stands for a set | declared: type | kinds `declareLineStock` | what the declaration says | trade.lines-sold | what was taken, and its Return | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `trade.supplier-prices` Prices of suppliers | customer | a line starts from what a supplier asks | the newest price of the supplier | trade.orders | prices on orders | P1 | R |
| `trade.usual` What a customer usually has, and kinds of contact | customer | boxes Default currency, Payment terms, Salesperson; act Set order defaults; type Contact role | Payment terms (`due-terms`); Default currency (`credit-read-model`) | core | papers keep their own | P1 | R: Default currency also needs money.currencies (`and`) |
| `trade.addresses` Several delivery addresses | customer | type Address; box Default ship-to; its two acts | Default ship-to: starting address of an order | core | the address on each order | P1 | R |
| `trade.returns` Goods that come back, or go back | declared: type | kinds `declareLineStock` | what the declaration says | stock.core | what was taken, and its Return | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `trade.orders` Orders to suppliers | customer | a type of the company; act `orderItems`; column On order | what is still to come: worklist, arrivals | stock.core | open orders arrive or are cancelled | nothing: a company makes the type, or takes it from the ready-made set. Ends by CHANGE-1, slice 8. The act: P1 | T: a company's own type since BUILT-IN-OUT-1; R for the act |
| `trade.reorder` Say when to order more | customer | boxes Reorder point, Up to, Preferred supplier, Lead time; list Buying worklist; column Projected | the points: the worklist and the buying button | stock.core | what was typed | P1; the list goes with it | R |
| `trade.lines-sold` Lines that take from stock | declared: type | kinds `declareLineStock` | what the declaration says | stock.core | what was taken, and its Return | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `trade.own-price` A price on the item | customer | box Price (CAD); starting price of a line | the starting value of a line, where a design says so | stock.items | prices on papers | P1 | R |

### What things cost (10)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `cost.books` Stock in the books | company | act Set up stock accounting | the two accounts, at every movement | cost.goods, books.core | the value in the books | P2 for the button; to begin later or leave: COST-DAY-1 | T for the button; P to begin later or to leave |
| `cost.equipment` A piece of stock becomes own equipment | company | acts `becomeEquipment`, `backToStock` | the link of piece and asset | cost.books, books.assets | what became equipment comes back | P2 (finishes: `backToStock`) | R |
| `cost.freight` Freight, duty and a changed price go into the cost | customer | acts `chooseCosts`, `costsWait`, `costsBack` | value-only facts (0261) | cost.books, owed.bills | costs that were added | P1 (acts) | R |
| `cost.goods` What goods cost, and what stock is worth | company | boxes Unit cost; list Inventory value; cost in reviews | the cost of each arrival | stock.core | costs that were frozen | COST-DAY-1 | P: begins and ends from a day on |
| `cost.job` What a job cost and earned | declared: type | kinds `declareJournalCostObject`, `declareOrderedCost` | what the declaration says | records.own | costs that were posted | JOB-COST-1; nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T in pieces, N as a whole |
| `cost.labour` What clocked hours cost | customer | act Add a pay rate; figure Labour | rates, when a job's cost is shown | cost.job, time.clock | rates and hours | P1 (acts) | R |
| `cost.madeplan` What open orders still need made and bought | customer | list of what is still to be made and bought | nothing stored | records.nested, buying-list | nothing is stored | P1 (list) | R |
| `cost.making` Made goods go into stock at what they cost | declared: type | kinds `declareCostLines` | what the declaration says | cost.job, cost.goods | costs that were posted | JOB-COST-1; nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T in pieces, N as a whole |
| `cost.plan` Planned beside actual cost | declared: type | kinds `declareCostPlan` | what the declaration says | cost.job | costs that were posted | JOB-COST-1; nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T in pieces, N as a whole |
| `cost.standard` A usual buying price | customer | boxes Standard cost | cost plan 0315, straight from the column | stock.items | plans that were made | P1, only while the boxes are empty (`readByEngine`) | R |

### What is owed (15)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `owed.ahead` Money paid to a supplier before the bill | customer | list Paid in advance | money left on a payment to a supplier | owed.bills | money ahead is used or comes back | P1, else P2 (ending) | R |
| `owed.bills` Bills from suppliers | customer | a type of the company; list What we owe | open amounts | core | open bills are paid or voided | nothing: a company makes the type, or takes it from the ready-made set. Ends by CHANGE-1, slice 7. The list: P1 | T: a company's own type since BUILT-IN-OUT-1; R for the list |
| `owed.credits` Credit notes | customer | a type of the company | open amounts | owed.invoices | credits with money left | nothing: a company makes the type, or takes it from the ready-made set. Ends by CHANGE-1, slice 7 | T: a company's own type since BUILT-IN-OUT-1; nothing of ours to put away |
| `owed.due` When it is due, and who is late | customer | columns by days late; box Days to pay | due day, on reports and reminders | owed.invoices | due days on papers | P1 | R |
| `owed.held` Deposits held | customer | acts Hold, Use, Give back a deposit | held money, at every use | owed.payments | money that is held stays on Today | HELD-MONEY-1, then P2 (ending) | P without books |
| `owed.instalments` Due in several parts | customer | several due days on one paper | - | owed.due | - | nobody asked yet | N |
| `owed.never` What will never be paid | customer | act `writeOff` | - | owed.credits | what was written off | P1 (acts) | R |
| `owed.online` Customers pay online | customer | acts `payOnline`, `endPayLink`, `bringPayout`; lists of payouts | - | owed.invoices, paper.link | open links; payments that arrived | P1 (acts, lists), P2 (finishes: `endPayLink`, `bringPayout`) | R: its acts are on this base; opening it is the owner's |
| `owed.payments` Payments kept as papers of their own | customer | types of the company; act `settle` | what a payment is used for | owed.invoices | payments with money left | nothing: a company makes the type, or takes it from the ready-made set. Ends by CHANGE-1, slice 7. The act: P1 | T: a company's own type since BUILT-IN-OUT-1; R for the act |
| `owed.refunds` Money paid back | customer | act Pay back | held and credited money | owed.payments | refunds made | P1 with books; without: HELD-MONEY-1 | P without books |
| `owed.reminders` Reminders | customer | list Reminders to send; act `sendReminder` | due day; what was sent | owed.due, paper.email | what was sent | P1 | R |
| `owed.run` Pay several at once | customer | act `bookPayments` | - | owed.bills | payments made | P1 (acts); which other acts pay several: NOT CHECKED | R |
| `owed.statement` Account statement of a customer | customer | page Statement | open amounts | owed.invoices | - | STATEMENT-FILE-1 for the paper | N as a paper; R for the page |
| `owed.opening` What was open on the day you begin | customer | list Open bills at the start day | the first day | owed.invoices | papers brought in | ADOPT-1 | P |
| `owed.invoices` Invoices, and whether they are paid | customer | a type of the company with an open amount | open amounts, at every payment | core | open invoices; issued papers | nothing: a company makes the type, or takes it from the ready-made set. To have it alone: INVOICE-ALONE-1 | T: a company's own type since BUILT-IN-OUT-1; today only with buying and stock (door 10) |

### Books (13)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `books.assets` Things the company keeps and wears out | company | acts Accounts, In service, Wear, Depreciate, Dispose | months not worn yet | books.core | assets in service | P2 (finishes: Depreciate, Dispose) | T, for the whole customer |
| `books.bank` The bank beside its statement | company | six acts of a reconciliation | open reconciliations | books.core | an open one is completed or discarded | P2 (finishes) | T, for the whole customer |
| `books.budget` Budget | customer | kind `declareBudget`; column Difference | - | books.core | budgets typed | P1 (`kinds`) | R |
| `books.close` Closing months and years | company | acts Close books, Close year, Reopen | the closed day, at every posting | books.core | closed days stay closed | P2 | R: today inside Books |
| `books.core` Books: first day, accounts, statements | company | acts Set books start, Put account, Set up chart, Close; lists; statements | first day and accounts, at every posting | core | all that is posted; closed months | P2 (width of a company) | T, for the whole customer |
| `books.deposits` Money waiting to be taken to the bank | company | acts Deposit receipts, Void deposit | undeposited money | books.core | money that waits is taken or voided | P2 | R: today inside Bank |
| `books.hand` Entries by hand, also those that repeat | company | types Journal draft, lines; Post; Turn back | - | books.core | posted entries; drafts are posted or dropped | P2 | R: today inside Books (`booksPages`) |
| `books.lineaccount` Each line says its account | declared: type | kinds `declareOpenItemPosting` | what the declaration says | books.core | what was posted | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `books.outside` A month of papers as a file for an outside accountant | company | a month's papers as one file | - | owed.invoices | - | MONTH-FILE-1 | N |
| `books.paid` Income and costs when paid, and entries as lists | customer | reports Income when paid, Posted lines | - | books.core | - | P1 (lists) | R |
| `books.result` Result by shop, department or place | customer | a mark on lines; report Result by | the mark, on each line | books.core | marks on what is posted | P2 slice 7 | C: a must on a line |
| `books.rules` Own records that write to the books | declared: type | kinds `addPostingRule` | what the declaration says | books.core, records.own | what was posted | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `books.spread` Income and costs over several months | company | acts Recognize, Reverse | plans over months | books.core | what is left to spread | P2 (finishes) | T, for the whole customer |

### Companies, currencies, tax (9)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `companies.between` Amounts booked in two own companies | company | acts Choose accounts, Post, Reverse | the pair of accounts | several, books.core | a posted step is turned back | P2 (both companies have it) | T, for the whole customer |
| `companies.bills` An invoice becomes the bill in the other company | company | acts `makeBillThere`, `nameOwnCompany` | the pair of companies | several, invoices, bills | bills that were made | P2; with sales tax an accountant first | R |
| `companies.goods` Goods from one own company to another | company | acts `moveToCompany`, `takeMoveBack` | open moves (0384) | several, stock.core | a move is taken back | P2; with sales tax an accountant first | R; P when one company follows by number |
| `companies.several` Several own companies, each with its own clock | customer | menu Companies; the switcher | the company, everywhere | core | companies with records | P1 (page) | R |
| `companies.together` Several companies as one figure | customer | source Several companies | account lists, in each company | several, books.core | - | P1 (lists) | R: its source is on this base |
| `money.currencies` Other currencies | company | acts Set up, Rate, Change money; lists Rates, Open papers; answers USD, EUR; boxes in USD, EUR | home currency; the rate of a day | core | open papers in it are paid | P2 | T for acts, whole customer; R for boxes |
| `tax.rules` Tax code by rule, and customers not charged a tax | company | section Tax rules, Not charged | the rules, at every line | tax.sales | codes on lines | P2 (acts) | R |
| `tax.bought` Tax on what you buy | company | box Tax on the bill | tax in a bill's posting | tax.sales, owed.bills | tax on bills | P2 (box, act) | R |
| `tax.sales` Sales tax on what you sell, and what is owed for a period | company | page Sales tax; types Code, Rate; box Tax code; Default tax code | codes and rates, at every Issue; Default tax code: nothing reads it | owed.invoices | tax on papers; the open period is reported | P2 slice 7, then ENDS-3 | C |

### Time and work (8)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `plan.core` Work plan: who does what on which day | declared: type | kinds `addWorkPlan` | what the declaration says | records.own, flow.stages | hours and entries; an open one is ended | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `progress.count` Counted progress: 40 of 100 done | declared: type | kinds `addTimeEntries` | what the declaration says | records.lines, flow.stages | hours and entries; an open one is ended | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `time.asks` Questions and reasons before a clock ends | declared: type | kinds `declareClockAsks` | what the declaration says | time.clock | hours and entries; an open one is ended | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `time.breaks` Breaks | company | acts Start Break, End Break | an open break | time.clock | a break that runs is ended | P2 (finishes: End) | R |
| `time.correct` Put time right, and approve a period | declared: type | kinds `declareTimeCorrections` | what the declaration says | time.clock | hours and entries; an open one is ended | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `time.day` The whole day: arrive and leave | company | acts Start the day, End the day | an open day; hours paid | people.helpers | a day that runs is ended | P2 (finishes: End) | R |
| `log.core` Work log: notes that nobody can change | declared: type | kinds `addWorkLog` | what the declaration says | records.own | hours and entries; an open one is ended | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `time.clock` Clock in and out | declared: type | kinds `addTimeEntries` | what the declaration says | people.helpers, records.own | hours and entries; an open one is ended | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |

### Own records (10)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `records.copying` Copy a record, or fill its lines from another one | declared: type | kinds `declareLineFill`, `declareRecordCopy` | what the declaration says | records.lines | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `records.history` Who changed what | declared: type | kinds `declareChangeHistory` | what the declaration says | core | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `records.merge` Two of the same made one | declared: type | act Merge | what was merged | core | merged records | P1, with a type (`placedThings`) | R |
| `records.nested` A list inside a list, such as a parts list | declared: type | kinds `declareStructure` | what the declaration says | records.lines | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `records.programs` Small programs of the company | customer | own code of a company | - | records.own | what it proposed | P1 (`kinds`) | R |
| `records.addresses` Addresses that are checked | declared: type | kinds `addAddressField` | what the declaration says | core | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `records.calc` Values that are worked out | declared: type | kinds `addCalculatedDisplayField`, `addDerivedValue` | what the declaration says | records.own | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |
| `records.lines` Lines under a record | declared: type | kinds `addLineTable` | what the declaration says | records.own | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `records.numbers` Numbers in a series of the company's own | declared: type | kinds `declareNumbering` | what the declaration says | core | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `records.own` Own kinds of record, with their fields and links | declared: type | kinds `addRecordType`, `addField`, `addChoice`, `addDateTimeField` and 3 more | what the declaration says | core | what was typed | nothing: the declaration is the part. Ends by CHANGE-1, slice 7 | T |

### Stages, rules, automations (8)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `flow.approval` Somebody else says yes, also by amount or for a large change o | declared: action | kinds `requireApproval` | what the declaration says | people.helpers | records at their stage, with a way on; what was decided | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `flow.auto` Automations | customer | page Live workflows; list What they did; acts `giveWorkflow`, `stopRun`, `tryAgain` | runs | flow.rules | runs under way end | P1 (page, acts), P2 (finishes: `stopRun`) | R; closed in the real sign-in (23 December) |
| `flow.back` Take back all that one press made | declared: action | kinds `addPopupActionRevision` | what the declaration says | raise.core | records at their stage, with a way on; what was decided | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `flow.late` A stage is late | declared: type | kinds `declareStepDeadline` | what the declaration says | flow.stages | records at their stage, with a way on; what was decided | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `flow.notice` Being told | customer | list What you are told; the bell | - | people.helpers | notices | P1 (list, statement) | R |
| `flow.rules` Checks: what must be filled in, what waits for something, what | declared: action | kinds `addValidation`, `guardMove`, `declareTakenLimit`, `declareKeptWhile` and 2 more | what the declaration says | records.own | records at their stage, with a way on; what was decided | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `flow.stages` Stages of a record | declared: type | kinds `declareLifecycle`, `extendLifecycle` | what the declaration says | records.own | records at their stage, with a way on; what was decided | nothing: the declaration is the part. Ends by CHANGE-1, slice 8 | T |
| `flow.together` One press does more, also a record that goes with another | declared: action | kinds `addLinkedStep`, `declareFollower` | what the declaration says | flow.stages | records at their stage, with a way on; what was decided | nothing: the declaration is the part. Ends by CHANGE-1, slice 7, 8 | T |

### How it looks (5)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `screens.look` The company's own colours | customer | Colours, corners | - | core | the look | P1 (`kinds`) | R |
| `screens.reports` Reports and charts | customer | reports, charts, files of them | - | core | reports | P1 (`kinds`) | R |
| `screens.board` A board of stages | declared: type | kinds `addBoardViewRevision` | what the declaration says | flow.stages | nothing is stored | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `screens.calendar` Calendars and time lines | declared: type | kinds `addCalendarViewRevision`, `addCalendarResourceRowsRevision`, `addTimelineViewRevision` | what the declaration says | core | nothing is stored | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `screens.own` Own columns, order, buttons, colours by rule, places in the me | customer | Arrange, buttons, saved views | - | core | arrangements | P1 (`kinds`) | R |

### Papers and files (11)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `paper.connections` Connections to other services | customer | page Connections | keys | core | keys end | P1 (page) | R |
| `paper.label` Labels with a code | declared: type | kinds `addPopupActionRevision` | what the declaration says | paper.layout, stock.codes | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 1 | T |
| `paper.link` A link for a customer to read a paper or hand in files | declared: type | kinds `declareCustomerLink` | what the declaration says | paper.layout | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `paper.outside` Pages for people outside | customer | Pages for people outside | what is shown outside | core | open visits end | P1 (page, `kinds`) | R |
| `paper.sent` Which papers were sent | declared: type | statement Sent | what was sent | owed.invoices | what was sent | P1, with a type | R |
| `paper.decide` A customer says yes or no | declared: type | kinds `declareCustomerLink` | what the declaration says | paper.link, flow.stages | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `paper.email` Send papers by email | declared: type | kinds `declareDocumentEmail` | what the declaration says | paper.layout | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `paper.import` Records from a file | declared: type | kinds `declareFileImport` | what the declaration says | core | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `paper.files` Files and photos with a record | declared: type | statement Files | files | core | files | P1, with a type | R |
| `paper.sign` A signature on a paper | declared: type | kinds `addDocumentField`, `amendSignatureConsent` | what the declaration says | paper.link | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 9 | T |
| `paper.layout` Papers to print | declared: type | kinds `addDocumentTemplateRevision` | what the declaration says | core | papers, and what was signed or sent | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |

### People (4)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `people.hidden` What a role does not see or may not do | declared: role | kinds `narrowPermission`, `declareRoleReads` | what the declaration says | people.roles | nobody gains a right | nothing: the declaration is the part. Ends by CHANGE-1, slice 5 | T |
| `people.secondyes` Somebody else approves changes to the application | customer | two seats; Ask another person | seats, at each go-live | people.helpers | an open request | piece of its own: seats are no thing of a design | C |
| `people.helpers` More people | customer | page Staff | who may what, everywhere | core | people who are there | P1 (page) | R |
| `people.roles` Jobs and roles of the company's own | customer | form of a role | roles, everywhere | people.helpers | roles in use | P1 (page); ends by ENDS-2 | R |

### Assistant (3)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `assist.employees` AI employees | company | list AI employees; Who does the work | open tasks | assist.core, people.helpers | open tasks are ended | P2 (finishes: End a task) | R |
| `assist.file` Read a file into a form | customer | act Read a file | - | assist.core | - | P1 (act) | R |
| `assist.core` Ask and do in words, also changes and a guide | customer | the button, the panel | - | core | chats | P1 (page) | R |

### Always there (1)

| Part | Width | Brings | An engine reads by itself | Beside it | Stays when it goes | Lets it be registered | State |
|---|---|---|---|---|---|---|---|
| `app.core` One company, its people's rights, customers, pages, and changi | customer | sign-in, one company, customers, pages, Customize | everything | - | everything | never put away | T |
## Named, not designed: no engine yet
`booking.returnables` (RETURNABLES-1), `price.meter` (METER-PRICE-1), `owed.instalments` (nobody asked), `owed.statement` as a paper (STATEMENT-FILE-1), `books.outside` (MONTH-FILE-1). In pieces only: `cost.job`, `cost.plan`, `cost.making` (JOB-COST-1). There, but closed for now: `flow.auto` in the real sign-in; `companies.goods` and `companies.bills` with sales tax. On this base already, against `PARTS.json`: `owed.online` (its acts), `companies.together` (its source).

## NOT CHECKED
Whether each named act is reached by a button in every design. The texts "Stays when it goes" against the code. The IDs of boxes in designs of customers from before BUILT-IN-OUT-1. The order "what a small business would want gone first" is my reading of the columns A to H, not asked of anybody.
