# SAY-FLOW: workflows and the making of papers say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of buttons that make records from others it knew half, of workflows nearly nothing. Now it knows what they ask.
- **An example, in one of our own test companies.** A job can be made without saying what it makes. "Finish" then makes a line from that empty box and refuses. The check says so. Now it also stops saying it once the owner shows "Finish" only on jobs that do say it; before, the warning stayed whatever anybody did.
- **What the reader found, cured.** "Move lines" can put lines into a new record, and the check was silent that whoever does it needs the right to make one, and that a check of the company may refuse it. Now that is told as an act of its own, "…, into a new one". And it no longer names somebody who may not read what a check looks at.
- **What did not move:** of 108 types that companies built it still says "nothing found" of 26: none has a workflow, and no button of theirs waited for this piece. What a workflow's own code does stays "not known", always.
- **Gone since batch 303:** "Say yes" now has a box for what an action asks. My older sentence, that it has none, was no longer true and is taken out.

Branch `packet/SAY-FLOW`, cut from b4d65b8848, with `packet/SAY-1` at 8f765e95ff merged in (SETUP-CHECK-1, main with batch 303). Read at 2f170c9560: REVISE (`reviews/SAY-FLOW.md`). Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads what a design declares, and names no trade, record type or field. Its tests stand on made-up types (lamps, stoves, trips).

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Presses |
|---|---|---|
| **First act:** the button that makes a record, whole | 24, tools included | 31 |
| Workflows: the start, what it makes, a proposal and its yes, a wait for a day | 43, 20 of them waiting for runs | 23 |
| Undo what a press made; move lines | 10 | 18 |
| A bill that gathers records (`collect`, read and not changed) | 7 | 18 |

In `config-blocks-flow.ts`, and since the cure `config-blocks-checks.ts` (what a check of the company, or a button's condition, means for a statement). In `config-blocks.ts` beside the `open` lines: the act of a button takes over what is stated here, and forms and actions take the rights that their checks need.

## The cure, point by point (each RAN on PostgreSQL, `config-flow-cure.proof.ts`)
| | What the check says now | Pressed |
|---|---|---|
| B1 | "…, into a new one" is an act of its own: the right to make one, a name, what it takes over (every must, what has to be alike, what its lines work out from, `copyIds`, no more `quiet`), and the checks of the new record. The first act tells the most lines a total counts on the other record | helper: into another goes, into a new one refused; a check that asks for a shelf refuses it, and goes once it is copied; a full one refused |
| B2 | what the button's own condition keeps filled is asked for no more, on the record and in a line of its own; also a yes/no (READ) | refused, condition set live, goes; an empty one has no button |
| B3 | a check that keeps a box filled on lines or linked records is read (`filledOnEach`): always, no fault; beside some answers only, "not known" | for one of each line, two lists, linked records: refused, check set live, goes |
| S1 | whoever makes a record by a form or a button, does an action or an undo, or says yes for a workflow, holds the read of what its checks look at, totals too. An edit needs it only where it changes what is compared: a hint. What every company shares: a hint | two people, one read apart: 16 presses by a form, an edit, an action and a button, 2 by an undo; the yes for a workflow is READ |
| S2 | `keptTo` on the shortfall, an answer without a partner, the days, hours and price of a gathering bill | nothing is ever short: refused |
| S3 | `amountOfYes` knows steps in order with a condition | not pressed: it stays "not known" |
| Class | new: a line of a bill says only what whoever gathers may read | clerk refused, reader goes; by the trip's own word, and by whom it chose |

**No fault that nobody can get rid of.** `FAULTS` holds nine, each with one cure, and a test goes over every need of these statements that could be a fault: it has a cure, or the reason why nobody can be stuck with it. Eight cures are changes on a live design, set live and pressed; one ("its own button is not there in those stages") only helps before a design goes live, and its right twin was pressed. The faults of a workflow go when it is saved again, or a calendar is set (one new: ash that a new shed starts). Customize refuses a design in which an undo calls nothing off (pressed). On the 14 designs that hold our own "Finish", the condition takes the fault away in all 14 (check).

## Pressed, on PostgreSQL
- **The cure** (`config-flow-cure.proof.ts`): 8 of 8 worlds, 54 presses, 26 go and the rest are refused as stated.
- **Buttons** (`config-flow.proof.ts`), again on the merged tree: 5 of 5 worlds; 67 presses, and 34 ways of the check, none refused.
- **Workflows** (`config-flow-runs.proof.ts`), again: 7 of 7 worlds, run by the shipped worker, answered by people.

## Before and after
- **108 types a company built:** 26 nothing found, 3 wrong, 79 not known, before and after (`config-causes.mts`).
- **144 different designs of the repository, before and after the cure:** no type changes its answer and no way is lost. New: "into a new one" in two designs, and 22 hints on who has to see what.
- **300 new worlds of CHECK-MACHINE-1** (70000 to 70299): two worlds, six types, turn from "nothing found" to "not known", because an approval in steps reads the amount (S3); 9 hints are new. No answer became a fault, and no way is new, so none was pressed.
- **Time:** the largest design takes 2.9 s, 3.2 s before the cure, here and alone. It is over the two seconds; CHECK-JOIN-1 has that (2f).
- **Gates:** both type checks, eslint and prettier on what is touched, `regen-shared --check`, `check-expected-red.sh`: green. Unit: 356 in ten files; `config-statements` 4. `test/architecture` without `preflight`, `record-claim-fidelity`, `test-lock-observability` (NOT RUN): green but for this sandbox: two tests want the full history, two want Docker, and of `dependency-boundaries` those that remove or guard containers want it too (four red, the rest of them NOT RUN; its other 21 are green). Not run again after the last commits, which change a statement of workflows and tests. NOT RUN: `config-papers.proof.ts` and the other PostgreSQL files; papers get rights from this cure only where a company has a check.

## What stayed "not known", and why
- **What a workflow's own code does:** what it puts in, reads and waits for, and whether it asks for a yes. No ring states it.
- **A start by a clock, an email, a file or what an engine tells, and papers that are read into a record:** not pressed. So are the rights of the robot and of whoever approved it: they stand in no design.
- **Which record is there:** what "Collect" finds, which press made a record, whether a linked record has a line.
- **Not pressed, each under its own name:** what an approval in steps holds, time not used or corrected (it waits for the clocks of SAY-BOOK), an amount somebody said yes to, days to pay, tax and kind of income of a gathered line, a price from a table or another record, a line that stock, a bill, a booking or a clock stands on. No design reaches: stop a run, let it go on, put it away, and `remedy` (`workflow-execution.ts`).

## What the contract could not say, and the smallest change
- A run has no needs of its own: `needs` on `Runs`. Until then each workflow has an act on a record that stands for it.
- "Made by this press": a want for what the walk marks already for a button that works once. "A line of a linked record": `line` also `at: 'here'`.
- **For CHECK-JOIN-1.** Two sentences advise what a live design cannot do: "make it a must" (`config-check.ts`) and "Change the check, or take it off" (block `rule`). An act that may do one more thing has to be told as two acts: `apart` in `StatedMake`, and the ID of the second ends in " apart", which is no operation. Where a statement says "not known" of a copied box, a line of the new record says it once more.
- A hint that is no refusal ("it is left out, and that is said"): today every hint ends "Otherwise it is refused".

## Faults of today, not cured here
| Fault | Where | Pressed |
|---|---|---|
| A line of its own refuses for ANY empty box, also one that may stay empty on both sides, and does not say which | `docgen-capability-executor.ts:1064` | yes |
| A button that stamps its moment, in a company without a calendar: "A date-time value is written whole …" | the same, 742 and 1118 | yes |
| "There is nothing to make." without a reason, for somebody who neither sees the linked records nor may press their button | `docgen-per-linked.ts:341` | yes |
| SAY-1 said nothing of an Issue whose lines a gathering button wrote and whose record changed since; stated here now | `config-blocks-papers.ts:158` | yes |

## Test it yourself
`node --import tsx --test test/unit/config-flow-cure.test.ts`: each fault by its name, and the one change that takes it away, in half a minute.
