# SCREENS: what people see, and how it can be only what they need

**For the owner.** I started the application with an empty company and looked at what a small business meets on its first day.

**What a small business meets that it should not.** Somebody who cleans houses needs three places in the menu: Today, Customers, Items. The menu shows nineteen. The other sixteen are Warehouse, Stock counts, Period locks, Books and the like. The page for a new item asks sixteen things, among them three prices and three costs in three currencies; five would do. The page for a new customer asks ten things, such as a credit limit and a salesperson; four would do. The first page of the day talks about reordering stock. And what the company makes itself, say its own list "Jobs", stands last: under More, then under Custom.

**It cannot clean this up itself.** No page can be taken out of the menu, no field can be taken off a form, and most ready-made lists refuse any change.

**What the biggest company lacks.** It cannot make groups of its own in the menu: forty lists of its own would all stand in the one group "Custom". There is one look for all its companies together. A report over a list stops at 10,000 records. A form looks the same for a driver and for the bookkeeper. A number card on Today can never be taken off again.

**What I propose.**
1. A page, a field, a button and a word belong to the part that needs them, and come and go with it. The books are being built this way now; do the same for everything else.
2. What a company makes itself stands first in the menu, under its own names, and it may make groups.
3. Today belongs to nobody: it starts empty of stock words and shows what the parts and the company put there.
4. Tools of a list (filter, group, tick boxes, download) appear when there is something to use them on.

**One worked example.** Mira tunes pianos alone. On the first day her menu has Today, Customers and Items. She adds a list "Tunings": it stands right under Today. In spring she starts to sell strings and says to the assistant: "I have 10 strings, I sold 2." It answers once: "Shall I add Stock? You then see how much of each item you have. Nothing you have now changes." She reads what will appear and says yes. "Stock" stands in the menu, items have a number "On hand", and Today can say what runs low. She never meets warehouses, lots or stock value. When she stops selling strings she takes Stock off: the page tells her that 3 strings are still on hand and that the history is kept, and her menu is short again.

**What never disappears:** checks. If something she does not see stops her, the message says what it is and who can help.

---

Everything below is about main `412a72fd2`. `RAN` = I ran it and saw it; `READ` = read in the code named. The local demo application was run twice: with the sample company and with the profile `blank`. All rows with their places in the code are in `SCREENS.json`.

## 1. The core, and what must be filled in today

The core of my lane is five things: the frame (menu, top bar, search), a first page, a list, a form, a record page. Asking back about a date more than a year away is a check of the form and belongs to the core too.

Nothing of my lane asks for a set-up before first use. `RAN`: the blank company opened every page of its menu without an error. What a person must type comes from the record types: item 3 of 16 fields, customer 2 of 10, place 3 of 4 (`RAN`, `pageLayout` of each form). Two of these could be filled in unseen: the item's base unit ("each") and the customer's number, which a company with four customers types by hand. Handed to RECORDS and STOCK.

One exception, `READ`: in the real sign-in, Customize is opened only from the page of a location, because the application holds one single page of that kind (`builder.ts:490`; `RAN`: a count over the shipped application gives one). A company without a location is told "First add a location. Then open it and choose Customize" (`surface-launcher.ts:347`). So the way to a simpler application leads through a part that A never needs. Handed to PEOPLE; it is also the point on which MENU-VISIBILITY-1 was sent back.

## 2. The parts

| Part | Core | Kinds of change | Needs first |
|---|---|---|---|
| Menu, top bar, search | yes | none | |
| Today | yes | none | |
| List | yes | none | |
| Form | yes | none | |
| Record page | yes | none | |
| Asking back about far dates | yes | `declareFarDates` | form |
| Own views and columns | | `saveListView`, `arrangeLayout` | list |
| Own order of a form or page | | `addLayoutRevision` | form or page |
| Own buttons | | `addPopupActionRevision` | page |
| Colours and hidden parts by rule | | `addPresentationRevision` | list or page |
| Number cards on Today | | `addMetricCard` | Today, list |
| Board | | `addBoardViewRevision` | list, stages |
| Calendar | | `addCalendarViewRevision` | list with a date |
| Day timeline of booked things | | `addCalendarResourceRowsRevision` | list, bookings |
| Bars from start to finish | | `addTimelineViewRevision` | list with two dates |
| Reports and charts | | `addReportRevision` | list |
| Named measures | | `addMeasureRevision` | reports |
| Own colours | | `declareCompanyLook` | menu |
| Pages of another engine's part | | none today | that engine |
| Place in the menu, own groups | | missing | menu |

The good news, `READ`: twelve of the fourteen kinds (all but the date question and, on some shipped lists, the saved views) show nothing until a company adds them. A board, calendar, timeline or report also hangs under its own list and never adds a menu entry (`report-revision.ts:364`, `board-revision.ts:556`). None of the parts excludes another. The trouble of this lane is not its blocks. It is the frame around them, which shows everybody all pages of all engines.

## 3. How things are kept away today

| Way | What it covers | Where |
|---|---|---|
| Always there | six modules, one list of modules for every company | `builder.ts:69` |
| Company adds it | board, calendar, timeline, report, view, card, button, rule, look, own page | the kinds above |
| Right | a list a person may not open leaves the menu; an empty group goes; a group with one page left takes its name | `linked-records.ts:210`, `surface-runtime.ts:24027` |
| Only with data | Tax codes, which should go while it has no record; download; Edit rows | `surface-runtime.ts:23973` |
| Left out when we compile | nothing on main; `BOOKS-PARTS-1` brings it | its `unplaced.ts` |
| Switch | the "Display" choice of one person, kept in that browser only | `surface-client.ts:2344` |

**Tax codes is not left out in the local application.** `RAN`: in the blank company it has no record and still stands in the menu, for both demo people. The code means to leave it out. An error there is swallowed and hides nothing (`surface-runtime.ts:3219` and around). Why: `NOT CHECKED`. It shows why "hide it while it is empty" is a weak wall: it asks the database on each page and stays open when it fails.

**Three places know stock by name.** They are why Today cannot simply be freed:
- Today is a page of the stock module and is bound to a stock read (`today.ts:59`).
- A number card may stand only on a page called `inventory_today` (`surface-launcher.ts:87`, `metric-card.ts:22`). `RAN`: without that page every card is refused, with the misleading words "Choose a list that reads records directly."
- The page that opens first is the first one with tiles in menu order (`surface-runtime.ts:14501`). Without Today that is Warehouse.

**The compiler asks for a full set of pages.** `RAN` with nine variants of the shipped application:

| Left out | Result |
|---|---|
| Warehouse; Today; Buying worklist; Inventory value (one at a time) | compiles |
| The list Stock movements | refused: every record type needs its list (`conformance.ts:5196`) |
| The pages of journal drafts | refused: form, list and page missing, for the draft and its lines |
| The whole module of the books | refused: the company page still presses its buttons |
| Twelve lists taken out of the menu by calling them "contextual" | refused: they own other pages |
| Today without a tile | refused: a page of tiles needs at least one |

So a page cannot simply be cut out of the design. `BOOKS-PARTS-1` found the right way: check the whole design, then retire what is not placed in the finished release.

## 4. The leaks: 14, worst first

Ordered by how often a person of A or B meets them.

| # | What | Proof |
|---|---|---|
| 1 | Menu: 16 of 19 links are not for A, 10 not for B | `RAN` on the blank company; again by listing the menu pages of the shipped design (18 pages, plus the queue "To reorder") |
| 2 | New item: 11 of 16 fields are for stock, buying, cost, or a second and third currency | `RAN` on the page; again with `pageLayout`: 16 up front, 0 under More details |
| 3 | New customer: 6 of 10 fields are for credit, tax, addresses, salesperson, currency | `RAN` twice, the same two ways: 10 up front, 0 under More details |
| 4 | Own lists stand last: More, then Custom | `RAN`: two own types added and compiled, menu tree printed; `READ` `projections.ts:614` and `own-records-group.ts:30` |
| 5 | Today speaks of reordering, queues and orders | `RAN` on the blank company; `READ` `today.ts:70` |
| 6 | Item page: three tables (places, movements, aliases), each with an explanation, all empty | `RAN` |
| 7 | Customer page: seven buttons for credit, tax, salesperson, roles, addresses | `RAN` |
| 8 | Search asks for "a stock document or item"; a customer's name opens nothing, the exact number does | `RAN` |
| 9 | Eight of the shipped lists have no design and show every stored field: customers 12 columns | `RAN`, and counted in the shipped design |
| 10 | Those lists, but for customers, refuse to be arranged, in words no owner understands | `RAN`: 6 of 10 lists refused; `READ` `shared.ts:187` |
| 11 | Tick boxes on 8 of 17 pages, with nothing to do with a tick | `RAN` |
| 12 | Warehouse and Today are never kept from anybody, whatever the role | `READ` twice: `linked-records.ts:191` skips them, `workspace-entry.ts:223` offers them |
| 13 | Technical details and Diagnostics for everybody | `RAN` |
| 14 | Filter, Display, Group by, Show archived on a list without a row | `RAN` |

B's ten: Inventory value, Warehouse, Stock by location, Companies, Contact roles, Price lists, Tax codes, Locations, Books, Period locks. Stock counts and the Buying worklist are B's "later".

## 5. What must stay guarded when it is not seen

- **A part with records is never missing in silence.** When a part's pages go, the yes names what is still open and how many (drafts, counts, holds), as `BOOKS-PARTS-1` does.
- **A block that is not shown still refuses.** A locked month refuses a stock paper whether or not "Period locks" stands in the menu. The refusal must say it in full: "Stock is closed up to 30 November. Your bookkeeper can open it", never "see Period locks". The same for credit hold: a company that hides that column must be told by the sale.
- **An address that is gone answers.** A saved link to a page that left says "This page belongs to Stock, which your company took off", never "not found", and never opens it.
- **Hidden is not forbidden.** Rights stay the only wall between people. A part not placed is not in the release at all, so nobody reaches it, by page, address or assistant.
- **A total never leaves out what is hidden.** Where a list keeps something out (archived, another company, a part's records), it says so beside the number.
- **Where hiding would do harm:** open stock holds (somebody sells what is promised), money held for a customer, an approval that waits, a booking that is out. These four must show on Today as a line of words as long as they exist, also while their part is being taken off.

## 6. Adding it later, and taking it off

All blocks of this lane read; none writes a record. So for H old records stand in a new board, calendar, report or view at once, and nothing is counted again. A calendar shows records without a date under "Unscheduled". Boards need stages: records from before get one when stages are added (FLOW).

| Step | Way back |
|---|---|
| Board, calendar, timeline, report, measure, button, colour rule | retire; can be made again |
| Saved view | `off: true` in the same change |
| Own look, far dates | back to the standard, nothing stays stored |
| Order of a form | arrange it again; no "as it was" |
| **Number card on Today** | **none.** `RAN`: `addMetricCard` with `off` is "Unrecognized key"; the same card twice is refused; `READ` `patch.ts:1219` has no such word. Only going back to an older version of the whole design removes it |

**The hardest case, `RAN`.** A company has arranged its item form. Then a part takes a field off that form, or brings one. Checked against the changed form, the stored arrangement is refused both ways: "Every bound field needs exactly one compatible placement." (`layout.ts:607`). `READ`: the replay for upgrades does set a new field into its place (`layout-revision.ts:852`); an arrangement that names a field that went stops the upgrade (`layout-revision.ts:941`). So on the day H adds or removes a part, its own forms must not stand in the way.

## 7. Where it stops for the biggest company

`READ`, each with its place in the JSON.

| Limit | Number |
|---|---|
| Groups at the top of the menu, before More | 5 |
| Groups a company can make for its lists | 0 |
| Queues on Today; those with a number in the menu | 6; 3 |
| Number cards in the whole company | 8 |
| Saved views of a list; columns | 8; 16 |
| Rows on a page; in a file | 100; 5,000 |
| Records a report over a list reads; its rows; time for one read | 10,000; 500; 2 seconds |
| Cards in a stage of a board; stages side by side | 10; 6 |
| Days in the day timeline; rows at a time | 31; 20 |
| Buttons in one place | 16 |
| Own pages; things on one; lists among them | 64; 12; 4 |
| Looks for all own companies together | 1 |
| Forms that differ by role | 0 |

The first to hurt G: the menu, the 10,000 records of a report, the one look, the 8 cards. Reports over an engine's own rows (such as posted lines) go to 1,000,000 and are not touched by the 10,000.

## 8. People in a company of forty

| Part | Who needs it | Can the others be spared today |
|---|---|---|
| Own views, order of a form, colours, look, menu | the one or two who arrange the application | yes, by right; what they arrange is for all |
| Board, calendar, timeline | who plans the day; the crew reads | yes: no right to the list, no page |
| Reports, measures | owner, bookkeeper, sales lead | yes, by the right to the list |
| Number cards | owner | partly: a card goes by its list, but there is one Today for all |
| Tick boxes, download | office | no: ticks stand there for everybody |
| Pages of other engines | storekeeper, buyer, bookkeeper | lists yes; Warehouse and Today no |
| Forms | everybody | no: a driver sees the form the office sees |

`RAN`: the two demo people have the same 19 links; I had no person with a narrow role (SEEN and PEOPLE measure that).

## 9. The table

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Menu, top bar and search | needs | needs | needs | needs | needs | needs | needs | needs |
| Today, the page a person lands on | needs | needs | needs | needs | needs | needs | needs | needs |
| Number cards on Today | never | later | needs | needs | needs | needs | needs | needs |
| A list: rows, search, New | needs | needs | needs | needs | needs | needs | needs | needs |
| Own views and columns of a list | never | later | needs | needs | needs | needs | needs | needs |
| A form | needs | needs | needs | needs | needs | needs | needs | needs |
| Own order of a form or a record page | never | later | needs | needs | needs | needs | needs | needs |
| The page of one record | needs | needs | needs | needs | needs | needs | needs | needs |
| Pages that belong to another engine's part | never | only some people | only some people | only some people | needs | only some people | needs | later |
| A board of stages | never | never | later | needs | later | needs | needs | later |
| A calendar by date | later | later | needs | needs | later | needs | needs | later |
| A day timeline with a row for each booked thing | never | never | later | needs | never | needs | needs | later |
| Bars from a start to a finish, grouped by a link | never | never | later | later | never | needs | needs | later |
| Reports: groups, sums and charts | never | later | only some people | only some people | needs | needs | needs | later |
| A named measure used by several reports | never | never | never | later | only some people | needs | only some people | later |
| Own buttons | never | later | later | needs | needs | needs | needs | needs |
| Colours, hidden columns and greyed buttons by rule | never | never | later | later | needs | needs | needs | later |
| Asking back when a date is far off | needs | needs | needs | needs | needs | needs | needs | needs |
| The company's own colours | later | later | later | later | later | later | needs | later |
| Where a list stands in the menu, and own groups | never | never | later | missing | missing | missing | missing | later |

Each part was also held against a made-up piano tuner and dance school; the tests in section 13 use them.

## 10. What I propose, part by part

**Shared by all parts of this lane.** They are already design that a company saves. They stay so. "Added" means: it stands in the design. The engine beneath a view does nothing without it: a list without a board is a list.

**A. The frame shows what is placed.** Widen `declareEnginePart` of `BOOKS-PARTS-1` to every module, and fill it with the pages of section 4. The menu is then what is left. No list of hide switches. A new company starts with Today, Customers and Items.
- *First five minutes:* "Add a part, or take one off" says in one sentence each what the part is for, what will appear (menu, fields, buttons, words) and what stays when it goes. One yes.

**B. The company's own things first.** Own lists stand above the parts, not under More. One idea of "place in the menu" for lists, reports and own pages alike: on top, in a group, or not in the menu. Own pages have it already (`own-page.ts:51`): widen that. A group is made by naming it. With five entries or fewer there are no groups at all (the compiler does this already, `projections.ts:3658`).

**C. Today belongs to no engine.** It becomes an own page, ready made, that every new company has. The block exists: own pages hold words, cards, lists, reports and forms. A part offers its line for it ("To reorder") and brings it when added. Number cards become cards of that page: they can be taken off, differ by role, and the limit of 8 falls away. Stored cards are carried over by the upgrade.

**D. A field comes with its part.** Fields of shipped record types name the part they are of. A form, list, record page, import file and the assistant leave out what is not placed. What a company arranged stays: a field that comes goes after the last field of its section; a field that goes leaves an idle place, and returns to it.

**E. List tools only where they work.** Tick boxes only where a button takes ticks; Filter, Group by and Display from the first row on; "Show archived" once one is archived. This is no setting; the list knows it.

**F. Eight lists get a design, and may be arranged.** Give them few columns and let a company change what it SEES of them, while fields the engine reads stay closed. `list-view.ts:138` stops both today; for order, names and hidden columns it need not.

**G. Words.** "Party" becomes "Customer or supplier", "Legal entity" becomes "Company" on the forms; the menu says so already. Search says "Find by number or name" and finds what the company has.

### What the engine needs
Nothing in money, stock, bookings or rights changes. The stock engine gives up Today, its search box and its first queue. Each engine names its pages, fields, columns, tables of a record page, tiles and search targets as things of a part.

### What the screens need
A to G. And one rule for "what is in the menu" instead of a copy in the page (`surface-runtime.ts:23637`) and one in the compiler (`projections.ts:3704`).

### What the one mechanism must be able to do
1. Hold pages, buttons, lists (it does), and also **fields, columns, tables on a record page, tiles, search targets, menu words, roles' tick boxes**.
2. Let one page be made of several parts: the item form is fed by catalogue, stock, buying, cost and currencies.
3. Meet a page the company has arranged, both ways, without a refusal (the hardest case, section 6).
4. Count what is still open and say it before the yes.
5. Let a part need another, and bring it ("day timeline needs bookings").
6. Say where a thing went when somebody looks for it.
7. Leave a company alone that has everything today: its upgrade places all it uses.

**My hardest case:** H has renamed "Reorder point" to "Minimum", moved it to the top of the item form, coloured it on a list, put it on a report and in a saved view; now it takes Buying off, works a month, and adds it again. Everything must be where it was, and nothing in between may be refused.

### New things, and why
None. A, D: the parts mechanism that is being built. B: the menu place of own pages. C: own pages. E, F, G: the list. Changed, not added.

## 11. The order

1. **The pages leave the menu with their part** (A, for the 16 links). Most seen, on every page, and the wall is built. Risk: a page that is needed is not found. Cure: the message of section 5, and companies that exist keep all. No figure can change. *Do Today (C) with it*, or an application without stock opens on Warehouse.
2. **The item and customer forms by parts** (D, 17 fields). Risk: a hidden field that still decides something. "Inventory policy: non-stocked" decides whether goods are counted, and "Tracking" whether a number is asked. Before a field is left out, its default must be the harmless one, and an item with another value must keep the part placed.
3. **Own things first, and tools where they work** (B, E). Small, only screens, no right and no figure touched.

After that F and G; then for G: own groups, more records in a report, a look for each company, a form for each role.

## 12. MENU-VISIBILITY-1 (built, sent back, parked): what is still useful

- **Useful:** one rule for what stands in a menu, in place of copies; a queue leaves with its list; hiding is said to be no right, in every text; the last list and the opening page cannot go; an update replays the choice; the approver reads the names of the lists, with how many records each holds.
- **Not useful as the answer to this question:** it is a list of things to hide, one by one. The company would have to know sixteen pages to remove them, a new page would appear again with every update, and fields, buttons and words would stay.
- **Still wanted, later:** "this list exists but not in my menu" is a real wish, once parts are there. It is the third choice of B ("not in the menu"), so it needs no kind of its own.
- **Its fault stands:** hiding Locations takes away the only way to Customize. Customize must have its own door before any page can leave.

## 13. A test for each part

In the JSON, `provesNotThere`, one sentence each. The two that carry the rest:
- A made-up company of piano tuners with one own type "Tuning" opens the application: the menu holds Today, Customers and Tuning and no other link, and no page contains the words stock, reorder, ledger, lot or warehouse.
- The same company arranges its item form, adds Stock, takes it off and adds it again: no step is refused, and the form is the same after the second adding as after the first.

## 14. On their way (pushed since 28 December; records read, not judged)

- `BOOKS-PARTS-1` comes **as parts**: the books in six parts, with buttons, lists and pages. It is the mechanism I would widen. Its kind is still closed in the real sign-in.
- `MENU-COUNT-1`: a number beside a menu entry. **A company adds it.** It cannot do so for own pages yet.
- `REPORT-TWO-1`, `EXPLAIN-1`: reports of two lists side by side; "say what changed". **A company adds them** to a report.
- `BULK-1`: one change to many ticked records. **A company adds the button**; closed in the real sign-in.
- `LIST-SPEED-1`, `BUILT-IN-OUT-1`: faster lists, and no shipped orders or invoices any more. **For everybody.**

## 15. Questions only the owner can answer

1. **May a new company start with Today, Customers and Items only,** and add even stock and books in one yes each? I recommend yes. It is your rule of 23 December taken at its word.
2. **For companies that exist:** may the update take away pages of a part that has never held one record, and say so? I recommend no: keep everything, and let the assistant offer the tidying once.
3. **May one form look different for a driver and for the office?** It gives nobody a new right, but people of one company would no longer see the same page. I recommend yes, after the parts, and only by leaving fields out, never by hiding a field that must be filled in.

## 16. Handed over, and not checked

Handed over: see `handedOver` in the JSON (STOCK, TRADE, COST, COMPANIES, BOOKS, PEOPLE, RECORDS, BOOKING, ASSIST).

Not checked: the real sign-in (all runs used the local demo); why Tax codes stays; boards, calendars, timelines, reports and buttons on a running page (code only); speed; phones.

How it was run: `apps/api` started on PostgreSQL 16 with the seed `distributor` and again with `blank`; pages fetched over HTTP and their HTML counted; variants of `apps/web/release/app.authored.json` compiled with `compileApplicationRelease`; changes tried with `applyCustomizationPatches`. Node 22.24.0 was used, not the pinned 22.22.2. No product file was changed.
