# SOURCES-MORE-1 — approvals, working time and issued papers as rows of any list

Status: BUILT (gates green in lane; full CI rides the orchestrator batch). Read twice; ACCEPT at 7be4529c2, and of 7be4529c2..ad114c781 by the orchestrator
CI tier: pull request

RULE ZERO: the blocks are the List and its saved views, on more entries of `engine-sources.ts`; yes, a company makes,
names, filters, rearranges and takes off each of these lists in Customize without us. Base: packet/SMART-LIST-1, TICK-ACT-1.

## Ruled by the orchestrator (`d13c6ec6cc`)
1. **Who may decide but may not open the record**: it is no row. The list, its search, a tab, its file, a card and the assistant say "2 more requests wait on records you may not open."; nobody answers one they cannot read.
2. **Suspended runs, waiting starts**, and a plan the list does not tell stay on the page `Approvals` of automations until CODE-FLOW-1's sources join in batch 284.

## What is declared
| Source | One row | Its own right |
|---|---|---|
| `northstar.approvals` waiting | one request that waits, or whose yes no longer counts | `move_approval_worklist`, or asked it and still may ask |
| `northstar.approvals` decided | one that was approved, done or sent back | the history's branches of 0300: may decide, or asked it |
| `northstar.automations` waiting | one plan of an automation | `workflow_approval_worklist` (0070) |
| `northstar.time` entries, days, shifts | one clocked time; one person's day; one clock of a whole day | the Time right of each type, for an assistant its person's too (0285) |
| `northstar.papers` issued | one issued paper that stands | the list and the state field; "Sent to" where every customer's name may be seen |

Each asks the list of the record's type besides, and keeps a person to their own records inside the statement. Figures: **Hours clocked**, **Sent**, **Waits for approval, as far as you may know** (empty is not a no). No wage and no cost anywhere.

**contract(ENGINE-SOURCES) 4:** `reaches`, how far back a source that grows for good goes; the list stores it (`days`), Customize asks for it, every reader says it. `rowVersion`: a row's version reaches the page.

## Slice 2: answered from a list
`approveRequest`, `sendBackRequest` (approvals, also over ticked rows, each by itself), `approvePlan`, `sendBackPlan` (automations), beside the rows; an entry may rest on no operation (rung 278: its engine says who may).
One card (`runtime/approval-card.ts`) for the record page and the act; what of it may not be read leaves only Send back. The yes covers the request and every word of the card; image, right and step are the engine's
own comparison under its lock. As today, a change of the application ends the requests made before it: they can only be sent back, and the act says so.

## Slice 3: the pages are gone
| Was made by hand | Now |
|---|---|
| Record approvals | list "Approvals" with its two buttons; the record keeps its own card and form |
| My time, Your days | lists "Time" (tab "Mine"), "Time by day", "Whole days" |
| column "Sent", filter "Issued, not sent" | figure "Sent" as a column of any view; list "Issued papers", first tab "Issued, not sent" |
| Today: Recent documents, Due this week | views with a condition on a day, and their cards |

Customize says "Lists that are ready for you" for each part of a design with an engine and no list, with one press. `?recordApprovals`, `?myTime` and `sending=notSent` lead to the list.
The shipped start has three more steps: What waits for an approval, Which papers you sent, What came in and went out this week. Time comes by the press, because no step of the start turns the clock on.
The older tests of each page ask the lists and keep their figures and refusals; four controls of deleted code point at what took its place.

## The two code reads' points, cured
- **A, E, G.** `?recordApprovals` leads on only where the list tells all of it; else it names the rest: requests on a type every company shares, and in the person's other companies. The lists of
  approvals and of plans count the same by a second sentence (`elsewhere`, **contract(ENGINE-SOURCES) 5**), never what is hidden. The companies are asked together, what waits once for a request, and again after an answer given in it (point P).
- **B.** The page of plans leaves out only the runs that the list's own read gives this person (`list-told.ts`). Tests: a type whose list is not theirs, a plan the list does not give, both at once.
  Somebody kept to their own records beside an automation cannot be built today: Customize and the compiler refuse it; a test holds that.
- **C.** `time_spans_of` asks for the right to the time on each type of its sum, a person's and their assistant's. No clock can stand on a shared record (Customize, compiler and database refuse; tested).
- **D, F.** "My time" stands in the menu only where the list is there or can be made (`staffMakesLists`: every part a ready list needs is open). "Add it in Customize" is said only to whom Customize offers it.
- 500 requests waiting: a page 294 ms, the other company's 272, the figure 332, the address 870 (13,485 before), with three companies 929.

## What is missing in the real sign-in
Nobody there can make a list over an engine or its buttons yet (`listLabel`, `conditions`, `totals`, `engineAction`, `tickedRows` are closed). So people have **no page of their own hours** and
no filter "Issued, not sent" there; the time stands on each record's own page, and whether a paper was sent on the paper. "Record approvals" stays in the menu: it names each request, and it is
answered on its record. Opening these parts is the owner's question.

## Test it yourself
1. Customize, "Lists that are ready for you": press Add "Approvals", approve, activate. Open it from the menu; press Approve beside a row, read, give a reason, say yes.
2. Tick three rows and press Send back: each is answered by itself, and a row that cannot be answered says why.
3. Take the right to read the record from somebody who may decide: their list says how many more wait, and nothing of them.
4. Issue two invoices, mark one as sent: "Issued papers" shows the other under "Issued, not sent".
5. Clock in and out twice: "Time by day" has one row for the day with the sum; the tab "Mine" has only your own.

Blocks near this one: List over a source and figures in a List, widened (contracts 4, 5); Hand-made Approvals of automations, the rest goes with batch 284; `clockTotals` (a stored total), left: a field of the design.

## Limits and filed
- Hours are rounded once to two decimals for each row, so a list's total adds up what is shown; the sum of a day once from its seconds.
- A type every company shares is in no company's list; a request on one is named at `?recordApprovals` and decided on its record.
- Your own time in another company is in that company's list; `?myTime` opens one company. A company that had the column "Sent" adds it again. "How many times sent" counts sends taken back.
- With hundreds waiting in each of two companies the address still reads those of one of them, one by one; and for a person kept to their own records each request they could answer outside the list is asked for by itself.
- Without a test: the second sentence on page 2, a card, the file and the assistant (the path of the first one, which is tested); that the real sign-in's server is given `staffMakesLists()`.
  `plans-beside-lists` gives both sides the same plans in place of the workflow engine; `workflow-record-created-approval` has the real one.
- The approval engine compares each waiting request with every request ever made (`move_approval_other_step`): slower with a long history. Filed.
- Measured: 10,000 clocked times and 3,200 days, a page 133 to 165 ms, whole days 272; the same 36 transactions as with three rows.

## Resolved by hand in the merge of b3fdd18bcb (076e29cf8), to be read once more
- `engine-source-list.ts`: the rights keep `beside`; `rowsOfRecord` gives a source that grows for good its period (`reaches`, said by `page-part-answers.ts`); `serving-gateways.ts`: `beside` and `mayDo` in one reader.
- `time-source.ts`, `time-entries-source.ts`: the time of ONE record (its page, `source.entries`) and the list of all times met under one name: one provider declares both, the list is `source.clocked`.
- `step-engines.ts`: an act that only reads and one that rests on no operation are both its engine's alone to allow; `step-catalog.ts`, `source-list-targets.ts`: both sides.
- Migration 0381 is 0394, readers 265 and 276 are 277 and 278; the pins, golden pages (the stylesheet's name alone) and `db/schema.snapshot.json` are made again.

## Where this stands
BUILT on b3fdd18bcb. To be read once more: the resolutions above, and what followed ad114c781: point P; the answer to a request is said at the list's address, so the page made for it by hand is gone and
the list of old pages (`general-blocks.baseline.json`) lost two headings and two addresses, with one general heading and those two addresses under `general`; `list-told.ts` reads no page contract.
Gates here: types, lint, `regen-shared --check`, 8,545 controls valid, the two new ones red as declared; unit 8,049; compiler 249; integration 485; 38 PostgreSQL files; the browser spec `purchase-approvals`.
Architecture 492: red here only the four matrix tests that need a real Docker and the two leases that need a user who is not root, as on the base. Not run: the other browser specs, the PostgreSQL files it does not touch.
