# STOCK: what a business sees of its goods

**For the owner.** This is about items, places, counting, lots, serial numbers, expiry dates and scanning.

**What a small business meets today that it should not**
- An empty new company opens with 17 entries in its menu, and 11 of them are about goods. The house cleaner, who keeps nothing in stock, has all 11.
- The small shop only wants "I have 10, I sold 2". It must first make an item (16 boxes), then a place (4 boxes), then a stock paper (9 boxes). For its first 10 brushes it types or picks 11 things, one of them a written reason. To take 2 off it has to know that it must type "-2".
- It is asked about lots or serial numbers in the item, the stock paper and the count. It never asked for them, and choosing one is refused.

**What the biggest business lacks**
- A second company of its own, added on the page, cannot hold any stock. Every movement is refused, and no page can cure it.
- An item that has ever moved can never be followed by lot or serial number, nor be kept in another unit. The advice is to make a new item, which cuts its history in two.
- "A large change needs a second yes" is in the engine, but nobody can switch it on.

**What we propose.** One stock engine, as strict as now. A company that adds stock gets "what I have" and nothing else: a name, a number, "add" and "take off". The system fills in the place, the unit and the day, and nobody sees them. Everything else is a part that is added by itself: more places, counting lists, keeping goods for somebody, boxes and pieces, lots, serial numbers, last good days, codes to scan. Until it is added, it stands nowhere.

**An example.** Noor sells candles from one shop.
- She types "Rose candle, 10". She sells 2 and sees 8.
- A year later a wax supplier recalls a batch. She types a batch number into a note, and the system says once: "You can follow an item by the number of its batch. Do you want that for some items?" She picks 2 of her 60.
- It asks what lies there today: "14 of Rose: which batches?" She types two numbers and how many of each.
- From that day those 2 items ask for a batch number, and the other 58 never do. The year before stays readable, and says "before batches were followed".

**The order.** First take away what nobody asked for: the lot boxes, then all of stock for who has none. Then the simple "add" and "take off". Then lots for an item that already has stock: that one touches the engine and needs the most care. Four questions for you stand at the end.

---

Main `412a72fd20`. `RAN`: seen on the shipped application, started on PostgreSQL 16 with an empty company (seed `blank`), its pages fetched and its operations called as the local test person "manager". `READ`: the code was opened. Every line number stands in `STOCK.json`. Line numbers below are in the files named in the first mention.

## 1. The core

Today a first quantity needs these. "Needed" means: without it the figure could be wrong.

| Asked | Where (READ) | Needed? | Could the system fill it in? |
|---|---|---|---|
| Item: SKU | `domain/src/catalog/definition.ts:347`, required | only as something unique | yes: a number of its own, shown when codes or price lists are added |
| Item: name | same | yes | no |
| Item: base unit | `:375`, required, no default (RAN: refused when empty) | the engine needs one | yes: "piece". Shown when a second unit exists |
| A place, with code, name and type | `domain/src/location/definition.ts:130-160` | the engine needs one (RAN: 10 without a place is refused) | yes, with one place |
| Paper: type, effective day | `domain/src/app/order-entry.ts:118,148` | yes | yes: "adjustment", now (they start filled in today) |
| Paper: product, quantity | `:186,209` | yes | no |
| Paper: From or To | `:193-203` | yes | yes, with one place: the sign follows from "add" or "take off" |
| Reason and a text | `apps/api/src/composition-root.ts:156`, asked by `enforceReasonAndApproval` | no: who, when and how much are kept anyway | reason from the button; the text belongs to a part |
| Lot or serial | `order-entry.ts:205` | no | leave it out |
| Save, then Post | `domain/src/inventory/workspace.ts:761` | no | one press may do both |

**The engine's own core is right and stays whole**: append-only movements, one key for each request, order of time, one unit an item, no quantity below zero, closed days, the check under the locks. All of that runs for B as it does for G. What is too large is what is ASKED, not what is checked.

RAN on one item: 10 in, 2 off, 8 stand; 20 off is refused (`INVENTORY_STOCK_NEGATIVE`); a day nine days back is refused (`INVENTORY_BACKDATE_LIMIT_EXCEEDED`, limit 7); 10 without a text is refused (`INVENTORY_ADJUSTMENT_REASON_REQUIRED`). An item marked "Non-stocked" took 5 into stock without a word: that choice only steers the lists, not the engine.

## 2. The parts and who needs them

One row for each part. `some` = only some people.

| Part | needs first | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|---|
| Things you buy, keep or sell (`stock.items`) | nothing | later | needs | needs | needs | needs | needs | needs | needs |
| What I have (`stock.core`) | items | never | needs | needs | needs | needs | needs | needs | needs |
| Stock papers: written now, posted later (`stock.papers`) | core | never | later | later | later | needs | needs | needs | later |
| Everybody says why, in writing (`stock.reasons`) | core | never | never | later | later | needs | later | needs | later |
| A large change waits for a second yes (`stock.yes`) | core | never | never | never | later | later | later | missing | later |
| Sell first, enter the arrival later (`stock.below-zero`) | core | never | later | later | never | later | later | never | later |
| Counting with a list (`stock.counts`) | core | never | later | later | later | needs | needs | needs | later |
| Counting by one, checking by another (`stock.counts.checked`) | counts | never | never | never | never | some | some | needs | later |
| More than one place (`stock.places`) | core | never | later | later | later | needs | later | needs | later |
| Places inside places (`stock.bins`) | places | never | never | never | never | later | later | needs | later |
| Goods that may not be used (`stock.setaside`) | places | never | never | later | later | needs | later | needs | later |
| Keeping goods for somebody (`stock.kept`) | core | never | later | later | some | needs | needs | needs | later |
| Bought or sold by the box, kept by the piece (`stock.units`) | core | never | later | later | never | needs | later | needs | later |
| Following a batch by its number (`stock.lots`) | core | never | never | later | never | some | later | needs | later |
| Following each piece by its number (`stock.serials`) | core | never | never | later | needs | some | later | needs | later |
| A last good day on a batch (`stock.expiry`) | lots | never | never | never | never | later | later | some | later |
| Other numbers of an item (`stock.other-numbers`) | items | never | later | later | never | needs | later | needs | later |
| Codes to scan (`stock.codes`) | nothing | never | later | later | needs | needs | needs | needs | later |
| Scanning with the camera of a phone (`stock.camera`) | codes | never | later | later | later | some | some | some | later |
| What a supplier or customer calls it (`stock.partner-codes`) | items | never | never | later | never | later | later | needs | later |
| Days that are closed (`stock.closed-days`) | core | never | never | later | later | needs | needs | needs | later |

**A made-up business that is none of these**: a school that lends 300 instruments and sells strings. It needs `stock.core`, `stock.serials` (instruments only), `stock.places` (two rooms), `stock.codes`, `stock.kept`. It never needs lots, units, expiry, bins, papers or closed days. The cut holds: no part drags in one it does not want. A second one, a bakery kitchen: core, lots, expiry, units; no serials and no holds.

**What cannot stand beside each other**: lots and serials on ONE item (one choice a company makes per item); below zero with numbered goods (`inventory-posting-service.ts:7126`, always refused there) or with stock kept in the books (`stockAccounting.negativePolicy`, `:14129`).

## 3. The leaks

**66 places** where a company meets a part it has not added: rows of a part other than the core that are `always there` in `STOCK.json` (counted by the script that wrote it). By part: Following a batch by its number 13, More than one place 10, Things you buy, keep or sell 5, Keeping goods for somebody 5, Stock papers: written now, posted later 4, Goods that may not be used 4, Everybody says why, in writing 3, Counting with a list 3, A last good day on a batch 3, Other numbers of an item 3, Days that are closed 3, Counting by one, checking by another 2, Places inside places 2, Following each piece by its number 2, Codes to scan 2, Bought or sold by the box, kept by the piece 1, What a supplier or customer calls it 1.

Worst first, by how often A or B meets them:

1. **The menu** (every page, every day). RAN: 17 entries, of which 11 are stock: Inventory value, Warehouse, Buying worklist, Stock by item, Stock by location, Stock counts, Items, Locations, Stock movements, Period locks, Inventory transactions. Second check: `domain/src/app/builder.ts:178-196` and `MODULE_REGISTRY` (`:69`), one fixed list for every company.
2. **The item form** (every item). RAN: 16 boxes, new and edit; 3 are needed. Tracking offers "By batch" and "By unit" while the company switch is off, and saving that is refused. Second check: called directly, `MODULE_OPERATION_PRECONDITION_REFUSED`.
3. **Lot or serial in every stock paper and count** (every change by hand). RAN: in the form, in both tables of the posted paper, in the count form with "Several numbers", and in the counted lines. Second check: a number typed for an ordinary item is refused by the engine, so the box can only do harm there.
4. **Usable, Reserved, Available, Projected beside On hand** (every look). RAN: 8, 8, 0, 8, 8 for one item with 8 pieces: five figures, one fact. Second check: `list-declarations.ts:592-598`, no condition on them.
5. **A place must exist, be named, typed and picked** (every change). RAN. Second check: the engine refuses without it, so this one needs a filled-in place, not a hidden box.
6. **"Lines take stock" makes a "Lot or serial" text on any record type.** RAN on a made-up "Kiln firing": the slip lines came out as Line number, Quantity, Unit, Lot or serial. Second check: `customization/src/apply/line-stock.ts:1444`, without any condition. "Receives goods" does the same (`linked-document-draft.ts:830`).
7. **Customize offers what cannot be used yet.** RAN on the empty company: the buttons "Date of a lot" and "Take an expired lot" on the item, the lists "Stock there now, by lot or number" and "What came in, by lot or number", 20 offers of codes for ten record types. The two buttons are offered wherever an item can be edited (`step-catalog.ts:988-1005`), although the database would answer "off".
8. **One company's choice is seen in another.** The note about lots stands on every item of every company as soon as ONE company has the switch: `stock-tracking-screens.ts:92` asks `enabledAt.size === 0`, not the company on the page. RAN: no note before the switch, "This item already has stock history, so it stays Not tracked" on an ordinary item after it.

**How things are kept away today.** Four different ways stand side by side: a company switch in the database (lots, serials), an installer's opening plus an owner's switch per item (expiry), a change in Customize (codes, units), and only-with-data (the lot column of a review, `document-stock-executor.ts:839`; the menu entry of expiry dates, `surface-runtime.ts:23138`). The last two are the good examples: nothing stands there until it means something.

## 4. What stays guarded when it is not seen

- **A numbered item in a company that has not added numbers.** Items are shared by all own companies, the switch is not. The engine refuses the movement there (`INVENTORY_TRACKING_SWITCH_OFF`). That must stay, and the refusal must offer the way: "This item is followed by lot since 3 March. Add lots here too, or take another item."
- **A hold that is not seen.** Free stock is on hand less what is kept. If a person may not see holds, "Available" must still be the figure that counts, with one sentence when it differs: "8 there, 3 kept for others."
- **Goods in a place that may not be used.** The same: one sentence as soon as a figure differs, never a silent one.
- **A second place.** As soon as goods stand at two places the place shows, for everybody who may move goods. A filled-in place is allowed only while exactly one exists: a guessed one is wrong stock.
- **A second unit.** A quantity in another unit than the item's is refused today (`INVENTORY_ITEM_UNIT_MISMATCH`). It stays refused.
- **Files, scans, automations and the assistant** go through the same engine. If a file has a column of a part that is not added, the import says so and refuses the row. It never drops the column silently.
- **Rule for all parts**: a part is seen when the company added it, OR when data of it exists that touches what the person does now.

Where hiding alone would cause harm: hiding the lot box on an item that has lots (nothing could be posted), hiding the place with two places (wrong shelf), hiding "Reserved" while goods are kept (sold twice in the head of the seller; the engine still refuses).

## 5. Adding a part later, and taking it off

| Part | Records from before | One way? | Proof |
|---|---|---|---|
| lots, serials | refused for an item that has a movement, a live hold, or a line on an open stock paper or count; a new item must be made and the stock counted over | **yes, and the switch is for good** | RAN both ways: an item with stock refused, a fresh one taken; `inventory-write-invariants.ts:58-60`, `db/migrations/0244` (no update, no delete) |
| merging the old item into the new one | refused when either is followed by number (`record-merge-carry.ts:227`), so the history cannot be joined | yes | READ |
| another unit to keep an item in | refused after the first movement, for ever: "Make a new item with the other unit" | **yes** | RAN; `0015_inventory_storage_foundation.sql:230-266` |
| places | nothing to convert | no | READ |
| a place inside another | the parent can be given only when the place is made | **yes** | READ `location/workspace.ts` head; RAN: the box is in the new form |
| expiry | old batches have no day; can be turned off | no | READ `0306` |
| codes, partner codes, other numbers | nothing to convert, come back as they were | no | READ |
| holds, counts, papers, reasons, closed days | count from the day they are added | no | READ |

**A second own company** (H on its way to G). RAN, with the same posting in both companies (the first took it): a company made with the ordinary form refuses every movement with `INVENTORY_POSTING_CONFIGURATION_UNDECLARED`, in words "Stock is not set up for this company yet. Ask whoever looks after the application." The settings are written only when the application is installed: a search for `provisionInventoryScope` and `provision_inventory_scope` finds no other caller. Handed to COMPANIES, but it stops STOCK.

**H sells its rental side.** Counts, places and codes can stop today. Numbers cannot: the items keep asking for them for ever.

## 6. The top end

- **History is read whole.** For each item and place of a posting the engine reads all its movements ever (`inventory-posting-service.ts:6978-7040`, no limit), to prove that no moment falls below zero. RAN: 40 stock papers of one line, made and posted, took 143 ms each with a short history; a long one is NOT CHECKED.
- **2,000 lines in one count**: 32.9 s before, 6.1 s after, measured by the lane COUNT-SPEED-1, not by me; not on main yet.
- **One choice for the whole business**: one time zone and start of day (`inventory_tenant_calendars`, one row a tenant), 7 days back, no second yes, never below zero. All are written at the install (`composition-root.ts:154-172`); no page changes them.
- **One switch for lots and serials together**, for each company; the choice sits on the shared item. Company 1 cannot follow by lot what company 2 follows not at all.
- **No part of a place**: "in quarantine" is a property of a whole place. Holding back one batch where it lies is on its way (LOT-TRACE-1).
- **Fixed limits**: 80 characters for a number (`stock-tracking.ts:2`), 500 rows in "Where did a number go" (`stock-number-trace.ts:73`), 128 record types with codes, 32 kinds of partner codes, one line table of a record type takes stock (`block-pairs.ts:640`).
- **A thing by weight and piece** (12 cheeses, 38.4 kg) cannot be kept: one unit an item.

## 7. People, in a company of 40

| Who | Needs | Is spared the rest today? |
|---|---|---|
| Driver, mechanic | take, give back, scan | partly: without the rights to read stock the lists go from the menu. With them, every column comes along |
| Counter clerk | is it there, where | no: sees five figures and every place's state |
| Storekeeper (2 people) | places, counts, lots, codes, papers | needs nearly all of it |
| Buyer | free and on order | lane TRADE |
| Bookkeeper | closed days, value | no: these stand in the menu of everybody who reads stock |
| Owner | what I have, what is missing | no: sees everything, always |

Rights stop a whole record type, not a part. The tick for items opens all 15 listed fields at once, Tracking among them (`role-choices.ts:119-135`).

## 8. What we propose

### The engine (`stock-posting`)
1. **A filled-in place and unit.** Where a company has exactly one active place, a posting that names none gets that one, chosen under the same locks. With two or more it is refused as today. The first place and the unit "piece" are written when stock is added.
2. **"Restate from a day."** One guarded act for everything that is part of what a stock IS: number, and unit. For one item at one moment, in one transaction: out goes what stands there under the old identity, in comes the same amount under the new one, at every place, with the sum checked and value unchanged. Movements before the day keep their old meaning. A day of restatement is kept with the item, and later postings before that day are refused. It serves lots, serials, back to no numbers, and a new unit (240 pieces for 10 boxes). `reBaseline` is a posting role that exists already (`contracts.ts:34`), with no way to use it: widen that, no second door.
3. **Settings of a company become a part's own choice**: below zero, days back, second yes, reason with a text. The columns are in the database already, one row a company, written only by the installer. They need a governed change with a history, no new rule.
4. **A company that is made gets its stock row** in the same transaction (with COMPANIES).

### The screens
5. Every field, column, choice, list, button, offer and source says **which part it belongs to**, once, where it is declared. Drawing, importing, printing, searching, Customize and the assistant ask the same question.
6. **"Add" and "Take off"** on the item, as ordinary buttons a company can move and rename: how many, and why if wanted. Underneath they write the same stock paper and post it in one press. No second way of moving stock.
7. **Figures appear when they say something**: "On hand" always; "Kept" and "Free" with the part for keeping; "Usable" with goods set aside.
8. The number box appears on a line **when the item chosen is followed by number**, not in every line.

### Each part: declared, seen, added, first five minutes
| Part | Declared | Without it the engine | Its first five minutes |
|---|---|---|---|
| places | company | uses the one place | "What is your shop called? What is the second place?" Then: move goods now? |
| counts | company | takes "it is 7 now" on one item as a correction | choose a place, print or tap the list, type what lies there |
| checked counts | company | shows what is expected | one question: hide what is expected? |
| papers | company | writes and posts in one press | the drafts list, empty, with one example of when to use it |
| reasons | company | keeps who, when, how much | tick which changes need a text |
| second yes | company | asks nobody | from what quantity, and who says yes (shared approvals, lane FLOW) |
| below zero | company | refuses | read what it means; items below zero are listed until cured |
| set aside | place | every place is usable | mark one place, see the figure change |
| bins | place | places stand side by side | put an existing shelf into a place |
| keeping goods | company | on hand is free | choose which records may keep goods |
| units | item | one unit | "1 box is how many pieces?" on one item |
| lots, serials | item, by company | refuses numbers | pick items, type the numbers of what lies there today |
| expiry | item with lots | batches have no day | pick items, type the days of what lies there |
| other numbers | item | finds by name and number | type or scan the supplier's number |
| codes, camera | record type | finds by name and number | scan one thing, say what it is |
| partner codes | record type | shows our own words | choose whose words, enter one |
| closed days | company | takes back to the limit | choose the last closed day |

**The moment of need, said once**: a second place when an address is typed that is no customer's; keeping goods when the same last piece is promised twice; units when "box" is typed for an item in pieces; lots when a number is typed into a note or a supplier's paper has a batch; expiry when a day stands beside a batch; a counting list at the third correction in a week. The offer is a sentence with "show me" and "no". "No" is kept, and nobody is asked again.

### What the shared mechanism must be able to do
- A part belongs to a **company, a place, a record type or an item**, never only to the whole business. A part can **need** another and **exclude** another.
- It must reach what the platform ships (item, stock paper, count), not only what a company built. Today Customize can rearrange item, location and party, never a stock paper or a count (`layout.ts:40`).
- It answers one question for all: "is this part there for this company, this record, this person, now?", from the same data the engine reads, in the same transaction.
- It has a **step before it is on**: what must be filled in for what exists, a look at the result, then all at once or not at all. And a step before it is off that says what stands in the way.
- It sees data of a part that is off, and says so.
- It costs an app without the part nothing: no column in a list, no word to the assistant.

**My hardest case.** One item, Rose candle, shared by two own companies. Company 1 wants lots from Monday; company 2 does not. Company 1 has 14 pieces at two places, 3 of them kept for an order, one open count, a slip that is ready but not taken, and a customer who will bring one back that was sold in March. On Monday: the count and the slip must be finished or let go, by name; the 3 kept pieces get a number or stay "any"; the 14 are typed by batch; what comes back from March is asked for its number, or gets "before Monday". Company 2 goes on as before, and a transfer from 2 to 1 asks for a number on arrival. A mechanism that can do this can do every other part of this lane.

### Taking what exists wider, not adding
The company switch (0244) and the part switches (0306) become one table of parts: 0306 has the right shape already, on and off with a history, for a company or an item. `documentStock` keeps its optional number role, so a slip without a number box compiles today. The menu can already leave a list out (`withoutUnusedList`, `surface-runtime.ts:24027`). New is only "restate from a day", because no existing act may change what a stock is, and an adjustment by hand would lose the link and, in the books, is often not allowed.

## 9. The order

1. **Lot and serial words go until a number is wanted** (leaks 3, 6, 7, 8 and the choice in 2). Work: small, only screens and the two makers of slips. Risk: low, as the engine still refuses a missing number. What could go wrong: a company that HAS numbers loses its box. So the test asks both ways, and the box comes back with data.
2. **Stock is itself a part** (leak 1 for A, and the columns of leak 4). Work: middle; the shipped application must compile without the stock pages, while the records underneath stay. Risk: rights and links to a page that is gone. Check every address and role once.
3. **"Add" and "Take off", with the place and unit filled in** (leaks 2 and 5). Work: middle, touches the posting's input. Risk: stock at a wrong place. Only with exactly one active place, decided under the locks, with a red control for "a second place was made a moment before".

After these: a new company's stock row; then "restate from a day" (critical: quantity and value; one full read; the sum before and after must be equal at every place, and in the books the entry must be zero).

## 10. One test for each part ("not added, not there")

On the made-up "Kiln studio", with its own record type "Firing":
- `stock.items`: a company without items has no menu entry, page, import or search result that says item.
- `stock.core`: a company without stock has no page, column, button, right or list source that speaks of stock, and Firing cannot be offered "Lines take stock" without the offer to add stock first.
- `stock.papers`: "Add 10" leaves 10 in stock and no page offers a draft.
- `stock.reasons`: a change without a text is posted, and no form has the box.
- `stock.yes`: a change of 10,000 posts at once and no page speaks of a limit.
- `stock.below-zero`: taking 1 of 0 is refused, and no page offers otherwise.
- `stock.counts`: no menu entry, button or right says count, and "it is 7 now" still corrects an item.
- `stock.counts.checked`: a count form has no counting mode.
- `stock.places`: with one place no form, list, paper or file of Firing names a place, and every movement carries it.
- `stock.bins`: no place has the box "inside".
- `stock.setaside`: no list has a state or "Usable", and all that is there is free.
- `stock.kept`: no list has "Kept" or "Free", and Customize names no reservation.
- `stock.units`: no line has a unit box, and an item in another unit cannot be entered.
- `stock.lots`: neither item, paper, count, the slip of Firing, Customize, a file nor the assistant has a word for lots, while an item that has them in another company is refused with the offer.
- `stock.serials`: the choice "each piece" and "several numbers" stand nowhere, also when lots are added.
- `stock.expiry`: with lots added, no batch, list or button speaks of a last good day.
- `stock.other-numbers`: an item page has no such list and no button for it.
- `stock.codes`: no page has a scan box or a list of codes, for Firing either.
- `stock.camera`: with codes added, no page asks for the camera.
- `stock.partner-codes`: searching Firing finds by its own names alone and no paper has a second name.
- `stock.closed-days`: no menu entry or button speaks of closing, and an old day is refused by the limit alone.

## 11. On their way (branches since 28 December, not on main)

- `LOT-TRACE-1`: "Follow a number" and "Hold" a batch or a place: comes as a part (`stockHold`), closed until opened, with two ticks for roles.
- `COUNT-SPEED-1`: long papers and counts post in seconds: for everybody, nothing to see.
- `COUNT-ORDER-2`: a count says what moved or was written off since: for everybody, a rule of the engine.
- `PARTNER-CODES-1`: comes as a part (`declarePartnerCodes` is on main; the branch holds its last cures), closed in the real sign-in. So is `declareRecordCodes` (`staff-review-kinds.ts:134,136`).
- `BUY-ENOUGH-1` and `DEMAND-1` (smallest order, pack size, expected need): set up by the company; lane TRADE.

## 12. Questions for the owner

1. **Lots and serials "for good".** You agreed on 22 December that this choice can never be taken back, and that an item with stock can never get numbers. May that become: from a day on, with the history kept, and off again from a day on? *We recommend yes. Numbers already written stay for ever; only what happens from now on changes.*
2. **Below zero.** Today nobody can sell what is not entered yet. May a small shop choose to, with a list of what is below zero? *We recommend yes as a part, off at the start, never for numbered goods and never with stock in the books.*
3. **Writing down why.** Today every correction needs a written text. May the simplest company do without? *We recommend yes. Who, when and how much are always kept.*
4. **Who may open a part.** Last good days and codes to scan can be opened only by the person who installs the system. May an owner add them alone, once their review is done? *We recommend yes.*

Everything else is decided above. **Handed over** and **not checked** stand in `STOCK.json`: the reorder boxes, price lists and pick list (TRADE), value and standard cost (COST), the second company, currencies and tax (COMPANIES), rearranging and menu (SCREENS), ticks and Customize at once (PEOPLE), the assistant (ASSIST).

**How it was run**: `node --import tsx` on three scratch scripts against `startComposedApplication` with `seedProfile: 'blank'`, Node 22.22.2, PostgreSQL 16; boxes and columns counted from the fetched pages; and four unit test files (stock-tracking-screen, stock-tracking-binding, declare-record-codes-customize, declare-partner-codes-customize): 20 tests, 20 passed. No product code was changed.
