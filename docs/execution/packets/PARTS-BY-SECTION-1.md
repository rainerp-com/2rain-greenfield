# PARTS-BY-SECTION-1: one work order for several sections, each part's cost under its own section

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/PARTS-BY-SECTION-1` from `packet/BATCH-274` 2d55460ef. Critical: cost figures, one migration (0334; 0327 in the lane). "Section" is only an example: the company names its own record type (a section of a job, a machine of a repair, a place of a hire). No new role, permission, ledger role, account, tax rule or kind of change; nothing is posted.

The three stops, as ruled on 26 December (c547c6269): a button puts a saved line on another section (built; A9 of `LINK-SET-LATER.md` is lifted for this one link and nothing else); splitting a line off is filed as SPLIT-WORK-ORDER-1; narrowing the list of the line editor is filed, the button's own page offers only sections of the same job.

## Code review: REVISE at 7fd659a75, three points; ACCEPT at 420382a07, which cures them, each red first
- **C1.** Lines with stages of their own are asked for those again; only a line without stages is asked for its record's. A hire with lines Out and Back compiles to the same whole release as on 2d55460ef; before the cure the change was refused ("has no stage Back").
- **C2.** Each rule answers for itself, in a fixed order. A site with 7.25 on its own line and 21.75 on a work order: together 29.00, no third row (before: "Not from a line" -21.75, together 7.25). A zone named by lines that takes parts itself: its 21.75 stay in its margin beside its own 14.50, and 600.00 billed less 21.75 is 578.25 (before: no column for them).
- **C3.** Where every line must name its section the choice is made without a button (the writer refuses to change a required link), and the approver reads why and what to do: add a new line. Before: COMPILER_SET_RELATION_UNSUPPORTED.
- **Ruling: the condition through a line carries a marker** (`throughLines`), written by the form and the assistant's draft, asked for in words where it is missing, and closed in the real sign-in by one row in `staff_member_closed_part` (0334, 0332's text otherwise).

## What a person gets
1. **Customize, "Planned cost", "Count the parts of each line for what it names"** (`declareCostPlan`, `keeping: byLine`): the one link of the line, and by which record "of the same job" is known, chosen from a list. What it names collects costs from then on. Chosen once. Closed in the real sign-in with its kind.
2. **A line of another job is refused, from either side:** at every write of the line, of its record and of the section (B1). A new line gets the section its record names, else the only one there is; with two it stays empty (R2). A copied line keeps its section where that still fits.
3. **The section's page:** its parts by month, when a line came or went, and a margin of its own with its parts in a column of their own. It says that hours clocked on lines have no cost there (R4). **The work order and the job:** the parts by section. On the work order the rows are its cost in the books: also "No ... named", what no line caused, and "Gone into finished goods" (R3).
4. **A section on a shared work order is started, finished and billed** (B2): the existing condition "every linked record is in one of these stages" also takes the link of a line; the stage is that of the record the line stands on. It cannot "stay so".
5. **"Change “For section”" beside each line on the work order's page:** choose a section of the same job, read both names, the day it counts from and the cost that goes along ("CAD 22.05, what its parts have cost so far, leaves Sections Frame and comes to Sections Gate"), press "Move the line". Who may not see costs reads that the amount is not shown. A line cannot be put on no section by it.

## The button, and why it is safe
- One action, made only by `declareCostPlan` `byLine` (`costFor.setBy`), with the permission that edits the line; the compiler refuses one on any other link of a line, a second one, and one with another right.
- The writer refuses it from every door but the page (`activeLineCostMove`): a plain press, the API and the assistant are tested with a valid yes; a workflow, a link or a set reaches the same writer without the page's mark. The assistant is not offered it.
- Line, then record, are held (ADR-0094 point 9). What was agreed to is read again there: both revisions, both sections, the day, the cost, what waits. Any difference writes nothing.
- Where an edit of the line is refused, so is this: a waiting slip, a closed record and a missing right are tested; a billed line and an approval go through the same checks as the edit and are not tested here.
- **Found on the way:** any release with a link-setting action opened no page at all (`INVALID_SURFACE_BINDING`), as no design had one before. Cured in `surface-contract.ts`.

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
- `lineStock.host.costFor` and migration 0327: `line_cost_places` (where a line stood from which day, by whom, no amount) and `stock_cost_taken` (the cents of a later cost for each movement, by a trigger after all shares of that cost, from the entry's own cents by largest remainder; an undo mirrors them). `line_cost_read` works every figure out from the movements: what was booked up to a day, each line at the section it named at the end of it (B5). One function of an earlier migration is stated again: `staff_member_closed_part`; the join writes one last text with all rows.
- Every door writes through `line-cost-for.ts`. Release verification is left out: it arranges records that belong to nothing.
- Who may see what items cost and may read the work orders sees it; others read "not shown to you" (R5). Reader 245 (240 in the lane), also for the condition through a line.
- An hour (task) and a part name their section by two links of two line tables; only the part's link asks whether the job is the same.
- **Not a mark of the books** (confirmed by the design read): three kinds at most for all companies together.

## Limits
- A later cost booked before this migration has no cents for each movement: the work order shows it under "Not from a line", the section does not (14.50, not 14.70). No company is live (ADR-0066).
- Own records only (READ-SCOPE-1) is not asked apart: who may read the type reads the sums (R5, half).
- A move's own amount on the section's page is what the line had cost on that day, for show only.
- Two actions that wait for each other through lines are not found by the ring check.
- A design in which something else holds the link in place gets no button, and the approver reads that. A block added later that needs the link to stay is not checked against the button.
- The page lists up to 1,000 sections of a job, without a search.

## Filed
- **Later costs booked before 0327** have no cents for each movement: the work order shows them under "Not from a line", the section does not. Fine while no company is live (ADR-0066); to be said to the approver before the first one.
- The review's other remarks: how many lines name another job's section when the choice is made; three functions find a line by its id without the company; books closed in the very second of a move; who sees the posted cost but not what items cost loses the work order's margin; two moves on one work order may deadlock (no data lost).
- **SPLIT-WORK-ORDER-1:** one task or line split off to a new work order by a press, what was done staying where it was done. It needs: the open rest of the line on the new order and the old line cut to what was taken; the hold and what was ordered for the line moved with the rest in the same transaction; hours, slips, returns and bills left on the old line; the plan of both orders; the stages and the approval in which it may be pressed; a yes that names both orders and each quantity.
- **LINE-LIST-WITHIN-1:** the line editor's list of sections shows other jobs' too (refused in words, nothing saved); `reference.within` narrows only lists a parent owns, so the shared editor has to change.

## Controls (`test/evidence/PARTS-BY-SECTION-1.expected-red.json`, 16)
All 16 run by the runner on this branch, each red for its declared reason, then restored green: `pbs-other-job-refused`, `pbs-only-where-one`, `pbs-later-cost-forgotten`, `pbs-return-forgotten`, `pbs-move-rewrites-months`, `pbs-into-closed-month`, `pbs-cost-told`, `pbs-margin-without-parts` (declares the new test beside its own), `pbs-linked-counted-twice`, `pbs-other-door`, `pbs-agreed-again`, `pbs-a9-others`, `pbs-same-right`, `pbs-slip-waits`; new `pbs-rule-by-itself` (C2) and `pbs-through-line-closed` (the marker's row).
Older controls on what stays closed, pointed at the new text, run red and restored: `batch-266-shares-closed-for-staff`, `batch-268-prepared-closed-for-staff`, `batch-268-corrections-closed-for-staff`, `b271-waiting-lines-open-for-staff`, `chart-closed-in-the-database`, `mt-open-in-database`, `papers-linked-closed-for-staff`, `credit-limit-open-for-staff`. None deleted.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8; code of 420382a07)
- Types, eslint on every changed file, `regen-shared --check`, database snapshot (327 migrations; only the two functions' text changed): clean. The replay snapshot was not made again in this round.
- **PostgreSQL**, tests passed, none failed: `parts-by-section` 8, `-moved` 7, `-billed` 4, `-button` 8, `-both` 2 (new), `cost-plan` 11; with the condition on linked records: `record-facts-linked` 6, `record-facts-many` 3, `record-stays` 12, `billed-stands` 14, `-free` 9, `-clicks` 9, `sections-one-bill` 6, `-rules` 6, `-clicks` 3, `proof2-make-contract` 25, `proof2-make-paper` 3, `proof2-repair-stock` 13, `record-follows-billed` 1, `batch-271-sections` 4, `batch-272-sections` 6, `batch-273-let-go` 4, `-signed` 6, `-taxed` 4, `customer-terms-sections` 2. Not run again: `proof2-make-build`, `link-set-later`, `line-host*`, `structure-writers` (green at 7fd659a75).
- `proof2-make-contract` failed once (14 parts, `openItemPost.forwardDate`): that run began 05:58 UTC and passed the company's midnight at 06:00. Again on the same code, and on 2d55460ef: 25 of 25. The day change is the likely cause, not a proven one.
- **Compiler** 239, **integration** 480, **unit** 6,592 and walkthroughs 511. Three unit reds: `publish-set` and `language-conformance-ledger` were stopped by the machine for memory and passed alone (8, 24); `new-change-kind` 1 is red on the base 2d55460ef too.
- **Architecture** 455: 447 passed, 8 red. **Left for the orchestrator, by name** (a real Docker, or not root): in `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains"; in `repository-hygiene` "matrix lock and legacy-process waits fail busy"; in `test-lock-observability` "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease". **Red without this packet:** `test-lock-observability` "each derived container-bearing entry point ..." and "the matrix downgrades only after ..." (`declare-result-mark-customize.test.ts` reaches a database world by its imports). `compile-perf-combined` alone: 5 of 5.
## Not verified
Hosted CI and the full matrix; the button in a real browser or at phone width (the test presses it over HTTP); a real model call.

## Test it yourself
1. Customize, "Planned cost" of the work order: "Count the parts of each line for what it names". Approve and publish.
2. A job with two sections, one work order, two lines, one for each. Open it and take the parts: both sections show their own cost.
3. On the work order press "Change “For section”" beside line 1, choose the other section, read the page, press "Move the line". Both sections and the work order show it; the work order's total is the same.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/parts-by-section-button.test.ts` (four minutes).
