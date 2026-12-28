Verdict: REVISE
63a256f65a87989d11029bb91d754b2599c331d5

Read with git only; nothing was run. Two blocking findings, both read out in the code, neither tried on a running system.

## Ranges used
- Hand resolutions, automatic merge tree against the merge: ed082f7b33..a6743a4eb8 (CODE-READ-1), 10d717aa69..37b9847fb6 (note merge, no difference), 198c9e61ba..41d45ca7ed (CODE-SCREEN-1), 7ec4d4fd44..08c2ac507a (CODE-FLOW-1): apps, packages, scripts, db, decisions.
- After the merges: 08c2ac507a..63a256f65 (86514f224, ba11faed9, c018f7ab5, 3651159e2, 63a256f65).
- Whole batch against d11d42a25: migration 0393, application-grants.tsv, composition root, runtime, customization service, source lists and reads, and the older tests that changed.

## Blocking

### B1. A company's own query does not hand on every list it rests on, so a workflow that reads it tells too much
`packages/canonical-model/src/company-query.ts:612-654` (`planOf`), published at :996 as the query's only part.
The loop merges what the engines under the query rest on, but keeps only queryIds, fieldIds, nameFieldIds, operationIds and wholeQueryIds. It drops `readQueryIds`, `names`, `links` and `permissionIds`. `readQueryIds` came with batch 283; none of the three lanes had it. It is how Open documents (`open-document-source.ts:324`) and Reminders (`reminder-source.ts:144`) name the customers when these are shared by all companies.
The query's own run is safe: its door asks the full list. Whoever judges by the published part is not:
- a) `mayReadEngine` (`workflow-engine-reads.ts:154`), from `readShown` in `workflow-answers.ts`. It decides whether a person is told what a workflow proposes and may say yes.
  Case: customers are shared. The query "Who owes us" reads Open documents: With whom, Left, Currency. The workflow "Call them" reads that query and proposes a day on a call record, saying "Tidewater Ltd owes 4,200.00". Ben may read calls and invoices, not customers. If the workflow reads Open documents itself, Ben is told nothing and cannot say yes. Through the query Ben reads the name and may say yes.
- b) `readsThrough` (`role-reads.ts:983`), which promises "as if it named the list". Through such a query the customers are missing, so hiding a company's own field of customers beside this workflow is accepted, while the direct read is refused. `under()` also leaves out `names[].queryId` and `links[].queryId`.
Tried to disprove: no other question covers the customers. `mayBeTold` asks the record, the act and `readShown`; the parts of a query are this one part. `company-code-joined` and `workflow-company-query` use only sources with queryIds.
Cure: hand on every member of the engines' rests in `planOf`; let `under()` read names and links too. Tests: a query over Open documents with shared customers, for a person without customers (not told, no yes), and the hidden field refused. One control, in the permissions area.

### B2. A workflow that reads an engine can stop an upgrade, or another change
`packages/canonical-model/src/role-reads.ts:974, 983-1021, 1115` (`readsThrough`, new in ba11faed9), asked by `packages/compiler/src/compiler.ts:1377` for every recorded design and by `packages/customization/src/apply.ts:543` for every change.
What an engine's source rests on is worked out by today's code from today's design, so it grows without anybody touching the workflow. The refusal is an error of the compile; nothing turns it into resting: `#prepareReplay` returns the failed compile, and resting is decided only in `appendWorkflowProjection`, which is not reached.
- Case 1, another change: Harbour Yard has a workflow that reads "Due by a day" (`step-deadline-source.ts:283`: one part for each rule); the only rule is on Jobs. The field "Hull cost" of Wherries is hidden from Technicians. The owner adds a due day to a stage of Wherries. Refused, because of the workflow.
- Case 2, an upgrade: our new version lets Open documents, or another source that a workflow reads, rest on one more list, of which a field is hidden from a role. The upgrade ends in COMPILER_TYPE_INVALID at `$.roleReads`. The company cannot upgrade until it takes off its own code.
This breaks ruling 1 of the batch ("an upgrade never fails because of company code") and the header of `workflow-rests.ts` ("no other change of the company is ever refused for it").
Tried to disprove: a workflow that names a list in `grants.queries` was refused at the same place before, but the list it names cannot grow by itself. `'recorded'` relaxes only `shownFieldIds`, not this.
Cure: refuse only when the workflow, or the role's hiding or own-records entry, is what is being saved. Otherwise let the workflow REST, with its line in the text the approver reads. Tests: both cases.

## Filed
- F1 `apps/web/src/surface-runtime.ts:9243`: `currencyKept` asks `roleHiddenFieldIds(view)`, every field that ANY role does not see (`packages/runtime/src/role-reads.ts:239`). If Technicians do not see Currency, the manager Ana, who does, loses the amounts in a drawing. It hides too much and leaks nothing. Drop that clause; the two before it answer for the person. The unit test gives a made-up `currencyKept`, so the record's claim is not proven through the real wiring.
- F2 The record says of the grants "Nothing wider" and names three reads of tables; 0393 also lets the worker call 6 functions and the application 11. The owner has to be told the whole list (below).
- F3 `readsThrough` works out the engine catalogue again for each hidden field and role; hand one in.
- F4 The record still holds __STANDS__, __SPEED__, __CONTROLS__, __GATES__ and __OPEN__: speed, controls and gates are not claimed yet, so not reviewed. The cures of batch 283 are not merged in.
- F5 The control `ci-speed-3-guard-integration` left CI-SPEED-3.expected-red.json in 86514f224 and I found no record that names it. Outside the five areas; its test stays.
- F6 `customization-service.ts`, the assistant's draft: only the first 32 engine reads are offered (`slice(0, 32)`), and nobody is told.

## New grants (migration 0393)
Role `north_star_workflow_worker`:
- SELECT on `platform.workflow_proposals`, only tenant_id, environment_id, run_id, cursor, status, made_id: how a proposal stands and what it made. Not the plan, the words, nor who answered.
- SELECT, all columns, on `platform.workflow_waits` and `platform.workflow_record_waits`: until when, and for which records, a run waits. All three only within its own tenant and environment (row policy).
- EXECUTE on six functions, its only way to write there: `workflow_open_proposal(uuid,integer,uuid,text,jsonb)` writes a proposal of a running run; `workflow_withdraw_proposal(uuid,integer)` takes it back; `workflow_begin_wait(uuid,integer,timestamptz,timestamptz,date,jsonb)` and `workflow_end_wait(uuid,integer)` start and end a wait; `workflow_wait_day(uuid,timestamptz)` gives the company's day; `workflow_wake_waits(timestamptz,integer)` lets waiting runs go on.
Role `north_star_runtime` (the application), EXECUTE on eleven functions:
- a person answers: `workflow_take_proposal(uuid,text)`, `workflow_decline_proposal(uuid,text,text)`, `workflow_stop_run(uuid)`, `workflow_try_again(uuid)`.
- it reads: `workflow_proposal_rows(uuid,uuid,uuid,integer)`, `workflow_run_rows(uuid,uuid,uuid,integer)`, `workflow_asked_rows(uuid,uuid,uuid)`, `workflow_waiting_rows(uuid,uuid)`, `workflow_unanswerable(uuid)`, `workflow_may_stop()`, `workflow_held_by_nobody(text[])`.
The answering functions refuse a robot and are closed in the signed-in store. The functions that give rows leave "who may read this" to the application, which is why B1 matters. No role of a company, no person and not PUBLIC gains a right.

## Looked at and found right
- Drawings, a company's queries and workflows with company code run only in the local demo; the database closes the three kinds in the real sign-in, with a test.
- Query rows in a drawing are read as the viewer; a hidden record gives no name and no link; the frame has its own policy.
- Ticked rows go through the real record, its revision, its company and the person's own rights; rows of a query open nothing new.
- A workflow reads an engine with the rights of the robot AND of the approver, whole or not at all.
- Company code only proposes; paying, posting and sending cannot be prepared by a workflow (tested as a closed list).
- 0393 is last and byte for byte the lane's file; the closed parts of all three lanes stand in the last text (0392), with a test.
- Time and memory: one shared ceiling for isolates, one place for each company, a time limit of its own for what is prepared.
- A run stops when its design changed or is suspended; a merged record refuses the yes in words, as the merge test says.
- RULE ZERO: no page made by hand; the page of approvals is gone, its lists are sources.
- Changed older tests: the approval tests ask the same questions of the new service; upgrade tests changed as ruled (rests, no conflict). No weakening seen beside F5.

## Not read
CI workflow, package.json lists and shards; schema snapshot beyond its order; the clicks tests in full; `company-code-gives-way.test.ts`; the sandbox worker; workflow execution, SDK and run code beyond the joins (accepted pieces); the assistant's prompt; the launcher beyond the resolutions; manifests of controls beyond their diffs; the lanes' records of CODE-READ-1 and CODE-SCREEN-1. No test, build, control or speed run.
