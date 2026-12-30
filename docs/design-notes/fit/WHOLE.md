# One system that fits the smallest and the largest company

**What is wrong today.** The engines are sound. What is wrong is that everybody sees all of them. An empty company opens with 19 places in its menu; a cleaner needs two. A new item asks 16 things. To send a first bill a cleaner must first set up buying and stock: 121 clicks and 9 yeses. Worse, several doors close behind a company that starts small, and nobody says so in time: whoever counts pieces once can never put stock in the books, and bills from before the books can no longer be paid by new money.

**What will be different.** The system is cut into 154 parts. A company has a few of them; the others do not exist for it: no box, no button, no word, also not from the assistant. Nobody ever reads a list of 154. You say what you need, or the system notices it once and offers that one part. Every part can be added on any day, with your history kept, and put away again. Nothing is simplified underneath: the same engine, with the same checks, runs for everybody.

**One company that grows (invented).** Noor sells candles. On the first day she sees Today, Customers and one question: "What do you do?" She says "I have goods in a shop" and gets items, "Add" and "Take off", and invoices. She types "Rose candle, 10", takes off 2 and sees 8.
- In spring a customer pays late. Once, the system asks: "Do you want your invoices to say when they are due?" She says yes: 14 days.
- In the second year a supplier calls back a batch. She picks 2 of her 60 items to be followed by batch, and types what lies there today. The other 58 never ask.
- In the third year she begins her books. Three unpaid bills, together 410.00, come in with one yes. Her stock gets its cost that same day. The years before stay as they were.
- Later she opens a second company. It has none of this until she says so. When she stops lending candle stands, that part ends: two that are out can still come back, then its buttons are gone.

**The order, in five steps**
1. *Open the doors that close.* Older bills enter the books, whoever is clocked in can clock out, a second company can hold stock, our own test records leave your lists.
2. *A start without detours.* Invoices alone, "Paid" as one button, "Add" and "Take off" for stock, no question that has only one answer. And the frame that parts stand in.
3. *Take away what nobody added:* menu, item, customer, stock lists.
4. *Grow and shrink:* cost, batches, hand-over and prices from a chosen day; putting parts away.
5. *The quiet corners:* Customize, roles, the assistant, sales tax, the ready-made set.

**Your decisions, in the order in which building needs them**
1. **Bills and stock from before the books: against which account?** *Example:* 410.00 of old unpaid bills enter on 1 February. *We recommend* "Opening balances", never income, for what is still open. **Wait for an accountant**, also about the sales tax inside old bills.
2. **May a company without books hold a deposit and pay money back?** Today it is refused. *Example:* a yard takes 200.00 and gives it back in May. *We recommend yes:* the paper itself holds the money, and it stands on Today as long as it is held.
3. **May one press do what takes two or three yeses today?** *Example:* "Paid" makes, issues and uses the payment; "Book" holds and confirms; "Done" only changes a stage and shows "Take back". *We recommend yes,* for a person only. Whatever moves money or stock is still read first.
4. **May an owner add parts alone in the real application, and say yes to them alone while nobody else works there?** Today our installer opens most of them. *We recommend yes,* each kind once its review is done.
5. **May "for good" become "from a day on"?** On 22 December you agreed that batches can never be taken back. *Example:* an item with stock gets batches from Monday, and loses them again next year. *We recommend yes,* for batches, numbers, units and cost, history kept. Taking stock out of the books, and at which day, **waits for an accountant.**
6. **When a part is put away, does it stop working?** *Example:* 12 customers have a limit and 3 are on hold; the part goes, and all may buy again. *We recommend yes,* after a sentence with those numbers and a yes of somebody who may release a hold. What is still open (goods, money, bookings) ends first.
7. **Who gets a new part, or sees a new company?** Today everybody with "all companies" sees a new one at once. *We recommend:* only the people you tick, in the same yes; one person may have several roles; handing over becomes a right of its own.
8. **Tax between your own companies.** Goods and bills between them are refused as soon as one has a tax number. *We recommend* asking whether it may be an ordinary sale with tax, claimed back by the other. **Waits for an accountant;** nothing else waits for it.

---

Everything below is for builders and about main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN` = a lane ran it, or the script at the end did; `READ` = I opened the code; `NOT CHECKED` = said so. I started no application. Details of every part, leak, door and packet: `PARTS.json`; numbers: `check-parts.mjs`.

## A. The one mechanism

**Widen `engine-parts.ts` of `packet/BOOKS-PARTS-1` (read at 47254d6ee0). There is no second register.** Its good idea stays: the design says what is placed, the compiler checks the design whole and then retires what is not placed, so page, address, press, menu, search and assistant meet one wall. No page asks "is this part there".

### A.1 Where it breaks today (READ)
| # | Where on that branch | What it cannot carry |
|---|---|---|
| 1 | `engine-parts.ts:23-51`, `placed-things.ts:288` (`DECLARED`), `unplaced.ts:14` (`LISTS`) | A part has acts, lists, pages, statements. The release loses operations, queries, surfaces. No box, choice or sentence |
| 2 | `placed-things.ts:272` | Only an engine's own act closes, "never the ordinary edit of a type". So a box on the form of a customer stays |
| 3 | `engine-part-plan.ts:123-127` | A part is put on one page of a record. A box stands on form, page, list, file and paper at once |
| 4 | `engine-parts.ts:41` | `needs` names acts, not parts; nothing is "better with" or "never beside" |
| 5 | `placed-things-schema.ts:8` | 256 things, and nothing about a company, an item or a day |
| 6 | the `takenOff` of Bank in `books-acts.ts` | Taken off is at once: an open reconciliation waits and nobody can finish it |
| 7 | `acts-that-go.ts` (`actsThatGoSentence`) | An older company is stopped until it presses "Keep these buttons". Right for six parts, impossible for 154 |

None of these is a reason to start again. 1 to 5 and 7 are PARTS-1; the day, the company and the ending are PARTS-2.

### A.2 What a part says (`EnginePart`, new fields marked +)
| Field | Meaning | Stored | Read by |
|---|---|---|---|
| `partId`, `label`, `about`, `acts`, `lists`, `pages`, `statements`, `restsOnIt`, `clock` | as on the branch | code | as on the branch |
| + `fields(design)`: `{ id, without, and? }` | Boxes of record types, ours too. `without`: `notKnown`, `filled`, or a value the engine takes. `and`: another part that has to be there as well (a price in USD needs "price" and "currencies") | code | compiler, gateways |
| + `choices` | options of a list of choices (`by batch`) | code | as `fields` |
| + `kinds` | kinds of change that Customize and the assistant offer only with the part | code | Customize, drafter |
| + `says` | keys of sentences in a review or refusal (`booksNotStarted`) | code | the one place that draws a review |
| + `with` | parts it cannot be without: placed in the same yes | code | plan |
| + `better` | `{ part, gains }`: works without; one sentence says what it gains | code | plan, offer |
| + `apart` | parts that cannot stand in the same company | code | plan, in both directions |
| + `width` | `design`, `company` or `thing` (A.3) | code | gateways, engine |
| + `begins` | the ready-made set that asks and acts on the first day (A.5) | code names it, the set is saved design | runner of BOOKS-START-1 |
| + `open` | a source of `engine-sources.ts`: what is open, by name and number. An empty list means it can go at once | code | plan, ending |
| + `moment` | `{ when: sources, facts or refusal codes; says: short phrases; offer: one sentence }` | code | the one offer (A.7) |

**What the design stores:** the ID of the part in `placedThings`, beside the pages and statements that stand there (the limit goes from 256 to 1,024). A change of one of its `kinds`, by whatever door it is made, places the part: one line in `apply.ts`, so no company can have a price rule without having the part.

**What needs no field of its own,** because it follows by itself:
- *Columns, filters, sort orders, saved views, import columns, search targets, paper lines, labels:* every place that names a field. `role-reads.ts` walks the whole design for this already, with a closed list of paths, and refuses a path nobody has ruled on. `apps/web/src/withheld-fields.ts` takes the field out of a page. Both move into the compiler step.
- *Tables on a record page* are statements: a query shown on a record. *Tiles* are lists on Today, which becomes an own page (`own-page.ts`).
- *Rights and tick boxes of roles:* a right whose every thing is closed is idle (`placed-things.ts:371`, `idleRights`) and is not offered; one already ticked stays shown.
- *Menu words and words of the assistant* come from what the release has. ASSIST ran it: what leaves the release leaves the assistant.

### A.3 What the compiler leaves out
`withoutUnplaced` gets one more input: the fields that no placed part names. It takes them out of surface manifest, query selections, operation inputs, discovery and verification plan. **The storage target keeps the column.** So adding moves no data, taking off loses none, and the same column comes back.
- An operation input that is gone is given by `without`. A required one with `filled` is written by the engine inside the same transaction: number, unit "piece", the one place, the home currency.
- An engine reads its own columns as now. It never asks whether a part is there: it reads a value or `without`. So "no field" can never be read as nought. Each part has one test that the engine answers alike with the part away and with the box empty.
- The question "may this person see costs" is named by the query behind "Inventory value" (`item-costs.ts:1`). A query that a rule of rights names is never closed; only its page goes.
- An own rule, calculation or paper that names the field: the plan lists it, and both go in one yes, or nothing.
- **An arranged form** (`layout.ts:607` refuses today): a box that goes keeps its place as idle and returns to it; a box that comes goes last in its section. `upgrade-replay.ts` follows the same rule.

### A.4 How narrow a part can be
| Width | Which parts (`PARTS.json`, `width`) | How it is held |
|---|---|---|
| The whole customer | 48 | the ID in `placedThings` |
| One record type, action, place, role or price rule | 73 | what the company declares there **is** the placing, as today: an approval on one action, a week price on one rule. No second record of it |
| One own company | 29 | `placedThings` for the design, and a row for the company |
| One item, also in one company | 4: batches, numbers, last good day, unit | the same row, with the item |

**One table, `platform.part_rows`:** tenant, environment, part, company, thing (or none), state (`begun`, `ending`, `ended`), from which day, by whom, change number. Rows are only added. It is `stock_part_switches` (0306) made general; that table and `stock_tracking_switches` (0244) are carried over and go. Three rules:
1. **No row at all for a part means: every company has it.** One company alone never has a row, and nobody hears the word.
2. **With one row, only companies with a `begun` row have it.** The step "add a company" asks for each part of this width and writes all rows in one transaction.
3. **A row is written only by the act that begins or ends the part,** in that act's transaction. It is no switch: there is no page with ticks, and a row without its beginning cannot exist.

*Who reads it.* Pages, lists, files, papers and the assistant: once for a request, as more hidden fields in the place that hides fields from roles today (`serving-gateways.ts:655-663`, `runtime/src/role-reads.ts:259`). An engine: in its own transaction, under the lock it takes anyway, by `part_here(company, part, thing)`. If the read fails, the page says so and the engine refuses.
*No company chosen, on a shared record:* the boxes of every company the person may read, each with its company's name. A box that is not shown is not sent, so its stored value stays.

**Hard case 1: batches from Monday for Rose candle, in company 1.** The design places `stock.lots` once. The start act writes `(lots, company 1, Rose candle, begun, Monday)` together with the restatement (A.5). Company 1 has the box on that item's lines alone; its other 59 items do not. Company 2 has no row: no box, and its postings are not asked. A move from 2 to 1 asks for the number on arrival, because the arriving line is posted in company 1. The kept copy of the assistant's list holds only what is the same for all; rows are laid over it.
**Hard case 2: a limit in company 1 on a customer that five share.** The limit is a field of the shared customer. Rows: company 1 alone. In the other four the gateway takes box and buttons out, and the rule on the action asks `part_here` first: no limit, no word. Two companies with two *different* limits for one customer are **not** carried: that needs the value by company. It is left until a company asks for it, and the plan says so on the day a second company adds the part.

### A.5 Adding with history, taking off
**What engines keep from the first day, while nobody looks.** Always a value or "not known", never 0:
| Engine | Kept |
|---|---|
| Stock | place, unit, moment, person on every movement; cost, or "not known"; "no number", which later reads "before batches were followed" |
| Owed money | each payment as a paper with its uses; "books had not started" and the account role on each paper; what a customer owes in each company; every way a paper left |
| Books | papers without an entry, by name |
| Companies | company, business day, currency on everything |
| Billing | which stretch of time stands on which line; "billed until" |
| Booking | booked and real times apart; each reading of a number |
| Work | which person a sign-in is; the first entry beside each correction |
| Records, workflow | every change; day and person of each press; an arrangement that names an absent box |

**Adding.** `begins` names a ready-made set. BOOKS-START-1 has built what this needs: questions, rows proposed from an engine's list, a rehearsal in a transaction that is undone, one yes to exact figures, a key for each step, "go on" after a cut. Nothing is built beside it. Two rules:
- The design is published first (it cannot be in one transaction with an act; that record says why). Until the start act is done the part has no `begun` row, so the only thing to be seen of it is "Finish adding". Most parts have no `begins`, and are simply there.
- **All or nothing** is one act of the engine in one transaction, never several steps: "bring in older papers", "cost from a day", "restate from a day", "billed until", "out already". Each takes the engine's own lock, compares the sum before and after, and refuses whole.

**Taking off, one rule for all lanes.** *A part that is put away stops working. Nothing new starts, what is open ends with its own buttons, then it is gone.* Three states: there, ending, ended.
- The plan asks `open` and says each thing by name and number before the yes. Nothing open: ended at once.
- **It is never refused because something is open.** Refusing is what makes doors close; ending does the same work safely. A batch in stock goes on being asked for until the last piece is gone or restated; a clock that runs is ended by its person; money that is held stays on Today until it is given back.
- A part with nothing to finish but with an effect (credit limit, a rule, an approval) stops at once, after its numbers; the yes takes the right that would lift each case by hand.
- What was typed stays in the column. Papers and the history of a record read as they did. Added again, all of it stands there again; rights never come back by themselves.
- **Checks that never go:** one writer, one press once, order of time, closed days, no quantity below zero (unless that part is there), a paid amount never above what is owed, a paper unchanged after issue, one thing booked once, one line billed once, companies apart, rights at every read and press, history.

### A.6 Needs, and cannot stand beside
`with` is hard and placed in the same yes; there is no circle and no conflict among the 154 (RAN, script). `better` is soft: a deposit is better with books. `apart` is needed for two pairs only: books here and papers for an outside accountant; stock in the books and selling below zero. Every other "not beside" of the lanes holds for **one thing**: batch or number on one item, one invoice for many or a price rule on one type. The engine refuses these there already, and they stay its business.

### A.7 The offer at the moment of need
One function, `offerFor(person, company, seen)`. `seen` is a refusal code, a row in a source, or words said to the assistant. It answers with **at most one** part, whose `with` parts the company mostly has already.
- It asks only somebody who may add parts. Others read whom to ask.
- "No" is kept for the company in `platform.part_offers` (part, answer, who, when) and that part is not offered again, unless the person brings it up. BOOKS-START-1 keeps "Not for me" for a person: this is its wider sister, in its place.
- The page calls it after a refusal and on Today; the assistant calls it when a wish fits nothing it knows (today `assistant-endpoint.ts:989` answers with a dead end). The model never sees the list of absent parts. Words inside records and files never count.
- Counting ("the third time") is a source like any other. No timer, no profile of a person.

### A.8 The person
Parts say what a company has, rights what a person may do, and parts only ever take away. When something unseen stops a person, the refusal is built in one place from part and right: "Rose candle is followed by batch in this company. Type its number, or ask Kim." / "This customer is on hold. Somebody who may release a hold can help." / "This page belongs to Stock, which your company put away." Never a figure or a record the person may not read.
Four things show on Today as a line while they exist, for who may read them, also while their part is ending: goods kept for others, money held, a yes that is waited for, a thing that is out.

### A.9 Companies that exist
*An upgrade places every part that is new in the register, in every design that is there.* It guesses nothing about use. The register of the old and the new shipped version are both at hand in `upgrade-replay.ts`, so "new" is a comparison and no memory.
**Proof, for each design in use:** the release after the upgrade has nothing retired that the release before had active (`unplacedIn` answers with the empty set), and a design with all parts placed compiles to the same bytes as without the mechanism. A difference stops the upgrade. After that the assistant may offer once: "Price lists has never held a record. Put it away?" The buttons of the books keep the way they have.

### A.10 What it costs
A part that is not there: no column selected, no query, no call of the engine, no word in the assistant's list; it is gone when the release is compiled. Per request one read of `part_rows`, and only for a customer with several companies or a part held by item. The gate of FIT-GATE-1 counts queries on a page with and without the part. The cost of the compile step is **NOT CHECKED**; the walk exists for role reads.

### A.11 What I did not take
| Asked for by | Not taken | Instead |
|---|---|---|
| PEOPLE | "jobs" declared by each part | a part's rights in two lines, "looks at" and "works with"; acts that need a name stay single |
| STOCK, COMPANIES | one question "is it there?" asked by every page | the release answers, and hidden fields for companies |
| STOCK, OWED, PAPER, BOOKING | "refuse to be taken off while something stands in it" | ending |
| TRADE | "ask again on the day a second value exists" as a thing of parts | one rule of the form: one possible answer is filled in and not drawn |
| BILLING | parts on one rule as entries of the register's store | the declaration on the rule is the placing |
| WORK | a new kind of change that ends a clock | the one ending |
| SCREENS | menu places as part of the mechanism | an ordinary place in the menu, as own pages have it |
| RECORDS | rights "asked again" stored with the part | rights are taken from roles, with the names in the yes |
| ASSIST | states "offered / answered" for each person | for the company |
| MENU-VISIBILITY-1 | a list of pages to hide | nothing. Its rule "Customize cannot be hidden" stays |
**Things only one lane needs, kept because a hard case fails without them:** `thing` in `part_rows` (STOCK), `says` (books, sending, worker marks: three lanes after all), `apart` (two pairs). `choices` could be fields; it stays because "by batch" is one word in a box that others need.

## B. The list of parts
317 lane parts became **154** (RAN). All fields are in `PARTS.json`. How they were merged:
- The same wish named twice is one part: holding goods (STOCK, TRADE), files (RECORDS, PAPER), sent papers, reminders, stock in the books, bookings between companies, taking a press back, credit for goods that came back, clocked time on an invoice, a person and their contact.
- What nobody wants by itself went to its neighbour: "what a movement cost" to stock, "what is owed, in the books" and "open on the first day" to books, "forgotten clocks" to the clock, a blind count to counting, a percent on time to several prices.
- The 19 `told.*` rows of ASSIST are no parts: they are what the assistant says of a part.
- "Changing a type we ship", "pages of another engine's part", "stop using a booking" and "offer once" are the mechanism itself, so they stand in the core.

| Area as a person reads it | Engine | Parts |
|---|---|---|
| (always there) | platform | `app.core` |
| Invoices and money | open-item | `owed.` invoices, payments, run, bills, due, instalments, reminders, credits, refunds, held, ahead, never, statement, online |
| Goods | stock-posting | `stock.` items, core, papers, reasons, below-zero, counts, places, setaside, kept, units, lots, serials, expiry, codes, other-numbers, closed-days |
| Buying and selling | trade | `trade.` usual, addresses, credit, own-price, price-lists, supplier-prices, reorder, buying-list, orders, arrivals, lines-sold, ordered-for, direct, returns, match, sets |
| What things cost | costing | `cost.` goods, standard, books, freight, job, labour, plan, making, madeplan, equipment |
| Books | ledger | `books.` core, outside, hand, close, deposits, bank, spread, assets, rules, result, budget, lineaccount, paid |
| Companies, currencies, tax | companies | `companies.` several, between, goods, bills, together; `money.currencies`; `tax.` sales, bought, rules |
| Things you book or lend | booking | `booking.` core, limits, kinds, together, change, handover, exchange, outcomes, stock, returnables; `due.again`; `map.places` |
| Prices and billing | docgen, billing | `raise.core`; `bill.` lines, shares, time, ready, collect, credit; `price.` core, several, actual, differ, meter, rhythm, prepared |
| Time and work | time | `time.` clock, day, asks, breaks, correct; `log.core`; `plan.core`; `progress.count` |
| Own lists and rules | records, workflow | `records.` own, lines, copying, addresses, numbers, nested, calc, programs, history, merge; `flow.` stages, rules, approval, together, back, notice, auto, late |
| How it looks | screens | `screens.` own, board, calendar, reports, look |
| Papers and files | paper | `paper.` layout, label, sent, email, link, decide, sign, files, import, outside, connections |
| People and the assistant | people, assistant | `people.` helpers, roles, hidden, secondyes; `assist.` core, file, employees |

**Finding the right one, in at most three steps.** (1) Say it, or meet it: one part comes back. (2) Otherwise "Add a part" asks "What is it about?" with the areas above. (3) An area shows only parts whose needs are there, one sentence each: **at most 12 lines** for any of A to H (RAN, last row of the table in C). Nothing anywhere shows more.
**H** is written as the company it is on its first day (B), with "later" for the rest; the lanes had filled that column in different ways.

## C. What each business sees
"Today" is measured by SEEN on the running application. After: counted by the script from `screens` and `walks` in `PARTS.json`. What a company makes itself (its own "Jobs") comes on top and is not counted.

| | Today | A | B | C | D | E | F | G | H, first day |
|---|---|---|---|---|---|---|---|---|---|
| Parts it has | all | 4 | 10 | 39 | 76 | 90 | 85 | 143 | 9 |
| Menu of an empty company | 19 | 2 | 5 | 4 | 6 | 17 | 10 | 18 | 5 |
| Menu places of the ready-made set | 9 more | 1 | 3 | 6 | 6 | 7 | 7 | 7 | 2 |
| New item: boxes | 16 | 0 | 6 | 4 | 5 | 15 | 4 | 15 | 6 |
| New customer: boxes | 10 | 2 | 2 | 3 | 6 | 8 | 3 | 8 | 2 |
| New invoice: today's boxes | 6 | 4 | 4 | 4 | 4 | 5 | 4 | 5 | 4 |
| First page: lines that parts bring | 1, reordering, for all | 1 | 2 | 3 | 8 | 7 | 5 | 12 | 2 |

E and G keep nearly everything, and should: they use it. Their *people* do not, and that is rights (ROLE-WORDS-1), not parts.
**A in words.** Menu: Today, Customers, Invoices. Customer: name, how to reach. Invoice: customer, day (filled in), what, amount. **B adds** Items, Stock, To reorder, Sales, Bills. Its item: name, description, price, "order more at", "up to", counted or not.

| Walk of SEEN | Before: pages / clicks / values / yeses | After, as designed |
|---|---|---|
| A: first invoice, issued and paid | 102 / 121 / 16 / 9, and nothing to print | 6 / 9 / 4 / 3, with a paper |
| B: put in 10, sell 2, see 8 | 10 / 19 / 13 / 2 | 5 / 6 / 4 / 2 |
| B: one item by batch after a month | 24 / 33 / 15 / 2, two items remain | 3 / 4 / 2 / 1, one item |
"After" counts the steps written down in `walks`; it is a design figure, not a measurement. SEEN walked A and B only: for C to H there is no "before", and none is made up here. INVOICE-ALONE-1, STOCK-ADD-1 and RESTATE-1 each measure their walk again with SEEN's way of counting.

## D. The doors that close
38: the 12 of the brief and 26 more of the same kind. What could go wrong and the exact finding stand in `PARTS.json` (`risk`, `checked`). Three stand on a lane's run alone and are marked °.

**Four cures close most of them:** a *start day* that takes in what is there (1, 2, 3, 5, 6, 13, 18); *ending* instead of "never" (9, 14, 16, 19 to 21, 27 to 31, 38); *a company is set up whole* (4, 33, 34); *compare what a yes covers, not the number of the version* (26).

| # | Door | Where (READ) | Open branch | Packet |
|---|---|---|---|---|
| 1 | Older open invoices cannot be paid by new money, made void or brought in | `open-item-capability-executor.ts:943-950`; the kernel has `adopt`, `0155:39` | BOOKS-START-1 waits for it | ADOPT-1 |
| 2 | Stock never enters the books after the first movement | `0414:119` | FIRST-STOCK-1 warns only | COST-DAY-1 |
| 3 | Lines that took by quantity never carry a cost | `apply/line-stock.ts:425-463` | none | COST-DAY-1 |
| 4 | A second company holds no stock | `composed-application-runtime.ts:984, 1016, 2160` are the only callers | none | COMPANY-2 |
| 5 | A moved item is never followed by number, nor kept in another unit | `inventory-write-invariants.ts:59` | none | RESTATE-1 |
| 6 | A later price rule offers every past period | the cutover stands in ADR-0083:132 only | none | BILLED-UNTIL-1 |
| 7 | A clock taken off while it runs holds its person | `0398:777-784` | none | CLOCK-OUT-1 |
| 8 | Alone, nobody can answer an approval without a named approver | `0300:83` | APPROVAL-STEPS-1 leaves it | ALONE-YES-1 |
| 9 | A booking never stops, hand-over never joins, what is out never comes in | `booking-slot.ts:92, 705`; `recordExisting` stands in no file of `customization` or `apps` | none | BOOKING-GROWS-1 |
| 10 | No invoice without buying and stock at cost; no paper from its page | `linked-document-draft.ts:650-655`, `distribution.ts:82`, `starter.ts:642` | none | INVOICE-ALONE-1 |
| 11 | A correction is refused for a text no box marks; "From" with 8 previews +8 | `inventory-posting-service.ts:6764`; the press itself is refused, `inventory-posting-capability-executor.ts:1585` | none | STOCK-ADD-1 |
| 12 | Test records of our release check stand in lists and counts | `admitReleaseVerifiedHere` in `composed-application-runtime.ts` | none | PROBES-OUT-1 |
| 13 | A type whose customer link came later never has a price rule | `billing-binding-draft.ts:387` | none | BILLED-UNTIL-1 |
| 14 | A price rule neither grows nor ends | `apply/billing-binding.ts:431` | none | RULE-NEXT-1 |
| 15 | "Shared across companies" is filled in, and closes nine parts for good | `customize-screen.ts:4059` | none | ONE-ANSWER-1 |
| 16 | No field, type, choice, link or table can be put away | no such change in `patch.ts` | none | ENDS-1 |
| 17 | A field that must be filled is never added later | `compiler/src/storage.ts:2620` | none | ENDS-1 |
| 18 | Hours from before the link are never entered | `0398:657-661` | none | OLD-HOURS-1 |
| 19° | "Over the limit" comes before the limit or never | TRADE ran it | none | ENDS-1 |
| 20 | Holding, taking stock, bill rule, limit never come off | `line-stock-edit.ts:134`, `document-match.ts:55` | none | ENDS-1 |
| 21 | Costs over months never join a type that posts | `open-item-posting.ts:252-262` | none | ENDS-1 |
| 22 | A first day without accounts stops every invoice | `0375:204` | **BOOKS-START-1 cures it** for who uses its set | BOOKS-START-1 |
| 23 | No deposit, refund or advance without books | `open-item-capability-executor.ts:3237` | none | ADOPT-1 |
| 24 | A record stays locked after "yes or no" is taken off | `apply/document.ts:72, 530-548` | none | PAPER-LOCK-1 |
| 25 | A customer link not marked at the start never carries a paper | `compiler/src/storage.ts:1639` | none | PAPER-LOCK-1 |
| 26 | Any change ends every waiting yes and every open customer link | `0399:162`, `canonical-model/src/documents.ts:32` | none | LIVE-ON-1 |
| 27 | Sales tax never comes off a type | `patch.ts:857` | none | ENDS-1 |
| 28 | A number card never comes off Today | `patch.ts:1219-1225` | none | ENDS-1 |
| 29 | No stage or action is renamed or ended | `apply/lifecycle.ts:55-60` | none | ENDS-1 |
| 30 | A role never goes; one role for a person in a company | `schemas.ts:4406`, `0118:8` | none | ENDS-1 |
| 31 | Kinds and writers of a work log are fixed | `customization/src/work-log.ts:94` | none | ENDS-1 |
| 32° | A place gets its parent only when it is made | STOCK ran it | none | STOCK-PARTS-1 |
| 33 | The company's clock has no page | `0073:113-120` | none | COMPANY-2 |
| 34° | With a second company the first page is an error | COMPANIES ran it | none | COMPANY-2 |
| 35 | Customize only through a place for stock | `builder.ts:490`, `surface-launcher.ts:347` | none | MENU-PARTS-1 |
| 36 | "Who owes us" ends at 10,000 facts, paid ones too | `open-accounts.ts:189, 540` | none | OPEN-LIST-1 |
| 37 | An arranged form refuses a box that comes or goes | `layout.ts:607` | none | PARTS-1 |
| 38 | Stock never leaves the books; its accounts are for good | record of FIRST-STOCK-1 | none | COST-DAY-1 |

**Door 12 in full.** The check of a release runs in the environment it is for, also when the staff worker does it, and archives what it made. So a real customer meets these rows, more with each release. They explain another riddle: "Tax codes" should leave the menu while empty, but the count includes archived rows (`surface-runtime.ts`, `unusedTaxCodes`, `includeArchived: true`), and those are ours. Cure: the verifier's own interpreter (`forReleaseVerification`) notes each record it makes, in the same transaction, in a table no other login may write. `archivePredicate`, the one function behind lists, leaves noted records out **always**, also with "Show archived". Engine reads in SQL do not pass it (Stock by item, merge offers, counts): PROBES-OUT-1 lists each and joins the table. Rows from before are noted once by the proof that `verification-leftovers.ts` describes. Whether the check also leaves *movements* of stock is **NOT CHECKED**.

## E. The order of building
38 packets, 4 of them branches that exist. Files, tests and the leaks each closes: `PARTS.json`. The script fails when two packets write one file (or the same marked piece of a large one) and neither waits for the other. **What does not wait for each other runs side by side.** All 491 leaks have a packet; none is left. Additive files (`step-catalog.ts`, `refusal-words.ts`, `engine-sources.ts`, change-kind index, test lists, migration numbers) are not listed: they join by `regen-shared`.

| Step | Packet | Size | A company notices | Waits for | Doors, leaks | Main risk |
|---|---|---|---|---|---|---|
| 0 | BOOKS-PARTS-1 (branch) | large | The 24 buttons of the books leave the company page and come in parts. | - | 49 leaks | money: an older company loses a button |
| 0 | BATCH-291 (branch) | large | Approvals in steps, following a number, starts by the clock. | - | - | joined and read there |
| 0 | CURRENCY-1 (branch) | large | A home currency for each company, and other currencies. | BOOKS-PARTS-1 | - | money |
| 1 | FIT-GATE-1 | small | Nothing. New work can no longer bring clutter to a company with the core alone. | - | - | a list that is allowed to grow is no gate: it only shrinks |
| 1 | CLOCK-OUT-1 | small | Whoever is clocked in can always clock out. | - | door 7 | rights: it opens only the own open entry of the signed-in person |
| 1 | PROBES-OUT-1 | middle | "Show archived", counts and "Stock by item" hold only what people entered. | - | door 12 | a real record taken for a test one: only the verifier's own login may mark one, in the transaction that makes it |
| 1 | COMPANY-2 | middle | A second company takes goods in at once, has its own clock, and the first page opens. | - | doors 4, 33, 34; 3 leaks | stock half set up; a right for "all companies" that reaches the new one unasked (owner question 7) |
| 1 | ADOPT-1 | large | Older open papers and payments enter the books as themselves. Without books no page speaks of books, and money can be held and paid back. | - | doors 1, 23; 5 leaks | money: a sum booked twice or on a closed day |
| 2 | BOOKS-START-1 (branch) | large | The books begin in one set of steps, with a rehearsal. | BOOKS-PARTS-1, ADOPT-1 | door 22; 1 leaks | money: opening sums |
| 2 | INVOICE-ALONE-1 | large | "Invoices" is added alone, with one paper to print, and "Paid" is one button. | - | door 10; 7 leaks | money: a double press must pay once; "Not paid after all" takes it back |
| 2 | STOCK-ADD-1 | middle | "Add" and "Take off" with a number and nothing else; the text is asked only where a company wants it. | COMPANY-2 | door 11; 9 leaks | stock at a wrong place: filled in only while exactly one place lives, under the lock |
| 2 | ALONE-YES-1 | small | A person who works alone can always answer; an approval is not offered while there is one person. | BATCH-291 | door 8; 2 leaks | rights: the exception ends when a second person can answer, also for a yes not used yet |
| 2 | BILLED-UNTIL-1 | middle | A price rule asks "billed until which day?" and offers nothing before it. A link to a customer added later is enough. | - | doors 6, 13 | money: a wrong day leaves time unbilled, so the page says what is not billed by this rule |
| 2 | PAPER-LOCK-1 | small | Taking "yes or no" off unlocks the record; every link to a customer can carry a paper later. | - | doors 24, 25 | rights: a decided record must stay locked while another link still decides it |
| 2 | PRESS-ONCE-1 | middle | A plain change of stage is one press with "Take back"; endings stand beside the way. | BATCH-291 | 5 leaks | stock and money if an action is wrongly called plain: unknown counts as read |
| 2 | ONE-ANSWER-1 | middle | What has one possible answer is filled in and not asked: company, currency, place, unit, today, the next number. | INVOICE-ALONE-1, COMPANY-2 | door 15; 20 leaks | money: a paper without a currency; so it is filled from the company alone and refused when unknown |
| 2 | PARTS-1 | large | Nothing yet but the list "Add a part". Boxes, choices and words can now belong to a part. | BOOKS-PARTS-1, FIT-GATE-1 | door 37 | a design with everything placed must compile to the same bytes as before |
| 3 | PARTS-2 | large | A part can be there for one own company or one item, from a day on; it is offered once at its moment. | PARTS-1, BOOKS-START-1, STOCK-ADD-1 | - | company separation; a check that goes silent |
| 3 | MENU-PARTS-1 | middle | The menu holds what the company has. Its own lists stand first. Today is a page like any other. Customize has its own door. | PARTS-1 | door 35; 51 leaks | a page somebody needs is not found: its address says to which part it belongs |
| 3 | ITEM-PARTS-1 | middle | A new item asks a name and a price. | PARTS-1 | 57 leaks | stock: an item with another policy or numbers keeps its part placed |
| 3 | CONTACT-PARTS-1 | middle | A new customer asks a name and how to reach them. | PARTS-1 | 59 leaks | money: a hold that is stored must be told when the part goes |
| 3 | STOCK-PARTS-1 | middle | The stock lists show "On hand"; every other figure and the number box come with their part. | PARTS-1, STOCK-ADD-1, ONE-ANSWER-1 | door 32; 47 leaks | a company with numbers loses its box: so the box comes back with the data |
| 3 | FILES-SENT-1 | small | "Files" and "Sent" stand where they were added or where there is one. | PARTS-1 | 5 leaks | a record with files that shows none |
| 3 | OPEN-LIST-1 | middle | "Who owes us" is a list a company can change; it reads what is open and does not stop after some years. | PARTS-1 | door 36; 5 leaks | money: a total that leaves something out must say so |
| 3 | OLD-HOURS-1 | small | Who may clock is linked by the system; hours from before can be entered. | CLOCK-OUT-1 | door 18; 3 leaks | wages: the wrong contact of the same name, so it asks when one exists |
| 4 | COST-DAY-1 | large | Cost, and stock in the books, begin on any day, for the goods that lie there. | PARTS-2, STOCK-PARTS-1, BOOKS-START-1 | doors 2, 3, 38; 3 leaks | stock and money: a piece counted twice or left out; returns that reach back |
| 4 | RESTATE-1 | large | An item that has stock can be followed by batch or number, or kept in another unit, from a day on. | COST-DAY-1 | door 5 | stock: the sum at every place must be the same before and after, value unchanged |
| 4 | BOOKING-GROWS-1 | large | Hand-over joins a booking that exists, what is out comes in with its true day, a booking can end, and a driver has an own right. | PARTS-2 | door 9; 3 leaks | bookings: a thing left out with no way back; rights on the day of the change |
| 4 | RULE-NEXT-1 | large | A price rule and a bill button can grow and end from a day on. | BILLED-UNTIL-1, PARTS-2 | door 14 | money: a day charged twice or never where two versions meet |
| 4 | LIVE-ON-1 | middle | A waiting yes and a customer's open link outlive a change that does not touch them. | ALONE-YES-1, PAPER-LOCK-1 | door 26 | rights: compared by what they cover, not by the number of the version; any doubt ends them |
| 4 | ENDS-1 | large | Whatever was added can be put away: a field, a type, a stage, a rule, a card, a role; and it comes back with its data. | PARTS-2, PRESS-ONCE-1, COST-DAY-1 | doors 16, 17, 19, 20, 21, 27, 28, 29, 30, 31 | money, stock and rights: what is open is asked under the lock, by name and number |
| 5 | PRICE-FORM-1 | small | A first price asks what, how often, from when and on which invoice. | PARTS-1 | 13 leaks | a part a live rule uses must stay shown |
| 5 | CUSTOMIZE-LINES-1 | middle | Customize begins with one question and shows one form at a time. | PARTS-1, ONE-ANSWER-1, PRICE-FORM-1 | 61 leaks | a form that is not found: the search and the assistant open each |
| 5 | ROLE-WORDS-1 | middle | A role is made of what the company has: "looks at" and "works with", in its own words. No role is shipped. | PARTS-1, ALONE-YES-1 | 14 leaks | rights: a line that holds one right too many; the approver still reads the exact list |
| 5 | ASSIST-PARTS-1 | middle | The assistant knows what the company has, uses its one currency, and offers a part once. | PARTS-2 | 40 leaks | money in the wrong currency: only when exactly one is in use, always on the card |
| 5 | TAX-ONE-1 | middle | One place for sales tax, there when it is added. | CONTACT-PARTS-1, ITEM-PARTS-1, ENDS-1 | 5 leaks | money: codes typed in the dead list are named once |
| 5 | LIST-TOOLS-1 | small | Lists have few columns, can be arranged, and show a tool when there is something to use it on. | MENU-PARTS-1 | 5 leaks | none to figures |
| 5 | SET-ASKS-1 | middle | The ready-made set asks three questions, begins with selling, by quantity, and ticks nothing beforehand. | INVOICE-ALONE-1, COST-DAY-1, PARTS-2 | 19 leaks | stock without a cost: safe only once cost can begin later |

**Side by side.** Step 1: FIT-GATE-1, CLOCK-OUT-1, PROBES-OUT-1, COMPANY-2, ADOPT-1, all five at once from main; none waits for a branch. Step 2: INVOICE-ALONE-1, BILLED-UNTIL-1, PAPER-LOCK-1 at once; STOCK-ADD-1 after COMPANY-2; PARTS-1 when BOOKS-PARTS-1 is on main; ALONE-YES-1 and PRESS-ONCE-1 when BATCH-291 is. Step 3 is seven lanes beside PARTS-2. The longest chain is 6 packets (RAN).
**The gate comes first.** FIT-GATE-1 builds a company with the core alone and reads every page, right, choice, column, paper, import, address and the whole call to the assistant for the words that parts declare. What it finds today is its baseline, and the baseline may only shrink, as `general-blocks.baseline.json` does. Until PARTS-1 lands, the words come from `PARTS.json`; afterwards from the register, so a new part is tested without a new test.
**Critical, one full run and one read each:** ADOPT-1, COMPANY-2, STOCK-ADD-1, BILLED-UNTIL-1, PARTS-2, COST-DAY-1, RESTATE-1, BOOKING-GROWS-1, RULE-NEXT-1, LIVE-ON-1, ENDS-1, and the rights in ALONE-YES-1 and ROLE-WORDS-1. The others get their own tests.
**What must not be done out of order.** The ready-made set may start with selling by quantity (SET-ASKS-1) only after COST-DAY-1, or every small shop walks into door 3. The question before the first count goes only with COST-DAY-1: hidden alone, a company would lose its choice unseen. "Files" and "Sent" leave a page only with their rule for records that have one.
**ENDS-1 is the largest risk of the list.** It is one way of ending, used on ten kinds of thing. If its first use (a field) shows that a second one differs, it is cut by *kind of declaration*, never by engine or document type.
**From the top end, not built here** (no part of "fit", each with its number in the lane's report): 32 roles, 4 flows in the stock lists, 100 MB of files, 25 records in one look at "Ready to bill", 60,000 characters for the assistant's list, one work plan of 2,000 pieces. Of them only the assistant's cliff (all fields go at once at 51 types, RAN by ASSIST) belongs into a packet above: ASSIST-PARTS-1.

## F. Decided here, without the owner
Each follows from a rule that stands, or is a matter of building.
1. A new company starts with Today and Customers, and one question. *(23 December: a part that is not added does not exist.)*
2. We ship no role "Mechanic/Driver". *(RULE ZERO: no trade.)* Companies that gave it keep it.
3. Customers, items and invoices number themselves; a company can choose its own series.
4. With one company nobody is asked who owns a record type; it belongs to that company. Sharing later is a clear yes.
5. The day, the one currency, the one place and the unit "piece" are filled in and stored, never left empty.
6. "Sent" is a part. Older papers read "not recorded", never "not sent".
7. The written reason for a stock correction is a part. Who, when, how much and by which button are always kept.
8. The old list "Tax codes" and "Default tax code" go: nothing reads them (READ by COMPANIES in all sources).
9. Prices and costs in USD and EUR come with "Other currencies".
10. Companies that exist keep everything; tidying is offered once.
11. The assistant uses the one currency in use, and always shows it on the card.
12. A new part is not in the hands of an AI employee until somebody gives it.
13. A waiting yes and a customer's link live on when nothing they cover changed; any doubt ends them. No right gets wider: the same person, paper and action.
14. Money received goes to the bank account unless the part "waiting to be taken to the bank" is there; for new payment types only.
15. A price rule that meets running records bills nothing before "billed until"; nobody says a day: from the next period.
16. A price rule that ends charges to the end of what is out under it, unless a person says otherwise on the record.
17. What is out already may be entered with any past day, only by who may correct hand-overs, with a reason.
18. Old bookings, papers and hours stay readable to those who could read them.
19. The system makes the contact and the link of a person who may clock, in the yes that lets them; it asks when that name exists.
20. A person sees the own hours without the right to see others'.
21. Several currencies on one price rule, a numbered piece with its own cost, and different limits in two companies are **not** built until a company asks.
22. Selling below zero stays refused. It is on the list as a part and is not built now.

**Not asked now, because nothing here waits for it:** automations in the real sign-in (closed by the decision of 23 December), the assistant for people who do not change the application (it costs money), room for files (money), charts of accounts for other countries, looking into several companies with one question. Each stands in its lane's report with a recommendation.
**Which decision holds up which packet:** 1 and 2: ADOPT-1. 3: INVOICE-ALONE-1, PRESS-ONCE-1, BOOKING-GROWS-1. 4: ALONE-YES-1, and PARTS-1 in the real sign-in. 5: COST-DAY-1, RESTATE-1. 6: ENDS-1. 7: COMPANY-2, ROLE-WORDS-1, BOOKING-GROWS-1. 8: no packet is written until the accountant has answered. ADOPT-1 can be built and tested before the accountant answers, because the account is a choice in the review; it is opened after the answer.

## G. Where the lanes disagree, and what holds
I looked again for every place the fifteen lanes call "always there" as a menu, field, column, button or page: 197 rows by my count (the brief counted 163). 183 are on the measured screens. The other 14, opened one by one:

| Rows | What holds |
|---|---|
| STOCK "Location type", TRADE "Number", RECORDS "On credit hold", OWED "Payment use", PEOPLE "Warehouse", BOOKS "Reverse last recognition" (6) | On the screen under slightly other words ("Type", "Credit hold", "Customer payment uses") |
| OWED: three rows on "Who owes us" (3) | There only once a type counts what customers owe (`surface-runtime.ts:23111-23120`). Not in an empty company. SEEN did not open the page |
| COMPANIES "Move to another company" and its way back; STOCK "Last good day"; WORK "Break, Answered" (4) | Choices of Customize or of a list somebody makes, not places of the application |
| SCREENS: the tick box (1) | A box of the list, which SEEN counts as no column |

| Disagreement | What holds, and why |
|---|---|
| OWED: "a person can invoice and be paid without books today". SEEN: only after 99 clicks of buying and stock | Both. The engine can (`0375:204` keeps "no entry"); no owner reaches it alone. Door 10 |
| Rights on an empty role form: 124 (PEOPLE), 125 (SEEN) | One place. Why the counts differ by one is NOT CHECKED (PEOPLE counted only boxes that are a right); the form is rebuilt either way. 235 with the set, 317 after all its steps (TRADE): both right |
| Buttons of the books: 19 (BOOKS), 24 (SEEN) | 24, plus "Archive". BOOKS' person lacked rights that are given by name |
| Menu of an empty company: 17 (STOCK), 18 or 19 (SCREENS), 19 (SEEN) | 19, with the queue "To reorder" as one |
| "From location" with 8 adds 8 (SEEN) | It is only the preview; the press is refused. A wrong preview is still a fault: door 11 |
| Lots: one part (ASSIST), two (STOCK) | Two; "either of them" brings the box Tracking |
| Reminders need books' due terms (PAPER) or the part "due" (OWED) | "When it is due", in `owed` |
| Holding goods: STOCK `kept`, TRADE `hold` | One part, on the record type that holds |
| Closing inside "Books" (BOOKS-PARTS-1) or apart (BOOKS) | Apart: a shop whose accountant closes the year has no use for it. Same for deposits and "Bank" |
| A deposit *needs* books (OWED), "wants" books (OWED section 9, BOOKS) | `better`, if question 2 is answered with yes. Until then `with` |
| A whole day needs a clock on jobs (WORK today), should stand alone (WORK, choir) | Alone |
| Credit limit needs lines that take stock (TRADE) | It needs invoices: a kennel without stock may have one |
| A price on the item needs stock (TRADE) | It needs items; a cleaner's service has a price |
| Planned cost needs books (COST) | It needs "what a job cost"; books are `better` |
| `records.core` and `records.links` are "needs" for the cleaner (RECORDS) | The *platform* needs them; the cleaner adds an own type later |
| Bills from suppliers for B: "needs" (brief: "order more"), "never" (SEEN) | "Only some people" (OWED): a shop pays its supplier |
| Taking off: "refuse while open" (STOCK, OWED, BOOKS), "ending" (BOOKING, WORK), "stops working" (RECORDS, TRADE) | One rule, A.5: ending, then it does not work |
| Tax codes "should leave the menu while empty" (SCREENS: why not is open) | Our own archived test rows are counted. Door 12 |
| Beginning the books with older bills: a dead end (OWED), or never offered (BOOKS-START-1) | Both: by hand it is a dead end on main; the new set holds itself back until ADOPT-1 |

## H. What I did not check
Everything a lane marks `RAN` I took as run, except where this note says what I opened. Not run by me: the application, any test of the project, any branch. Not checked: movements left by the release check; how long the wider compile step takes; whether the 73 parts held by their own declaration all have one mark in the design by which the upgrade can place them (PARTS-1 lists them first, and a kind without a mark gets one); pages on a phone; the installation of a real customer.

## I. The check
Eight faults put into a copy of `PARTS.json` one by one (a lane part missing, one twice, a circle, a pair that cannot stand together, a leak without a packet, a leak forgotten, a packet that waits for itself, two that write one file) each make it fail (RAN). `scripts/check-records.sh` did not run here: the packages are not installed.
`node docs/design-notes/fit/check-parts.mjs`, on this commit (RAN):
```text
154 parts from 317, 491 leaks, 38 doors, 38 packets (4 are branches that exist)
|  | A | B | C | D | E | F | G | H |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Parts it has | 4 | 10 | 39 | 76 | 90 | 85 | 143 | 9 |
| Parts it may want later | 32 | 49 | 72 | 53 | 26 | 47 | 0 | 142 |
| It needs and we lack | 1 | 1 | 1 | 4 | 2 | 5 | 9 | 3 |
| menu: 19 today | 2 | 5 | 4 | 6 | 17 | 10 | 18 | 5 |
| menu, set: 9 today | 1 | 3 | 6 | 6 | 7 | 7 | 7 | 2 |
| item: 16 today | 0 | 6 | 4 | 5 | 15 | 4 | 15 | 6 |
| customer: 10 today | 2 | 2 | 3 | 6 | 8 | 3 | 8 | 2 |
| invoice: 6 today | 4 | 4 | 4 | 4 | 5 | 4 | 5 | 4 |
| First page: lines that parts bring | 1 | 2 | 3 | 8 | 7 | 5 | 12 | 2 |
| Most lines “Add a part” shows in one area | 7 | 12 | 12 | 9 | 6 | 9 | 3 | 12 |
Walk A, first invoice issued and paid (SEEN, shortest way): pages 102 -> 6, clicks 121 -> 9, values 16 -> 4, yes 9 -> 3
Walk B, put in 10, sell 2, see 8 (SEEN, blank company, by corrections): pages 10 -> 5, clicks 19 -> 6, values 13 -> 4, yes 2 -> 2
Walk B, one item followed by batch after a month (SEEN: with the way round): pages 24 -> 3, clicks 33 -> 4, values 15 -> 2, yes 2 -> 1
The longest chain of packets is 6
PASSED
```
