# BATCH-286 — six finished pieces that each add a grant

Status: STOP (still being joined; not all pieces are ready yet)
CI tier: pull request
Branch `packet/BATCH-286` from `packet/BATCH-285` 8a8fe3d35, with its head 610ba33f9 merged. Integrator lane: no new feature. Critical: rights, money, what a person may not see. It goes into the queue only after the OWNER's yes to the grants below.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Every piece widens a block that exists (its own record names it); yes, on any record type. The join adds no page.

## Where this stands
TIME-RULES-1 and SOURCES-MORE-1 are joined; their database files run now. Next: BUTTON-ACTS-2.

## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| TIME-RULES-1 | `df1bfd1f5` | 0397, operation 281, page 280 | A company chooses what a clock asks: what was done, a break, a reason. Hours of a period are approved once and then stay as they are. |
| SOURCES-MORE-1 | `30c0d169c` | 0398, pages 281, 282 | What waits for a yes, clocked time and papers sent are ordinary lists, which a company names, filters and takes off. Requests are answered from the list, one by one or ticked. |

## The grants, for the owner's yes
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `platform.time_periods(uuid,text,uuid,date,date)` | north_star_runtime | reads the hours of a period | the type's own right to correct time, in that company; refuses who sees only their own records | Who may correct time sees the hours of a week or month in one list, to approve them. |
| `north_star_internal.move_approval_rows(jsonb,uuid,uuid,bigint,text,date)` | north_star_module_runtime | reads the requests of a company that wait, or that were decided | whether this person may decide, or asked it and still may ask | Whoever decides sees every request that waits in one list. |
| `north_star_internal.move_approval_told(jsonb,uuid)` | north_star_module_runtime | reads one yes or no | the same | Whoever neither decides nor asks is told nothing. |
| `north_star_internal.open_item_sends_read(text,uuid[],uuid[])` | north_star_module_runtime | reads which papers were sent | what the read of one paper asks | A list can say which invoices were not sent yet. |
| `north_star_internal.time_entries_read(uuid,text,text,uuid,uuid[],date)` | north_star_module_runtime | reads clocked time of a type, with break, answers and approval | the Time right of that type in that company; for an assistant its person's too | Whoever may see time on a record sees it in one list. |
| `north_star_internal.time_spans_of(jsonb,uuid,uuid[],date)` | north_star_module_runtime | reads when people were clocked in elsewhere, with no record or company named | the Time right of every type in the sum | A day's sum can say that something is missing in it. |
| `north_star_internal.workflow_approval_rows(uuid)` | north_star_module_runtime | reads the plans of automations that wait | what the page of plans asks (0070) | Plans of automations wait in a list too. |
| `north_star_internal.workflow_plan_answered(uuid)` | north_star_module_runtime | reads this person's own answer to a plan | the person signed in | Nobody answers a plan twice when an answer was lost. |

PUBLIC gets nothing.

## The join
- **Product files whose text is neither side's:** `reader-rungs.ts`, `projections.ts`, `surface-composition.ts`, `patch.ts`, `render.ts`, `targets.ts`, `serving-gateways.ts` (TIME-RULES-1 with 285: both sides' lines, no line changed by both).
- `company-rule-pins.json`: derived from the joined tree. What customer B is offered changed by exactly the lines by which TIME-RULES-1 changed it on its own base (compared as text, line by line).
- With SOURCES-MORE-1: `component-registry.ts`, `list-declaration.ts`, `surface-runtime.ts`, `withheld-names.ts`, `engine-source-list.ts`, `list-behavior/index.ts`, `reader-rungs.ts`, `projections.ts`, `patch.ts`, `serving-gateways.ts` (both sides' lines); `time-entries-source.ts` (its function, TIME-RULES-1's columns); `time-clock.ts` (`daysOf` is gone, its sum lives in the list); **written here, read them first:** `time-source.ts`, `time-read.ts`, `0398_engine_rows.sql`.
- **Meeting point, clocked time:** the list "Clocked time" has Break, What was answered, To be filled in and Approved, in the words of the record's own Time list; "Time by day" and "Whole days" have the break and hours without it; a break is time on no job. Test: `time-rules-approved`, "a list over clocked time tells ..."; `time-rules`, "a day and a job run side by side ...".
- The four columns are always offered, so a list keeps them when a company takes its rule off; a ready list shows them only where a clock asks something.
- `time_told` is asked only of a time that can have something to tell: 13,200 times with nothing to tell cost 74 ms instead of 515, all with everything 0.9 s.
- **With 285's BILL-CONTROL-1 (approvals because of a line):** SOURCES-MORE-1 gave the approval one card for the record's page and for the act beside a row, so the lines above a limit stand in that card (`approval-card.ts`, `approval-answers.ts`): the same table, or how many they are to whoever may not read the figures. The lists of what waits hold a request on an engine's own act (Issue) too (`approvalBindings` asks `approvedMoveOf`). Files that are neither side's: `approval-card.ts`, `approval-answers.ts`, `move-approval-service.ts`, `surface-composition.ts`, `component-registry.ts`, `list-declaration.ts`.

## Functions stated by more than one piece
| Function | By | Last text |
|---|---|---|
| `platform.time_entries_for_record` | TIME-RULES-1 0397, SOURCES-MORE-1 0398 | 0398: reads through `time_entries_read`, which carries TIME-RULES-1's `time_told`; an entry answers the same keys as before |
