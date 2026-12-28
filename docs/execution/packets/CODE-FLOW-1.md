# CODE-FLOW-1 — a company's own workflow: propose, wait, branch, and tell what it did

Status: CODE FINAL, ACCEPT c493035e7, waits for batch 284
CI tier: pull request
Branch `packet/CODE-FLOW-1` from `packet/BATCH-281` 8bd1e88282, with RECORD-PARTS-1 013ac73b94 and CODE-READ-1 3823d77c25. Decision: ADR-0073, "Proposals, and waits with branches". Critical: money, rights, once only, sandbox walls. No new role or permission; the workflow worker reads three new tables, ruled right, see below. **RULE ZERO, the test:** the workflow (`saveWorkflow`), a list or record part on an engine's source and a button on a row make this; yes, a company writes, changes and takes off the same workflow, its part and its buttons in Customize without us, on types it made itself. No page is added; one hand-made page is gone (`/?approvals`).

## Where this stands (27 December)
The code review (REVISE at 390ffd117a) and the short read of its cure (REVISE at 87779f90e, `reviews/CODE-FLOW-1-delta.md`) are cured; the read of that cure is ACCEPT at c493035e7 (`reviews/CODE-FLOW-1-delta.md` on `origin/claude/review-CODE-FLOW-1-delta`). Difference from the first cure: `git diff 87779f90e..HEAD`. Since the ACCEPT only the ruling on the grants, controls and this record.
1. **One place decides** what a person may be told of a proposal or a run, and whether a yes is possible: `mayBeTold` (`workflow-asked.ts`). The open list, the review, the press, the runs, the starts that wait, Stop, Let it go on and `requestApproval` go through it. It asks the record, the act's input, the type it writes, all the run had read, and what was made with its lines.
2. **A total** over records that the person may not see: `previewWithheldTotals` of the query gateway asks `authorizeRollups`, which decides it for the page; also a query that is itself a sum of a hidden field. **The runs** ask the act's input, as the open list does (0381 hands it to the application, which tells it to nobody); words, reasons, waiting times and what was made go with it. **The lines** of what a button makes are asked by their type; one that cannot be asked counts as kept. Stop and Let it go on do nothing for a run that is not told.
3. **The walk:** `workflow-told-doors.test.ts` goes over every method of the answers, every engine behind a button and every source, with one table of six things kept; a new method without an entry fails types and test. The hidden line price there is a calculated amount hidden from a role: Customize refuses to hide a price that a button copies, and an agreed price goes the same way (`fieldsWithheldFrom`) but was not tried here.
4. **Grants, ruled with the ACCEPT:** the workflow worker reads of `workflow_proposals` six columns (how it stands, what it made; never who answered or why) and the two tables of waits; three rows with their reasons in `application-grants.tsv`. No person and no role gains a right. **The owner is told of the three rows when asked about batch 284.** Ran on the final code (d78900afd3; after it only one control's sentence and this record), green: PostgreSQL `workflow-told-doors` 7, `-proposals-kept` 5, `role-reads-approvals` 11, `workflow-proposals` 11, `-told` 11, `-design` 4, `-clicks` 5, `workflow-company-query` 5, `workflow-consumer` 24, `workflow-record-created-approval` 1, `staff-workflow-decision` 25, `role-reads` 12, `company-query-own` 1, `application-grants` 4. `workflow-consumer` was red once beside three other suites ("Workflow isolate startup expired") and green alone. Controls, each red for its reason and restored: `code-flow-` `total-of-others`, `runs-ask-the-act`, `made-lines-unseen` (new), `own-records-only`, `written-unseen`, `made-unseen`, `asked-rests` (moved); `read-scope-step-value-unseen`, `read-scope-the-page-asks-too`, `company-query-own-records` (repaired), `b250-trace-workflow-approval-hidden`, `b250f-m2b-workflow-summary-hidden`, `b250f-m2b-workflow-approve-refused`, `b250f-m2d-workflow-asks-read-gateway` (the last three name what they turn red today). Unit, integration and architecture files that touch the change: 572 pass, 3 red, the same 3 at eebd6b473b (`preflight` language kinds, the matrix lock on this machine, `semantic-gateways`). `tenant-completeness` 8, types, eslint, `regen-shared --check`, schema snapshot: green.

## Questions
- **Owner, stops nothing.** Any change that goes live in Customize stops all runs that are open (your rule of 18 November), also those that wait for weeks. May a run go on when its own workflow and everything it uses did not change? Until you say so it stops, the list says why, and it goes on only if the earlier design is live again.
- **For the join of 284 (both confirmed on 27 December).** When BLOCKS-ONLY-1 joins, the line of `/?approvals` leaves `general-blocks.baseline.json`. `rightsByRow` (a button whose right each row names) is one more optional field of `contract(ENGINE-ACTIONS)`; `operationIds` may then be empty.

## Ten special workflows of three trades: before, now, and with which block without code
| # | Workflow | Before | Now | Without code today |
|---|---|---|---|---|
| 1 | Unit back with 260 hours: Needs service, charge 150.00 | stops | works | company rule on Returned; a workflow only when the yes comes later |
| 2 | For every late hire a call-back | stops | by the same calls, eight open at a time; not tried live | list with a condition and a ticked act |
| 3 | Wait until the hire is back, or 3 days | stops | works (a record saved, a day, a time) | none |
| 4 | Which hires have this loader | stops | works: it reads the company's own query | list of a query (CODE-READ-1) |
| 5 | Estimate over 500.00: ask, then Finish | stops | refused, with the way: the approval stands on the move | approval by amount |
| 6 | Job done: a call-back a week later | works | works | reminder rule |
| 7 | Set the promised day | stops | works | a step that sets a field |
| 8 | Frame welded: make a check | works | works | a step that makes a record |
| 9 | Ask foreman and buyer at once | stops | works: two proposals, each answered by itself | none |
| 10 | What is late, what is due (engine) | stops | works (`grants.reads`) | figure in a record part |

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| Workflow body, journal, replay, limits (`workflow-sdk.ts`, `workflow-execution.ts`) | WIDENED | three calls (`propose`, `withdraw`, `waitFor`) and engines' rows and figures in `query` |
| `requestApproval` + create | left | the one thing a run does itself; not widened by a line. Its question now stands in the same list |
| `STEP_CATALOG`, `step-engines.ts`, `engine-sources.ts`, record parts | used | four entries, two sources; `workflowMayPrepare` only on move, setField, makeRecord |
| A company's own query (`company-query-source.ts`) | WIDENED | one more reader, the run of a workflow that names it |
| Company rule, logic block, approval on a move | left | they answer inside one press and cannot wait; the assistant is told to offer them first |
| `/?approvals` and its service | DELETED | the source `workflow.open`; its tests and controls ask the same of `workflow-asked.ts` |

## What stands (security read 5907e065d: every cure taken as written)
| Point | Built |
|---|---|
| 1, 2 once, locks | one key for the life of a proposal, marked done only by the act's own receipt in its own transaction; yes takes pointer, epoch, run, proposal; the worker passes over a held run |
| 3 answers | an answer comes before time or a record; every ticket is told; an ended run lapses what it asked; let go on, it asks again with the same proposal |
| 4 the four answers | never a step, a rule or prepared: a test over the whole catalogue |
| 5 who | approvals, moves with steps and acts of several commits refused when drafted; nobody may do it: said to the approver and before going live, who may answer no; stop and go on: who could retry before |
| 6 changed since | said first and in the digest, asked again at the commit; archived or called off refused |
| 7, 8 told and read | words, figures and reasons only to who may read all the run had read and all that the act writes and makes (`mayBeTold`); engines whole or not at all, robot and approver both |
| 32, 35, 284.1 gives way | asked with force only when it is saved. Later its act, list, start or grant goes, or its own examples no longer pass: it rests, is told to the approver and in Customize, and stops no upgrade and no publish. Rule in `company-code.ts` (`WORKFLOW_GIVES_WAY_PARTS`) |
| 284.2 a company's query | read through its source: every list beneath it whole for robot AND approver at each run, or the run stops in words; kept to a part counts as not whole, also with `onlyOwn`; a limit is the answer `unsupported`; the approver reads the lists. `contract(COMPANY-CODE)` 4, a commit of its own |
| 9, 10 | 500 open runs for one workflow and company, the next waits its turn and is listed; one list for both kinds |

## Figures by hand
260 hours: two proposals; yes to the first, no to the second: one move, no charge, the run says both. The answer lost and two people at once: one move. 3a: yes on day two, run looks on day four with time up: told done, not time. 6: 260 put right to 206 while the yes is under way: refused, 0 moves; read again it says 260.00 → 206.00 first.

## Proof
Made-up types that no code names, two trades (Zibbet, Outing, Levy; Quillon, Probe), all through Customize's own kinds: pure `test/integration/workflow-flow.test.ts`; on PostgreSQL `workflow-proposals` (what can happen to a proposal), `-told` (who is told what, called off, raised by hand, nobody, too many, ten thousand waits), `-design` (a changed design; a record waited for; the engine read; an act that needs an approval from now on: the change goes live and the workflow rests); `-kept` (a value kept from the presser; the signed-in store); `role-reads-approvals` (own records, over the gateways and rights that serve); `workflow-company-query` (a company's own query, whole or not at all; it goes; a number that a workflow gave itself); in Chromium `-clicks`: the part and its button placed by clicking, the move done and the charge declined on the page, the run read in words.

## Test it yourself (local demo, as the manager)
1. Customize, ask: "When a unit comes back with more than 250 hours, propose Needs service and a charge of 150.00, and wait three days for each answer." Read the change: it names both acts, says that a person does each, and on which pages nobody can answer yet. Approve, make it live.
2. Customize, the page of the unit: "Add what the system knows", "Proposed by a workflow", add it. Then "Add a record button", "Say yes" and "Say no" for that page. The same on the page of the rental, with "What your workflows did".
3. Bring a unit back with 260 hours. Its page says what the workflow asks. Press Say yes: you read what is now and what it becomes. Confirm: it is in service, once, also when you press twice.
4. On the rental, Say no to the charge with a reason. "What your workflows did" tells each step, who answered, and your reason.
5. Put 260 right to 206 before you answer another one: the page says first that it changed. Call the rental off: it can no longer be answered.
6. Customize, "Take a workflow off", "Take it off": nothing starts it any more.

## Gates (lane, final code)
- Full typecheck, eslint and prettier on what I touched, `regen-shared --check`, schema snapshot (381 migrations): clean. Migration 0381, page reader 273 (both provisional).
- PostgreSQL, green: `workflow-proposals`, `-told` (one look over 500 of 10,000 waits: under 50 ms), `-design`, `-clicks` (Chromium), `workflow-company-query`, `company-query`, `record-parts-rows`, `workflow-consumer`; and of what stood before `workflow-record-created-approval`, `-occurrences`, `-transitioned`, `-condition`, `-scheduled-field`, `-engine-fact`, `-engine-transition`, `-happened-clock`, `-happened-stock`, `staff-workflow-decision`, `role-reads-approvals`, the two upgrade files. Browser: `message-catalog` 17 of 18, `customize-inspection` 1 of 2.
- Unit and architecture, 125 files that touch what changed: green but for the reds below. Controls (`test/evidence/CODE-FLOW-1.expected-red.json`), 22, each run red for its reason and restored: `code-flow-` `answer-before-time`, `answers-never-prepared`, `approval-not-prepared`, `kept-rests`, `gives-way`, `rest-is-proved`, `only-a-run`, `asked-rests`, `engine-whole`, `empty-yes`, `stop-right`, `other-company`, `changed-at-commit`, `told-by-right`; after the code review `own-records-only`, `written-unseen`, `made-unseen`, `design-approver-stops-none`, `signed-in-rows-closed`; after the short read `total-of-others`, `runs-ask-the-act`, `made-lines-unseen`.
- **Changed on a ruling, not to get green:** three tests said that a retired type or list of a saved workflow refuses an upgrade; by 284.1 they say that it rests.
- **Red, not from here:** the assistant's first step 16,593 B (limit 16,384), the same with RECORD-PARTS-1 alone; five language kinds, `SOURCE_LIST_CHANGED` and `_TOO_MANY` without words, `step-due-read.ts` in the G16 list (SMART-LIST-1); one `SURF001` test (`step-button.ts`); `semantic-gateways` (words in a gateway file); the production build names one type of `document-stock.ts`, a file nobody here changed; in `customize-inspection` the words of "still has lines". Only on this machine: seven matrix and lease tests (no Docker, root), and one of `message-catalog` (this Chromium asks for a favicon).

## Not verified, and open
- **The one list of open work, by clicking.** Its rows are there for any list ("Proposed by a workflow"); making a list over a source comes with SMART-LIST-1, whose last commits and those of RECORD-PARTS-1 conflict. After that join: the same clicks on a list.
- Workflow 2 of the table was not tried live. A query that asks a question without a starting value stops the run in words.
- Filed by the short reads, not built: a run whose first record nobody with the right to stop may read is stopped by a change of its design alone; the review does not SAY the lines of what is made; `workflow_held_by_nobody` rests on `workflow_may_stop`; a signed-in store answers "not found", not "closed"; a hidden calculated value that follows a change is not mentioned; one hidden field on a made type stops every yes there, also when the button leaves it empty; an act that takes the record out of sight shows no change; the speed of the open list with its added questions was not measured. Filed by the first read: the change a yes makes does not name the run as its cause; the assistant does not place the part of a workflow. Nine controls of other packets name text that is gone (CI-SPEED-3, CLOCK-FIX-1, COMPANY-RULES-1, LOOSE-ENDS-271, NUMBER-OWN-1, PARTS-BY-SECTION-1 and others), so already at eebd6b473: until they are repaired a control runs only with `--manifest`.
- Customers' programs still wait for the separate process without logins (ADR-0073, "Pure compute while a person waits"). Closed in the real sign-in: `saveWorkflow`, every answer, stop and go on.
