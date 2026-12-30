# One system that fits the smallest and the largest company

**What is wrong today.** The engines are sound. What is wrong is that everybody sees all of them. An empty company opens with 19 places in its menu; a cleaner needs two of them. A new item asks 16 things. Before a cleaner can write a first bill, setting up buying and stock takes 99 clicks and 6 yeses; with that bill made and paid it is 121 clicks and 9 yeses. Worse, doors close behind a company that starts small, and nobody says so in time: whoever counts pieces once can never put stock in the books, and bills from before the books can no longer be paid by new money.

**What will be different.** The system is cut into 155 parts. A company has a few of them; the others do not exist for it: no box, no button, no word, also not from the assistant. Nobody ever reads a list of 155. You say what you need, or the system notices it once and offers that one part. A part can be added on any day, with your history kept, and put away again. Nothing is simplified underneath: the same engine, with the same checks, runs for everybody. The same bill should then take 9 clicks and 3 yeses. *The figures of today were measured on the running application; those of tomorrow are our aim, and are measured again when it is built.*

**One company that grows (invented).** Noor sells candles. On the first day she sees Today, Customers and one question: "What do you do?" She says "I have goods in a shop" and gets items, "Add" and "Take off", and invoices. She types "Rose candle, 10", takes off 2 and sees 8.
- In spring a customer pays late. Once, the system asks: "Do you want your invoices to say when they are due?" She says yes: 14 days.
- In the second year a supplier calls back a batch. She picks 2 of her 60 items to be followed by batch, and types what lies there today. The other 58 never ask.
- In the third year she adds the books, with one yes. With a second yes they begin, and three unpaid bills, together 410.00, come in as themselves. Her stock gets its cost that same day. The years before stay as they were.
- Later she opens a second company. It has no books, no stock and no batches until she chooses them for it. When she stops lending candle stands, nothing new is lent from that day; two that are out still come back, and then the buttons are gone by themselves.

**The order, in five steps**
1. *Open the doors that close.* Older bills enter the books, whoever is clocked in can clock out, a second company can hold stock, our own test records leave your lists.
2. *A start without detours.* Invoices alone, "Paid" as one button, a month's papers for your accountant, "Add" and "Take off" for stock. And the frame that parts stand in.
3. *Take away what nobody added:* menu, item, customer, stock lists.
4. *Grow and shrink:* cost, batches, hand-over and prices from a chosen day; putting parts away.
5. *The quiet corners:* Customize, roles, the assistant, sales tax, the ready-made set.

**Your decisions: eight, each a yes or a no, in the order in which building needs them**
1. **Shall a new company be seen only by the people you tick when you make it?** Today everybody with "all companies" sees it at once. *Example:* you open Harbour Kites, and Kim, who works in all your companies, reads its papers the same minute. *We recommend yes.*
2. **Shall unpaid bills from before the books come in against "Opening balances", never as new income?** *Example:* 410.00 of old bills on 1 February. *We recommend yes.* **An accountant should confirm it,** and say what happens to the sales tax inside them.
3. **May "Paid" be one press and one yes?** Today it is three acts with a yes each: make the payment, issue it, use it. *Example:* you read "120.00 from Birch Hall, invoice 12" and say yes once. *We recommend yes,* for a person who holds all three rights.
4. **Shall money you receive go straight to the bank account in the books?** Today it waits in between until you say it was taken to the bank. *Example:* a transfer of 120.00. *We recommend yes;* who takes cash to the bank adds that step. **An accountant should confirm it.**
5. **May a small shop correct its stock without writing why?** Today a text is demanded each time. *Example:* "Take off 2", and nothing else. *We recommend yes:* who, when and how many are always kept, and a company that wants the reason adds it.
6. **May "Done" be one press without a yes, with "Take back" beside it?** *Example:* a tuning is marked done by mistake and put back. *We recommend yes,* only where a press moves no money and no goods.
7. **May an owner who works alone add a part in the real application with their own yes?** Today our installer opens most of them. *We recommend yes,* each kind once its review is done, and only while nobody else could give that yes.
8. **May a company without books hold a deposit and pay it back?** Today it is refused. *Example:* a yard takes 200.00 and gives it back in May. *We recommend yes:* it stands on Today as long as it is held.

**Later: nothing in the first two steps waits for these, so you need not answer now**
1. When a part is put away, does it stop working? A credit limit then stops nobody; when it comes back, who was on hold is on hold again. *Yes.*
2. May people see their own hours without a right for it? *Yes, never those of others.*
3. May "Book" hold and confirm in one press? *Yes.*
4. May batches, numbers and units begin, and end, from a day on? On 22 December you agreed they are for good. *Yes, history kept.*
5. May a yes that waits, and a customer's open link, live on after a change that does not touch them? Today every change ends them. *Yes; any doubt ends them.*
6. May "hand over and take back" become a right of its own? *Yes; who has it today keeps it.*
7. May one person have several roles in a company? *Yes.*
8. Shall a new part be seen only by the people you tick in the same yes? *Yes.*
9. May stock leave the books again, and from which day? **An accountant answers first.**
10. May a small shop choose to sell below zero, with a list of what is below? *Yes, off at the start, never for numbered goods or stock in the books.*
11. May goods and bills go between your own companies when one has a tax number? Today it is refused. **An accountant answers; we recommend nothing.**

---

Everything below is for builders and about main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN` = a lane ran it, or the script at the end did; `READ` = I opened the code; `NOT CHECKED` = said so. I started no application. Details of every part, leak, door and packet: `PARTS.json`; numbers: `check-parts.mjs`. "P/" below stands for `packages/postgres-provider/src/`.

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
| 7 | `acts-that-go.ts` (`actsThatGoSentence`) | An older company is stopped until it presses "Keep these buttons". Right for six parts, impossible for 155 |

None of these is a reason to start again. 1 to 4 and 7 are PARTS-1; the day, the company and the ending (5, 6) are PARTS-2.

### A.2 What a part says (`EnginePart`, new fields marked +)
| Field | Meaning | Read by |
|---|---|---|
| `partId`, `label`, `about`, `acts`, `lists`, `pages`, `statements`, `restsOnIt`, `clock` | as on the branch | as on the branch |
| + `fields(design)`: `{ id, without, and? }` | Boxes of record types, ours too. `without`: `notKnown`, `filled` (A.3), or a value the engine takes. `and`: another part that has to be there as well (a price in USD needs "price" and "currencies") | compiler, gateways |
| + `choices` | options of a list of choices (`by batch`) | as `fields` |
| + `kinds` | kinds of change that Customize and the assistant offer only with the part. For a part held by a declaration they are also its mark (A.4) | Customize, drafter, upgrade |
| + `stops` | the conditions by which it stops or changes an act, each with `until`: `act`, `away`, `open` or `never` (A.3) | compiler, engine |
| + `finishes` | which of its acts and conditions END something. Every other act of the part STARTS something; so an act somebody forgot to name is closed while the part ends, never left open | gateway |
| + `says` | keys of sentences in a review or refusal (`booksNotStarted`) | the one place that draws a review |
| + `with`, `better`, `apart` | must be placed in the same yes; works without, and what it gains; cannot stand in the same company | plan, offer |
| + `width` | `design`, `declared` or `row` (A.4) | compiler, gateways |
| + `begins` | the ready-made set that asks and acts on the first day (A.5); a saved design | runner of BOOKS-START-1 |
| + `open` | a source of `engine-sources.ts`: what is open, by name and number. None: it is over at once | plan, pages, release |
| + `moment` | `{ when: sources, facts or refusal codes; says: short phrases; offer: one sentence }` | the one offer (A.7) |

All of it is code. The registry refuses a part with `open` and no `finishes`, and a condition of an engine that names no part and does not stand in the list of A.5.

**What the design stores:** the ID of the part in `placedThings`, beside the pages and statements that stand there (the limit goes from 256 to 1,024). A change of one of its `kinds`, by whatever door it is made, places the part: one line in `apply.ts`, so no company can have a price rule without having the part.

**What needs no field of its own,** because it follows by itself:
- *Columns, filters, sort orders, saved views, import columns, search targets, paper lines, labels:* every place that names a field. `role-reads.ts` walks the whole design for this already, with a closed list of paths, and refuses a path nobody has ruled on. `apps/web/src/withheld-fields.ts` takes the field out of a page. Both move into the compiler step.
- *Tables on a record page* are statements: a query shown on a record. *Tiles* are lists on Today, which becomes an own page (`own-page.ts`). *Menu words and words of the assistant* come from what the release has (ASSIST ran it).
- *Rights and tick boxes of roles:* a right whose every thing is closed is idle (`placed-things.ts:371`, `idleRights`) and is not offered. The yes that puts a part away also takes its ticks from the roles, by name (ENDS-2); so a right never comes back by itself. Before ENDS-2 the plan of adding names the roles that have the act again.

### A.3 What the compiler leaves out, what an engine asks
`withoutUnplaced` gets one more input: the fields, choices and conditions of parts that are not placed. It takes them out of surface manifest, query selections, operation inputs, conditions of operations, discovery and verification plan. **The storage target keeps the column.** So adding moves no data, taking off loses none, and the same column comes back. On what stays it writes which parts brought it: on operation, query, page, field and condition. A thing of two parts is there when one of them is; one with `and`, when both are.

**A part that only brings a value: the engine reads the value or `without`.** It never asks whether the part is there, so "no box" can never be read as nought. Each such part has one test: the engine answers alike with the part away and with the box empty.

**A part that stops or changes an act: its condition belongs to the part and goes with it.** What was typed stays in the column; nobody is stopped by it.
- *Part held by the design or a declaration:* the condition is not in the release.
- *Part held by a row, and every built-in check an engine makes without a rule* (the Confirm of `P/settlement-capability-executor.ts:1751` reads limit and hold from the column): the engine asks `part_state` in its own transaction, before it reads the column.
- *How long:* `away`: until the part is ended, then at once (credit limit, a rule, an approval). `open`: as long as something of it is open for that thing (a batch number while such pieces lie there). `act`: a refusal of the part's own button, gone with the button. `never`: the list in A.5.
- A part with `stops`, `open` or `begins` cannot be put away before PARTS-2 has built the ending; its plan says so. That is why CONTACT-PARTS-1 can take the boxes of the limit from new companies in step 3 and need not leave a rule behind that nobody sees. *(Smaller than the reader's "until ENDS-1 the page shows both": no interim rule for the builder.)*

**One place fills a value: `filledFor(entity, company, input)`, new in `P/filled-values.ts`.** The interpreter calls it where the input of a create is read, before anything is checked (`validateMutationInput`, `P/module-runtime-interpreter.ts:31641`), and where a button derives a line (`:5813`). Form, import, own button, assistant, automation and outside application all come through there; `insertRecord` (`:18804`), which refuses a row without a must, stays the wall behind it.
- It fills a field whose part is away for this company, and (ONE-ANSWER-1) one that has a single possible answer: number, unit "piece", the one place, the home currency. The release carries the filler on the field; no engine and no door has its own.
- **Somebody sends a value all the same** (a stored button, an import, last night's workflow): the same value as the filler is taken without a word; another is refused by name before anything is saved: "Unit belongs to Units, which this company does not have." Never dropped in silence. *(Smaller than changing every stored thing; it holds also where the part is away in one company only.)* Stored things that send another value stand on the plan's list, like rules and papers.
- Where no filler can be worked out (two places live), the field is asked, not guessed.

Also: the question "may this person see costs" is named by the query behind "Inventory value" (`item-costs.ts:1`); a query that a rule of rights names is never closed, only its page. An own rule, calculation or paper that names a field: the plan lists it, and both go in one yes, or nothing. **An arranged form** (`layout.ts:607` refuses today): a box that goes keeps its place as idle and returns to it; a box that comes goes last in its section. `upgrade-replay.ts` follows the same rule.

### A.4 How narrow a part can be
| Width | Parts | It is there when |
|---|---|---|
| The whole customer | 49 | its ID stands in `placedThings` |
| One record type, action, place, role or price rule | 73 | the thing is declared: an approval on one action, a week price on one rule. The declaration **is** the placing |
| One own company | 29 | placed, **and** a row says so for this company |
| One item in a company; the unit: one item | 4 | placed, **and** a row says so for this item |

**The marks of the 73 are settled** (`mark` in `PARTS.json`, checked by the script against the kinds on main): 67 are known by the kind of change that makes them. Four have no kind of their own (merge, files, sent, goods set aside) and stand in `placedThings` as part and type. Two are not built yet, and their packets make the kind (`booking.returnables`, `price.meter`).

**One table, `platform.part_rows`:** tenant, environment, part, company (empty only for a part of the whole customer, a declaration or a unit), thing (item or declaration, or none), state, from which day, by whom, change number. Rows are only added; the newest counts. It is `stock_part_switches` (0306) made general; that table and `stock_tracking_switches` (0244) are carried over and go. It is no switch: there is no page with ticks, and only the acts in the table below, the set-up of a company (A.10) and an upgrade (A.9) write it.

**No row is not there.** This holds for every company, also when there is only one, and for every item. A row for a company never means "all its items": for a part held by item the table refuses a row without one. A new company has no part of these two widths until somebody chose it. As in 0306 and 0244.

| State | Written by | Means |
|---|---|---|
| `chosen` | the yes that adds the part: it names the companies; written with the approval, for that release | not there; "Finish adding" is the only thing to be seen |
| `begun` | the switch of that release, in its transaction (as `beginCreditLimits`, `P/release-activation-service.ts:1016`); for a part with `begins`, the start act alone | there, from its day |
| `ending` | the yes that puts it away, whatever the width | nothing new starts, what is open finishes |
| *ended* | **nobody**: it is `ending` and `open` is empty | gone |

**One question, `part_state(company, part, thing)`: `there`, `ending` or `away`.** A database function; the only reader of the table. It answers from the parts of the live release and the newest row. A part of the first two widths needs no row to be there; an `ending` row ends it. If the read fails, the page says so and the act is refused.

**Who asks it, for all companies and all things that carry a part:**
- *A press* (`packages/runtime/src/semantic-operation-gateway.ts`; today it refuses a hidden FIELD at `:8616` and nothing else): in the company of the stored record, for a new one in the company it is made in, **in the transaction of the act**. Away: refused as if the act did not exist. Ending: refused unless the act stands in `finishes`.
- *A list, report, page, menu place, file, paper, search, the assistant:* once for a request. The query gateway cuts the companies a person reads for to those that have the part of that query; none left: the page and its menu place are not there. A report over several companies says which were left out.
- *A box* of a shared record: there if one of the companies the person may read has the part, with that company's name. A box not shown is not sent, so its stored value stays.
- *A condition:* the engine, for the company of the record that is being changed.

**One lock.** Every act on a thing that carries a part first shares the lock of its company; begin and end take it alone, those for the whole customer take all companies in the order of their IDs. So a press is done before the end and counted, or it sees it: the pattern of `0416_stock_holds.sql` on BATCH-291. *No lock for the environment is needed:* a company made at the same moment has no row, and that already means "not chosen".

### A.5 Adding with history, taking off
**What engines keep from the first day, while nobody looks.** Always a value or "not known", never 0: *Stock:* place, unit, moment and person of every movement; cost, or "not known"; "no number", which later reads "before batches were followed". *Owed money:* each payment as a paper with its uses; "books had not started" and the account role on each paper; what a customer owes in each company; every way a paper left. *Books:* papers without an entry, by name. *Companies:* company, business day, currency on everything. *Billing:* which stretch of time stands on which line; "billed until". *Booking:* booked and real times apart; each reading of a number. *Work:* which person a sign-in is; the first entry beside each correction. *Records, workflow:* every change; day and person of each press; an arrangement that names an absent box.

**Adding.** The plan says for which companies, and reads the same numbers as the plan of taking off: "3 customers are on hold again; a limit of 0 means nothing on credit for 2" (`credit_limit_begin` empties a 0 only the first time, `0302:84-112`). `begins` names a ready-made set. BOOKS-START-1 has built what this needs: questions, rows proposed from an engine's list, a rehearsal in a transaction that is undone, one yes to exact figures, a key for each step, "go on" after a cut. Nothing is built beside it. The design is published first (it cannot be in one transaction with an act; that record says why); until the start act is done the row is `chosen`. **All or nothing** is one act of the engine in one transaction: "bring in older papers", "cost from a day", "restate from a day", "billed until", "out already". Each takes the engine's own lock, compares the sum before and after, and refuses whole.

**Taking off, one rule for all lanes and every width.** *A part that is put away stops working and stops nobody. Nothing new starts, what is open ends with its own buttons, then it is gone.*
1. The plan asks `open` and says each thing by name and number. The yes writes `ending` in a transaction of its own, under the lock of A.4, and counts again there: another number than the one that was read, and it asks anew. No release is needed for this.
2. From then on the gateway refuses what starts and lets through what finishes.
3. When `open` is empty the part is over, and nobody writes that down. Its buttons then say "Lending has ended"; the next change of the application that anybody publishes leaves the part out, says so in its plan, and asks `open` once more under the lock of the switch. A part of one company goes from that company at once, and from the design when no company has it.
4. **Putting away is never refused because something is open.** Refusing is what makes doors close. Money that is held stays on Today until it is given back; a clock that runs is ended by its person.
5. An effect without anything open (credit limit, a rule, an approval) is over with the yes, after its numbers; the yes takes the right that would lift each case by hand.
6. What was typed stays in the column. Papers and the history of a record read as they did. Added again, by a new yes, all of it stands there again.

**A release that is rolled back.** The older design decides what is placed; rows stay. Going back past the adding of a part of which something is open, or whose start act is done, is refused by name, with "End it" beside it: a start act is not undone by a rollback. Else the switch adds `ending` for a part that goes. A part that was ended does not come back by a rollback; "Add again" does it.

**Checks that never go, the one list.** One writer; one press once; order of time; closed days, and how far back a posting may be dated; nothing below zero, unless that part is there; a paid amount never above what is owed; a paper unchanged after issue, and what a customer has decided; one thing booked once for one time; one line billed once, one record made once for each source; companies apart; rights at every read and press; history. *(The seven parts in which a script finds `never` are printed at the end.)*

### A.6 How an item is followed: one answer
Today the mode is one field of the item all companies share, and fifteen places read it. **`item_followed(company, item, day)` answers `none`, `batch` or `number`,** in the database and through `P/item-followed.ts`. It reads `part_rows`: a row of batches for that company and item from that day, or one of numbers; while one is ending, still that answer as long as such pieces lie there. All readers ask it and none reads the field: `inventory-posting-service.ts` (`:6488, 6548, 6595`), `inventory-write-invariants.ts:59`, `record-merge-carry.ts`, `stock-tracking-screens.ts`, `document-stock-custody.ts:341`, `fulfillment-lifecycle.ts:992`, `incoming-numbers.ts:37`, `opened-records.ts:1153`, `direct-delivery.ts:191`, `line-put-back.ts:490`, `line-stock-draft.ts:385, 1102`, `line-stock-hold.ts:337`, `press-steps.ts:753`, `stock-numbers-read.ts:333`, and in the pages `surface-runtime.ts:4514`; the holds on lots of BATCH-291 (0416) too. A test finds any other source file that names `item_tracking`, but for the definition of the field and the words of roles. The kernel's look at history compares with movements of that company from that day on, no longer with any one movement of any company.

**The day itself:**
- *What lies there* is restated by the start act, at every place, sum and value unchanged; goods kept for an order get their number in the same form.
- *An open count of that item in that company* is named, and must be posted or cancelled before the start act runs; it was counted without numbers.
- *Goods that left before the day and come back after it:* the slip has none, so the return asks which batch they go in as. "Batch not known" is an answer and stands as a batch of that name.
- *A posting dated before the day* is refused for that item from then on: it would change what was restated.
- *A move from a company that does not follow it* asks on arrival, because the arriving line is posted where it is followed.

### A.7 The offer at the moment of need
`with` is hard and placed in the same yes; there is no circle and no conflict among the 155 (RAN, script). `better` is soft: a deposit is better with books. `apart` is needed for two pairs only: books here and papers for an outside accountant; stock in the books and selling below zero. Every other "not beside" of the lanes holds for **one thing** (batch or number on one item, one invoice for many or a price rule on one type), and stays the engine's business.

One function, `offerFor(person, company, seen)`. `seen` is a refusal code, a row in a source, or words said to the assistant. It answers with **at most one** part, whose `with` parts the company mostly has already.
- It asks only somebody who may add parts; others read whom to ask. "No" is kept for the company in `platform.part_offers` (part, answer, who, when) and that part is not offered again, unless the person brings it up. BOOKS-START-1 keeps "Not for me" for a person: this is its wider sister, in its place.
- The page calls it after a refusal and on Today; the assistant calls it when a wish fits nothing it knows (today `assistant-endpoint.ts:989` answers with a dead end). The model never sees the list of absent parts. Words inside records and files never count. Counting ("the third time") is a source like any other. No timer, no profile of a person.
- **"What do you do?" opens ready-made sets, and nothing else.** "I have goods in a shop" is an ordinary saved set of parts that a company can open, change, copy and make itself, found by the words it carries. No list of businesses stands in code, and nothing asks later which one was chosen.

### A.8 The person, and what a yes covers
Parts say what a company has, rights what a person may do, and parts only ever take away. When something unseen stops a person, the refusal is built in one place from part and right: "Rose candle is followed by batch in this company. Type its number, or ask Kim." / "This customer is on hold. Somebody who may release a hold can help." / "This page belongs to Stock, which your company put away." Never a figure or a record the person may not read. Four things show on Today as a line while they exist, for who may read them, also while their part is ending: goods kept for others, money held, a yes that is waited for, a thing that is out.

**What a waiting yes and an open customer link cover, the closed list** (door 26): the action; the record as it was read; the amount and its currency; the approver and the steps; the rights the action asks; for a link the bytes of the paper and its recipient. The same in all of these: it lives on after a change of the application. Anything else, or anything that cannot be compared: it ends and says so.

### A.9 Companies that exist: an upgrade takes nothing away and brings nothing new
Two different things are "new in the register". A page, box or act that companies **have** and that a part now takes in; and a part we have only just **built**.
- **The upgrade places a part only where the live release has something active that the part names,** or a declaration that is its mark. For a part of one company it writes `begun` for each company that is there; for batches and numbers, for each item that has such a mode, in each company where 0244 is on. Nothing else is placed.
- What we have just built is not placed anywhere: it waits under "Add a part", or for its moment. The same for a new button in a part the company has: "New in Invoices: customers pay online."
- **Proof, for each design in use, both ways:** the release before and after have the same active operations, queries, pages, **boxes on each page, conditions** and menu places. Nothing gone, nothing new; a difference stops the upgrade and is named. `placed-things.ts` compares only the first three today (`DECLARED`, `unplacedIn`); PARTS-1 adds the others. And a design with everything placed compiles to the same bytes as without the mechanism. After that the assistant may offer once: "Price lists has never held a record. Put it away?" The buttons of the books keep the way they have.

### A.10 A company is set up whole
Making a company is an ordinary create (`legal_entity_create`, no confirmation), and its restore an ordinary restore. So the set-up hangs on the write. **`platform.company_set_up(company)`**, one database function, is called by the interpreter in the transaction of the write: in `insertRecord` when the record is a company, in the restore, and by the first installation. Form, file, own button, assistant, automation and outside application all pass there.
- It takes only the ID and works out the rest: the row must have been written by this same transaction (as `0155` asks `xmin`); the policy of stock is that of the first company, its release root that of the live pointer; login: the one that writes records, which gets this function and still not `provision_inventory_scope` (`0015:504-526`).
- In this order: who may do it (the owner alone, until question 1 is answered); **the clock before the stock row**, because a company with a stock row can no longer have a clock from the beginning (`0073:113-120`); the stock row; from PARTS-2 on, `chosen` or `begun` for the parts ticked in the form. It only adds what is lacking, so a restore keeps what was chosen.
- If it fails there is no company. A company without this set-up (an older one) gets it at the upgrade.
- *What the person is told:* "Harbour Kites has customers and invoices like your other company. It has no stock, books or credit limit yet. Which shall it have?" with the parts the others have, none ticked. While a limit stands on shared customers, one sentence more: "3 customers have a limit in Tidewater. It does not hold here."

### A.11 The six cases
| Case | What happens | Who decides |
|---|---|---|
| a. The limit is put away while customers have one, and added again | The yes reads "12 have a limit, 3 are on hold". `ending`, nothing open, so over at once: an order for Birch Hall goes through with 900.00 stored in the column. A new yes reads "3 are on hold again"; a 0 means nothing on credit | `part_state`, asked by `creditLimitAnswer` (`credit-limit-fact.ts`), `requireAgreedWithinLimit` and Confirm, after the customer's lock |
| b. Batches from Monday for Rose candle in company 1 of 2, with a move, a return and an open count | The count of Friday is posted first. The start act restates 14 pieces and writes the row. A move from 2 asks on arrival; Friday's sale comes back on Tuesday and asks. Company 2 never meets the word | `item_followed`, asked by all fifteen readers |
| c. A second company is made while Ben gives the first one the limit | Harbour has its clock and stock row, and no part. Ben's row is for Tidewater alone. Whoever comes first, the result is the same | `company_set_up`; `part_state`: no row is not there |
| d. The unit is not there: form, import, own button, assistant, nightly workflow | All five make the item with "piece". The workflow that still sends "piece" passes; one that sends "kg" is refused by name, and stood on the plan's list | `filledFor`, then `insertRecord` |
| e. A company of January is upgraded in March, when "Customers pay online" ships | Its release names nothing of that part: not placed. Its price lists are active: placed. Both releases are compared both ways | the upgrade in `upgrade-replay.ts`, by `unplacedIn` widened |
| f. Lending ends with two stands out, while Kim presses "Lend" | Kim's press shares the lock and is done first: the yes sees three and asks again. Or it comes second and is refused. "Take back" works; after the last one the part is over, and the next release leaves it out | the operation gateway by `part_state` and `finishes`; `open` under the lock |

**The musts together make one table with three states, one question, one lock and three small functions (`filledFor`, `item_followed`, `company_set_up`).** The first design had the table too, but asked it in one place only. What went away in return: the lock for the environment, the rule for a customer with one company, the state `ended`, and the interim rule for the credit limit.
**Two different limits for one customer in two companies are not carried:** that needs the value by company. The plan says so on the day a second company adds the part.

### A.12 What it costs, and what I did not take
A part that is not there: no column selected, no query, no call of the engine, no word in the assistant's list; it is gone when the release is compiled. Per request one read of `part_rows`; per press of a thing that carries a part one shared lock and one read by index. The gate of FIT-GATE-1 counts queries on a page with and without the part. The cost of the compile step is **NOT CHECKED**; the walk exists for role reads.
*PEOPLE:* "jobs" declared by each part; a part's rights stand in two lines instead, "looks at" and "works with", and acts that need a name stay single. *STOCK, COMPANIES:* one question asked by every page; the gateways ask, no page does. *STOCK, OWED, PAPER, BOOKING:* "refuse to be taken off while something stands in it"; ending does it. *TRADE:* "ask again on the day a second value exists" as a thing of parts; it is one rule of the form (`filledFor`). *BILLING:* parts on one rule as entries of the register's store; the declaration on the rule is the placing. *WORK:* a new kind of change that ends a clock; the one ending. *SCREENS:* menu places as part of the mechanism; they are ordinary places, as own pages have them. *RECORDS:* rights "asked again" stored with the part; they are taken from roles, with the names in the yes. *ASSIST:* states "offered / answered" for each person; for the company. *MENU-VISIBILITY-1:* a list of pages to hide; nothing of it, but its rule "Customize cannot be hidden" stays. *The first design:* "no row means everybody has it", `ended` as a stored state, a lock for the environment.
**Things only one lane needs, kept because a hard case fails without them:** `thing` in `part_rows` (STOCK, and every ending of one declaration), `says` (books, sending, worker marks: three lanes after all), `apart` (two pairs). `choices` could be fields; it stays because "by batch" is one word in a box that others need.

## B. The list of parts
317 lane parts became **155** (RAN; 154 before the read, and "what was open on the day you begin" is its own again). All fields are in `PARTS.json`. The same wish named twice is one part (holding goods, files, sent papers, reminders, stock in the books, bookings between companies, taking a press back). What nobody wants by itself went to its neighbour ("what a movement cost" to stock, "what is owed, in the books" to books, "forgotten clocks" to the clock). The 19 `told.*` rows of ASSIST are what the assistant says of a part. "Changing a type we ship", "pages of another engine's part", "stop using a booking" and "offer once" are the mechanism itself and stand in the core.

| Area as a person reads it | Engine | Parts |
|---|---|---|
| (always there) | platform | `app.core` |
| Invoices and money | open-item | `owed.` invoices, opening, payments, run, bills, due, instalments, reminders, credits, refunds, held, ahead (money paid to a **supplier** before the bill), never, statement, online |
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

**Finding the right one, in at most three steps.** (1) Say it, or meet it: one part comes back. (2) Otherwise "Add a part" asks "What is it about?" with the areas above. (3) An area shows only parts whose needs are there, one sentence each: **at most 12 lines** for any of A to H (RAN, last row of the table in C). That holds for these eight: over 20,000 companies drawn by chance the reader found 14 at most, in "Own lists and rules" (RAN by FIT-READ). An area of more than 12 shows the 12 whose moment is nearest and "show all". **H** is written as the company it is on its first day (B), with "later" for the rest; the lanes had filled that column in different ways.
**What a business needs and we lack: 14 parts** (`lack` in `PARTS.json`; the script fails without one of the three).
- *A packet:* HELD-MONEY-1 (owed.held); STATEMENT-FILE-1 (owed.statement); MONTH-FILE-1 (books.outside); JOB-COST-1 (cost.job, cost.plan, cost.making); RETURNABLES-1 (booking.returnables); METER-PRICE-1 (price.meter).
- *An open branch:* owed.online (`packet/PAY-ONLINE-1`); companies.together (`packet/TOGETHER-1`).
- *A reason:* **flow.auto:** It exists. In the real sign-in it is closed by the owner’s decision of 23 December; nothing here waits for it. **owed.instalments:** A paper has one due date (open-item-schema.ts:32). Billing in shares (bill.shares) gives a paper for each date today; built when a company asks for one paper with several. **companies.goods, companies.bills:** Both exist and work between two companies without a tax number. With one it waits for the accountant (later question 11).

## C. What each business sees
"Today" is measured by SEEN on the running application. After: counted by the script from `screens` and `walks` in `PARTS.json`. What a company makes itself (its own "Jobs") comes on top and is not counted.

| | Today | A | B | C | D | E | F | G | H, first day |
|---|---|---|---|---|---|---|---|---|---|
| Parts it has | all | 4 | 10 | 39 | 76 | 91 | 86 | 144 | 10 |
| Menu of an empty company | 19 | 2 | 5 | 4 | 6 | 17 | 10 | 18 | 5 |
| Menu places of the ready-made set | 9 more | 1 | 3 | 6 | 6 | 7 | 7 | 7 | 2 |
| New item: boxes | 16 | 0 | 6 | 4 | 5 | 15 | 4 | 15 | 6 |
| New customer: boxes | 10 | 2 | 2 | 3 | 6 | 8 | 3 | 8 | 2 |
| New invoice: today's boxes | 6 | 4 | 4 | 4 | 4 | 5 | 4 | 5 | 4 |
| First page: lines that parts bring | 1, reordering, for all | 1 | 2 | 3 | 8 | 7 | 5 | 12 | 2 |

B is counted without sales tax ("later"). A shop that charges it from the first sale has one more menu place and one more box on a line. E and G keep nearly everything, and should: they use it. Their *people* do not, and that is rights (ROLE-WORDS-1), not parts.
**A in words.** Menu: Today, Customers, Invoices. Customer: name, how to reach. Invoice: customer, day (filled in), what, amount. **B adds** Items, Stock, To reorder, Sales, Bills. Its item: name, description, price, "order more at", "up to", counted or not.

| Walk of SEEN | Before: pages / clicks / values / yeses | After, as designed |
|---|---|---|
| A: first invoice, issued and paid | 102 / 121 / 16 / 9, and nothing to print | 6 / 9 / 4 / 3, with a paper |
| A: the same, as soon as INVOICE-ALONE-1 is there, before Today asks and Customize has its own door | the same | 9 / 14 / 5 / 3 |
| B: put in 10, sell 2, see 8 | 10 / 19 / 13 / 2 | 5 / 6 / 4 / 2 |
| B: one item by batch after a month | 24 / 33 / 15 / 2, two items remain | 3 / 4 / 2 / 1, one item |
**"Before" is measured, "after" is our aim:** it counts the steps written down in `walks`. The 121 clicks and 9 yeses are 99 and 6 for the setting up, and 22 and 3 for the invoice made and paid. SEEN walked A and B only: for C to H there is no "before", and none is made up here. INVOICE-ALONE-1, STOCK-ADD-1 and RESTATE-1 each measure their walk again with SEEN's way of counting.

## D. The doors that close
38: the 12 of the brief and 26 more of the same kind. What could go wrong and the exact finding stand in `PARTS.json` (`risk`, `checked`). Three stand on a lane's run alone and are marked °.

**Four cures close most of them:** a *start day* that takes in what is there (1, 2, 3, 5, 6, 13, 18); *ending* instead of "never" (9, 14, 16, 19 to 21, 27 to 31, 38); *a company is set up whole*, by the write itself (4, 33, 34); *compare what a yes covers, not the number of the version* (26).

| # | Door | Where (READ) | Open branch | Packet |
|---|---|---|---|---|
| 1 | Older open invoices cannot be paid by new money, made void or brought in | `open-item-capability-executor.ts:943-950`; the kernel has `adopt`, `0155:39` | BOOKS-START-1 waits for it | ADOPT-1, half of it new posting |
| 2 | Stock never enters the books after the first movement | `0414:119` | FIRST-STOCK-1 warns only | COST-DAY-1 |
| 3 | Lines that took by quantity never carry a cost | `apply/line-stock.ts:425-463` | none | COST-DAY-1 |
| 4 | A second company holds no stock | `composed-application-runtime.ts:984, 1016, 2160` are the only callers | none | COMPANY-2 |
| 5 | A moved item is never followed by number, nor kept in another unit | `inventory-write-invariants.ts:59` and fourteen more readers (A.6) | BATCH-291 adds holds on lots | RESTATE-1 |
| 6 | A later price rule offers every past period | the cutover stands in ADR-0083:132 only | none | BILLED-UNTIL-1 |
| 7 | A clock taken off while it runs holds its person | `0398:777-784`, again at `795-799` | none | CLOCK-OUT-1 |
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
| 19° | "Over the limit" comes before the limit or never | TRADE ran it | none | ENDS-3 |
| 20 | Holding, taking stock, bill rule, limit never come off | `line-stock-edit.ts:134`, `document-match.ts:55` | none | ENDS-3 |
| 21 | Costs over months never join a type that posts | `open-item-posting.ts:252-262` | none | ENDS-3 |
| 22 | A first day without accounts stops every invoice | `0375:204` | **BOOKS-START-1 cures it** for who uses its set | BOOKS-START-1 |
| 23 | No deposit, refund or advance without books | `open-item-capability-executor.ts:3237` | none | HELD-MONEY-1 |
| 24 | A record stays locked after "yes or no" is taken off | `apply/document.ts:72, 530-548` | none | PAPER-LOCK-1 |
| 25 | A customer link not marked at the start never carries a paper | `compiler/src/storage.ts:1639` | none | PAPER-LOCK-1 |
| 26 | Any change ends every waiting yes and every open customer link | `0399:162`, `canonical-model/src/documents.ts:32` | none | LIVE-ON-1 |
| 27 | Sales tax never comes off a type | `patch.ts:857` | none | ENDS-3 |
| 28 | A number card never comes off Today | `patch.ts:1219-1225` | none | ENDS-1 |
| 29 | No stage or action is renamed or ended | `apply/lifecycle.ts:55-60` | none | ENDS-2 |
| 30 | A role never goes; one role for a person in a company | `schemas.ts:4406`, `0118:8` | none | ENDS-2 |
| 31 | Kinds and writers of a work log are fixed | `customization/src/work-log.ts:94` | none | ENDS-1 |
| 32° | A place gets its parent only when it is made | STOCK ran it | none | STOCK-PARTS-1 |
| 33 | The company's clock has no page | `0073:113-120` | none | COMPANY-2 |
| 34° | With a second company the first page is an error | COMPANIES ran it | none | COMPANY-2 |
| 35 | Customize only through a place for stock | `builder.ts:490`, `surface-launcher.ts:347` | none | MENU-PARTS-1 |
| 36 | "Who owes us" ends at 10,000 facts, paid ones too | `open-accounts.ts:189, 540` | none | OPEN-LIST-1 |
| 37 | An arranged form refuses a box that comes or goes | `layout.ts:607` | none | PARTS-1 |
| 38 | Stock never leaves the books; its accounts are for good | record of FIRST-STOCK-1 | none | COST-DAY-1 |

**Door 12 in full.** The check of a release runs in the environment it is for, also when the staff worker does it, and archives what it made. So a real customer meets these rows, more with each release. They explain another riddle: "Tax codes" should leave the menu while empty, but the count includes archived rows (`surface-runtime.ts`, `unusedTaxCodes`, `includeArchived: true`), and those are ours.
- *Who marks.* The check writes with the ordinary runtime login (`P/composed-application-runtime.ts:1138`, `P/customization-service.ts:6684`), so a right on a table would be a right for every fault. **A database function marks, and it decides by itself:** the record was made in this same transaction, by the check's own identity, under a release that has never been live and has neither admission nor evidence. Anything else it refuses. So a record of a person can never be marked, whoever calls.
- *Rows from before* are marked once, by the proof of `verification-leftovers.ts`: every change of the record is by that identity under that release. One that somebody else changed is a real record.
- *What leaves them out.* `archivePredicate` (`P/module-runtime-interpreter.ts:30840`), the one function behind lists, figures and counts, does so **always**, also with "Show archived". The statements beside it need no change, against what stood here before: those that go through a whole type leave archived rows out already (`record-merge-alike.ts:82, 114`, `open-documents-read.ts:90`; READ), and those that begin at an ID never get one of these. The packet's first test names every read that asks for archived rows and does not pass that function, functions of the database included (**NOT CHECKED**).
- *Whoever may read the history* still finds a marked record there. Whether the check also leaves *movements* of stock is **NOT CHECKED**.
**Door 14:** where the old and the new version of a price rule name the same day, the first day of the new version belongs to the new one. **Door 26:** the closed list stands in A.8.

## E. The order of building
48 packets, 4 of them branches that exist. Files, tests and the leaks each closes: `PARTS.json`. The script fails when two packets write one file (or the same marked piece of a large one) and neither waits for the other; **a branch now names its real product files** (`git diff --name-only` against its own base, 78 in BOOKS-PARTS-1, 222 in BATCH-291, 231 in CURRENCY-1, 46 in BOOKS-START-1), and the script reads them again. **What does not wait for each other runs side by side.** All 491 leaks have a packet; none is left. Additive files (`step-catalog.ts`, `refusal-words.ts`, `engine-sources.ts`, change-kind index, test lists, migration numbers) are not listed: they join by `regen-shared`. "Asks" is the owner's question that must be answered before the packet **opens**; it can be built before.

| Step | Packet | Size | A company notices | Waits for | Asks | Doors, leaks, parts | Main risk |
|---|---|---|---|---|---|---|---|
| 0 | BOOKS-PARTS-1 (branch) | large | The 24 buttons of the books leave the company page and come in parts. | BATCH-291 | - | 49 leaks | money: an older company loses a button |
| 0 | BATCH-291 (branch) | large | Approvals in steps, following a number, starts by the clock. | - | - | - | joined and read there |
| 0 | CURRENCY-1 (branch) | large | A home currency for each company, and other currencies. | BOOKS-PARTS-1 | - | - | money |
| 1 | FIT-GATE-1 | small | Nothing. New work can no longer bring clutter to a company with the core alone. | - | - | - | a list that is allowed to grow is no gate: it only shrinks |
| 1 | CLOCK-OUT-1 | small | Whoever is clocked in can always clock out. | - | - | door 7 | rights: it opens only the own open entry of the signed-in person |
| 1 | PROBES-OUT-1 | middle | "Show archived", counts and "Stock by item" hold only what people entered. | CURRENCY-1 | - | door 12 | a real record taken for a test one: the database marks only a record made in this same transaction, by the check, under a release that was never live |
| 1 | COMPANY-2 | middle | A second company takes goods in at once, has its own clock, and the first page opens. | CURRENCY-1 | 1 | doors 4, 33, 34; 3 leaks | stock half set up; a right for "all companies" that reaches the new one unasked: until question 1 is answered only the owner may make or restore a company |
| 1 | ADOPT-1 | large | Older open papers, and payments with money left, enter the books as themselves. A bill from another program comes in also without books. | CURRENCY-1 | 2 | door 1; `owed.opening` | money: a sum booked twice or on a closed day. Half of it is new posting: the kernel’s adopt takes only a paper with an open sum above nothing, before the start is sealed |
| 1 | BOOKS-WORDS-1 | small | Without books no page, review or refusal speaks of books or of an account. | CURRENCY-1 | - | 4 leaks | none to figures: the paper keeps "books had not started" as today, only the sentence goes. Where the booking failed, the sentence stays |
| 2 | BOOKS-START-1 (branch) | large | The books begin in one set of steps, with a rehearsal. | BOOKS-PARTS-1, ADOPT-1, BOOKS-WORDS-1, COMPANY-2 | 2 | door 22; 1 leak | money: opening sums |
| 2 | HELD-MONEY-1 | middle | A company without books can hold a deposit and pay money back. | ADOPT-1, BOOKS-START-1 | 8 | door 23; 1 leak; `owed.held` | money held that nobody sees: it stands on Today while it is held. "No books at all" passes as a paper without an entry; "the booking failed" never. What is held enters the books on their first day, as held money: new posting |
| 2 | INVOICE-ALONE-1 | large | "Invoices" is added alone, with one paper to print, and "Paid" is one button. | CURRENCY-1 | 3, 4 | door 10; 7 leaks | money: a double press must pay once; "Not paid after all" takes it back |
| 2 | MONTH-FILE-1 | middle | "Papers of a month" gives one file for the accountant: the lists and the printed papers of that month. | INVOICE-ALONE-1 | - | `books.outside` | rights: only lists and papers the person may read, each asked anew; a file that leaves something out says so. No tax is worked out: it holds what the papers say |
| 2 | STOCK-ADD-1 | middle | "Add" and "Take off" with a number and nothing else; the text is asked only where a company wants it. | COMPANY-2, BOOKS-START-1 | 5 | door 11; 9 leaks | stock at a wrong place: filled in only while exactly one place lives, under the lock |
| 2 | ALONE-YES-1 | small | A person who works alone can always answer; an approval is not offered while there is one person. | BATCH-291, CURRENCY-1 | 7 | door 8; 2 leaks | rights: the exception ends when a second person can answer, also for a yes not used yet |
| 2 | BILLED-UNTIL-1 | middle | A price rule asks "billed until which day?" and offers nothing before it. A link to a customer added later is enough. | - | - | doors 6, 13 | money: a wrong day leaves time unbilled, so the page says what is not billed by this rule |
| 2 | PAPER-LOCK-1 | small | Taking "yes or no" off unlocks the record; every link to a customer can carry a paper later. | - | - | doors 24, 25 | rights: a decided record must stay locked while another link still decides it |
| 2 | PRESS-ONCE-1 | middle | A plain change of stage is one press with "Take back"; endings stand beside the way. | BATCH-291, BOOKS-START-1 | 6 | 5 leaks | stock and money if an action is wrongly called plain: unknown counts as read |
| 2 | ONE-ANSWER-1 | middle | What has one possible answer is filled in and not asked: company, currency, place, unit, today, the next number. | INVOICE-ALONE-1, COMPANY-2, PARTS-1 | - | door 15; 20 leaks | money: a paper without a currency; so it is filled from the company alone and refused when unknown |
| 2 | PARTS-1 | large | Nothing yet but the list "Add a part". Boxes, choices and words can now belong to a part. | BOOKS-START-1, FIT-GATE-1, COMPANY-2 | 7 | door 37 | a design with everything placed must compile to the same bytes as before; an upgrade that takes or brings something |
| 3 | PARTS-2 | large | A part can be there for one own company or one item, from a day on, and can end while its last things finish. | PARTS-1, BOOKS-START-1, STOCK-ADD-1, COMPANY-2 | later 1 | - | company separation; a check that goes silent |
| 3 | OFFER-1 | small | A part is offered once, at the moment it is needed, to somebody who may add it. | PARTS-2 | - | - | none to figures; an offer that comes twice is a nuisance |
| 3 | MENU-PARTS-1 | middle | The menu holds what the company has. Its own lists stand first. Today is a page like any other. Customize has its own door. | PARTS-1 | - | door 35; 51 leaks | a page somebody needs is not found: its address says to which part it belongs |
| 3 | ITEM-PARTS-1 | middle | A new item asks a name and a price. | PARTS-1 | - | 57 leaks | stock: an item with another policy or numbers keeps its part placed |
| 3 | CONTACT-PARTS-1 | middle | A new customer asks a name and how to reach them. | PARTS-1 | - | 59 leaks | money: a hold that is stored must be told when the part goes. Before PARTS-2 no part that stops an act can be put away, so limit and hold stay where a company has them |
| 3 | STOCK-PARTS-1 | middle | The stock lists show "On hand"; every other figure and the number box come with their part. | PARTS-1, STOCK-ADD-1, ONE-ANSWER-1 | - | door 32; 47 leaks | a company with numbers loses its box: so the box comes back with the data |
| 3 | FILES-SENT-1 | small | "Files" and "Sent" stand where they were added or where there is one. | PARTS-1 | - | 5 leaks | a record with files that shows none |
| 3 | OPEN-LIST-1 | middle | "Who owes us" is a list a company can change; it reads what is open and does not stop after some years. | PARTS-1 | - | door 36; 5 leaks | money: a total that leaves something out must say so |
| 3 | OLD-HOURS-1 | small | Who may clock is linked by the system; hours from before can be entered. | CLOCK-OUT-1 | later 2 | door 18; 3 leaks | wages: the wrong contact of the same name, so it asks when one exists |
| 4 | COST-DAY-1 | large | Cost, and stock in the books, begin on any day, for the goods that lie there. | PARTS-2, STOCK-PARTS-1, BOOKS-START-1 | later 9 | doors 2, 3, 38; 3 leaks | stock and money: a piece counted twice or left out; returns that reach back |
| 4 | RESTATE-1 | large | An item that has stock can be followed by batch or number, or kept in another unit, from a day on. | COST-DAY-1 | later 4 | door 5 | stock: the sum at every place must be the same before and after, value unchanged |
| 4 | BOOKING-GROWS-1 | large | Hand-over joins a booking that exists, what is out comes in with its true day, a booking can end, and a driver has an own right. | PARTS-2 | later 3, later 6 | door 9; 3 leaks | bookings: a thing left out with no way back; rights on the day of the change |
| 4 | RULE-NEXT-1 | large | A price rule and a bill button can grow and end from a day on. | BILLED-UNTIL-1, PARTS-2 | - | door 14 | money: a day charged twice or never where two versions meet |
| 4 | LIVE-ON-1 | middle | A waiting yes and a customer's open link outlive a change that does not touch them. | ALONE-YES-1, PAPER-LOCK-1 | later 5 | door 26 | rights: compared by what they cover, not by the number of the version; any doubt ends them |
| 4 | ENDS-1 | middle | A field, a choice, a link, a list of lines, a type, a card or the kinds of a work log can be put away, and come back with their data. | PARTS-2, ONE-ANSWER-1 | - | doors 16, 17, 28, 31 | a rule, paper or report that still reads it: named first, and it goes in the same yes or nothing goes |
| 4 | ENDS-2 | middle | A stage, an action or a role can be put away; the ticks of a part that goes are taken from the roles in the same yes. | ENDS-1, PRESS-ONCE-1 | later 7 | doors 29, 30 | rights: nobody gains one by an ending; a record in a stage that ends must still get out of it |
| 4 | ENDS-3 | large | Holding goods, taking stock, the rule for a bill, the credit limit, sales tax and costs over months can end, or join a type that is there. | ENDS-1, COST-DAY-1, HELD-MONEY-1 | - | doors 19, 20, 21, 27 | money, stock, tax: what is open is asked under the lock, by name and number |
| 5 | PRICE-FORM-1 | small | A first price asks what, how often, from when and on which invoice. | PARTS-1 | - | 13 leaks | a part a live rule uses must stay shown |
| 5 | CUSTOMIZE-LINES-1 | middle | Customize begins with one question and shows one form at a time. | PARTS-1, ONE-ANSWER-1, PRICE-FORM-1 | - | 61 leaks | a form that is not found: the search and the assistant open each |
| 5 | ROLE-WORDS-1 | middle | A role is made of what the company has: "looks at" and "works with", in its own words. No role is shipped. | PARTS-1, ALONE-YES-1 | later 8 | 14 leaks | rights: a line that holds one right too many; the approver still reads the exact list |
| 5 | ASSIST-PARTS-1 | middle | The assistant knows what the company has, uses its one currency, and offers a part once. | PARTS-2, OFFER-1 | - | 40 leaks | money in the wrong currency: only when exactly one is in use, always on the card |
| 5 | TAX-ONE-1 | middle | One place for sales tax, there when it is added. | CONTACT-PARTS-1, ITEM-PARTS-1, ENDS-3 | - | 5 leaks | money: codes typed in the dead list are named once |
| 5 | LIST-TOOLS-1 | small | Lists have few columns, can be arranged, and show a tool when there is something to use it on. | MENU-PARTS-1 | - | 5 leaks | none to figures |
| 5 | SET-ASKS-1 | middle | The ready-made set asks three questions, begins with selling, by quantity, and ticks nothing beforehand. | INVOICE-ALONE-1, COST-DAY-1, PARTS-2 | - | 19 leaks | stock without a cost: safe only once cost can begin later |
| 5 | JOB-COST-1 | large | What a job cost, planned beside actual, and made goods at cost, also without books here. | COST-DAY-1 | - | `cost.job`, `cost.plan`, `cost.making` | money: a cost counted twice, once kept with the movement and once posted: the movement says which |
| 5 | RETURNABLES-1 | middle | Crates, bottles or keys a customer keeps are counted out and back. | BOOKING-GROWS-1 | - | `booking.returnables` | stock: counted things are not booked things; no figure of stock changes unless goods are linked |
| 5 | METER-PRICE-1 | middle | A price by use: so much free, the rest at a price. | RULE-NEXT-1 | - | `price.meter` | money: a reading billed twice, or a meter that was changed |
| 5 | STATEMENT-FILE-1 | small | The account statement of a customer is a paper a company can lay out, print and send. | OPEN-LIST-1 | - | `owed.statement` | money: it reads what the page reads, in one reader |

**What can start on main today:** FIT-GATE-1, CLOCK-OUT-1, BILLED-UNTIL-1, PAPER-LOCK-1. The branches changed this: BATCH-291 and CURRENCY-1 write the interpreter, the start of the server and the money executor, so PROBES-OUT-1, COMPANY-2, ADOPT-1 and BOOKS-WORDS-1 begin, all four at once, when CURRENCY-1 is on main (BATCH-291 and BOOKS-PARTS-1 go before it). Step 3 is seven lanes beside PARTS-2. The longest chain is 11 packets (RAN).

**Step 1, what a builder would have asked, answered**
| Packet | Answer |
|---|---|
| FIT-GATE-1 | *Where do the words come from?* Not from `PARTS.json`, which holds 632 and cuts some off. Once, by a script, from the 869 rows of `shows` in fifteen reports into `test/helpers/part-words.json`, which goes to main: 902 phrases, 845 of them of one part only (RAN). *Which prove something?* The 790 of more than one word, and of the single ones only those the packet lists by hand ("Warehouse", "Tracking", "Reservation"). "Name", "Number", "Unit", "State" prove nothing. *What does it read?* A company with the core alone: every page, right, choice, column, paper, import, address and the whole call to the assistant. What it finds is its baseline, which may only shrink, as `general-blocks.baseline.json`. From PARTS-1 on the words come from the register |
| CLOCK-OUT-1 | *What if clock and rules are both gone?* The entry names the release it was begun under (`release_id`, `0133_time_entries.sql`). For the own-entry way the function takes button and rules from the live release, and where that has none, from that one: neither `0398:777` nor `:795` can refuse then. *What is kept?* Company, record, day and calendar stand in the entry. *And questions, breaks?* Nothing is asked; a break that runs ends in the same second; the entry says "ended after the clock was taken off". Still asked: a person, the own entry, its revision |
| PROBES-OUT-1 | *Who may mark, and which reads?* Section D, door 12 |
| COMPANY-2 | *Which login, what order, who may?* A.10. The form asks name and town; the town is filled in with that of the first company |
| ADOPT-1 | *What does the kernel have?* `adopt` for a paper with an open sum above nothing, before the start is sealed (`0155:536-565`). *What is new posting?* A payment with money left. A paper that is paid enters nothing: it stays as it is. *Without books?* The mode `create` (`0155:614` asks for a first day) also ends as "books had not started", and the bill is open and can be paid. *Which account?* A choice in the review, "Opening balances" proposed; it opens after question 2 |
| BOOKS-WORDS-1 | *Which words?* The four sentences of its leaks. The reason is kept with the paper as today; it is only not said in a company where no first day was ever set. "The booking failed" is said always |

**Critical, one full run and one read each:** ADOPT-1, HELD-MONEY-1, COMPANY-2, PROBES-OUT-1, STOCK-ADD-1, BILLED-UNTIL-1, PARTS-2, COST-DAY-1, RESTATE-1, BOOKING-GROWS-1, RULE-NEXT-1, LIVE-ON-1, ENDS-2, ENDS-3, JOB-COST-1, METER-PRICE-1, and the rights in ALONE-YES-1 and ROLE-WORDS-1. The others get their own tests.
**What must not be done out of order.** The ready-made set may start with selling by quantity (SET-ASKS-1) only after COST-DAY-1, or every small shop walks into door 3. The question before the first count goes only with COST-DAY-1: hidden alone, a company would lose its choice unseen. "Files" and "Sent" leave a page only with their rule for records that have one. A part that stops an act is not put away before PARTS-2.
**Ending is one way, in three packets:** ENDS-1 builds it on a field, a type, a card and a log; ENDS-2 uses it on stages, actions and roles; ENDS-3 on stock, limit, tax and postings. They are cut by *kind of declaration*, never by engine or document type.
**A month's papers (MONTH-FILE-1)** is a general block: "these saved lists and the papers in them, for these days, as one file". It names no document type; "Papers of a month" is a ready-made set of it. It says what the papers say and works out no tax.
**From the top end, not built here** (no part of "fit", each with its number in the lane's report): 32 roles, 4 flows in the stock lists, 100 MB of files, 25 records in one look at "Ready to bill", 60,000 characters for the assistant's list, one work plan of 2,000 pieces. Of them only the assistant's cliff (all fields go at once at 51 types, RAN by ASSIST) belongs into a packet above: ASSIST-PARTS-1.

## F. Decided here, without the owner
Each follows from a rule that stands, or is a matter of building. What was access or money and stood here before is now a question: a waiting yes and a link that live on, the own hours, money straight to the bank, the written reason, selling below zero.
1. A new company starts with Today and Customers, and one question. *(23 December: a part that is not added does not exist.)* We ship no role "Mechanic/Driver" *(RULE ZERO: no trade)*; companies that gave it keep it.
2. Customers, items and invoices number themselves; a company can choose its own series. The day, the one currency, the one place and the unit "piece" are filled in and stored, never left empty.
3. With one company nobody is asked who owns a record type; it belongs to that company. Sharing later is a clear yes. "Sent" is a part. Older papers read "not recorded", never "not sent".
4. The old list "Tax codes" and "Default tax code" go: nothing reads them (READ by COMPANIES in all sources). Prices and costs in USD and EUR come with "Other currencies".
5. Companies that exist keep everything, and get nothing they did not ask for; tidying is offered once.
6. The assistant uses the one currency in use, and always shows it on the card. A new part is not in the hands of an AI employee until somebody gives it.
7. A price rule that meets running records bills nothing before "billed until"; nobody says a day: from the next period. One that ends charges to the end of what is out under it, unless a person says otherwise on the record.
8. What is out already may be entered with any past day, only by who may correct hand-overs, with a reason. Old bookings, papers and hours stay readable to those who could read them. The system makes the contact and the link of a person who may clock, in the yes that lets them; it asks when that name exists.
9. Several currencies on one price rule, a numbered piece with its own cost, and different limits in two companies are **not** built until a company asks.
10. Until a question is answered, what stands today stays: the reason is asked, the yes is asked, selling below zero is refused, every change ends a waiting yes, only the owner makes a company.

**Not asked now, because nothing here waits for it:** automations in the real sign-in (closed by the decision of 23 December), the assistant for people who do not change the application (it costs money), room for files (money), charts of accounts for other countries, looking into several companies with one question. Each stands in its lane's report with a recommendation.
**Which question holds up which packet** stands in the table of E (column "Asks"; the script fails on a question nobody asks, and on a packet of the first two steps that waits for a later one). Later question 9 holds back only taking stock OUT of the books (door 38); the rest of COST-DAY-1 opens without it. Later question 10 holds up nothing: `stock.below-zero` has no packet until the owner says yes. Later question 11: no packet is written until the accountant has answered.

## G. Where the lanes disagree, and what holds
Of 197 rows that fifteen lanes call "always there" as a menu, field, column, button or page, 183 are on the measured screens. The other 14, opened one by one: six are there under slightly other words, three come only once a type counts what customers owe (`surface-runtime.ts:23111-23120`), four are choices of Customize, one is a tick box that SEEN does not count. Where two lanes counted differently, SEEN holds: 19 places in the menu, 24 buttons of the books and "Archive", 125 rights on an empty role form (PEOPLE counted 124; why is NOT CHECKED), 235 with the set. Invoices without books "work today" (OWED) and "need 99 clicks of buying and stock" (SEEN): both, the engine can and no owner reaches it alone (door 10). "From location" with 8 is a wrong preview; the press is refused (door 11).

| Disagreement | What holds, and why |
|---|---|
| Closing inside "Books" (BOOKS-PARTS-1) or apart (BOOKS) | Apart: a shop whose accountant closes the year has no use for it. Same for deposits and "Bank" |
| "What was open on the day you begin": part of the books (the first design), or a wish of A and B who have none (OWED) | Its own part, `owed.opening`. It needs invoices; books are `better` |
| Selling below zero: refused for good (the first design), or a choice of a small shop (STOCK) | The owner decides, later question 10. Refused until then |
| A deposit *needs* books (OWED), "wants" books (OWED section 9, BOOKS) | `better`, if question 8 is answered with yes. Until then `with` |
| A whole day needs a clock on jobs (WORK today), should stand alone (WORK, choir) | Alone |
| Credit limit needs lines that take stock (TRADE) | It needs invoices: a kennel without stock may have one |
| A price on the item needs stock (TRADE) | It needs items; a cleaner's service has a price |
| Bills from suppliers for B: "needs" (brief: "order more"), "never" (SEEN) | "Only some people" (OWED): a shop pays its supplier |
| Taking off: "refuse while open" (STOCK, OWED, BOOKS), "ending" (BOOKING, WORK), "stops working" (RECORDS, TRADE) | One rule, A.5: ending, then it does not work |
| Beginning the books with older bills: a dead end (OWED), or never offered (BOOKS-START-1) | Both: by hand it is a dead end on main; the new set holds itself back until ADOPT-1 |

## H. What I did not check
Everything a lane or the reader marks `RAN` I took as run, except where this note says what I opened. Not run by me: the application, any test of the project, any branch. Not checked: movements left by the release check; functions of the database that read archived rows (door 12); how long the wider compile step takes, and what the shared lock costs when many people press at once; whether every sentence of a refusal on main can say its part; pages on a phone; the installation of a real customer. The files of a branch are those of the commit named in `PARTS.json`; the script says when a branch has moved on.

## I. After the read
The read (`claude/fit-read`, ACCEPT WITH CHANGES) is right in all nine musts. I opened the code it names for each; none fell away. Three of its cures are made smaller (1, 2, 5), and one finding of this design about door 12 was wrong.

| Must | Cured in |
|---|---|
| 1. No row | A.4: no row is not there, for every company and item; the release switch writes the rows. No lock for the environment: with this meaning a company made at the same moment is right either way |
| 2. A part put away stops people unseen | A.3: conditions belong to the part; built-in checks ask. No interim rule for CONTACT-PARTS-1: what stops an act cannot be put away before PARTS-2 |
| 3. Who writes "ended" | A.5: every ending is a row; `finishes`; the gateway refuses the start; `ended` is worked out |
| 4. A company's part closes only boxes | A.4, "Who asks it"; `closedBy` in `PARTS.json`; the files of PARTS-2 |
| 5. Nobody fills a value | A.3, `filledFor`; a stored thing that sends the same value passes, another is refused by name |
| 6. Twelve readers of the mode | A.6, `item_followed` and the rules of the day; the files of RESTATE-1 |
| 7. A company set up by an ordinary save | A.10, `company_set_up`; the interpreter in COMPANY-2 |
| 8. A login that cannot mark | D, door 12: the database decides, not the login |
| 9. An upgrade gives every new part | A.9: only what is active; the proof goes both ways and counts boxes |

| Should | Done in |
|---|---|
| Adding says what comes back; a 0 the second time | A.5, "Adding"; `trade.credit` in `PARTS.json` |
| Ticks of a part that is gone | A.2, "Rights": ENDS-2 takes them |
| Rows and a rollback | A.5, "A release that is rolled back" |
| The mark of the 73 | A.4, settled and checked by the script |
| "What do you do?" is an ordinary set | A.7, last point |
| "No right without a yes" against the own hours | later question 2 |
| Door 1: half is new posting; door 5; door 9 | E, step 1; A.6; BOOKING-GROWS-1 waits for PARTS-2, which has the ending |
| Doors 14 and 26 | D, last lines; A.8, the closed list |
| Files of the four branches, waits | E, and `files`, `base`, `head` in `PARTS.json`; the script compares |
| Holds on lots in BATCH-291 | A.6 |
| The words of FIT-GATE-1 | E, step 1 |
| ENDS-1 and ADOPT-1 cut | E: ENDS-1, 2, 3; ADOPT-1, HELD-MONEY-1, BOOKS-WORDS-1. BOOKS-WORDS-1 cannot go tomorrow: its sentence stands in a file CURRENCY-1 writes |
| A figure of its own for INVOICE-ALONE-1 | C: 9 pages, 14 clicks |
| The 14 missing parts, the month's papers | B, last lines; MONTH-FILE-1 |
| The lost wish | `owed.opening`; ADOPT-1 brings such a bill in without books |
| 12 lines, tax for B, "ahead" | B; C; `owed.ahead` says "to a supplier" |
| Hidden decisions; one decision a question; two yeses for the old bills; what is on hold stays | the questions; Noor's third year; later question 1 |
| New rules of the script | J. *Not done:* a script cannot see whether a question holds two decisions; I read them for that |

## J. The check
Twenty-three faults put into a copy one by one each make it fail (RAN): the eight of before, and fifteen for the new rules: a branch that does not name one of its files; a branch and a packet that write one file without an order; a part of one company with a button and no word how it is closed, or no word what finishes; a refusal without its condition, a condition that does not say how long it holds; a missing part without packet, branch or reason, one whose packet does not give it, one whose branch is not there; a mark that main does not know; a width that is none; a packet that claims a door of another; a question nobody asks; a later question in the first two steps; a ninth question. `scripts/check-records.sh` did not run here: the packages are not installed.
`node docs/design-notes/fit/check-parts.mjs`, on the last state (RAN):
```text
155 parts from 317, 491 leaks, 38 doors, 48 packets (4 are branches that exist)
|  | A | B | C | D | E | F | G | H |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Parts it has | 4 | 10 | 39 | 76 | 91 | 86 | 144 | 10 |
| Parts it may want later | 33 | 50 | 73 | 54 | 26 | 47 | 0 | 142 |
| It needs and we lack | 1 | 1 | 1 | 4 | 2 | 5 | 9 | 3 |
| menu: 19 today | 2 | 5 | 4 | 6 | 17 | 10 | 18 | 5 |
| menu, set: 9 today | 1 | 3 | 6 | 6 | 7 | 7 | 7 | 2 |
| item: 16 today | 0 | 6 | 4 | 5 | 15 | 4 | 15 | 6 |
| customer: 10 today | 2 | 2 | 3 | 6 | 8 | 3 | 8 | 2 |
| invoice: 6 today | 4 | 4 | 4 | 4 | 5 | 4 | 5 | 4 |
| First page: lines that parts bring | 1 | 2 | 3 | 8 | 7 | 5 | 12 | 2 |
| Most lines “Add a part” shows in one area | 7 | 12 | 12 | 9 | 6 | 9 | 3 | 12 |
Walk A, first invoice issued and paid (SEEN, shortest way): pages 102 -> 6, clicks 121 -> 9, values 16 -> 4, yes 9 -> 3
Walk A, with INVOICE-ALONE-1 alone, the same before Today asks, before Customize has a door and before one answer is filled in: pages 102 -> 9, clicks 121 -> 14, values 16 -> 5, yes 9 -> 3
Walk B, put in 10, sell 2, see 8 (SEEN, blank company, by corrections): pages 10 -> 5, clicks 19 -> 6, values 13 -> 4, yes 2 -> 2
Walk B, one item followed by batch after a month (SEEN: with the way round): pages 24 -> 3, clicks 33 -> 4, values 15 -> 2, yes 2 -> 1
The longest chain of packets is 11
Never goes, whatever part is put away: paper.decide, books.close, stock.core, stock.below-zero, stock.closed-days, booking.core, raise.core
Can start on main alone: FIT-GATE-1, CLOCK-OUT-1, BILLED-UNTIL-1, PAPER-LOCK-1
PASSED
```
