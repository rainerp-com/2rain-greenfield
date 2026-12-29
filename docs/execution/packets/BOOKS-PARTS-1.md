# BOOKS-PARTS-1: the books come in parts that a company adds

Status: DESIGN
CI tier: pull request
Branch `packet/BOOKS-PARTS-1` from 450f1bc32 (BATCH-288). Critical: rights, money acts. Read from the code; nothing of this is built or run yet.

**RULE ZERO.** Blocks: the button block (`addPopupActionRevision`, `STEP_CATALOG`), lists over a source (`saveListView`), saved designs (`starter.ts`). A company places, words, moves and takes off each in Customize, on its own record types, without us. The hand-made company page of 24 Tasks goes.

**New rights, logins, SQL functions: none.** One migration (provisional 0408) only puts the new kind on the list that is closed in the real sign-in. If the build needs more, it is listed here first and not taken as given.

"Company" below is one customer with a design of its own. Several legal entities in one design share its pages, as today: a button is seen in each of them by whoever has the right there.

## What is widened
| Shared thing | Today | Becomes |
|---|---|---|
| new `engine-parts.ts` | nothing says what belongs together | a register like `engine-sources.ts`: an engine names a part (ID, label, what it is for, what stays when it goes, what its clock work then does). No block knows one by name |
| `step-catalog.ts` | 24 books Tasks are not in it | they are entries (`anywhere`, company asked first, starting with that of the page). Every entry may say `part` |
| `engine-sources.ts`, `engine-facts.ts`, `record-fact.ts` | no part | a declaration may say `part`. The books have no engine fact and no record fact today; the field is there for later ones |
| button block | 16 in a place; a text of 2,000 characters | 32 in a place; an ask may be a long text (a pasted statement) |
| new kind `declareEnginePart` {part, page, show} | - | places all of a part on one page, or takes it off. It writes ordinary buttons through `brings`, as BUTTON-ACTS-1 does. One button alone is still `addPopupActionRevision`; one list alone `saveListView` |

Why a new kind: a whole part is up to 8 buttons with their contracts. The assistant cannot say that in its first call, and a person should not say yes to eight changes. **It stores no "part is on" mark**: a part is there when one of its buttons, or a list over its source, is there. So nothing can disagree, and there is no switch.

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
A part's operation is asked at the operation gateway: at the press (`#invoke`), when it is offered (`previewTaskEligibility`) and at a reviewed yes (`prepareIssueConfirmation`). All routes found (page, plain POST, assistant, buttons, automations) end there. It reads the signed release, never the request: **is there an active button, or a Task of an older design, that rests on this operation?** If not, the answer is the one for an operation that is not there. The right is asked after that, unchanged: a part gives nobody a right. The assistant's offer uses the same question, and so do its queries and the role form.
- The hand-made Sales tax page presses "Put account" by itself. It stays (debt, on the list), and is the one named exception: the server says that press is its own; a request cannot.
- Checking a release runs these operations to see them refuse. It keeps its own way in, or every company without the part could not go live. To be proven first.
- SQL does not ask whether a part is placed. This is one wall, not two; a second would need a new function. **Question 1 for the reader.**

## Taking off
Buttons, menu entry, statements, lists over its sources, search and the assistant's offer go. Entries, matches, assets and plans stay; reports and closing still count them. Added again, all of it is there.

| Part | What the person reads before the yes |
|---|---|
| Bank | An open reconciliation stays open and waits. Nobody can finish or discard it until the part is back |
| Over time | What still has to be spread is not booked any more, and the months can be closed without it. It is caught up when the part is back |
| Assets | Months that are not depreciated wait, and are booked one by one when the part is back |
| Between companies | A step posted here is not turned back from here until the part is back |
| Books | Closed months stay closed; nobody can open one until the part is back |

What is open is named where a read of today tells it to this person (the bank's and recognition's own reviews); else the sentence stands without a number. It is a warning, no refusal. No part here works by the clock; one that does must say what happens, or it does not register.

## Designs that exist
Their upgrade must hold exactly their own changes, so nothing is slipped into it. Before it is prepared, the program drafts one ordinary change on the design as it is live: the parts whose Tasks stand on its company page, on that page. A person reads and approves it like any other; then the upgrade carries it. **Until then the design stays on its release, with every button.** This holds too for a company that never changed anything, which today moves on without a question. Up to 32 buttons in a place are needed for this: all 24 stood on one page. No company is live, so this is tested and not yet used.

## Rest of the questions
- **Once only, two people:** the form's key is the operation's key, so a form counts once. The ledger's own revisions and locks decide between two people, as today.
- **Undo:** the acts that undo today are entries of the same part.
- **A changed design:** a button whose entry changed is idle and says so.
- **The assistant:** "one bank account and two credit cards, no foreign money" drafts Bank on the company page, says that cards come later, and names nothing else. A person says yes. Its first call must stay under 16,384 bytes: the new line is paid for with shorter ones.
- **Ready-made sets:** two saved designs beside today's, "Small shop" (Books, Bank) and "Several companies" (Books, Bank, Between own companies). `starter-parts.ts` learns one form, a part on a page. A button the company took off is not offered as missing.
- **Cost on 10,000 records:** none by record. A page reads its own release once for the placed buttons; the time of the company page is measured before and after.
- **Left out:** cards, new bank sources, lists for assets, months and own companies, other built-in pages (stock, contacts), the Sales tax page.

## Tests
"Done when" (`test/postgres/books-parts.test.ts`, new): three designs with made-up names: Bank only, Assets only, nothing. Pages, search and the assistant's offer show each its own; a sent-by-hand request for another part is refused; Bank off and on again finds the old match; Bank stands on a record type made in the test; without the right the page has no button. The third design's pages are compared byte for byte with a design that knows none of the kinds. Adding, wording, moving and taking off by clicking, and as an assistant's draft.
**Controls (rights, once-only):** a press of a part that is not placed; the same through the assistant; a right given by a button; a form sent twice.

**Tests that change.** By imports, about 320 PostgreSQL files can reach these acts; none was run for this count.
- One helper: a test base that is the shipped one with every part placed by the ordinary change, loaded by the runner as `use-orders-design.ts` is. Files that only call the operations need no edit.
- About eight shared helpers that click a Task learn the button's form: `companyTask` (`owner-clicks-journey.ts`), `staff-books-form.ts`, `staff-books-start.ts`, `tasks-books-world.ts`, `role-shared-world.ts`, `put-back-clicks.ts`, `supplier-credit-clicks.ts`, `starter-trade.ts`.
- By hand, because they state what the page is: `ledger-journal-core`, `assert-composed-inventory`, `learn-tour`, `prepaid-costs`, `role-shared-month`, and the files with clicks of their own (bank, assets, own companies, recognition, sales tax).
- `orders-design` is frozen and keeps its Tasks: it is the older design of the upgrade test.
**Walkthrough tests:** a company that keeps books adds Books (and what else it uses) as its first step in Customize; the ready set does it in one.

## Questions for the reader (the build goes on with the answer in brackets)
1. Is one wall at the gateway enough? [yes, no new SQL function]
2. Does an existing design wait on its release until a person approves its parts? [yes]
3. Is "Stock in the books" a part of its own, so that a company without stock never sees it? [yes]

## Order of the build
1. Register, entries, engine half. 2. The kind, by hand and as a draft. 3. The gateway's question. 4. The base without Tasks, the test base, the helpers. 5. Existing designs, sets. 6. Clicks, controls, record.
