Verdict: REVISE
be1b31d695fd09e9f56edc032de59cf0105ea108

Read: `git diff d1387751165e..be1b31d695` (merge-base with packet/BATCH-286), by git alone. Nothing was run, so every fault below is found by reading, not by a failing test.
Short names: 0403 = `db/migrations/0403_workflow_clock.sql`; files without a folder are in `packages/postgres-provider/src`.
The core holds: whose rights, once only under two workers, the order of locks, and workflows of today. Four gaps are left, each with a small cure.

## Blocking

**B1. A workflow by the clock that asks a person for a yes waits for ever, and nobody is asked.**
- `platform.workflow_approval_worklist` (0070:424 to 478, the last version) finds the company of a pending yes only through `event_id` or `creation_occurrence_id`. A clock's instance has neither (0403:99 to 110), and START-1 does not change this function.
- `workflow_asked_rows` (0394:504) and `workflow_decide_approval` (0043:151) both go through it. So the yes stands in no list and cannot be given, with or without `each`.
- The run is WAITING, not failed, so nobody is told. With "Leave this one out" every later time is left out too.
- Nothing refuses it: `requestApproval` is still offered to the drafter (`packages/customization/src/ai-draft.ts:1727`), and the picture says "Asks a person, then does". 0403:491 even prepares for such a yes. No clock test asks for one.
- A second wall behind it: for a run without a record `mayRead` answers `row.own === true` (`workflow-answers.ts:530`), and an asked row never carries `own`.
- Example: "Every Friday at 5, ask Ola whether to order gloves, then make the order." Ola is never asked; no gloves are ordered from the second Friday on either.
- Smallest cure: refuse `requestApproval` in words for a workflow that starts by the clock, beside `linksWithoutRecord` (`customization-service.ts:4762`), and tell the drafter. The full cure: a third branch in `source_scope` for `schedule_id` (company = the instance's), the same in `staff_retry_terms` (0070:613), and a rule for who is told when there is no record. One test goes through the yes, or through the refusal.

**B2. The person named for a workflow is not told of a failed run of somebody else's clock, and may not let it go on. The owner's table says they are and may.**
- `workflow_run_owner` (0403:746) gives only the clock's person while they stand. The told list (0403:903), `workflow_try_again` (0403:807) and `workflow_stop_run` (0403:834) all ask it.
- The claim stands in the table (`workflow_own`), in "Whose" (record line 67), in the step catalogue (`packages/canonical-model/src/step-catalog.ts:2077`) and on the button's review (`workflow-clock-acts.ts:515`).
- Example: Ann sets the clock and then gives the workflow to Ola. It fails while Ann is on holiday. Only Ann is told; Ola, unless they may stop runs anyway, sees no failure and their press answers no.
- The tests hide it: the named person is always the clock's person as well.
- Smallest cure: a run is yours if you are its clock's person OR the workflow's owner, in these three functions (the clock notices do this already). Test with two people.

**B3. The clock of somebody who left does not stop when it looks for records. The table says it does.**
- Whether the person may have a clock is asked only when an instance is inserted (0403:372), and `schedule_finish` looks only if it is handed the reason `holder` (0403:484). With `each`, the view is looked through first (`workflow-clock.ts`, `find` before `startAll`).
- Roles gone: "may not see all of the list", which is not why. Nothing found: "nothing was there". The clock stays active and starts nothing, time after time.
- This makes two sentences untrue: "The clock of somebody who left stops, and says so" and point 8 ("At each start the database asks again"). The test "its person leaves" uses a workflow without `each`.
- Example: Ann's clock tells of every job without a photo at 5. Ann leaves. It goes on "running" and nobody hears of a missing photo.
- Smallest cure: in `schedule_finish`, for `start.workflow`, ask `workflow_clock_may` whatever the reason was. Better also before the view is looked through, so that the words are right. Test with `each`, once with records and once with none.

**B4. "Once for a record": a start that was dropped counts as done, so that record never gets its run.**
- The instance keeps `once_of` though it never got a run: when its person may have no clock at that moment (0403:417 to 421, `dismissed`), and when a new version throws away what waited or overflowed (0403:736). `workflow-clock.ts:168` to 172 and the index (0403:120) look only at the instance.
- Example: 130 records found, 120 start, 10 wait. Ann loses the right for one morning. Those 10 are dropped; the row says so until the next time, and then never again. Ben sets the clock; the 10 are still passed over.
- Narrow, but it is "silently not at all" for good.
- Smallest cure: clear `once_of` when a start is dismissed or dropped, in the same statement. Test: dropped, clock set anew, the record gets one run.

## Small

1. `workflow-gateway.ts:685`: a change of ANY role between the question and the write gives `current-policy-refused`, for a clock `clock-person-no-right`. The run stops and says a right was lost when none was. Cure: for a clock run a moved policy is `WorkflowTryLater`, as a busy account is.
2. `workflow-worker.ts:59`: the clocks are awaited before every record-started workflow of every company, up to 240 s for one view (`workflow-clock.ts`, `handlerLimitMs`). One company's long view can hold up everybody's. Cure: a loop of its own, beside this one.
3. `workflow-gateway.ts:734` asks the approver's roles at `execution_fence`; the frozen grants are read at `initial_fence` (`workflow-execution.ts:1455`). After a go-live again under another approver and "Let it go on", a role may be "not known", and the run is refused. It fails closed. Cure: `initial_fence` in both.
4. `workflow-execution.ts:756`: a wait for a record whose read right is gone counts as "not changed", so the run waits on. Point 5 says it stops. Cure: for a clock run let the refusal through.
5. 0403:830 to 837: `failed` is read before the run is locked. If somebody lets it go on in between, whose run it is can cancel a running one, noted as put away. Cure: read it again under the lock.
6. Overlap "leave out" with a view of several pages: a press between two pages can end the rest of that time as "the last one still ran". Told, not silent.
7. `workflow_clock_instance` does not ask for the signed-in store; only setting a clock does. The scheduler is off there, so nothing starts today. One line closes it in the database too.
8. A write that links to a record, for a person kept to their own records, is judged in the robot's session: refused, not let through. The rights read asked for a test; there is none.
9. Start and pause take occurrence and schedule in opposite order. PostgreSQL ends one of them and it is tried again. Worth a comment.

## Answers

1. **Whose rights.** No road round it was found. Reads go as the clock's person, writes as the robot; workflow, frozen approver and person are all asked at each step. A hidden field of either stays hidden; the company is the run's; account and role are asked before a proposal or a wait too; the write asks again in its own transaction. Company code and followers get nothing more. The gaps found refuse too much (Small 1, 3, 8) or wait (Small 4).
2. **Once only.** Not twice: one key for schedule, day and record, a lock for each company and workflow, the occurrence must be under way, one schedule for each press, the receipt is looked for before a step is done again. More than 500 rows and starts carried over hold. Not at all: B1, B3, B4.
3. **The table.** See below; two sentences are untrue (B2, B3).
4. **Locks.** Pointer, epoch, account, run; the account is skipped when busy, never waited for. A clock cannot hold up a posting, a release or the ending of an account. Small 9 is inside the clock's own rows.
5. **Telling.** Failed runs and clocks are told; a long view is named "could not be read" and the others still tell; a record a person may not see is told without its name. Missing: B1 (waits untold), B2 (told to the wrong one), B3 (wrong words).
6. **What runs today.** Good. The digest holds the clock only when there is one, so older live workflows keep their digest and go on. Old rows meet the new constraint. All callers of `workflow_run_rows` give five arguments. Schedules already set are not asked the new question.
7. **Rule zero and the signed-in store.** Lists, buttons, notices and picture come from general blocks; no page. Setting, reading, going on and stopping refuse in a signed-in store, in the database. Rest: Small 7.
8. **Tests.** Eight of the nine controls hold their claim by reading. `start1-in-that-company` goes red through a second wall (`schedule.unavailable`), not because the list showed the clock: the claim holds, the proof is indirect. The 27 re-pointed controls guard the same text at its new place. No older test is weakened. Missing: a clock that asks for a yes; owner and clock's person apart; a person who leaves with `each`.
9. **The join.** See below.

## The owner's table, corrected

- `workflow_own`: true only after B2. Without that cure: "They are told of a failed run, and may let it go on, only if it is not somebody else's clock that started it."
- `schedule_finish`: true only after B3.
- `workflow_record_trigger_scope`: login is `north_star_workflow_worker` alone (0070:332 to 0098:849). No grant to `north_star_runtime` was found: the right is narrower than the table says.
- `workflow_lock_runnable_effect`: login is `north_star_runtime` alone (0038:187, 0041:118, 0054:247). No grant to the worker was found.
- To add in a line: the new table `platform.workflow_owners` (no grant, row security forced); two new columns of `workflow_definitions`, `clock` and `drawn`, which the runtime may read.
- The rest matches: login, question inside, fixed `search_path`; tenant and environment from the session, company and person checked inside. No other grant or narrower check was changed.

## For the join

- **Numbers.** BATCH-286 has `0403_record_codes`; MAIL-1 has `0403_mailboxes` and `0404_outlook`; AI-BASE-1 has 0398 and 0399, taken on this line already. Surface reader 291 is taken twice (BATCH-286 and here). With the new number: the controls that name 0403, the comments, ci.yml, the snapshot, the pins and the tenant list.
- **Functions.** By name, no function replaced here is replaced by BATCH-286, MAIL-1 or AI-BASE-1.
- **BUILT-IN-OUT-1: look by hand.** It gives `workflowTriggerDrafterLines` a new last parameter at the place where START-1 puts `clockViews`; settle the order and every caller. It also moves `RECEIPT_POSTED_EVENT` and takes away built-in lists. "Clocks" borrows a built-in list that is kept for each company (`sourcePageQuery`); check that one is left, and that a person without a right to that list can still open Clocks.
- **AI-BASE-1** has a worker of its own and does not touch this one. **MAIL-1** shares no worker file. Both meet START-1 in the step catalogue, the step engines, the gateways and the pins.
- After the join: the clock and workflow database tests once, on the joined files.

## Not read

- `db/schema.snapshot.json`, ci.yml, package.json and the test runner, beyond their names in the diff; the ADR-0073 change; the desk helper of the tests in full; the picture's unit test.
- The other branches' own code, beyond files, functions and numbers in common. No join was tried.
- That the tests and controls are green is the record's claim; I did not check it.
