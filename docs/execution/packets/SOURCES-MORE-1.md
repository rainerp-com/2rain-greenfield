# SOURCES-MORE-1 — approvals, working time and issued papers as rows of any list

Status: BUILDING
CI tier: pull request

RULE ZERO: the blocks are the List and its saved views, on more entries of `engine-sources.ts`; yes, a company makes,
names, filters, rearranges and takes off each of these lists in Customize without us. No page is made here.
Base: packet/SMART-LIST-1, accepted at `7573d72eb`, merged.

## Ruled by the orchestrator (`d13c6ec6cc`)
1. **Who may decide but may not open the record**: it is no row. The list says "2 more requests wait on records you may not open.", asked of the same
   worklist and right, for each company, nothing when there is none; also its search, a tab, its file, a card of Today and the assistant. Nobody answers one they cannot read.
2. **Suspended runs, waiting starts**, and a plan that no list tells (of no single company, or on a record its reader may not open) stay on the page `Approvals` of automations
   until CODE-FLOW-1's sources join in batch 284.

## What is declared
| Source | One row | Its own right |
|---|---|---|
| `northstar.approvals` waiting | one request that waits, or whose yes no longer counts | `move_approval_worklist`, or asked it and still may ask |
| `northstar.approvals` decided | one that was approved, done or sent back | the history's branches of 0300: may decide, or asked it |
| `northstar.automations` waiting | one plan of an automation | `workflow_approval_worklist` (0070) |
| `northstar.time` entries, days, shifts | one clocked time; one person's day; one clock of a whole day | the Time right of each type, for an assistant its person's too (0285) |
| `northstar.papers` issued | one issued paper that stands | the list and the state field; "Sent to" where every customer's name may be seen |

Each asks the list of the record's type besides, and keeps a person to their own records inside the statement.
Figures: **Hours clocked**, **Sent**, **Waits for approval, as far as you may know** (empty is not a no). No wage and no cost anywhere.

## contract(ENGINE-SOURCES) 4
`reaches`: a source that grows for good goes back so many days; the list stores its number (`days`), Customize asks for it, and the page, the
file, a card and the assistant say it. Without a day of its own a paper is never left out. `rowVersion`: a row's version reaches the page.

The design read (REVISE at `37c04e979`) is answered: windows of 92 and 400 days, one builder of bindings for worklist and lists, own records inside the statement and before a
day is summed, "on no job" empty where some time is not told, a test that holds a company's rows against the histories of its records, person by person.

## Slice 2: answered from a list
Entries `approveRequest`, `sendBackRequest` (approvals) and `approvePlan`, `sendBackPlan` (automations), beside the rows of the source; the two of
approvals also over ticked rows, each by itself. New in the shared blocks: an entry may rest on no operation (its engine alone says who may, `whoMay` says it
in words, rung 276), it stands beside the rows of a list over its source, and a ticked row carries the row of its source.
The card is one module (`runtime/approval-card.ts`), drawn by the record page and by the act: what was asked, record, line, amount and amount now, every value,
linked steps with figures, warnings and stops, "comes in as", who else gives a step. What may not be read offers only Send back, with the reason in words.
The yes covers the request (status, step, lapse) and every word of the card; the record's image, the right and the step are the engine's own comparison under its
lock, and all its refusals are kept. A change is made by the yes that approves it: the entry says so. `did` is this person's own answer to this request.
A plan sends its cursor, fence and digest as shown. The workflow engine keeps no reason, so none is asked; a plan may be to make a record that is not there yet, so it is not ticked.
As today, a change of the application ends the requests made before it: they can only be sent back, and the act says so.
## Slice 3: the pages are gone
| Was made by hand | Now |
|---|---|
| Record approvals | list "Approvals" with its two buttons; the record keeps its own card and form |
| My time, Your days | lists "Time" (tab "Mine"), "Time by day", "Whole days" |
| column "Sent", filter "Issued, not sent" | figure "Sent" as a column of any view; list "Issued papers", first tab "Issued, not sent" |
| Today: Recent documents, Due this week | views with a condition on a day, and their cards |

Customize says "Lists that are ready for you" for each part of a design with an engine and no list, with one press. The addresses `?recordApprovals`, `?myTime` and
`sending=notSent` (in the company it names) lead to the list; without one they say where to add it and name what waits for this person, so nobody loses sight of a request.
The shipped start has three more steps: What waits for an approval, Which papers you sent, What came in and went out this week. It gives no due date, so "Due this week" is a
condition a company sets on its own date. Time comes by the press, because no step of the start turns the clock on.
Found by the older tests: a list over an engine counted as the list of its record type, so a company with "Issued papers" lost "Show open balances" on a payment. Cured where a
type's list is looked up (`pickerListSurfaceFor`, the switch of the company, the names of a type).
The older tests of each page ask the lists and keep their figures and refusals. Four controls of deleted code point at what took its place.

## Test it yourself
1. Customize, "Lists that are ready for you": press Add "Approvals", approve, activate. Open it from the menu; press Approve beside a row, read, give a reason, say yes.
2. Tick three rows and press Send back: each is answered by itself, and a row that cannot be answered says why.
3. Take the right to read the record from somebody who may decide: their list says how many more wait, and nothing of them.
4. Issue two invoices, mark one as sent: "Issued papers" shows the other under "Issued, not sent".
5. Clock in and out twice: "Time by day" has one row for the day with the sum; the tab "Mine" has only your own.

## Blocks near this one
| Block | |
|---|---|
| List over a source, figures in a List | widened by contract 4 |
| Hand-made Approvals of automations | plans are a list; the rest of the page goes with batch 284 |
| `clockTotals` (Hours of a record, a stored total) | left: a field of the design; Hours clocked is the engine's figure |

## Limits and filed
- Hours are rounded once to two decimals for each row, as the Time list writes them, so a list's total adds up what is shown. The sum of a day is rounded once from its seconds.
- A type every company shares is in no company's list; a request on one is decided on its record.
- The approval engine compares each waiting request with every request ever made (`move_approval_other_step`): slower with a long history. Filed.
- Red on the base, not of this packet: `owner-clicks-distribution` (the words after nothing was taken from stock), `learn-tour`, `standing-authority` 13 (`file_imports.principal_id`), `block-pairs` 2, `refusal-words` 2, `test-lock-observability`,
  `semantic-gateways` 15. Here only: files that need Docker, the pinned Node 22.22.2, or an idle machine.
- Measured here, four files at a time: 10,000 clocked times and 3,200 days, a page 133 to 165 ms, days 182, whole days 272; the same 36 transactions as with three rows.

## Where this stands
Slices 1, 2 and 3 are built. The controls, all unit files and the PostgreSQL files this touches run once more; then CODE FINAL and its one read.
