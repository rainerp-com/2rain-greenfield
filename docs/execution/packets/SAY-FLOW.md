# SAY-FLOW: workflows and the making of papers say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of buttons that make records from others it knew half, of workflows nearly nothing. Now it knows what they ask.
- **An example, in one of our own test companies.** A job can be made without saying what it makes. "Finish" then makes a line from that empty box and refuses, and the box cannot be filled in any more. The check now says so: *Somebody makes a Jobs. It is Draft now. "Finish": "Item" has to be filled in, because "Finish" makes a line from it.* Before, it said "not known".
- **Buttons:** one record for each line or each linked record, only what is short, a line of its own, several lists, the undo of a press, lines that move, and a bill that gathers records.
- **Workflows:** what starts one, what it can never make, what it may not put before a person, and who may say yes. What its own code does stays "not known", always: it is written nowhere.
- **What did not move:** the count. Of 108 types that companies built it still says "nothing found" of 26: none has a workflow, and no button of theirs waited for this piece.
- **Worst of today, tried:** an action asks why, and a workflow proposes it. "Say yes" has no box for that. Where the reason is a must, every yes is refused for good; where it may stay empty, the yes goes without it and nobody is told.

Branch `packet/SAY-FLOW`, cut from b4d65b8848. `CODE FINAL SETUP-CHECK-5` was not there, so nothing was merged. Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads what a design declares, and names no trade, record type or field. Its tests stand on made-up types (lamps, stoves, trips).

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Presses |
|---|---|---|
| **First act:** the button that makes a record, whole | 24, tools included | 31 |
| Workflows: the start, what it makes, a proposal and its yes, a wait for a day | 43, 20 of them waiting for runs | 23 |
| Undo what a press made; move lines | 10 | 18 |
| A bill that gathers records (`collect`, read and not changed) | 7 | 18 |

All in `config-blocks-flow.ts`. In `config-blocks.ts` beside the `open` lines: the act of a button takes over what is stated here (values, rights, what it makes), and the sentence of a workflow's own code moved here. Two older tests expect that sentence (`setup-check`) or read the new keys (`config-keys`).

## Pressed, on PostgreSQL
- **Buttons** (`config-flow.proof.ts`): 67 presses at the gateway, 16 go and 51 are refused, each by the code or the right that is stated; and 34 ways of the check, none refused. "Move things" asks which lines, so its way was pressed by hand.
- **Workflows** (`config-flow-runs.proof.ts`): 7 made-up worlds, run by the shipped worker, answered by people.
- **What pressing corrected in my statements:** a linked record without lines is left out; a paper made by hand is no paper of the press; an answer that becomes another one is not the same value; a yes goes without a box that may stay empty; a wait without a calendar stops and says so (since the lists were made).
- **What the comparison corrected:** the days of a gathering bill were asked for on an issued one, a false alarm in two designs.

## Before and after
- **108 types a company built:** 26 nothing found, 3 wrong, 79 not known, before and after (`config-causes.mts`).
- **131 different designs of the repository:** 14 types turn from "not known" to a fault, all the "Finish" above. No other type changes its answer.
- **540 more** (300 new worlds of CHECK-MACHINE-1, 60000 to 60299, and 240 small designs): every answer, find and way is the same; 10 hints are new. The ways are the same, so I did not press them again. The machine makes no such button and no workflow.
- **Time:** the largest of the 131 takes 3.0 s without my statements and 3.2 s with them, here and alone. It is over the two seconds before I came.
- **Gates:** both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`: green. Unit: 364 in ten files, and `config-statements`. `test/architecture` without `record-claim-fidelity` and `test-lock-observability`: 545 green, 6 red, all of this sandbox (four "matrix …" want Docker, two the full history), as SAY-1 had.

## What stayed "not known", and why
- **What a workflow's own code does:** what it puts in, reads and waits for, and whether it asks for a yes. No ring states it.
- **A start by a clock, an email, a file or what an engine tells, and papers that are read into a record:** not pressed. So are the rights of the robot and of whoever approved it: they stand in no design.
- **Which record is there:** what "Collect" finds, which press made a record, whether a linked record has a line.
- **Not pressed, each under its own name:** time not used or corrected (it waits for the clocks of SAY-BOOK), an amount somebody said yes to, days to pay, tax and kind of income of a gathered line, a price from a table or another record, a line that stock, a bill, a booking or a clock stands on.
- **No design reaches:** stop a run, let it go on, put it away (pages of whoever approves releases), and `remedy` (`workflow-execution.ts`; no page calls it).

## What the contract could not say, and the smallest change
- A run has no needs of its own: `needs` on `Runs`. Until then each workflow has an act on a record that stands for it.
- "Made by this press": a want for what the walk marks already for a button that works once.
- "A line of a linked record": `line` also `at: 'here'`.
- A hint that is no refusal ("it is left out, and that is said"): today every hint ends "Otherwise it is refused".

## Faults of today, not cured here
| Fault | Where | Pressed |
|---|---|---|
| "Say yes" has no box for what the act asks, as above | `workflow-sdk.ts`, `workflow-answers.ts` `yes` | yes |
| A workflow that puts such a value in is refused as "forbidden syntax: arguments", the very name its own help gives; only in quotes it passes | `workflow-compile.ts:365`, `workflow-sdk.ts:701` | yes |
| A line of its own refuses for ANY empty box, also one that may stay empty on both sides, and does not say which | `docgen-capability-executor.ts:1064` | yes |
| A button that stamps its moment, in a company without a calendar: "A date-time value is written whole …" | the same, 742 and 1118 | yes |
| "There is nothing to make." without a reason, for somebody who neither sees the linked records nor may press their button | `docgen-per-linked.ts:341` | yes |
| SAY-1 said nothing of an Issue whose lines a gathering button wrote and whose record changed since; stated here now | `config-blocks-papers.ts:158` | yes |

## Test it yourself
`node --import tsx --test test/unit/config-flow.test.ts`: each statement and each planted fault by its name, in ten seconds.
