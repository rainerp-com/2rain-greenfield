# FIT-1, lane TRADE: buying and selling goods

**For the owner.** I started the real app with an empty made-up company, looked at what it shows, and set up a small made-up shop in it.

**What a small business meets today that it should not**
- **A new customer has 10 boxes. A cleaner needs one: the name.** Among the rest: credit limit, credit hold, salesperson, tax code, delivery address. The customer's page then offers 7 buttons more. One of them, "Set credit limit", says itself: "Nothing reads this yet."
- **A new item has 16 boxes. A small shop needs three or four:** name, price, and "tell me when only so many are left". Prices in three currencies stand there for everybody.
- **The menu has "Price lists", "Contact roles" and "Buying worklist" from the first minute**, all three empty.
- **A shop cannot start by selling.** In the ready-made set "Sales orders" stays locked until "Purchase orders" and "Goods receipts" are there, because the set always works out what goods cost. A shop that only wants "I have 10, I sold 2" is made to build buying first. (By hand, on the long form "New record with lines", it can sell by pieces: I did that.) Beside the 6 steps the owner reads of 22 more, which they "can ask whoever set this system up" to open.

**What the biggest one lacks**
- **A shop that starts by counting pieces can never add "what did it cost me" to the same orders.** The app refuses, with a sentence about a slip that "already exists". This is the worst wall for a company that grows.
- One place to say "order more at 20" for each item, not one for each warehouse. No page asks for the usual supplier, though the button "Order" looks for it.
- At most 4 kinds of record count in the stock lists, and 2,000 items in "What to order".
- Holding goods, taking from stock and the credit limit can be added but not taken off again.

**What I propose.** Keep one engine for all companies, mend five things in it, and cut what is SHOWN into small parts, each added by itself: 34 parts, of which one, "customers, suppliers and lines that are sold", is there for everybody. A part is offered once, at the moment it is needed, and what was typed is kept when it is taken off.

**One worked example.** Ada bakes. A new customer asks her for a name, nothing else. She sells 2 of 10 buns and sees 8. In May a café has three bills that are late. When she makes its next bill the app says once: "This customer owes 340.00 from three late bills. Do you want a limit on what a customer may owe?" She says yes, reads what will change, and types 300. From then on, and only in her company, customers have the box "May owe at most". Next year she wants to know what a bun costs her: her old orders stay, and from that day on new ones carry a cost.

---

## 1. How it was found
Main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`, Node 22.22.2, PostgreSQL 16, the shipped app in a browser. `RAN` = seen; `READ` = in the code; `NOT CHECKED` = said so. Numbers come from three kinds of run, all with scripts kept outside the repository:
- **W** (web): `withStaffBrowser` with `blank` and `deployed`, a page read as labels, columns and buttons.
- **D** (design): `company()` and `takeAll()` of `test/helpers/starter-rounds.ts`, then the record types, fields and rights counted before and after.
- **T** (try): one change put on a design with `applyCustomizationPatches`; the answer is quoted.

The table of every place where a part shows, with its line, is `TRADE.json` (93 places, 57 leaks; counted by the script that wrote it).

## 2. The core: what is asked before the first real use
| Asked | Truly needed? | Who asks | Proof |
|---|---|---|---|
| Customer: number, typed by hand | No. The app can count: C-1, C-2 | `party/definition.ts:208`, required | RAN W |
| Customer: name | Yes | `party/definition.ts:216` | RAN W |
| Sale: name of the record | No. It can be the number | `linked-document-draft.ts:785` | RAN W |
| Sale: currency | No, with one currency | `linked-document-draft.ts:787` | RAN W |
| Sale: location | No, with one place | `linked-document-draft.ts:795` | RAN W |
| Sale: customer, what, how many, amount | Yes | the same form | RAN W |
| Ready-made order: price AND amount, both typed | No. The amount is one times the other | `distribution.ts:76-79`, two required columns | READ |
| A place, before Customize opens at all | No. One place can be there from the start | Today: "First add a location" | RAN W |

One sale of my made-up shop has 8 boxes that must be filled; 4 are truly needed. It is then "Save draft", "Open", "Confirm Open", "Take things from stock", "Review", and the slip still has to be confirmed.

**So the core is:** a customer or supplier with a name; a line with words, how many, a price and its amount; an item link that may stay empty.

## 3. The parts
"Needs" names the parts it stands on. Full rows with each place are in the `.json`.

| Part | Needs | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|---|
| Customers, suppliers and lines that are sold | - | needs | needs | needs | needs | needs | needs | needs | needs |
| Kinds of contact | core | never | never | never | never | some | some | needs | some |
| Several delivery addresses | core | never | never | later | needs | needs | later | needs | later |
| Salesperson of a customer | core, kinds | never | never | never | never | some | never | some | later |
| What a customer usually has: currency, days to pay, tax | core | never | never | later | later | needs | later | needs | later |
| Credit limit and hold | core, lines-sold | never | never | never | some | some | never | some | later |
| Let one through over the limit | core, lines-sold | never | never | never | never | some | never | some | later |
| A price on the item | core, stock.core | later | needs | needs | needs | needs | later | needs | needs |
| Prices in more currencies | own-price, companies.currencies | never | never | never | never | later | never | needs | later |
| Price lists | own-price | never | never | never | later | needs | never | needs | later |
| Prices of suppliers | orders | never | never | never | later | needs | later | needs | later |
| Say when to order more | core, stock.core | never | needs | later | later | needs | later | needs | needs |
| One rule for all reorder points | reorder | never | never | never | never | later | never | later | later |
| Usual supplier and days to deliver | reorder | never | later | later | later | missing | missing | missing | later |
| Orders to suppliers, On order | core, stock.core | never | later | needs | needs | needs | needs | needs | needs |
| Arrivals counted against an order, part deliveries | orders | never | later | later | later | needs | needs | needs | needs |
| Goods that arrive without an order | core, stock.core | never | needs | later | later | later | later | later | never |
| Make the orders from a list | orders, reorder | never | never | later | never | needs | later | needs | later |
| Lines that take from stock | core, stock.core | never | needs | needs | needs | needs | needs | needs | needs |
| Promised to customers, not yet out | lines-sold | never | later | later | later | needs | needs | needs | needs |
| Goods leave at their cost | lines-sold, arrivals, cost.core | never | never | later | later | needs | needs | needs | needs |
| Hold goods for an order | lines-sold | never | never | later | later | needs | later | needs | later |
| What arrives goes to who waits longest | hold, ordered-for | never | never | never | never | needs | later | needs | later |
| Order what a customer order is short of | lines-sold, orders | never | never | later | never | needs | needs | needs | later |
| The supplier delivers to the customer | ordered-for, arrivals, at-cost, goods-back | never | never | never | never | later | never | needs | later |
| Customers bring part of it back | lines-sold | never | later | later | needs | needs | later | needs | later |
| Draft the credit for what came back | part-back, owed.credit-notes | never | never | later | later | needs | later | needs | later |
| Send goods back to the supplier | arrivals | never | never | never | never | needs | later | needs | later |
| Compare a bill with order and arrival | orders, arrivals, owed.bills | never | never | never | never | needs | later | needs | later |
| The supplier's paper comes first | orders, arrivals, match | never | later | later | later | later | later | later | never |
| What is billed and what is open | lines-sold, owed.invoices | never | never | later | needs | needs | needs | needs | later |
| A change after opening needs a yes | lines-sold, flow.approvals | never | never | never | never | some | some | some | later |
| One line that stands for a set | lines-sold, records.structure | never | later | never | later | later | needs | needs | later |
| The ready-made set | core, stock.core | never | needs | needs | needs | needs | needs | needs | needs |

`some` = only some people in the company need it. Checked on a made-up business that is none of these, a beekeeper who sells honey at a market: needs the core, a price on the item, lines that take from stock and nothing else of this lane.

**What cannot stand beside what.** Nothing in this lane excludes another part for good. Three limits exist: a record type holds stock for one table of lines (`line-stock.ts:140`); lines that stand for sets cannot also be counted themselves (`item-flow.ts:95`, "everything would be bought twice"); "over the limit" has to come before the limit.

**What is good already.** Everything that `declareLineStock`, `declareItemFlow`, `declareBuyingOrders` and `declareDocumentMatch` make is there only when a company adds it (RAN D: "On order" and "Committed" are absent from the stock lists until the first order type is live). The leaks are in the shipped record types for customers, items and price lists, and in the ready-made set.

**The seam is there.** The shipped customer and item are cut into options in the code: `salesMasterData`, `sellingPrices`, `replenishment`, `catalogExtras`, `planning`, `companyReorderRule`, `listPricingPolicy`. `builder.ts:77-99` turns all of them on, for every company, when the app is built.

## 4. The leaks, worst first
57 in the `.json`, by how often A or B would meet them:

| # | Leak | Met | Where | Seen a second way |
|---|---|---|---|---|
| 1 | New customer: 10 boxes, 7 of them of parts, and a number that the app could give | at every customer | `party/definition.ts:260-360` | RAN W; the design has the same 10 fields (RAN D) |
| 2 | New item: 16 boxes, 3 must be filled; 6 are of this lane's parts (3 prices, 2 levels, the rule) | at every item | `catalog/definition.ts:164-174, 471` | RAN W and D |
| 3 | The customer's page: 7 buttons and 7 facts nobody asked for, "Credit: No limit" among them | at every customer | `party/workspace.ts:125-560` | RAN W; `credit-limit.ts:516` says nothing reads it |
| 4 | Menu and Today: Price lists, Contact roles, Buying worklist, "To reorder 0" | every day | `builder.ts:182, 191, 194`; `today.ts:69` | RAN W and D |
| 5 | "Sales orders" locked until "Goods receipts" is live; on the page of whoever sets the system up, all open steps are ticked beforehand | once, on the first day, and it stops B | `starter.ts:642`; `customize-starter.ts:79` | RAN D (the refusal) and W (the page); the ticks READ |
| 6 | Every arrival line and slip line has "Lot or serial" | at every arrival | `linked-document-draft.ts:830`; `line-stock.ts:1444` | RAN D: 2 fields in the full set |
| 7 | Location and Currency on each sale, with one of each | at every sale | `linked-document-draft.ts:787, 795` | RAN W; in the full set 10 types ask a currency (RAN D) |
| 8 | "Stock by item" says "Projected", "Reorder point" and, after one open sale, "Shortage" | when looking at stock | `list-declarations.ts` | RAN W |
| 9 | Rights: 25 lines about price lists, addresses and kinds of contact on every role | when making a role | the two definitions | RAN: counted in `app.authored.json` |
| 10 | The assistant is told of every shipped record type, these five included | in every talk | `operations-agent/src/tools.ts:160` | READ |

"Contact roles" also promises something that is not so. The button says "a customer can be chosen where you sell, a supplier where you buy". In my run a contact without any role was chosen as the customer of a sale (RAN W). Only price lists and the salesperson ask for the role (`catalog/workspace.ts`, `party/workspace.ts`: `eligibility`).

**How large the ready-made set is.** Taken as it is ticked: 6 rounds, 156 single changes, record types from 22 to 52, rights from 124 to 317. The six basic steps alone: from 22 to 39 record types, and 9 new places in the menu (RAN D).

## 5. What stays guarded when it is not seen
Not seeing is never not knowing. For each part: what must be said although the part is not there.

| Part | What could go wrong if it were only hidden | What must happen |
|---|---|---|
| Credit limit and hold | A customer on hold can buy again and nobody knows | Taking the part off counts them first: "3 customers are on hold and 12 have a limit. They will no longer stop anything." It needs a yes. The figures stay |
| Lines that take from stock | An order is closed while a slip waits: goods leave twice or never | The check stays in the engine (`foreignMover` and "nothing waiting", `line-stock.ts`). The part cannot go while a slip waits; the page names it |
| Hold | Goods stay held for ever and look sold out | Today it is refused (`line-stock-edit.ts`, "no move would ever release it again"). Wanted: the change lets go of what is held, in the same transaction, after a yes that says how much |
| Promised, On order | "What to order" proposes too much or too little | A list that leaves out something that counts says so in one line above itself |
| Price lists | A list is off and a customer gets another price without a word | Saved lines keep their price. On a new one: "Until 3 May a price list applied to this customer" |
| Lots | An item that has lots is taken without one: the kernel refuses | The box appears on THAT line, for that item, also for a person who otherwise never sees lots |
| Match of a bill | A bill for more than came in is paid | While the rule is there, a bill that does not match says so to whoever issues it, whatever part they see |
| Rights | A part is not shown, so nobody notices a role may use it | A role lists what it may do of ALL parts the company has; a part that is added gives nobody a right by itself |

The rule behind it: **a part takes away questions, never checks and never facts.** If data of a part would stop or change what a person does now, they read it now.

## 6. Adding it later, and taking it off
Tried on designs (T); the answers are the app's own.

| On the day H needs | What happens today | Proof |
|---|---|---|
| goods at their cost, on lines that took by quantity | **Refused**: "…_stock_slip already exists." No change can do it, and a second order type leaves the history behind. "Record the cost" is refused too: "Its lines take stock by quantity only, so there is no cost to record." | RAN T |
| to take from stock on lines that never named an item | Works: an optional item link, then the lines can take from stock. Old lines stay without an item | RAN T |
| part returns, or ordering for a customer's line | Works, by the same change with every choice repeated | READ `record-additions.ts:235-300`; RAN D |
| a hold | Works. "Records already past Open hold nothing until they pass it again" | READ `line-stock-edit.ts`, `firstHold` |
| the credit limit | Works. Every 0 typed before is emptied, once and for good, because 0 meant "no limit" until then | READ `credit-limit-zero.ts:1-14` |
| "over the limit" after the limit | **Refused for good**: the step reads "Left out" | READ `starter.ts` (`passed`), and `starter-complete.test.ts` |
| a fifth kind of record in the stock lists | **Refused**: "The stock lists already count 4 flows; that is the most they read." | RAN T |

| No longer used | Today | Proof |
|---|---|---|
| The starting price | Can be taken off | RAN T |
| Making orders from the list | Can be taken off ("no") | RAN T |
| Waiting for stock | Can be taken off | RAN T |
| Hold | Refused: "keep at least one move that holds stock" | RAN T |
| Taking from stock; Committed and On order | The change has no word for it | RAN T (refused as an unknown key), READ `item-flow.ts:25`, `line-stock.ts:101` |
| The credit limit | The same rule again is refused as already there; I found no change that takes it off | RAN T |
| The match of a bill | Neither changed nor taken off: "already declares a match rule" | READ `document-match.ts` |
| Everything else | Only the latest change can be rolled back, and only when that is reversible | READ `release-reverse-transition-policy.ts:253-269` |

**What would make "cost later" safe.** The posting of a slip is already frozen with it, and a return brings back what its own slip froze (comment at the `costing` choice in `line-stock.ts`). So the choice needs a day: slips before it stay "by quantity" and come back without a cost, slips after it are at cost. What lies on the shelf that day needs a worth: the person reads the list of items, types a cost or leaves it empty, and an item without one is refused on the first take at cost, by name, never taken at 0. How that worth is booked is lane COST's.

**When H sells its rental side.** Of this lane: its order types stop making new records, the open ones are listed and closed, and their part of "Committed" ends by itself. Then the record type leaves menu, search, rights, reports and the assistant, and stays readable from the customer. I found no kind of change that ends a record type; the only ones that end something by name are for papers, signatures, posting rules and company code (READ, search over `customization/src`).

## 7. The top end
| Limit | Number | Where |
|---|---|---|
| Kinds of record that count in the stock lists, both directions together | 4 | `canonical-model/src/item-flow.ts:36`, RAN T |
| Record types the buying list can order into | 1 | `ordersInto` is one key; a second replaces the first. READ `declare-buying-orders.ts` |
| Items "What to order" reads at once; more and it stops with a sentence | 2,000 | `buying-figures.ts:26` |
| Drafts one press can make | 50 | `buying-needs.ts:128` |
| Open agreed lines of one customer that the credit limit adds up | 5,000 | `credit-exposure.ts:37` |
| Rules on one action | 4 | `move-condition.ts:107` |
| Tables of lines that hold stock, for each record type | 1 | `line-stock.ts:140` |
| Stages a flow counts in | 8 | `item-flow.ts` (`joinedTooMany`) |
| Currencies of a price and of a customer | 3: CAD, USD, EUR | `price-source.ts` (`CURRENCIES`), `party/definition.ts` |
| Reorder level of an item | 1 for all warehouses and all own companies | the fields stand on the shared item, `catalog/definition.ts:170` |
| Credit limit in another currency than the order | refused, "Nothing is converted" | `credit-limit.ts:616` |
| The starting price of the ready-made set | CAD only | `trade-steps.ts:174` |

For E the reorder level by warehouse is the first thing missing; for G the 4 flows (sales, repairs, rentals, making and buying are already 5) and the one order type of the buying list.

## 8. People
In a company of 40 (E):

| Person | Needs of this lane | Spared the rest today? |
|---|---|---|
| Driver | who, where, what is on the slip | **No.** The address comes only with the tick "customers", and that shows the credit limit and the hold too (`role-choices.ts:96-106`). The tick for names alone shows no address |
| Warehouse | orders to pick, arrivals, places | Mostly: a tick lets stock be taken without showing its cost (`role-choices.ts`, `takeStock`). READ |
| Seller | customers, prices, what is free; asks for "over the limit", does not press it | Partly: limit, hold, terms, salesperson and tax code all stand on one right, "change a customer" (`party/workspace.ts`, `party_update`) |
| Buyer | What to order, orders, prices of suppliers | NOT CHECKED beyond the rights on each record type |
| Bookkeeper | bills, match, credit limit | Partly: whoever may set a limit may change the whole customer |
| Owner | all | - |

The hard case is one right for one shared record: a part has to bring its own right to read and its own right to change, also when its boxes stand on a customer that everybody reads.

## 9. What I propose

### 9.1 Where each part is declared and what it brings
One entry for each part, as data, made of the changes that exist. The step of the ready-made set (`kind: 'parts'` in `trade-steps.ts`) is this already: it has a name, one sentence, what it needs, what has to come before it, whether it is reviewed alone, and the app recognises it when a company built the same by hand. **I would widen the step, not invent a second thing.** It gets six more answers:

1. `core` or not; 2. the moment of need (a condition in the one condition language, over what is known); 3. the words of the offer; 4. what old records get; 5. how it is taken off, and what is counted and said first; 6. which rights come with it.

The shipped fields become parts the same way: the seven options in `builder.ts` stay where they are in the code, but what they add is left out of a company's design until its part is added. **The columns may stay in the database, empty.** Then adding a part moves no data, and taking it off loses none.

| Part | What appears | Without it, the engine | The first five minutes |
|---|---|---|---|
| Customer details (address, usual terms, salesperson, kinds) | its boxes on the form, its lines on the page | leaves the value empty, starts from nothing | Reads one sentence, ticks what they want, sees the form as it will be |
| Credit limit | 2 boxes, 2 buttons, the figures, the refusal, the right to change it | asks nothing | Types one limit for one customer; reads which customers would be over it today |
| Price on the item, price lists | the price box; later the menu place and the lists | the person types the price | Fills prices in a table of all items, or brings a file |
| Say when to order | the level on the item, "To reorder" on Today, the list | never says "short" for want of a level | Gets a proposal for ten items from what was sold; without sales, an empty table |
| Orders, arrivals | their record types and "On order" | goods arrive by count or by an arrival without an order | Makes one order; receives part of it; sees what is still to come |
| Goods at cost | cost on arrivals, value, margin | counts pieces and says nothing of cost | Types what is on the shelf is worth; picks the day |
| Hold, wait, order for a line, deliver direct | the choices on the one form that is there | sells to who takes first | Reads: "Open holds. Close and Cancel let go." Confirms |
| Returns, goods back, match | button, records, difference | whole slips come back; bills are taken as typed | Tries it on one slip |

**The moment of need** stands in the `.json` for every part (`moment`). The ones a small company meets first: the same price typed a third time (price on the item); an item reaches zero (say when to order); less arrives than was ordered (arrivals); two open orders want the last pieces (hold); a new bill for a customer with several late ones (credit limit); somebody asks what was earned (cost). Each is offered once to a person who may change the app, never to a driver.

### 9.2 What the ENGINE needs changed
1. **Cost from a day on** for lines that take by quantity (6). The one large piece. Money and stock: full read.
2. An end for `declareLineStock`, `declareItemFlow`, the hold, the credit rule and the match rule: each counts what is open, says it, and refuses or lets go in one transaction.
3. The limit of 4 flows raised, with the speed of the two stock lists measured first (their speed is NOT CHECKED here).
4. The reorder level for each place, as rows beside the item, the level on the item staying the answer where a place has none.
5. The buying list orders into more than one type; the item says which.

### 9.3 What the SCREENS need changed
1. The forms, pages, menu and Today draw only what the company's design has. They do so already for a company's own fields; the shipped ones must come from the same place.
2. A box with one possible answer is filled in and not shown: place, currency, company. It is shown again on the day there is a second one. The value is always stored.
3. "Lot or serial" is a box of a line only when its item has lots.
4. The amount of a line is worked out from quantity and price. It can still be typed over where the company wants that.
5. The ready-made set begins with what the business says it does. Nothing is ticked beforehand. "Sell from stock" needs only items, not buying.

### 9.4 What the one shared mechanism must be able to do for these parts
- Add a part to a SHIPPED record type (customer, item) as well as to a company's own, with its fields, its columns, its buttons and its rights, and leave it out of the assistant's map, import, search, reports and paper choices until then.
- Say for each part what it needs and offer that in the same step, with one yes.
- See the moment of need from what is known, offer once, remember "no", never add by itself.
- Take a part off and keep its data; add it again and find it.
- Recognise a part a company built by hand under other names. The set does this today.
- Count before it acts: how many records, held goods, limits, open slips.
- Work for the people: a part can be there for the company and not for a role.

**My hardest case: the credit limit in a group (G).** The customer is one record that all five companies share. Company 1 adds the limit; companies 2 to 5 have not. The box must not appear in their app, yet the limit is about the same customer. It leans on the order's money, its stages, the invoices and the payments of company 1 only. It refuses a press in the engine, and "over the limit" lets one through with a right of its own. Taken off, it must first say who is on hold. A mechanism that carries this carries every part of my lane. The second hardest is "goods at cost" for H, because there the PAST has to stay as it was.

### 9.5 The order
1. **The customer form and page down to the core** (leaks 1, 3, part of 4 and 9): by far the most for the eyes of A, no engine touched. Risk: a hold or limit that was set must stay readable; before the first tenant there is none.
2. **The item form, Price lists, Buying worklist, To reorder** (leaks 2, 4, 8). Risk: small. The price of a line falls back to the item's own price, as today.
3. **The ready-made set starts with selling, by quantity, nothing ticked, one place and one currency filled in** (leaks 5, 6, 7). **Only together with "cost from a day on"**, else every shop that starts simply runs into the wall of section 6. Risk: money and stock. A wrong day puts goods into the books twice or not at all: the switch has to happen while no slip waits, and the pieces before and after must add up to the count.

## 10. One test for each part
"Not added, not there", on made-up companies whose names no code knows. For all: the words of the part appear in no page, form, right, import, assistant map or paper choice.

- Customers, suppliers and lines that are sold: With only the core, a company of night kayak guides makes a customer from a name alone.
- Kinds of contact: A piano tuner's company reads "Contact roles" nowhere.
- Several delivery addresses: The page of a tuner's customer has no "Ship-to".
- Salesperson of a customer: No form of a kennel asks for a salesperson.
- What a customer usually has: currency, days to pay, tax: A kennel's new customer form has no terms, currency or tax code.
- Credit limit and hold: A kennel sees no "credit" in any page, right or refusal; a hold that is stored is still told on taking off.
- Let one through over the limit: With the limit alone, the order has one "Open", and the way over it can be added afterwards.
- A price on the item: A seed library's item form asks for no price.
- Prices in more currencies: With one currency the item has one price box.
- Price lists: A lamp maker has no "Price lists" in menu, rights or assistant, and a line still starts at the item's price.
- Prices of suppliers: A lamp maker's order line starts at the last price paid, and no page names prices of suppliers.
- Say when to order more: A seed library sees no "Reorder", "Projected" or "Buying worklist".
- One rule for all reorder points: With levels but without the rule, no item asks "Manual or Company rule".
- Usual supplier and days to deliver: Without it no page asks for a usual supplier; with it the box is there and "Order" uses it.
- Orders to suppliers, On order: The stock list of a kite shop has no "On order".
- Arrivals counted against an order, part deliveries: A kite shop without orders has no record that asks for one.
- Goods that arrive without an order: Without it the only way goods come in is a count.
- Make the orders from a list: With orders and levels but without this, no page has the button "Order".
- Lines that take from stock: A choir sells tickets by lines, and no page of it says "stock", "slip" or "place".
- Promised to customers, not yet out: A kite shop that takes at once sees no "Committed".
- Goods leave at their cost: A kite shop by quantity sees no cost, value or margin; after the switch its old slips read as before.
- Hold goods for an order: Without it, opening an order says nothing about held goods.
- What arrives goes to who waits longest: With a hold alone, an arrival leaves free goods free.
- Order what a customer order is short of: No order line asks what it is for.
- The supplier delivers to the customer: No line asks whether the supplier delivers it.
- Customers bring part of it back: A slip offers no part to put back.
- Draft the credit for what came back: Goods come back and no button speaks of a credit.
- Send goods back to the supplier: An arrival offers no way back and the menu no "Returned".
- Compare a bill with order and arrival: A bill of a kite shop is issued and nothing speaks of a difference.
- The supplier's paper comes first: The set names the other way of working only when a paper came before its order.
- What is billed and what is open: The order list of a choir has no "Not billed".
- A change after opening needs a yes: A one-person company finds neither "Approvals" nor a second yes.
- One line that stands for a set: No line of a kite shop speaks of a set.
- The ready-made set: A choir that built its own lines is not offered the set again.

## 11. On their way (branches pushed since 28 December, not in main)
- BUY-ENOUGH-1: smallest order, pack size, use until delivery, spare. **As a part:** all optional, "taken off, the design is as it was".
- DEMAND-1: what is likely to come, in the same buying plan. **As a part:** its own kind of change, on a record type the company makes.
- PARTNER-CODES-1: a customer's or supplier's own number for an item. **As a part:** a block, codes are rows of a type the company makes.
- CHOICE-MEMORY-1 and FIRST-GUESS-1: a field starts from what was chosen before. **As a part:** said on one field, can be taken off.
- APPROVAL-STEPS-1 (steps of approval) and TOGETHER-1 (goods between own companies, in the combined figures) touch orders and belong to FLOW and COMPANIES. Read from their records only.

## 12. Handed over
STOCK: "Lot or serial" on arrivals and slips, the Tracking choice, Preferred location, Inventory policy, aliases, Usable, Reserved and Available, the place Warehouse. COST: three standard costs on the item, the worth of the shelf on the day cost begins. COMPANIES: Tax codes in the menu, currency and company with one of each, shared customers in a group. OWED: payment terms, credit notes and refunds of the set, the two menu places for each payment ("Customer payments" and "Customer payment uses"). PEOPLE: Customize stands behind a Location; the tick "customers" shows the limit; "Linked to: Not eligible" on every customer. SCREENS: the menu cannot leave out a shipped place. ASSIST: the map names every type. PAPER: four papers and "Issued papers".

## 13. Not checked
Whether the two company settings of this lane are drawn on the company form. Whether one place or currency is filled in by itself on the order form (the boxes were starred, my script filled them). What "Take from stock" does on a Draft: it is OFFERED there, I did not press it to the end. Which import columns each part brings. Whether several own companies share one credit limit or each counts its own orders. Speed. The older shipment and receipt executors, which no page of main leads to.

## 14. Questions for the owner
1. **May a small company sell without any cost, and add cost from a chosen day?** Its result before that day stays without a cost of goods. *I recommend yes.*
2. **May the app give a customer its number by itself?** Today a person types it. *Yes, and the box is a part for who has numbers from before.*
3. **When a company takes the credit limit off, may customers on hold buy again?** *Yes, after a sentence that says how many and a yes from somebody who may release a hold.*
4. **In a group: one part for the whole group, or for each own company?** The customer is shared, the choice need not be. *For each own company.*
5. **May the ready-made set stop ticking steps beforehand?** You chose the set so that a company is ready fast. *Yes: it asks three questions and ticks what the answers need.*
