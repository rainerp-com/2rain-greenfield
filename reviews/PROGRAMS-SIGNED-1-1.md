Verdict: REVISE
21725f7c0105318d6db9faa3e841eb1d5eea7e84

First read of PROGRAMS-SIGNED-1 against 6943f7c9ca. By git only: nothing was run. Two musts, both small, both in `db/migrations/0499_programs_word.sql`. Everything else asked in the handoff holds as far as the code can be read.

RULE ZERO: kept. No page, block, kind or list is new, and nothing knows a type or a trade by name.

## Musts

**1. With the word off, a run can still be let go on, begun and stopped.** The migration says "No run begins while programs are closed, whoever claims it and whatever started it", the record says that every run that begins, "stop" and "go on" ask the word, and the handoff asks for each door shut, also past the application. Three doors do not ask. They were so before this packet, but this packet says that they are shut. They matter in a store where the word was on and was shut again, which is the moment the word is for.
- **Go on, by the ordinary page.** `staff_retry_terms` (0499, the second exchange of the last block, about line 221): only the new half of the OR asks `code_open('programs')`. The old half, a run with `stale-release-pin` whose release is live again, does not, nor do `staff_consume_retry`, `workflow_apply_remedy` (0192) or `staff_guard_workflow_retry`. So with programs shut an approver still finds such a run on Decisions, signs, and reads "Confirmed". The run is RUNNABLE and what it had asked is open again (`workflow_run_proposals`). It goes on by itself the moment the word is on, though nobody looked at it since.
- **Begin, by the worker's login.** `zz_programs_begin` stands on `workflow_instances`. A start that waited its turn has its instance already: `platform.workflow_resume_capacity()` (0067, granted to `north_star_workflow_worker`) inserts its row into `workflow_runs`, and wakes those in CAPACITY_WAIT. `PostgresWorkflowConsumer.claim` calls it first, so the call that the test sees refused is refused only because a new event was waiting too; without one it commits, and the runs have begun.
- **Stop, by the pages' login.** `platform.workflow_apply_remedy(run, fence, null, 'cancel', n)` is granted to `north_star_runtime` and asks no word; `workflow_stop_run` beside it does.

None of the three writes a record: `workflow_lock_runnable_effect` and `workflow_answerable` refuse. That is why this is small, and not why it may stay.
*Cure:* ask the word once for both halves in `staff_retry_terms`; ask it in `workflow_apply_remedy` in a store with the real sign-in, for both actions; let `workflow_resume_capacity` return 0 while it is shut (a refusal would break the pass). Add the three to `doors()` in "shut again", each with its control; the start that waits needs a case with no new event. `test/helpers/staff-decision-checks.ts` signs a Retry in a signed store with the word off (about line 814): it needs `openPrograms`, and that is no weaker test.

**2. Failed runs push every other decision off the Decisions page.** `staff_retry_choices` (0499, about line 223) now offers QUARANTINED runs too. `staff_review_choices` (0276, line 216) takes the 64 newest of all kinds but `approver` and `workflow` together, and asks only afterwards whether each may be shown. A run that failed stays until somebody puts it away. One workflow may start 120 times an hour (0067), so one that fails at each record fills all 64 places in about half an hour. Then a release, a right given or taken, or an owner's seat that is older than those runs is not on the page, and I found no other way to it: the page takes its choices from this list alone. So the owner cannot sign the very version that mends or takes off the broken workflow. Shutting the word does not help, it makes it worse: the runs keep their 64 places, their terms are then null, and none of those other decisions is shown.
SUSPENDED runs took places before as well, but no run could exist in such a store. This packet makes the runs possible and widens the list, and "Before it opens" does not name it.
*Cure:* as 0276 did for the steps of a workflow and for the same reason: `retry` gets places of its own after the other decisions (16, say), and none while the word is shut. A test: 64 failed runs newer than a prepared release, and the release is still offered; once with the word on, once off.

## Shoulds
- `workflow_words_to_sign`: where a program has neither review words nor a body to be found, `string_agg` leaves it out in silence, and a person signs without being told. Say "its text could not be found", or refuse the terms.
- A signed Retry shows `stoodStillFor` as the bare code (`current-policy-refused`). The pages have words for each (`stopWords`); the person who signs should read those.
- The record, "New in the database": "No login of the application writes the second" (the review words). The process that verifies releases writes it, through `north_star_workflow_verifier`; the pages' login has no such grant in the migrations. Say it so. Name also in one line that the inside has six new functions that no login may call.
- `programs_begin` refuses the whole `claim`, so in a shut store a call past the pass fails instead of finding nothing. Right as a wall; the comment could say that it is one.
- What happened while the word was off is still waiting when it comes on: events of records then start their workflows all at once, within the limits of 0067. One sentence for the owner under "What opens".

## What was looked at and holds
- **The word.** `code_open('programs')` is no in a store with the real sign-in and yes elsewhere, so the demo and a store that nobody claimed answer as before. The other words are no while it is shut. Each exchange stops the migration if the text is not there exactly once. Clocks, mail, files, answers, lists, stop, `try again`, the writing step, the call of an app: each asks it.
- **Nobody gains a right.** Who signs a Retry is still an approver who is not for designs alone, asked again in `workflow_goes_on`. The robot's cut is untouched. `programs_here` tells two booleans.
- **Once, and with its yes.** Going on keeps journal and keys, so what was done is found again; a step that was asked for still needs its signed yes at that moment (`staff_workflow_step_stands`), also after a Retry. The guard now covers QUARANTINED runs, and a press of the pages' login is refused.
- **What is signed.** The terms and the approval row come from one function, with the text of 0418 and 0462 whole, mail included. What a program does and its source stand in the terms, are shown on Decisions, and are part of the digest. The words are made from the candidate by whoever verifies, not by the author.
- **Older SDK words.** The approved digest names them, the column can hold no others, and `standing_program_digest` leaves the new column out, so no standing yes lapses. The digest of a definition lists its columns by name and does not change.
- **`staff programs`** does not start without a room or with another login, and has no setting that opens anything.
- **The second connection in a press**: `payloadOf` reads on the press's own. The word itself is asked in `may` first, before the act, and kept for the request, as far as I followed it.
- **Tests** use made-up types; the controls I read name the reason for which they turn red. The control that went (`workflow-yes-only-the-installer-opens`) had lost its table, and its test tries the word instead.

## For whoever joins
0499 is taken by slice 3 of STANDING-YES-1 too. This migration exchanges text in `code_open`, `staff_release_terms`, `workflow_try_again` and `standing_program_digest`: whoever states one of them whole after it loses these lines, and whoever does it before it stops it, which is right. PROGRAMS-APPS-SIGNED-1 and PROGRAMS-ROLE-1 stand on this one and need the cure as well.

## The owner's list
Nothing opens. On one yes later: a company's workflows run, started by a record, a clock, a file or an email. New for a person: a signed Retry also lets a run go on that had failed. No login, right or tick is new; one new process, `staff programs`, uses two logins that exist. The question in the record is honest, once the two musts are cured.
