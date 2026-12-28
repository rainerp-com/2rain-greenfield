Verdict: REVISE
384217779a852a3ed22133bcc812a2eb1d5ee245

Read with git only; nothing was run. Range 45f1e0972..384217779a without what batch 283 brings; hand resolutions of 89d0949b7, 668b07447 and 384217779 by `--remerge-diff`. The leak of B3 is closed. The cure goes too far in one everyday case, and nobody, the owner included, reads those words again.

## Blocking
### B4. After any change in Customize, the words of every older run that read a RECORD are gone for everybody
`packages/postgres-provider/src/workflow-read-then.ts:93` (`restsOf`, a query the workflow names directly) gives `{ queryIds: [id], wholeQueryIds: [id], ... }`. `mayReadRestsWhole` asks that of `restsAsker`, which is made for LISTS: `ownOf` (`packages/runtime/src/engine-rests.ts:53`) goes to `authorizeOwnOrWholeType`, and `#authorizeWholeLists` (`packages/runtime/src/semantic-query-gateway.ts:1597`) answers null for `queryType !== 'list'`. So a read of one record (`..._get`) of a type each company has for itself is always "no". A sum (`aggregate`) is "no" one step earlier: `registeredQueryFromPinnedView` never gives one, and :133 takes that for a list that is gone.
- Case: "levy-over-250", the workflow of the brief's own example, reads the outing (`outing_get`) and proposes a levy: "It ran more than 250 hours." Ana, the owner, declines it with the reason "Goodwill". The next day she adds a field "Colour" to Wherries. That is a new release, so the run is one of an older release. On the outing's page Ana, who may read everything, now finds the step without words, without reason and without what was made. It stays so for good, for every such run.
- `now` was asked just before and said yes; only the second question fails. Before this cure Ana read it. The ruling asks that the owner still reads both.
- Tried to disprove: `outing_get` has a company parameter, so it does not leave by the first branch of `ownOf` (types all companies share). No test asks it: `workflow-query-told` has engines and a company query only; `workflow-told-doors` was given the LIVE release for all its runs; `role-reads-approvals` hands in `mayReadThen: () => true`.
- Cure: a query named directly always stands for the same type, and today's question about it was asked already (`nothingKept`, `ownOnly`). Ask here only what can have gone: the query and its fields are still there and the fields are not kept from the person. For instance `readQueryIds: [id]` in place of `queryIds`/`wholeQueryIds`, and `registeredSemanticQueryFromPinnedView` in the look at :133 for a sum.
- Tests: a run that read a record, then an unrelated change: the owner reads words and reason, who may not read the type does not. The same for a sum.

## The cures
- **B3: the leak is closed.** The run's release comes out of the database (`workflow_run_rows`, `workflow_asked_rows`, the plan of a proposal), its own stored design says what the read rested on, and both that and today's are asked. Unknown release, no design, a list or field that is gone: no words. The step stays listed. The kept designs are apart for each tenant and environment and hold no answer about a person. Every door passes the release. Tests: the query narrowed, the day taken off, a reader with the right and the manager read both; one control with two kills.
- **F7: cured.** "may tell"; whoever saves gets the sentence of the saving first.
- **F8: cured.** The test asks three readers.
- **F9: cured.** `LISTS_OF` is held to every member, so a new one does not compile until somebody says which lists it names.
- **0394:** a pure rename in aa3f578ec, then only `release_id` in two functions. It is the last file; no text names the old number. No migration of batch 284 besides.
- **Hand resolutions:** `engine-source-list.ts` starts its clock again only after a company's program, so batch 283's links get none. `package.json`, the producers, the seconds and the count of controls (2599) follow both sides; nothing dropped that I could see.
- **F5:** the control is back, on another import line of the same test.

## New grants, all of them; the record says the same
1. `north_star_workflow_worker`, SELECT on `platform.workflow_proposals`: tenant_id, environment_id, run_id, cursor, status, made_id only.
2. `north_star_workflow_worker`, SELECT, all columns: `platform.workflow_waits`, `platform.workflow_record_waits`. All three tables under a policy for its own tenant and environment.
3. `north_star_workflow_worker`, EXECUTE, six: `platform.workflow_open_proposal(uuid,integer,uuid,text,jsonb)`, `workflow_withdraw_proposal(uuid,integer)`, `workflow_begin_wait(uuid,integer,timestamptz,timestamptz,date,jsonb)`, `workflow_end_wait(uuid,integer)`, `workflow_wait_day(uuid,timestamptz)`, `workflow_wake_waits(timestamptz,integer)`.
4. `north_star_runtime`, EXECUTE, eleven: `platform.workflow_take_proposal(uuid,text)`, `workflow_decline_proposal(uuid,text,text)`, `workflow_stop_run(uuid)`, `workflow_try_again(uuid)`, `workflow_proposal_rows(uuid,uuid,uuid,integer)`, `workflow_run_rows(uuid,uuid,uuid,integer)`, `workflow_asked_rows(uuid,uuid,uuid)`, `workflow_waiting_rows(uuid,uuid)`, `workflow_unanswerable(uuid)`, `workflow_may_stop()`, `workflow_held_by_nobody(text[])`.
All 27 functions the migration makes are taken from PUBLIC; the ten internal ones are given to nobody. The three table rows stand in `application-grants.tsv`. The change of `workflow_run_rows` and `workflow_asked_rows` adds a column to what they give, no right.

## Filed
- F11 The list of all runs shows up to 500, and each release among them is loaded, parsed and worked through (`enginesInUse`) once; 16 are kept (:38). A company that changed its design more often than that pays it anew at each look, and 16 whole designs stay in memory. Not measured: time it with 30 releases before the queue, and keep only the lists and fields of a read, not the design.
- F12 What a read rested on then is worked out by today's code from the old design. If we ourselves let a source rest on less in a later version, old words are judged by the less. One line in the record, beside F10.
- The record still holds `__GATES__`, and says the wide suites are running.

## Not read
The bodies of the CI file, the shard lists and the snapshot (only that it follows 0394); batch 283's own changes. No test or control was run.
