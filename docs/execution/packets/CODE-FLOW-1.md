# CODE-FLOW-1 — a company's own workflow: propose, wait, branch, and tell what it did

Status: BUILDING
CI tier: pending full
Branch `packet/CODE-FLOW-1` from `packet/BATCH-281` 8bd1e88282. Critical: money, rights, once only, sandbox walls. **RULE ZERO, the test:** the workflow (`saveWorkflow`), the ordinary list on an engine's source, the record part and the button on a row make this; yes, a company writes, changes and takes off the same workflow in Customize without us, on types it made itself. No page is added.

## Ten special workflows, tried on today's SDK (rental, repair, fabrication; design compiled, body compiled, live rule asked)
| # | Workflow | Today |
|---|---|---|
| 1 | Unit back with 260 hours: move it to Needs service, charge 150.00 | compiles, STOPS live: a move is `confirmation-required`, also after `requestApproval` |
| 2 | For every late hire a call-back | the list is read; STOPS live: a made record may link only the record that started the run |
| 3 | Wait until the hire is back, or 3 days | STOPS: only `sleep`; `waitForEvent` was removed (A4) |
| 4 | Which hires have this loader (own query) | STOPS: no such grant (CODE-READ-1) |
| 5 | Estimate over 500.00: ask, then Finish the job | as 1: the yes is given and the move is refused after it |
| 6 | Job done: a call-back record a week later | WORKS |
| 7 | Set the promised day | STOPS live: an edit never runs |
| 8 | Frame welded: make a check | WORKS |
| 9 | Ask foreman and buyer at once, go on with the first answer | STOPS: one question at a time |
| 10 | What is left to pay before it leaves (engine figure) | STOPS: no figures (CODE-READ-1) |
So: a workflow can only make records. 1, 2, 5, 7 need a proposal; 3, 9 a wait with branches; 4, 10 the contract of reading.

## Exists (file:line), and what becomes of it (note 15)
| Block | Answer | Why |
|---|---|---|
| Workflow body: `workflow-sdk.ts:91`, `workflow-isolate-worker.ts:172`, `workflow-execution.ts:203`, 0036 | WIDENED | journal, replay, pins, timers, limits stay; three calls more |
| `requestApproval` + create, `workflow-gateway.ts:352` | left | the only thing that runs as the robot; not widened by one line |
| Company rule, logic block (`company-rule.ts`, `logic-block.ts`) | left | a yes or no, or a calculation, inside one press; they cannot wait |
| `STEP_CATALOG`, `step-engines.ts` (BUTTON-ACTS-1), `engine-sources.ts` (SMART-LIST-1), record parts | used | the act, its review, the list, the part; four entries and two sources are added there |
| `/?approvals` (`workflow-approvals.ts`), hand-made | absorbed last | DEBT TO REPLACE by the list on the source, with the "issued approvals" of SMART-LIST-1 |

## The contract
1. **Grant.** `grants.proposes`: operation IDs and engine entries (by kind) the body may PROPOSE; optional, absent = every byte as before (declarations, digest, floor). Present: a new surface reader.
2. **`sdk.propose({ act, recordId, given?, says })`** gives a ticket at once and goes on. An act is an operation with a button of its own or an entry of `STEP_CATALOG`; `given` holds only what that act asks. At most 8 open in a run. **`sdk.withdraw(ticket)`** takes an unanswered one back.
3. **`sdk.waitFor([...])`**, 1 to 8 branches: `{ ticket }`, `{ days }` or `{ until }`, `{ recordId, type, after: revision }`. It answers `{ branch, answer: 'done' | 'declined' | null, madeId }`, the first branch in the body's order that is met. A record branch only wakes the run; what changed it reads through its own read grant.
4. **A proposal is never run by the workflow.** A person opens the row, reads the act's OWN review, worked out now and under their own rights (figures, stock, hold, limits, approval), and says yes: the act runs as their press, by the door its button uses. The robot gets no right. No: nothing is done, with a reason if they like.
5. **Once.** The yes takes a claim: a fresh request key, stored under the proposal's lock; a later claim replaces the earlier. The act's receipt (`semantic_operation_receipts`) marks the proposal done by a trigger IN THE ACT'S OWN TRANSACTION, and refuses a receipt whose claim was replaced, whose run was stopped or whose release moved. No function can say "done". Asked first at every press: is it done already? Then it says what it did.
6. **What is open and what was done** are two sources, `workflow.open` (a row is a proposal) and `workflow.runs` (a row is a step of a run in words: read, proposed, answered by whom, waits until), each narrowed by record: a list, a card, a part of a record page. Entries on their rows: `sayYes`, `sayNo`, `stopRun`, `tryAgain`.
7. **Stop**: no further step, open proposals lapse, what was done stays. **Try again**: same pins, same journal, same effect keys, so a finished step is replayed and never done again.

## Threats, and what stops each
| Threat | Stopped by |
|---|---|
| Body posts, pays or approves by itself | only `requestApproval`+create reaches the robot's gateway; `propose` writes a row and nothing else |
| Body talks a person into it (`says`) | `says` stands apart as the workflow's words; the figures are the act's own review |
| Worker login forges a proposal or a yes | plan compared with journal, verified definition and its `proposes` at the claim; only the person's login gets a claim; no robot or AI account; done only by a receipt |
| Yes given twice, answer lost, two people at once, server stops | point 5; run row locked before the proposal, everywhere |
| Another company, or a hidden record | the record's own company must be the run's, read again at the claim; a row is asked with the act's right and the record's read, else left out, not even counted |
| Loops, endless waits | each turn needs a person's yes; the limits of 0067 stand; 90 days a wait, 64 calls, 8 branches; woken by a stored change in one bounded statement, no isolate runs to look |
| Real sign-in | `saveWorkflow` stays never opened; claim and no refuse in a signed-in store |

## Doors that change
`WorkflowDefinitionSchema.grants`; SDK, isolate, replay, review words; assistant's prompt and form; one migration (0378, provisional: proposals, claims, record waits, the trigger on receipts, `workflow_stop`); ADR-0073: an amendment that opens A4 for record waits only. No new role, permission or grant to a person.

## Slices
1. Grant, three calls, isolate, replay, words (pure). 2. Migration, execution, claim, trigger. 3. The four entries (needs `contract(ENGINE-ACTIONS) 2`). 4. The two sources, list and part (needs SMART-LIST-1 slice 3, RECORD-PARTS-1). 5. Stop, try again. 6. Reads by `contract(COMPANY-CODE)`. 7. The ten again, a made-up type, two trades, by clicking.

## Questions
- **Q1 (security read).** Who may say no: whoever could say yes. Is that enough, or also the approver role? Built: the first.
- **Q2 (security read).** The trigger stands on the receipts of every operation: one lookup by key for each write. Agreed, or rather a check in each executor?
- **Q3 (owner, stops nothing).** Every change that goes live suspends all open runs (ruling of 18 November). With waits of weeks that means: after any change in Customize a person cancels or, if the old release returns, tries again. Kept as ruled.
