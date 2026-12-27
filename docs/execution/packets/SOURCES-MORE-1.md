# SOURCES-MORE-1 — approvals, working time and issued papers as rows of any list

Status: BUILDING
CI tier: pull request

RULE ZERO: the blocks are the List and its saved views, on more entries of `engine-sources.ts`; yes, a company makes,
names, filters, rearranges and takes off each of these lists in Customize without us. No page is made here.
Base: packet/SMART-LIST-1 at `cc92861f89` (contract(ENGINE-SOURCES) 3).

## Questions for the owner
None yet.

## What is declared
| Source | One row | Columns | Its own right |
|---|---|---|---|
| `northstar.approvals` waiting and decided | one request | record, kind, what, step, of, asked by, since, state, mine to decide, asked by me, decided by, on, reason | the engine's own rule for each row (`move_approval_worklist`: may decide, or asked it), and the list of the record's type |
| `northstar.time` entries | one clocked time | record, kind, person, mine, day, from, to, hours, state, marks, note | the Time right of the type, and its list |
| `northstar.time` days | one person's day | person, mine, day, first, last, hours, entries, still running | the same |
| `northstar.time` whole days | one clock of a whole day | the same, with on jobs and on no job | the same |
| `northstar.papers` issued | one issued paper | record, kind, date, sent, on, how, to, send number | the type's list and its state; "to" as today: who may see the customer's name |

Figures beside a record: **Sent**, **Waits for approval**, **Hours**. Known for every record, so a view compares, sorts and counts by them.
No wage and no cost is in any of them.

## What exists and is reused
- `move_approval_worklist` (0300), `workflow_approval_worklist` (0070): who may see and decide a request. Not restated in code.
- `time_entries_for_record` (0303) with `time_holds`; `open_item_sends_of`, `open_items_not_waiting` (0243).
- `documentSendOperations`: which papers are ours to send. Its rule moves to the model, so that both halves ask the same one.
- The list, conditions, ready lists, files and cards of SMART-LIST-1, unchanged.

## Doors that change
One migration of reading functions (a company at once instead of one record): each asks the same right as the one for a
record, and the older function reads through it, so there is one way to read. Granted to the reading role only. No
permission, role, table or account.

## Blocks near this one
| Block | |
|---|---|
| List over a source, figures in a List | used as they are |
| Hand-made Record approvals, Approvals of automations, My time, Your days, column Sent with its filter, Today's two lists | deleted in slice 3 |
| `clockTotals` (hours of a record, stored total) | left: a field of the design; Hours is the engine's figure of clocked time |

## Slices
1. Sources and figures. 2. Approve and Send back beside a row and on ticked rows (after TICK-ACT-1). 3. The pages away.

## Where this stands
Design written; slice 1 is being built.
