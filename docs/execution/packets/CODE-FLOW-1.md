# CODE-FLOW-1 — a company's own workflow: propose, wait, branch, and tell what it did

Status: CODE FINAL, cured after its code review, waiting for one short read
CI tier: pull request
Branch `packet/CODE-FLOW-1` from `packet/BATCH-281` 8bd1e88282, with RECORD-PARTS-1 013ac73b94 and CODE-READ-1 3823d77c25. Decision: ADR-0073, "Proposals, and waits with branches". Critical: money, rights, once only, sandbox walls. No new role or permission; three new grants, see below. **RULE ZERO, the test:** the workflow (`saveWorkflow`), a list or record part on an engine's source and a button on a row make this; yes, a company writes, changes and takes off the same workflow, its part and its buttons in Customize without us, on types it made itself. No page is added; one hand-made page is gone (`/?approvals`).

## Where this stands (27 December)
The code review (REVISE at 390ffd117a, `reviews/CODE-FLOW-1-code.md`) is cured, nothing is half done; waiting for one short read of `git diff 390ffd117a..HEAD -- packages db/migrations test/helpers test/postgres test/evidence`.
1. **Own records** (`workflow-answers.ts`, `restsShown`): whoever is kept to their own records of a type that the run read is told no word, no reason and has no yes, also where the record read was their own. Customize already refuses a workflow that reads or starts on a type some role is kept to its own records of; this is the second wall.
2. **What the presser may not see** (`toldOf`, `madeFor`): a field of `plan.input`, or any field of the type of the record made, that is kept from them, or a made record they may not read: `withheld`, no figures, no yes, nothing written. No stays possible.
3. **0381:** who approves designs alone (0192) stops no run; `workflow_proposal_rows` and `workflow_run_rows` give nothing in a signed-in store, where declining, `workflow_asked_rows` and all that asks `workflow_may_stop` were closed already.
Ran after the cures, on this code: PostgreSQL `workflow-proposals`, `-told`, `-design`, `-clicks`, `-kept`, `role-reads-approvals`, `workflow-company-query`, `workflow-consumer`, `workflow-record-created-approval`, `staff-workflow-decision`, `tenant-completeness`; 179 unit and integration tests; the five new controls; types, eslint, `regen-shared --check`, the schema snapshot: green. **Red, and for the reviewer to rule on:** `application-grants`. 0381 gives the workflow worker SELECT on `workflow_proposals`, `workflow_waits` and `workflow_record_waits` (so already at 390ffd117a; this record said "no new grant" until now, which was wrong), and the reviewed list does not name them. The list was not changed to get green: either three rows with a reason, or functions instead of the grants.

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
| 7, 8 told and read | words, figures and reasons only to who may read all the run had read; engines whole or not at all, robot and approver both |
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
- Unit and architecture, 125 files that touch what changed: green but for the reds below. Controls (`test/evidence/CODE-FLOW-1.expected-red.json`), 19, each run red for its reason and restored: `code-flow-` `answer-before-time`, `answers-never-prepared`, `approval-not-prepared`, `kept-rests`, `gives-way`, `rest-is-proved`, `only-a-run`, `asked-rests`, `engine-whole`, `empty-yes`, `stop-right`, `other-company`, `changed-at-commit`, `told-by-right`; after the code review `own-records-only`, `written-unseen`, `made-unseen`, `design-approver-stops-none`, `signed-in-rows-closed`.
- **Changed on a ruling, not to get green:** three tests said that a retired type or list of a saved workflow refuses an upgrade; by 284.1 they say that it rests.
- **Red, not from here:** the assistant's first step 16,593 B (limit 16,384), the same with RECORD-PARTS-1 alone; five language kinds, `SOURCE_LIST_CHANGED` and `_TOO_MANY` without words, `step-due-read.ts` in the G16 list (SMART-LIST-1); one `SURF001` test (`step-button.ts`); `semantic-gateways` (words in a gateway file); the production build names one type of `document-stock.ts`, a file nobody here changed; in `customize-inspection` the words of "still has lines". Only on this machine: seven matrix and lease tests (no Docker, root), and one of `message-catalog` (this Chromium asks for a favicon).

## Not verified, and open
- **The one list of open work, by clicking.** Its rows are there for any list ("Proposed by a workflow"); making a list over a source comes with SMART-LIST-1, whose last commits and those of RECORD-PARTS-1 conflict. After that join: the same clicks on a list.
- Workflow 2 of the table was not tried live. A query that asks a question without a starting value stops the run in words.
- Filed: in "What your workflows did" the words of a proposal are shown by what the run had READ, not by what its act writes; the control `company-query-own-records` of CODE-READ-1 names a line that this branch changed. Filed by the first read, not built: the change a yes makes does not name the run as its cause; the assistant writes a workflow and takes one off, but does not place its part.
- Customers' programs still wait for the separate process without logins (ADR-0073, "Pure compute while a person waits"). Closed in the real sign-in: `saveWorkflow`, every answer, stop and go on.
