Verdict: REVISE
6adb50f58210814900fcbb250ee3d22879b01e08

Read by git at that commit; nothing was run. The shape is right (the clock as a row, the store that exists, one block for workflows and the assistant). What follows is where it would do something for the wrong person, never, without a word, or rests on something that is not there.

## Faults, by weight

**1. Anybody in the company can set a clock, and the run has the approver's rights.**
Case: a warehouse hand calls `schedule_create` with `{starts:{kind:'workflow',id}}`. `schedule_member` (0143) asks for a live membership in any role, and nothing else. The run then works with the robot's and the approver's rights (`workflow-gateway.ts`, `intersection`), every night, on a workflow this person can neither open nor read. A person of company B can do the same in B with a workflow approved with company A in mind. The refusals in section A have no "you may not". Today a person can only cause a start by an act they have the right to do.
Cure: who may set a clock is who may stop a run, or the workflow's owner. Ask it in `setClock` AND in the start's trigger, so that it also holds for a direct call and on the day it is lost. Put it in the owner's list as a right.

**2. "Whose rights hold" was ruled on already, and half of it is built. The design says neither.**
ADR-0073, "Standing authority": the owner ruled on 2026-12-11 that a scheduled job runs as a robot with only its creator's CURRENT rights. 0245 has it: a robot for each schedule, the holder's live rights cut to a signed list, stopped when a right is lost, ended by any owner. The design asks the owner anew and writes "Built: 1", the approver's rights, which is the opposite of that ruling for a scheduled job.
What each choice breaks, and is not told:
- 1: goes against the ruling; when the approver loses a right, every workflow they approved stops.
- 2: a run started by a record has no clock owner, so it does not answer for all workflows. 0245 cannot simply be reused: its holder must hold the owner's seat, an edited schedule needs a new signature, and the authority ends with the occurrence's lease, while a run may wait for weeks.
- 3: the robot without a role exists already (0245); a robot WITH a role is what the ADR forbids ("ever").
Cure: put the ruling and 0245 above the table, and these costs beside each choice. Advice 2 is right for clocks and for the assistant's routines; say apart what holds for a start without a clock. Until the owner answers, the start stays closed, not "built as 1".

**3. Nobody but its owner can stop a clock, and nothing can stop it when they leave.**
Case: the clock's owner is ill and it makes wrong records every night. `schedule_pause` and `schedule_end` go through `schedule_own` (0162): owner only. Whoever may stop runs sees it through `workflow_standing`, presses, and reads "somebody else's clock". Only a new release helps.
Also: no function sets `suspended_reason='holder'`; it stands only in 0143's CHECK. A trigger that refuses the start cannot record the stop as well, because the refusal rolls it back. So "everything else goes through functions both logins call today" is not true of the bodies.
Cure: who may stop a run may also pause and end any clock of the company. Name each existing function whose body changes, with its plain sentence, in the owner's list.

**4. `each` starts late, or never, because of the start limits (0067), which the design does not mention.**
120 starts an hour for a workflow, 600 for a store, 200 runnable, and 500 open for one that proposes (0394). Case: "every day at 17:00, each open one without a photo" finds 500: 120 start, the last 20 more than four hours later. Worse: `workflow_discard_starts` throws away every waiting start when ANY release is published. The occurrence is `done` by then, so 380 records are never looked at and nobody is told. With "once for each record" they are never started again.
Cure: starts of a clock that wait are carried over to the version that is live, as the design promises for the clock itself, or are told as not started and counted as not done. The Clocks row says started, waiting and dropped. "The last one still runs" counts the waiting ones. Tell the limits.

**5. "Once for each record" has no key, no place and no end.**
The unique key is one for each occurrence, workflow and record: that is "once each time" only. Neither the trigger nor the payload `{starts, overlap}` holds the choice. Not said: a record that leaves the view and comes back (once for ever?), and a new clock after the old owner left (all 400 start again?).
The 500 counts records that had their run already: a company with 501 open ones gets nothing any more, for good, though two are new.
Cure: keep the choice with the trigger, key it on (company, workflow, record) and not on the schedule, say what coming back does, take off those already started before counting, and go on in pages above 500 instead of starting nothing.

**6. The notice of a failed run goes silent after 500 runs, and takes all other notices with it.**
`workflow_run_rows` reads all runs of all time; above `FLOW_ROWS` = 500 the source answers `tooMany` (`workflow-answers.ts`, `workflow-source-reads.ts`). In `notice-read.ts` one `TooMany` turns the WHOLE answer into `tooMany`. One `each` clock gets there in a day or two; after that nobody in the company sees any notice, also not those over records. The source also gives one row for each STEP, and a failed run has up to two rows that say "failed".
Cure: narrow by "failed" and "is it yours" in the database, before the limit; one row for each run in what tells; a view that is too long is left out and said, never the whole list.

**7. What did not happen is told to nobody.**
- The clock stopped because its owner left, three failed claims (`attempts.exhausted`), more than 500 found, the workflow rests, left out as late: all stand only on the Clocks row. Nobody opens that list when nothing happened, and the owner who would has gone.
- A failed run is told only to who may read the record that started it (`mayBeTold`, `mayRead`). A person named by `workflow_own` without that right is told nothing, and nobody learns that.
Cure: the Clocks source gets the same "Is it yours" and a ready view that tells the clock's owner and the workflow's owner. A failure whose record the person may not see is told by the workflow's name alone, without record or company, as `workflow_waiting_rows` tells its rows by the workflow's name.

**8. The picture rests on something that is not stored.**
`workflow_verification_evidence.result_bytes` holds `{kind, binding, executableDigest, sdkDeclarationDigest}` and no example (`workflowEvidenceBytes`, `workflow-admission.ts`); the runtime login may not read it either (0041). The examples are in `workflow_body_blobs`. Which place in the program a call came from (`sites`, `coverage`) is worked out in the sandbox at each check and is not kept.
On a RUN the journal holds the call, not its place. A program that proposes the same act in two branches, or in a loop, cannot be marked "done / here": the picture would claim what it cannot know.
Cure: keep sites and coverage once, when the workflow is checked, and draw from those. On a run mark a box only where kind and target fit one place; else show the run's own steps in a row and say why. Draw loops from `site.loop`, never by unrolling.

**9. Most refusals are not "failed" today, and are left out.**
The design counts `QUARANTINED` as failed. A missing right (`current-policy-refused`), `confirmation-required`, `approval-no-longer-stands`, `oversized-effect-result` and others make a run `SUSPENDED` (`#dispatch`, `#replay`). The list calls each of these "Stopped, because your design changed", and `tryAgain` says there is nothing to let go on. Case: the approver loses a right, gets it back, and the run stands still for good, untold.
Going on at the same design also does not fit what is there: `workflow_apply_remedy` wants a HIGHER fence, and `workflow_retry_decisions` holds `previous_fence < fence`, once for each fence.
Cure: a closed table of every reason: told or not, may go on or not, in which words. Say how a second go at the same fence is recorded.

**10. Ten tries last eight and a half minutes.**
If the wait doubles from 1 s, nine waits are 511 s; the 15 minutes are never reached. With the whole database down nothing is noted, so nothing is counted. But if only the runtime login or its pool is out for ten minutes, every open run of every company fails, each owner gets a notice for each, and each must be pressed. It is also not said that the count starts again after progress: ten hiccups in a run of three months would fail it.
Cure: lost connection, too many connections, shutdown, lock and serialization errors wait and are not counted. Count tries in a row at the same step. Say where the next time stands (no column is planned), and keep waiting runs out of the 16 taken in each pass.

**11. "Wait" for the last run cannot be done with this lease.**
A claimed occurrence is taken again after 5 minutes and fails at the third expiry: a run that waits a day for a person makes the next one `attempts.exhausted` after about 15 minutes. Where late ones are left out, one that waited more than an hour is left out as `stale` too.
Cure: finish the occurrence and let the START wait, as `workflow_deferred_starts` does, begun when the earlier run ends; or leave "wait" out and say so to the assistant's lane (need 4 of the brief).

**12. Two people make two clocks, and everything happens twice.**
The revision guards one schedule. Two people who both press "set" on a workflow without a clock make two rows with two ids, each with its own occurrence: two runs every Monday. The same when the old owner comes back and saves the suspended clock.
Cure: one clock that is not ended for each company and started thing, by a unique index; a clock stopped as `holder` is ended by the new one.

**13. A run without a record fails at every record it links.**
The gateway lets a run link only the record that started it (`value !== run.trigger_record_id`, `operation-receipt-link-refused`, for good). "Every Monday make a task for customer X" is approved and then fails every Monday.
Cure: refuse it when it is drafted, in words, and point to `each` or to a proposal.

**14. "A corrected program is a new run", and nobody can start one.**
The occurrence is `done`, `schedule_retry` takes only failed or held-back ones, and a clock cannot be pressed. Monday's work waits for next Monday. The same after any release, since a failed run goes on only under the same design.
Cure: "Start now" on the clock's row, once for each press, for the same people as in 1; or say this gap openly to the owner.

## Take along (each proven by the named test)
- `clock changed after it ran today`: 07:00 ran, changed at 09:00 to 16:00. The review shows today 16:00, but the civil day has its occurrence, so the claim gets no lease and nothing runs. Show the next real time and say why.
- `time zone changed`: `next_due_at` is stored, so the next start still comes by the old zone, once. Work it out anew, or say it.
- `lease lost while the start commits`: `schedule_finish` comes first in the transaction, and `false` rolls everything back.
- `a clock run is no goods receipt`: an empty record type means "goods receipt" in `runTrigger`, `#replay`, `linksTriggerType`, `workflow_started_type` and `workflow_default_trigger_record`.
- `each stays in its company`: robot and approver may both reach two companies; the view is asked for the clock's company alone.
- `late and rule saved together`: `schedule_save` and `schedule_set_catch_up` are two transactions, the second without a revision.
- `a failed run can be put away`: `workflow_stop_run` does not take `QUARANTINED`, so the notice of a wrong program stands for ever.

## The two functions and the wider right
Both are needed, and I found no smaller way: `schedule_list` gives a person only their own clocks, and an owner is no part of a release. `workflow_standing`'s sentence is honest. `workflow_own`'s is not whole: naming somebody also gives them the right to let failed runs go on (and, with 1, to set the clock). It should say: "You name one person for a workflow. They are told when it fails, and may let it go on." The wider right itself is sound: it gives no right to do what the workflow does. The list is not complete (1 and 3).

## Right as it stands
- True today: the rule and its missing last working day; once for each schedule and civil day; endless trying (`tick`); `workflow_try_again` only after a changed design; the CHECK that a run needs a record.
- The clock as a row, and only a workflow whose released start is a clock.
- Daylight saving: the key is the civil day and `localWallInstant` gives one instant, so 07:00 is neither twice nor never. Three days down with "late": the last one runs, the others are recorded.
- Two workers and a restart: lease, token and unique key.
- Going on does nothing twice under the same design: made records are found by receipt and key; answers, waits and the time stand in the journal. A question answered with no stays no; only those that lapsed because the run failed must open again, and 0394's trigger has to be widened for that.
- Refusing a view that depends on who looks. `tells` by an answer of the person looking names no engine.
- RULE ZERO: no page, type or trade is named; it is set up and taken off in Customize.
- The six needs: 1, 3 and 5 are met (5 with the start limits of fault 4); 2 is honestly left; 4 is not (fault 11); 6 is not complete (fault 2).

## Not read
packet/AI-BASE-1, DOOR-1, the web pages, the sandbox's own code, the assistant's first call and its size, the staff review kinds. No speed was measured; "10,000 clocks" and "10,000 records" were judged from indexes and limits alone.
