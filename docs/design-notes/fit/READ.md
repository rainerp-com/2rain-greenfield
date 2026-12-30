VERDICT: ACCEPT WITH CHANGES

One independent read of `docs/design-notes/fit/WHOLE.md` and `PARTS.json` at e51f88839e (`origin/claude/fit-whole`), against main 412a72fd20 and `packet/BOOKS-PARTS-1` at 47254d6ee0. `READ` = I opened that code. `RAN` = I ran a command or a script over the files. I started no application and no project test. Names and numbers in the stories are invented.

**In short.** Widening the one register is right, and RULE ZERO holds. But section A contradicts itself in four places (musts 1 to 4): built as written, a company meets parts it never added, and a hold stops people who can no longer see it. These are cures of the text, before PARTS-1 and PARTS-2 begin. In step 1, COMPANY-2 (must 7) and PROBES-OUT-1 (must 8) need a cure before they start. CLOCK-OUT-1 can start tomorrow.

## Musts

### 1. "No row at all means every company has it" opens parts nobody added (A.4 rule 1 against A.5; READ)
- **Where.** A.4 rule 1. The table it replaces says the opposite: `0306_shop_stock.sql:5-7, 83-89` (no row is no), and so does `stock_tracking_enabled` in `0244_stock_tracking_switch.sql`.
- **It contradicts A.5:** "until the start act is done the part has no `begun` row, so the only thing to be seen of it is Finish adding". By rule 1 no row means that everybody has it, start day or not.
- **Story.** Tidewater Kites is one company and never switched batches on. The upgrade places every part (A.9) and there is no row to carry over. `part_here(lots, Tidewater, any item)` answers yes, and the next receipt asks for a batch number for all 60 items. In the same way "cost from Monday" is there on Friday, before anybody has said a cost.
- **Second fault: two requests at once.** Ana adds Harbour Kites while Ben gives Tidewater the credit limit. Ana's transaction sees no row and writes none. Ben's sees one company and writes one row. Harbour has no row, and nobody was asked. No lock is named.
- **Smallest cure.** One meaning: no row is not there, also for a customer with one company. The release switch writes the rows for the companies that are there, in its own transaction; it does so for the credit limit already (`release-activation-service.ts:1016`, `beginCreditLimits`). A part with `begins` gets its row from the start act alone. For a width with an item, a row without an item never means "all items". Adding a company and writing a first row take one lock for the environment.

### 2. A part put away goes on stopping people, unseen (A.3 against A.4 and A.5; READ)
- **Where.** A.3: an engine "never asks whether a part is there: it reads a value or `without`", and "reads its own columns as now". A.5: "a part that is put away stops working", and what was typed stays in the column. Both cannot hold.
- **Code.** `withoutUnplaced` retires operations, queries and pages (`packages/compiler/src/unplaced.ts`, `LISTS`), never a condition inside an operation that stays. `creditLimitRules` (`credit-exposure.ts:50`) finds the rule there, and `readCustomerLimit` reads limit and hold from the column. The built-in Confirm reads both with no rule at all (`settlement-capability-executor.ts:1751`).
- **Story.** Harbour Kites puts the limit away; Birch Hall is on hold. The boxes and "Release credit hold" are gone. The next order says "This customer is on credit hold", and no button can release it.
- **The order makes it certain.** CONTACT-PARTS-1 (step 3) takes the boxes away; ENDS-1 (step 4), which ends the rule, comes later.
- **Smallest cure.** Two sentences in A.3. A part that only fills in a value: the engine reads the value or `without`. A part that stops or changes an act: the compiler takes its condition out of the release (width: customer), or the act asks `part_here` under its lock (company, item). The part names those conditions in a field. Until ENDS-1 is there, CONTACT-PARTS-1 leaves limit and hold on the page wherever a value stands or a rule reads them.

### 3. "Ending" has nobody who writes it and nowhere to stand (A.5, A.4 rule 3; READ)
- **Where.** The states stand in `part_rows`, but 121 of the 154 parts (48 for the customer, 73 held by their own declaration) have no row by A.4. For those the design knows only "placed" or "not placed", and what is not placed is retired at the next release, with its last button.
- **Nobody writes `ended`.** Rule 3 allows a row only from the act that begins or ends the part. The last return is an ordinary press of the booking engine. "Then its buttons are gone" would also need a new release, and a release needs a person's yes.
- **Story.** Noor ends lending with two stands out. If the ID leaves the design, "Take back" is retired and two stands never come in. If it stays, "Lend" goes on working. And between the count ("nothing open: ended at once") and the switch, Kim lends a third.
- **Smallest cure.** Every ending is a row, whatever the width. The part says which of its acts START something and which FINISH; while it is ending the gateway refuses the first and lets the second through, in the act's transaction. `open` is counted again under the lock of the release switch. `ended` is not written but worked out: ending, and `open` is empty. The buttons leave with the next release anybody publishes; until then they say "this has ended".

### 4. The width "own company" hides boxes, but 23 of its 29 parts are buttons, menus and pages (A.4; RAN, READ)
- **Where.** A.4 has rows read "as more hidden fields in the place that hides fields from roles". `serving-gateways.ts:655` is only the reading of approval requests. The press road refuses a hidden FIELD in the input and nothing else (`semantic-operation-gateway.ts:8616`). An operation, query, page or menu place cannot be taken away for one company there.
- **Counted from `PARTS.json`:** 23 of the 29 bring a button, menu, page or report, among them books, bank, stock, counts, cost and sales tax.
- **Story.** Tidewater adds its books. Harbour, in the same release, gets the menu "Books", and Kim, who has the right for all companies, closes a month in Harbour, which keeps its books elsewhere.
- **Smallest cure.** Rows close operations, queries and pages by their IDs as well as fields. The press asks in the company of the record, in the act's transaction; the menu and the page ask once for a request. PARTS-2 needs `semantic-operation-gateway.ts` and the query gateway in its files, and, for its own test with a limit, `credit-limit-fact.ts`, `credit-limit-kept.ts` and `settlement-capability-executor.ts`.

### 5. "Written by the engine" has no engine on the ordinary roads (A.3, `filled`; PARTS-1, ITEM-PARTS-1; READ)
- **Where.** An item is saved by the ordinary create, and no engine takes part. Its number, name and unit are required (RAN over `app.authored.json`). `module-runtime-interpreter.ts:18839` refuses a row without them, whatever the operation asks. A value for a box that was taken out is refused too (`MODULE_FIELD_UNSUPPORTED`, `:31690`).
- **Story.** Kiln House takes the unit away. The form asks a name and a price, and "New item" is refused. Its file import, its own button and its nightly workflow, which still send "piece", are refused for the opposite reason, at night, with nobody there.
- **Smallest cure.** One place fills: the interpreter's create, which form, import, button, assistant and workflow all pass. The release carries the filler of each such field. A stored button, import or workflow that names the field is on the plan's list as rules and papers are. PARTS-1 gets `module-runtime-interpreter.ts` and `record-file-import.ts`.

### 6. Batches in one company: twelve readers of the item's mode are in no packet (hard case 1, RESTATE-1; READ, RAN)
- **Where.** The mode is ONE field on the item all companies share. The kernel refuses a movement without a number wherever the item is posted (`inventory-posting-service.ts:6488, 6595`) and compares the mode with any one movement of ANY company (`:6548`). The packets name the kernel, `inventory-write-invariants.ts`, `record-merge-carry.ts` and `stock-tracking-screens.ts`.
- **Not named:** `document-stock-custody.ts:341`, `fulfillment-lifecycle.ts:992`, `incoming-numbers.ts:37`, `opened-records.ts:1153`, `direct-delivery.ts:191`, `line-put-back.ts:490`, `line-stock-draft.ts:385, 1102`, `line-stock-hold.ts:337`, `press-steps.ts:753`, `stock-numbers-read.ts:333`, `surface-runtime.ts:4514` (web).
- **Story.** From Monday Rose candle goes by batch in Tidewater. In Harbour the kernel is cured, yet a receipt is refused: "This item goes into stock with a lot number; 1 line has none."
- **Two cases have no rule.** A candle sold on Friday comes back on Tuesday: its slip has no number. A count was opened on Friday for 14 without numbers.
- **Smallest cure.** One function answers the mode for company, item and day, and all of these ask it. Add two rules: what left before the day asks for its number when it comes back, and an open count of that item is named and must be posted or dropped before the start. RESTATE-1 gets the files.

### 7. Adding a company is an ordinary save, so nothing sets the company up (COMPANY-2, A.4 rule 2; READ)
- **Where.** `legal_entity_create` is a plain create with no confirmation (RAN over `app.authored.json`): whatever road calls it saves a company and nothing more. COMPANY-2 names `composed-application-runtime.ts`, which is the start of the server. `provision_inventory_scope` is taken from everybody (`0015:504-526`) and is called there by the installer's login.
- **Story.** Ana presses New under Companies, or restores an archived one. No step "add a company" ran: no stock row, no clock, no part rows. By rule 2 the credit limit is then not there, and Harbour sells to Birch Hall over its limit without a word.
- **Smallest cure.** The set-up hangs on the write itself, for every road: one database function, called in the transaction of the create, which writes stock, clock and part rows and asks who may make a company. The plain create is refused without it. Add the interpreter to the packet, and say what a company is told whose parts nobody has chosen yet.

### 8. PROBES-OUT-1 rests on a login that is not used there (door 12; READ)
- **Where.** The risk line says "only the verifier's own login may mark one, in the transaction that makes it". The check writes with the ordinary runtime login: `composed-application-runtime.ts:1138` and `customization-service.ts:6684` both hand over `runtimePool`. The separate verifier login has another connection, so it cannot be in that transaction.
- **Story.** The builder gives the runtime login the right to write the table. From then on a fault, or a stolen session, can mark invoice INV-000212, and it is gone from every list "always, also with Show archived".
- **Smallest cure.** A database function marks only a record made in this same transaction, under a release that has never been live and has no admission, and never one that has been changed by somebody else (`verification-leftovers.ts` has that proof). Whoever may read the history can still find a marked record.

### 9. The upgrade gives every company every new part (A.9; READ)
- **Where.** "An upgrade places every part that is new in the register, in every design that is there."
- **Two different things are called new.** An old page that a part now takes in must be placed, or it is lost. A part we have only just built was never there, and placing it breaks the owner's rule of 23 December for every company that exists.
- **The proof does not see it.** It asks whether something was lost, never whether something came. And its first half compares only operations, queries and pages (`placed-things.ts`, `DECLARED`, `unplacedIn`), so it does not see a lost BOX.
- **Story.** In March we ship "Customers pay online". Noor, there since January, finds it on every invoice.
- **Smallest cure.** Place a part only where the live release has something active that the part names. The proof compares both ways and counts fields too: nothing gone, nothing new.

## Shoulds
**Point 1, the mechanism**
- Say again what comes back: "added again, all of it stands there again" also puts 3 customers on hold again. The plan of adding should read the same numbers as the plan of taking off.
- `credit_limit_begin` empties a 0 once, for good (`0302_credit_limit_closed.sql:84-112`). So "a 0 typed before becomes empty, once" is untrue at the second adding: a 0 means "nothing on credit" then.
- A.2 keeps a ticked right although its part is gone; A.5 says rights never come back by themselves. `applyEnginePart` writes no right, so a role has the act again on the day the part returns. Name the packet that takes the ticks away.
- Say what happens to `part_rows` when a release is rolled back.
- 73 parts need a mark in the design for the upgrade; the design itself says NOT CHECKED. Settle it before PARTS-1 is given out, not in it.

**Point 2, RULE ZERO and the owner's limits**
- "What do you do?" / "I have goods in a shop" must be an ordinary ready-made set a company can open, change and copy, found by words. A list of businesses in code would be an edition. Say so in A.7 or SET-ASKS-1.
- "No right comes without a yes" and decision F.20 (a person sees the own hours without the right) do not agree. See point 6.

**Point 3, the doors**
- Door 1: `adopt` takes in only a positive open sum (`0155:563`), before the start is sealed, against "opening balances". Paid papers, payments with money left and deposits have no kernel at all, so half of ADOPT-1 is new posting. Say so in the packet.
- Door 5: see must 6. Door 9: true, but its cure needs must 3 first.
- Door 14: say which day belongs to the old version when both name the same one: the first day of the new belongs to the new.
- Door 26: "compared by what they cover" needs its list: action, record as read, amount, approver and steps, the rights asked, the paper's bytes. Without the list a builder decides what a yes means.

**Point 4, the order**
- **The check of shared files is blind to the branches.** The four branch packets have `"files": []`, so "none waits for a branch" was never tested. RAN, lines added: CURRENCY-1 writes 178 in `open-item-capability-executor.ts` (ADOPT-1) and 122 in `composed-application-runtime.ts` (COMPANY-2); BATCH-291 writes 128 in `module-runtime-interpreter.ts` (PROBES-OUT-1) and 70 in `inventory-posting-service.ts` (STOCK-ADD-1, PARTS-2, RESTATE-1). Fill in the files; let ADOPT-1 name CURRENCY-1, and STOCK-ADD-1 name BATCH-291.
- BATCH-291 also brings holds on lots (`0416_stock_holds.sql`), one more reader of batches. RESTATE-1 must know it.
- **FIT-GATE-1 cannot read its words from `PARTS.json`:** 631 of 841 stand there, 102 of them cut off at about 70 letters (RAN), and the file is not on main. It also needs a list of ordinary words that prove nothing ("Name", "Number", "Unit"). Take the words from the sixteen reports.
- ENDS-1 is too big for one lane: ten doors and twelve files, over money, stock, tax and roles. Cut it now: (a) field, type, card, log; (b) stage, action, role; (c) stock, limit, tax, posting.
- ADOPT-1 is three packets: older papers; money held and paid back without books; no word of books where there are none. The last touches no money and could go tomorrow.
- INVOICE-ALONE-1 cannot reach the walk "6 pages, 9 clicks": its first line, asking on Today, is built by PARTS-2, and the filled-in currency by ONE-ANSWER-1. Give it a figure of its own.

**Which of step 1 a builder could start tomorrow**
| Packet | Start? | What they would have to ask |
|---|---|---|
| CLOCK-OUT-1 | yes | What is kept when the rules and the block are gone too: `time_apply` also refuses at `0398:795-799`, so the way out must need neither |
| FIT-GATE-1 | after one answer | Where the words come from (above) |
| PROBES-OUT-1 | after must 8 | Which reads in SQL are meant: the packet says it "lists each" and names none |
| COMPANY-2 | after must 7 | Which login sets up stock; who may add a company until question 7 is answered |
| ADOPT-1 | the third part only | Questions 1 and 2, and whether CURRENCY-1 comes first |

**Point 5, the list and the figures**
- **The sample:** 20 of 154 by Python `random.seed(20261230)`, `random.sample` over the IDs in file order (RAN): books.core, plan.core, time.correct, companies.between, owed.credits, booking.change, time.day, time.clock, paper.email, books.rules, stock.other-numbers, time.breaks, assist.employees, trade.own-price, money.currencies, stock.codes, cost.making, stock.papers, booking.exchange, cost.plan. 19 are followed back without a loss.
- **One wish was lost:** `OWED:owed.opening` ("what was open on the day you begin") is "later" for A and B and "needs" for H. It went into `books.core`, which A and B never have. A shop that starts with 12 unpaid bills from its old program and wants no books cannot bring them in: the kernel asks for a first day of the books (`0155`, `ledger.booksNotStarted`). Give it a part of its own that needs `owed.invoices`.
- **What A and B lack has no packet.** `books.outside` (a month of papers for the accountant) is "missing" for A, B, C, D and H, and the brief says A keeps its books in the accountant's program. It stands in no packet and not under "not built here". The same question for the other 13 parts marked "missing" (RAN): name the packet, the branch or the reason for each.
- "At most 12 lines, nothing anywhere shows more" holds for A to H only. Over 20,000 drawn companies the most was 14, in "Own lists and rules" (RAN).
- B is counted without sales tax ("later"). A shop that charges it from the first sale meets one more menu place and one more box; say so beside the table.
- **A business that is none of A to H:** a language school with 8 teachers, courses with places, deposits, whole days clocked, a calendar. It ends with 16 parts and no goods, cost or books (RAN), which is fair. Its course fee paid ahead fits only "Deposits held", which waits for question 2. "Ahead" sounds right and is money paid to a SUPPLIER; name it so.

**Point 6, the first 40 lines**
- "To send a first bill a cleaner must first set up buying and stock: 121 clicks and 9 yeses" is not exact: SEEN counts 99 and 6 for the setting up, and 121 and 9 with the invoice made and paid.
- "Three unpaid bills come in with one yes": BOOKS-START-1 needs two, one for the part and one for the start, and its record says why.
- "It has none of this until she says so" is true only with must 1 cured.
- Question 3 says "one press", then "is still read first". Say it plainly: "Done" is one press; "Paid" and "Book" are one press and one yes.
- Question 6 should say that what is on hold stays on hold when the part comes back.
- **Decisions in section F that are the owner's,** because they are access or money:
  - F.13: a waiting yes and a customer's link live on after a change. Today every change ends them.
  - F.20: a person sees the own hours without having the right.
  - F.14: money received goes to the bank account. For the accountant, with question 1.
  - F.7: the written reason for a stock correction is no longer asked of everybody.
  With eight questions as the limit, F.13 and F.20 fit into question 7, F.14 into question 1, F.7 into question 3.

## What I checked and found right
- **The check passes** on the sixteen reports: 154 from 317, 491 leaks, 38 doors, 38 packets (RAN). The widths add up: 48, 73, 29 and 4 (RAN).
- **The base carries what is said of it:** the design is compiled whole and then retired as the last step (`compiler.ts` on the branch); page, press, menu, search and assistant meet that one wall. The seven limits in A.1 are true for the six I opened (all but 6).
- **RULE ZERO:** no hide switch, no second simple engine, no part keyed to a trade or a document type. `part_rows` is a list of acts done, not a page of ticks, once must 1 is cured.
- **The credit limit away and back:** the values survive, and the customer's lock is taken before anything is read (`credit-limit-fact.ts`), so two orders at once count each other.
- **A move between own companies:** both halves are written under one lock in a fixed order (`0384`, `stock_company_move_begin`); an arrival that asks for a number can hang on it.
- **Doors, finding true (READ):**
  - 1: `open-item-capability-executor.ts:943`; the kernel's `adopt` is at `0155:536`
  - 2: `0414:119`
  - 3: `apply/line-stock.ts`, "already exists"
  - 4: `provision_inventory_scope` is called only when the server starts
  - 5: `inventory-write-invariants.ts:59`
  - 7: `0398:777-784`
  - 8: `0300`, "no sole-owner exception"
  - 9: `booking-slot.ts`, "no slot retirement"; `recordExisting` stands in SQL only
  - 10: `linked-document-draft.ts:650`, `distribution.ts:82`
  - 11: `inventory-posting-service.ts:6764`; the press with "From" and 8 is refused
  - 12: the check runs where the customer works
  - 14: "Changing a binding is not available yet"
  - 17: `compiler/src/storage.ts:2620`
  - 23: `openItem.postingRequired`
  - 26: `0399:162`
  - 37: `layout.ts:607`
- **What must not be done out of order** (SET-ASKS-1 after COST-DAY-1; the question before the first count) is right.

## What I did not check
- Doors 6, 13, 15, 16, 18 to 22, 24, 25 and 27 to 36 against the code; 19, 32 and 34 rest on a lane's run alone.
- The application, a browser, PostgreSQL, any project test; whether the release check leaves stock movements behind; what the wider compile step costs.
- The 491 leaks one by one, and 134 of the 154 parts. The figures "before" are SEEN's; I compared only those quoted here.
- The open branches beyond their records, the lines they add to the files named above, and the files of BOOKS-PARTS-1 named here.
- What an accountant would say to questions 1, 5 and 8.
