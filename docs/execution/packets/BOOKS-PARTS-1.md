# BOOKS-PARTS-1: the books come in parts that a company adds

Status: DESIGN
CI tier: pull request
Branch `packet/BOOKS-PARTS-1` from 450f1bc32 (BATCH-288). Critical: rights, money acts. Design read: REVISE at 08ef5b22f4; its seven musts and seven shoulds are in here. Slice 1 is built; slice 2 is being built.

**A new company starts without the books only from slice 2 on** (the shipped design now says `placedThings: []`); until slice 2 has landed it still sees everything.
**Slice 1, again** (code read at 6c4751137b: REVISE, four musts; all cured, each with its test). 1: a list over a source stands without the type its query is of, and keeps the acts its rows are told by. 2: what stands comes first; an act that is not placed closes only the engine's own operation. 3: a stored release is read by what it retired itself; only the first store asks the parts of that day. 4: moving money, the tax report and the Sales tax page go on without the books; the tax page says which button is missing; what repeats beside the journals keeps their list; reports, workflows and own pages are named before the yes. Shoulds: Bank off and on again finds its open statement (`books-parts-beside`); a role's tick presses the buttons (`role-shared-month`); each act by itself when it goes; what came along and stays is said; `placedThings` has a reader number; the role form offers no right and no tick that opens nothing.
**Found by it:** a company's own list over the journals was taken for a page of ours; the Learn guide taught what no page has; every act stood twice on the company page; the company's own buttons lay two menus deep and their form ran on in one line. All cured, for every button.
**Found on the way:** a role that is for one company alone cannot open the company's record, so it could not press these acts before and cannot now; the button is not shown and says so.

**RULE ZERO.** Blocks: the button block (`addPopupActionRevision`, `STEP_CATALOG`), lists over a source (`saveListView`), saved designs (`starter.ts`). A company places, words, moves and takes off each in Customize, on its own record types, without us. The hand-made company page of 24 Tasks goes.

## How an engine declares a part (for every later lane)
`registerEnginePart` in `packages/canonical-model/src/engine-parts.ts`, called once in the engine's own module; `books-acts.ts` has six examples. Nothing else is changed for a new part. **One rule:** a page, statement or act that companies have already is lost to them once a part takes it in, unless the upgrade adds it to `placedThings` (or its button) in every design that has it.
| Field | What it says |
|---|---|
| `partId`, `label`, `about` | `<namespace>:part.<name>`, its name, one whole sentence what it is for |
| `acts` | kinds of `STEP_CATALOG`, in the order of their buttons. The entry needs a `button`; `anywhere` lets it stand on every type |
| `lists` | IDs of sources of `engine-sources.ts` with a `ready` list: it is saved as the company's own when the part is added |
| `pages(design)`, `statements(design)` | surfaces of our own lists in the menu, with their type's pages and acts; queries shown on a record |
| `needs` | acts of ANOTHER part it cannot begin without; placed with it, named before the yes |
| `takenOff`, `restsOnIt(design)` | whole sentences: what stays, what waits; what of the design that is no part of it changes |
| `clock` | `none`, or the sentence that says what goes on by the clock |

An act or list is of one part. What no part names is offered as before.

**New rights, logins, SQL functions, migrations: none.** The database closes a kind it does not know in the real sign-in; `staff-review-kinds.ts` names it among those that wait. If the build needs more, it is listed here first and not taken as given.

"Company" below is one customer with a design of its own. Several legal entities in one design share its pages, as today: a button is seen in each of them by whoever has the right there.

## What is widened
| Shared thing | Today | Becomes |
|---|---|---|
| new `engine-parts.ts` | nothing says what belongs together | the register above. No block knows a part by name |
| `step-catalog.ts` | 24 books Tasks are not in it | they are entries (`books-acts.ts`; company asked first, starting with that of the page) |
| the design | no word for a page of ours that a company did not add | `placedThings`: the pages and statements that are placed, by ID. A design without the key is of before and has everything |
| button block | 16 in a place; a text of 2,000 characters | 32 in a place; an ask may be a long text (a pasted statement) |
| button block | a button taken off is gone for good | it may come back as its next revision, with the company's words and place |
| new kind `declareEnginePart` {part, page, show} | - | one press for all of a part on one page: a set of ordinary changes (buttons, ready lists) and this member, which places pages and statements and brings a list back. One button alone is still `addPopupActionRevision`; one list alone `saveListView` |

Why a new kind: a whole part is up to 8 buttons with their contracts. The assistant cannot say that in its first call, and a person should not say yes to eight changes. **Nothing asks whether a part "is there".** Each thing is placed and asked for by itself; the part is only the bundle of one press. A place that is full is a refusal that names what does not fit.

One engine half serves all 24 entries: it reads the company record, takes the review the act has today, and invokes the same operation with the form's key. Operations, SQL, rights and refusals stay as they are.

## Which part everything belongs to
| Part | Buttons (24, over 23 operations) | Lists, sources, pages |
|---|---|---|
| **Books** | Set books start; Put account; Set up chart; Close books through; Close year; Reopen books to | the menu entry Journal drafts; the four statements on the page; sources posted lines, account balances, when paid, why when paid, papers not in the books, owed beside the books, journals to turn back; acts `ledgerFile`, `turnBack`, `moveMoney` |
| **Stock in the books** | Set up stock accounting | source stock beside the books |
| **Bank** | Deposit receipts; Void deposit; Start, Match, Post fee or interest, Complete, Reopen, Discard reconciliation | source bank lines not matched |
| **Fixed assets** | Set accounts; Put in service; Depreciate; Dispose | none today |
| **Income and costs over time** | Recognize revenue; Reverse last recognition | none today |
| **Between own companies** | Set accounts; Post step; Reverse step | none today |

Cards, currencies and the rest of BOOKS-PLAN.md register a part of their own later; no code here changes for it (test: a part made up in the test).
**Always there, unseen:** the one writer, closed months, separation, history, the assistant's trail. A paper posts to the books whether or not a part is placed: a part is a way to press and look, not the engine.

## What a company's page looks like
- **Before:** every company page has 24 buttons, "Reports" and Journal drafts in the menu.
- **After, new company:** name, code and facts. No books button, report or menu entry. Customize offers "Add a part": choose the part and the page.
- **After, with Bank:** its 8 buttons under More on the chosen page, in the company's own words and order.
- On another record type the form asks which company first, starting with that of the record.

## How the server knows
When a release is compiled (`asPlaced`, `placed-things.ts`), whatever is of a part, is not placed, and nothing placed rests on, is RETIRED in it: operations, queries and pages. The design keeps them, so Customize can offer them. **So there is no new wall:** what a release does not have is refused today on every road, by the operation gateway (own right and a role's tick alike), the query gateway, the page reader and the assistant's list, and is not in the menu. It is read from the signed release, never from the request. The right is asked after it, unchanged.
- Without Books the journal's form, record, lines, Post and the four statements are not there by address either. "Put account" alone brings none of them.
- A report or list of the company's own over a source keeps what that source rests on.
- Checking a release finds these operations retired, as any other taken-off one.
- The hand-made Sales tax page presses "Put account" by itself. Without that act placed it says so in words. No exception.

## Taking off
It is of one page. Its buttons there go; its lists, pages and statements go with the last page that has a button of it. Lists the company made itself over its sources are named and stay, and so do acts that another part still needs. Entries, matches, assets and plans stay; reports and closing still count them. Added again, all of it is there.

| Part | What the person reads before the yes |
|---|---|
| Stock | Stock posts on. A stock action that a design change touches is refused until it is set up again, and that needs the part |
| Bank | An open reconciliation stays open and waits. Nobody can finish or discard it until the part is back |
| Over time | What still has to be spread is not booked any more, and the months can be closed without it. It is caught up when the part is back |
| Assets | Months that are not depreciated wait, and are booked one by one when the part is back |
| Between companies | A step posted here is not turned back from here until the part is back |
| Books | Closed months stay closed; nobody can open one until the part is back. **By the clock:** a journal with a day to be reversed on is still reversed on it; how many are due is said |

What is open is named where a read of today tells it to this person (the bank's and recognition's own reviews); else the sentence stands without a number. It is a warning, no refusal.

**What a part needs.** Bank, assets, months, own companies and stock begin with a first day and accounts. Adding one also places "Set books start" and "Put account" where they stand nowhere, and says so before the yes. No journal and no statement comes along.

**A role's tick** ("book the months and prepare the bank") opens the same three acts as today, for the company that is answered.

## Designs that exist
Their upgrade is refused in words while a Task of their company page has no button, and Customize offers the filled-in form: the parts whose Tasks stand there, on that page. A person approves it, then the upgrade carries it. **Until then the design stays on its release, with every button.** Today a draft on an older version is refused as long as the upgrade waits (`#assertCurrentBase`); exactly this one change is let through. To be proven before anything is built on it; else two versions, the first with entries and kind, the second without the Tasks. A company's own button on such a Task gets the act's button in the same change. Up to 32 buttons in a place need a reader number of their own.

## Rest of the questions
- **Once only, two people:** the form's key is the operation's key, so a form counts once. The ledger's own revisions and locks decide between two people, as today.
- **Undo:** the acts that undo today are entries of the same part.
- **A changed design:** a button whose entry changed is idle and says so.
- **The assistant:** "one bank account and two credit cards, no foreign money" drafts Bank on the company page, says that cards come later, and names nothing else. A person says yes. Its first call must stay under 16,384 bytes: the names of the parts stand in the second step, so a later part costs nothing in the first.
- **Ready-made sets:** one saved design beside today's, "Small shop" (Books, Bank); "Several companies" follows. `starter-parts.ts` learns one form, a part on a page. A button the company took off is not offered as missing.
- **Cost on 10,000 records:** none by record. A page reads its own release once for the placed buttons; the time of the company page is measured before and after.
- **Left out:** cards, new bank sources, lists for assets, months and own companies, other built-in pages (stock, contacts), the Sales tax page.

## Tests
"Done when" (`test/postgres/books-parts.test.ts`, new): three designs with made-up names: Bank only, Assets only, nothing. Pages, search and the assistant's offer show each its own; a sent-by-hand request for another part is refused; Bank off and on again finds the old match; Bank stands on a record type made in the test; without the right the page has no button. The third design's pages are compared byte for byte with a design that knows none of the kinds. Adding, wording, moving and taking off by clicking, and as an assistant's draft.
**Controls (rights, once-only):** a press of a part that is not placed; the same through the assistant; a right given by a button; a form sent twice.

**Tests that change.** By imports, about 320 PostgreSQL files can reach these acts; none was run for this count.
- `placed-things` (unit): each thing by itself. A made-up part with one button and one list is added, renamed, taken off and added again: same name, same place.
- One helper: a test base that is the shipped one with every part placed by the ordinary change, loaded by the runner as `use-orders-design.ts` is. Files that only call the operations need no edit.
- About eight shared helpers that click a Task learn the button's form: `companyTask` (`owner-clicks-journey.ts`), `staff-books-form.ts`, `staff-books-start.ts`, `tasks-books-world.ts`, `role-shared-world.ts`, `put-back-clicks.ts`, `supplier-credit-clicks.ts`, `starter-trade.ts`.
- By hand, because they state what the page is: `ledger-journal-core`, `assert-composed-inventory`, `learn-tour`, `prepaid-costs`, `role-shared-month`, and the files with clicks of their own (bank, assets, own companies, recognition, sales tax).
- `orders-design` is frozen and keeps its Tasks: it is the older design of the upgrade test.
**Walkthrough tests:** a company that keeps books adds Books (and what else it uses) as its first step in Customize; the ready set does it in one.

## Slices
1. Register, kind, `placedThings`, lists, a made-up part. 2. The 24 entries, the page without its Tasks. 3. Older designs, the set, the assistant's sentence, the tests that change.
