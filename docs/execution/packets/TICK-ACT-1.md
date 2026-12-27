# TICK-ACT-1 — Tick several rows, read once, one yes

Status: BUILDING
CI tier: pull request
Branch `packet/TICK-ACT-1` from `packet/BATCH-281` 8ff7509bb. Critical by content: money, stock, rights.
**RULE ZERO, the test:** the block "Action on ticked rows" (Customize, "Add a button", on any list) makes this; a company puts the same button on its own list, for its own record type, without us.

## Where this stands
- **Done:** the block, its runner and its pages; made again from it, with the hand-made page deleted and its tests moved: Pay several bills, Ready to check, Reminders to send, Order from this list, Plan for made parts.
- **Not done:** merge of SMART-LIST-1 after a5ba11441 and BUTTON-ACTS-1 after 9b66081c6 (built at 106e1f7c9); `test/evidence/TICK-ACT-1.expected-red.json`; the re-pointed controls of BUY-FROM-LIST-1, PRICE-LIST-ANY-1, MADE-PLAN-1, BOOKS-MONTH-1, REPEAT-BILL-1 are not run yet; the gates of FIX-252.
- **Exact next step:** those two merges, then the controls.
- **Red or not known:** `batch-270-joined` 4 of 6 ("who sees only their own jobs gives no numbers", "a number hidden from the role"): not known whether it is ours; compare at 9b66081c6. `step-buttons-clicks` 6 of 8 and `owner-clicks-ready-to-check` had a 20 s click time out beside other runs: run each alone.
- **Tests that ran** are under "Gates".

## The contract
1. **Design:** one member, `addPopupActionRevision`, place `tickedRows`: the act, `all` or `each`, what is asked once and what in each row, the figure that is added up. A release without one keeps every byte. No list of acts stands in a design or a release: the server works out at load what a design uses (`view.engines`).
2. **Catalogue** (`step-catalog.ts`): an entry says in `ticked` how rows go together (`row`, or `link`: one result for each value of a link and currency), which of `all` and `each` the books allow, and what the act asks itself (`asks`). Added: `settle`, `sendReminder`, `prepareDue`, `orderItems`, `draftNeeds`.
3. **Engine** (`runtime/src/tick-engine.ts`): found by the entry's kind. It takes rows and answers with figures and sentences. It knows no list and no page; the runner knows no engine.
4. **Runner** (`postgres-provider/src/tick-run.ts`): the review is the press itself, undone. `all` is one commit with every lock first; `each` is one commit for each row, exactly the single press. The press works everything out again and compares its digest before it commits.
5. **Twice:** every key comes from the form's key. A form sent before says what it did then. A lost answer is "not known yet": the same yes again, or only looking.
6. **Rights:** exactly those of the act, for each row. A row a person may not do it on has no box and is not counted.
7. **Sources** (SMART-LIST-1): the two buying calculations are sources (`buying-needs-source.ts`) with a ready list each. New for every source: `actsWhen` (a row that says no has no box), `inTurn`, `explains` ("How this is worked out").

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

## Known and left
- One place and one day for all orders of a press; an order's own name, place and day are changed on its draft. An item nobody wants is not ticked, instead of a quantity 0.
- In the real sign-in a ticked button and a ready list come only with the installed design; Customize there does not add them, and paying is closed. The page Reminders is gone there; "Send by email" of one record stays.
- "Prepare what is due" asks the right to every kind it may make.
- Not made again yet, each a later slice: Ready to bill, Journals that repeat, both approvals pages, "Use these dates".
- Still owed: how long a review of 50 rows holds its locks; an own made-up type with an engine's act by clicking; a list whose type all companies share.

## Gates
On PostgreSQL, in this container, before the merges named above: buying-orders 7, -safety 10, -counting 12, -clicks 1, made-plan 6, made-plan-yard 5, made-plan-edges 9, line-prices-buying 6, ticked-rows 5, ticked-rows-clicks 3, open-documents 4, payment-run 13, ready-to-check 13, document-emails 13, document-email-kinds 8, document-email-reminders 11, prepared-bills 5, source-lists 9, all green. Typecheck and eslint clean; changed unit files green. A full run was not made.

## Where it meets others
BUTTON-ACTS-1 (catalogue, engines, `staff_member_closed_part`), SMART-LIST-1 (sources, ready lists), IMPORT-BOOKS-1 (uses this runner for many rows). The join writes one last text of `staff_member_closed_part` with every lane's rows (ruling 44).
