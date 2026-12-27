# TICK-ACT-1 — Tick several rows, read once, one yes

Status: BUILT (accepted at f39663eb3; five of the eight points filed there are cured since)
CI tier: pull request
Branch `packet/TICK-ACT-1` from `packet/BATCH-281` 8ff7509bb. Critical by content: money, stock, rights.
**RULE ZERO, the test:** the block "Action on ticked rows" (Customize, "Add a button", on any list) makes this; a company puts the same button on its own list, for its own record type, without us.

## Where this stands
- **Done:** the block, its runner and its pages; made again from it, with the hand-made page deleted and its tests moved: Pay several bills, Ready to check, Reminders to send, Order from this list, Plan for made parts.
- **Merged:** BUTTON-ACTS-1 106e1f7c9 (built), SMART-LIST-1 c1122b140 (accepted at 7573d72eb).
- **Review (REVISE at 7e02a6143, two points on ticked moves):** both answered at 29228d879, see "Answer to the review". Code changed since that review: `surface-runtime.ts`, `tick-actions.ts` (web and canonical), `ticked-button.ts`, `tick-run.ts`, `tick-engine.ts`, and SMART-LIST-1's merge. After 29228d879 only `tick-actions.ts` (canonical), at 5d0eb0549, for the points of the short read.
- **Nothing is left to do in this lane.** The join cures the red below and writes the last text of `staff_member_closed_part`.
- **Red, not ours:** `customization-two-stage-draft` "size" (red on the base already); `semantic-gateways` "no prohibited capability seam": the word `source` in `semantic-query-gateway.ts` (2119, 2180), there on SMART-LIST-1's own branch as well. It has to be cured before the join.

## The contract
1. **Design:** one member, `addPopupActionRevision`, place `tickedRows`: the act, `all` or `each`, what is asked once and what in each row, the figure that is added up. A release without one keeps every byte. No list of acts stands in a design or a release: the server works out at load what a design uses (`view.engines`).
2. **Catalogue** (`step-catalog.ts`): an entry says in `ticked` how rows go together (`row`, or `link`: one result for each value of a link and currency), which of `all` and `each` the books allow, and what the act asks itself (`asks`). Added: `settle`, `sendReminder`, `prepareDue`, `orderItems`, `draftNeeds`.
3. **Engine** (`runtime/src/tick-engine.ts`): found by the entry's kind. It takes rows and answers with figures and sentences. It knows no list and no page; the runner knows no engine.
4. **Runner** (`postgres-provider/src/tick-run.ts`): the review is the press itself, undone. `all` is one commit with every lock first; `each` is one commit for each row, exactly the single press. The press works everything out again and compares its digest before it commits.
5. **Twice:** every key comes from the form's key. A form sent before says what it did then. A lost answer is "not known yet": the same yes again, or only looking.
6. **Rights:** exactly those of the act, for each row. A row a person may not do it on has no box and is not counted.
7. **Sources** (SMART-LIST-1): the two buying calculations are sources (`buying-needs-source.ts`) with a ready list each. New for every source: `actsWhen` (a row that says no has no box), `inTurn`, `explains` ("How this is worked out").

8. **Yeses:** a confirmation is made only behind the person's own yes and spent at once: `tick-run.ts` (the Issue of a ticked row), `settle-rows.ts` (what `payment-run.ts` did), `send-reminder.ts`, `prepare-due-action.ts` (what the two deleted pages did). No assistant, rule or schedule reaches one of them.

## Blocks that exist near this one
"Add a button" (BUTTON-ACTS-1): one record. Steps of a button (LINKED-STEP): several acts on one record. The bar "Clear selection": only ticks. None of them reads several rows as one yes; all three use the same catalogue and the same member.

## Figures by hand
Bills 100.00 and 50.00 of A, 25.00 of B: 150.00 and 25.00, two payments, two entries, bank −175.00, nothing owed. A's 50.00 paid meanwhile: nothing made, it is named, 100.00 and 25.00 wait for a new yes. One of three refused with `all`: none made. Two people at one moment: one result. Four jobs, "Close": three closed, the one with an open clock named. Bolts 120 at 2.20 are 264.00, seals 50 at 2.40 are 120.00. Four frames of three parts, 5 on hand, 2 on the way: 5 to buy, 10.00.

## Lock order
Keys of series and items first, then records by ID, the plan of entries last (ADR-0094 point 9). A press of all rows takes all of them before it writes.

## Deleted
`payment-run.ts` and its page; Ready to check; Reminders; `order-from-list.ts`, `made-plan-page.ts` and their pages in `surface-runtime.ts`; the gateway `buyingOrders` of the page. The starter step "Order from the buying list" brings the list "What to order" with it.

## Limits, in words on the page
50 rows of one press, 10 results of a group, 8 questions. A list of what must be ordered reads 2,000 items or says there are too many.
A press of rows each by itself begins no new row after 20 seconds: what is done is said, and "Go on with … rows" does the rest under the same yes.
Measured with 50 rows on this busy container: the review of each by itself 12 s, others wait 0.2 s at most; the review of all together 2.7 s, others wait 1.4 s at most.

## Known and left
- One place and one day for all orders of a press; an order's own name, place and day are changed on its draft. An item nobody wants is not ticked, instead of a quantity 0.
- In the real sign-in a ticked button and a ready list come only with the installed design; Customize there does not add them, and paying is closed. The page Reminders is gone there; "Send by email" of one record stays.
- "Prepare what is due" asks the right to every kind it may make.
- Not made again yet, each a later slice: Ready to bill, Journals that repeat, both approvals pages, "Use these dates".
- Not tested: a list whose type all companies share. An engine's act by clicking is shown on types only the tests know (invoices of hires, parts, orders); a move and a field change on a type no code names.
- The reminder engine names the sender that sends nothing, as both hosts do; a real mail service has to be named there too.

## What the general test over every source found here (point 54)
Without the right to invoice lines "Ready to check" showed no rows, as if nothing waited; now it is said to be kept back. A customer who may not be named was "a record you cannot open" in a column that did not say so. The two buying calculations named only the orders; they now name every list they add up.

## Answer to the review
1. **Warnings.** One function (`wordsBeforeMove`, `surface-runtime.ts`) gives what a person reads before a move: the owner's warnings, money still held, what is not billed, lines not billed, the record it opens, a move that posts nothing. The record's page, the board and the ticked rows call it. The runner takes it with every request (`TickRequest.beforeMove`); a sentence that cannot be read refuses that row; the digest holds them, so another figure is asked again. They stand on the review only, not on the page of what was done.
2. **Moves that post.** A posting rule's step and its step back say "It posts to the books." to the approver and above the yes, and only "each by itself" is offered. So is a move with a "warn" condition: its figures are of one record, after the one before it.
3. **Of what was filed:** a form sent again after its rows went away says what it did; a value kept from the person reads "not shown to you"; a move for all rows or none is proven on PostgreSQL. Left: the entry's amounts on the review of a posting move; "changed" does not say that a bill was paid in part.
4. **The short read (ACCEPT, `reviews/TICK-ACT-1-delta.md`), cured since:** a move that lets a record through at the credit limit is not offered over ticked rows, for only its own page shows the figures it needs; the steps a company rule proposes count as the move's own; an ended posting rule no longer "posts"; moves of two types are one action only where both are done alike; `all` is refused in words for a move with a warning. One unit case holds all five.
   Left for a later slice: a follower's action that is a posting rule's step is not said to post, on the ticked rows or on the record's own page; the choice to take goods off an order stays on the record's own page; the review of 50 rows was measured before each row read its warnings.
Tests: `ticked-moves` (types no code names: 2 entries, 80.00 each side; a warning that goes away between reading and yes; all or none) and `board-held-money` (CAD 300.00 held, said on the ticked row, asked again once released).

## Controls
`test/evidence/TICK-ACT-1.expected-red.json`: once for one form, a box only with the right of that row, the prepared drafts and the plan never from a part, closed where people sign in. Moved to the new code, none dropped: 8 of BUY-FROM-LIST-1 and PRICE-LIST-ANY-1, 1 of MADE-PLAN-1, 2 of BOOKS-MONTH-1, 3 of REPEAT-BILL-1. Run red and restored: the first four ta1, all eight of the first two, mp-stage-forgotten, mp-right-not-asked, bm1-other-figures-paid. The second session ran the rest red and restored, before SMART-LIST-1's last merge (b54f8f965 to 5c36f9191): ta1-warning-unsaid, ta1-warning-not-covered, ta1-posting-move-unsaid, mp-company-forgotten, mp-finished-twice, bm1-review-pays, rb1-one-sum-of-two-currencies, rb1-later-period-first, rb1-stale-draft-ticked, rb1-drafts-read-by-anybody and all six of SEND-MAIL-1 over `document-email-reminders`; reminder-sent-twice ran after that merge. rb1-later-period-first and reminder-sent-twice declare the tests they turn red besides, for the same harm. No control is left to run.

## Gates
On PostgreSQL, in this container. On the final code (SMART-LIST-1 merged): ticked-moves 4, ticked-rows 6, open-documents 6 (three rows ticked on page 2 of a source list, 3.00 paid), payment-run 13, board-held-money 1, ready-to-check 14, source-lists 12. On the code of the cure, before that last merge: ticked-rows-clicks 3, step-buttons-clicks 8, made-plan-edges 10, buying-orders 7, -safety 11, document-email-reminders 12, prepared-bills-safety 10, batch-271-joined 2. Before the cure: buying-orders-counting 12, -clicks 1, made-plan 6, -yard 5, -clicks 1, line-prices-buying 6, starter-complete-trades 10, batch-270-joined 6, document-emails 13, document-email-kinds 8, staff-open-kinds 1, prepared-bills 5, monthly-books-clicks 1, owner-clicks-ready-to-check 1.
Unit: every file ran once before the cure; the 98 files that touch what changed ran on the final code, 1,141 green. Compiler 249 (the time budget alone on an idle machine), integration 486 less the red named above. After the short read: ticked-moves 4, ticked-rows-clicks 3, board-held-money 1, eight unit files 326, ta1-posting-move-unsaid red and restored. Typecheck, eslint, prettier, `regen-shared --check`, the list of controls: clean. No full CI run was made.

## Test it yourself
1. Local demo, Customize: "Save a list view", "New list: What must be ordered", press "Draft “What to order”", Approve, Activate now.
2. Open "What to order", tick two items, press "Order". Change a quantity, press "Read what will happen": one draft for each supplier, with the total. "Change the answers" goes back. Confirm: both drafts are made; send the same form again: nothing is made.
3. On any list of your own: "Add a button", "one action (over the ticked rows)", choose a move, "The others are done". Tick three rows, one of which cannot go: two are done, one is named.

## Where it meets others
BUTTON-ACTS-1 (catalogue, engines, `staff_member_closed_part`), SMART-LIST-1 (sources, ready lists), IMPORT-BOOKS-1 (uses this runner for many rows). The join writes one last text of `staff_member_closed_part` with every lane's rows (ruling 44).
