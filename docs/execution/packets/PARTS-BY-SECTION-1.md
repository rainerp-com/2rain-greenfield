# PARTS-BY-SECTION-1: one work order for several sections, each part's cost under its own section

Status: BUILDING
CI tier: pending full
Branch `packet/PARTS-BY-SECTION-1` from `packet/BATCH-274` 2d55460ef. Critical: cost figures, one migration (0327, provisional). "Section" is only an example: the company names its own record type (a section of a job, a machine of a repair, a place of a hire). No new role, permission, ledger role, account, tax rule or kind of change; nothing is posted.

## STOPPED, for the orchestrator
1. **No page moves a saved line to another section.** The cost side is built and tested (it moves once, on that day). The button is not: links of saved records can only be set by an action that the compiler refuses on lines, by rule A9 of `LINK-SET-LATER.md` ("until a slice adds the header guard"), and S3/S4 of that note wait for a ruling. **Question: may this packet lift A9 for this one link, under the guard of the line's record, with a button on the line?** Until then a person takes the parts back, removes the line and adds it again.
2. **Splitting a task or line off to a new work order (B3) is not built.** It needs the same step 1 for the hold and the open rest. Nothing of it is started.
3. **The list to choose a section from (R6) is not narrowed yet.** It shows all sections; one of another job is refused in words and nothing is saved. `reference.within` narrows only lists a parent owns, so the shared line editor has to change.

## What a person gets
1. **Customize, "Planned cost", "Count the parts of each line for what it names"** (`declareCostPlan`, `keeping: byLine`): the one link of the line, and by which record "of the same job" is known, chosen from a list. What it names collects costs from then on. Chosen once. Closed in the real sign-in with its kind.
2. **A line of another job is refused, from either side:** at every write of the line, of its record and of the section (B1). A new line gets the section its record names, else the only one there is; with two it stays empty (R2). A copied line keeps its section where that still fits.
3. **The section's page:** its parts by month, when a line came or went, and a margin of its own with its parts in a column of their own. It says that hours clocked on lines have no cost there (R4). **The work order and the job:** the parts by section. On the work order the rows are its cost in the books: also "No ... named", what no line caused, and "Gone into finished goods" (R3).
4. **A section on a shared work order is started, finished and billed** (B2): the existing condition "every linked record is in one of these stages" also takes the link of a line; the stage is that of the record the line stands on. It cannot "stay so".

## The figures (PostgreSQL)
| Case | Result |
|---|---|
| 4 parts at 7.25: 3 for the frame, 1 for the gate | 21.75 and 7.25; 29.00 on the work order and the job |
| one of the frame put back | 14.50 and 7.25 |
| 1.00 of freight on 10, 3 of them out; undone | 14.70 and 7.35, together 22.05; back to before |
| the frame's line to the gate next month | gate 29.00; this month stays, next month -21.75 and +21.75; no entry, no account changes |
| the books closed up to the end of next month | the move counts on the first day after it |
| both parts made into stock | 7.35, 7.35, -14.70, together 0.00 |
| the frame has a work order of its own | 14.70 once; the work order beside it adds the gate's 7.35, never 22.05 |
| gate billed 600.00, on a shared work order | margin 592.75; the frame keeps 21.75 |

## How
- `lineStock.host.costFor` and migration 0327: `line_cost_places` (where a line stood from which day, by whom, no amount) and `stock_cost_taken` (the cents of a later cost for each movement, by a trigger after all shares of that cost, from the entry's own cents by largest remainder; an undo mirrors them). `line_cost_read` works every figure out from the movements: what was booked up to a day, each line at the section it named at the end of it (B5). No function of an earlier migration is stated again, so it does not meet SHOP-RESULT-2.
- Every door writes through `line-cost-for.ts`. Release verification is left out: it arranges records that belong to nothing.
- Who may see what items cost and may read the work orders sees it; others read "not shown to you" (R5). Reader 240 (provisional), also for the condition through a line.
- An hour (task) and a part name their section by two links of two line tables; only the part's link asks whether the job is the same.
- **Not a mark of the books** (confirmed by the design read): three kinds at most for all companies together.

## Limits
- Own records only (READ-SCOPE-1) is not asked apart: who may read the type reads the sums (R5, half).
- A move's own amount on the page is what the line had cost on that day, for show only.
- Two actions that wait for each other through lines are not found by the ring check.

## Gates

Running; written in when they are done.
