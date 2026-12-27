# CODE-FLOW-1 — a company's own workflow: propose, wait, branch, and tell what it did

Status: BUILDING
CI tier: pull request
Branch `packet/CODE-FLOW-1` from `packet/BATCH-281` 8bd1e88282. Decision: ADR-0073, "Proposals, and waits with branches". Critical: money, rights, once only, sandbox walls. No new role, permission or grant. **RULE ZERO, the test:** the workflow (`saveWorkflow`), a list or record part on an engine's source and a button on a row make this; yes, a company writes, changes and takes off the same workflow, its part and its buttons in Customize without us, on types it made itself. No page is added; one hand-made page is gone (`/?approvals`).

## Questions
- **Owner, stops nothing.** Any change that goes live in Customize stops all runs that are open (your rule of 18 November), also those that wait for weeks. May a run go on when its own workflow and everything it uses did not change? Until you say so it stops, the list says why, and it goes on only if the earlier design is live again.
- **Orchestrator, points 32 and 35.** A workflow whose act, source, start or grant is gone rests and stops nothing. One case still refuses a publish or an upgrade: its start and grants are there, but its own code or examples no longer fit them (a field that must be filled in was added to a record it makes). ADR-0085's table and ADR-0073 call that a conflict, and tests pin it, so I left it. May such a workflow rest too? It needs the outcome of the examples to be part of the release.
- **Orchestrator.** (a) `contract(COMPANY-CODE)` refuses an automation as the reader of a company's own query. A workflow asks as the robot AND its approver, both whole, and journals the answer; may that be a reader? The call is there (`grants.reads`), the refusal is CODE-READ-1's. (b) When BLOCKS-ONLY-1 joins, the line of `/?approvals` leaves `general-blocks.baseline.json`. (c) `rightsByRow` (a button whose right each row names) is one more optional field of `contract(ENGINE-ACTIONS)`; `operationIds` may then be empty.

## Ten special workflows of three trades: before, now, and with which block without code
| # | Workflow | Before | Now | Without code today |
|---|---|---|---|---|
| 1 | Unit back with 260 hours: Needs service, charge 150.00 | stops | works | company rule on Returned; a workflow only when the yes comes later |
| 2 | For every late hire a call-back | stops | by the same calls, eight open at a time; not tried live | list with a condition and a ticked act |
| 3 | Wait until the hire is back, or 3 days | stops | works (a record saved, a day, a time) | none |
| 4 | Which hires have this loader | stops | question (a) above | list of a query (CODE-READ-1) |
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
| 32, 35 rest | asked with force only when it is saved; later it rests, named in the release, told to the approver and in Customize; it stops no upgrade and no other change |
| 9, 10 | 500 open runs for one workflow and company, the next waits its turn and is listed; one list for both kinds |

## Figures by hand
260 hours: two proposals; yes to the first, no to the second: one move, no charge, the run says both. The answer lost and two people at once: one move. 3a: yes on day two, run looks on day four with time up: told done, not time. 6: 260 put right to 206 while the yes is under way: refused, 0 moves; read again it says 260.00 → 206.00 first.

## Proof
Made-up types that no code names, two trades (Zibbet, Outing, Levy; Quillon, Probe), all through Customize's own kinds: pure `test/integration/workflow-flow.test.ts`; on PostgreSQL `workflow-proposals` (what can happen to a proposal), `-told` (who is told what, called off, raised by hand, nobody, too many, ten thousand waits), `-design` (a changed design; a record waited for; the engine read; an act that needs an approval from now on: the change goes live and the workflow rests); in Chromium `-clicks`: the part and its button placed by clicking, the move done and the charge declined on the page, the run read in words.

## Test it yourself (local demo, as the manager)
1. Customize, ask: "When a unit comes back with more than 250 hours, propose Needs service and a charge of 150.00, and wait three days for each answer." Read the change: it names both acts, says that a person does each, and on which pages nobody can answer yet. Approve, make it live.
2. Customize, the page of the unit: "Add what the system knows", "Proposed by a workflow", add it. Then "Add a record button", "Say yes" and "Say no" for that page. The same on the page of the rental, with "What your workflows did".
3. Bring a unit back with 260 hours. Its page says what the workflow asks. Press Say yes: you read what is now and what it becomes. Confirm: it is in service, once, also when you press twice.
4. On the rental, Say no to the charge with a reason. "What your workflows did" tells each step, who answered, and your reason.
5. Put 260 right to 206 before you answer another one: the page says first that it changed. Call the rental off: it can no longer be answered.
6. Customize, "Take a workflow off", "Take it off": nothing starts it any more.

## Not verified, and open
- **The one list of open work, by clicking.** Its rows are there for any list ("Proposed by a workflow"); making a list over a source comes with SMART-LIST-1, whose last commits and those of RECORD-PARTS-1 conflict. After that join: the same clicks on a list.
- A company's own query in a workflow: question (a). Workflow 2 of the table was not tried live.
- Filed by the read, not built: the change a yes makes does not name the run as its cause; the assistant writes a workflow and takes one off, but does not place its part.
- Customers' programs still wait for the separate process without logins (ADR-0073, "Pure compute while a person waits"). Closed in the real sign-in: `saveWorkflow`, every answer, stop and go on.
