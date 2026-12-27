# SOURCES-MORE-1 — approvals, working time and issued papers as rows of any list

Status: BUILDING
CI tier: pull request

RULE ZERO: the blocks are the List and its saved views, on more entries of `engine-sources.ts`; yes, a company makes,
names, filters, rearranges and takes off each of these lists in Customize without us. No page is made here.
Base: packet/SMART-LIST-1, accepted at `7573d72eb`, merged.

## Open points, for the reader of the design
1. **Who may decide but may not open the record.** Today they see that a request waits and may only decline it. A row of a list
   rests on the list of its record type, so it is not in theirs. A row whose name goes with a right breaks point 54, and a list
   needs a query its page opens by. Until this is answered `Record approvals` does not go (slice 3).
2. **Suspended runs and waiting starts of workflows** are read by another database role, under the remedy right. They stay on the page
   `Approvals` of automations; only its waiting plans become a list.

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

## Answers to the design read (REVISE at `37c04e979`)
1 waiting and decided apart, windows of 92 and 400 days. 2 the branches word for word; a test holds a company's rows against the histories
of its records, person by person. 3 one builder of bindings (`approvalBindings`) for the worklist and the lists; own records in the statement; "mine" is
`viewerMayDecide`. 4 the same, before a day is summed. 5 a whole day's clock is in neither entries, days nor sums. 6 "on no job" is empty and says why, also for time in
another company. 7 Sent is a choice, empty for a draft. 8 a source of its own; see open points. 9 and 10 below.

## Before slice 2 (point 9)
The version of a request is its status, its step, the record's revision and image; the yes sends it back, and another one is shown again. The review
shows for each row what today's card shows (values old and new, line, amount and amount now, linked steps, warnings and stops, who else gives a step); what may not be
read offers only Send back. The refusals of `decide` stay the engine's. A proposed change is applied by the yes: the entry says so, each row by itself.
## Before slice 3 (point 10)
"Due this week" and "Recent documents" are views with a condition on a day, on each list. The list is offered before a page goes. To carry: decline without
approve, who can decide, "Reminders to send", and the addresses `?recordApprovals`, `?myTime`, `sending=notSent`, `?approvals`.

## Blocks near this one
| Block | |
|---|---|
| List over a source, figures in a List | widened by contract 4 |
| Hand-made Record approvals, Approvals of automations, My time, Your days, column Sent with its filter, Today's two lists | go in slice 3 |
| `clockTotals` (Hours of a record, a stored total) | left: a field of the design; Hours clocked is the engine's figure |

## Limits and filed
- Hours are rounded once to two decimals for each row, as the Time list writes them, so a list's total adds up what is shown. The sum of a day is rounded once from its seconds.
- A type every company shares is in no company's list; a request on one is decided on its record.
- The approval engine compares each waiting request with every request ever made (`move_approval_other_step`): slower with a long history. Filed.
- Red on the base, not of this packet: `learn-tour`, `standing-authority` 13 (`file_imports.principal_id`).

## Measured on this machine, four files at a time
10,000 clocked times and 3,200 days: a page 133 to 165 ms, days 182, whole days 272; the same 36 transactions as with three rows. Before the cure the same page took 20 s
on tables without statistics.

## Where this stands
Slice 1: time 11 and papers 5 green on PostgreSQL, approvals and automations running. Next: controls, a clicked test, then TICK-ACT-1 (code final) is merged for slice 2.
