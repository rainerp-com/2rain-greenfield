# START-1 — workflows that start by the clock, tell when they fail and go on, and can be read as a picture

Status: BUILDING (design read: REVISE at 6adb50f58; rights read: REVISE at 569d63557, its eight corrections are in; part A is being finished)
CI tier: pull request
Branch `packet/START-1` from `packet/BATCH-286` d13877511. Critical: rights, company separation, once only. Migration 0403 here (0440 at the join), reader 291 (both provisional).

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The workflow (`saveWorkflow`, one more way to begin), lists over the engines' sources with buttons on their rows (`engine-sources.ts`, `step-catalog.ts`), the views that tell somebody (`notice-source.ts`), and the platform's own drawing (`picture.ts`). Yes, on types it made itself. No page, no second scheduler, no change kind.

## Whose rights a run by the clock has (ruling: ADR-0073, the owner, 11 December 2026)
**The rights TODAY of the person whose clock it is, cut to what was approved for the workflow.** A run that a record begins stays as it is.
1. *Who does it:* it READS as the clock's person, so that "own records only" and a reading that asks the database find theirs; it WRITES as the workflow's own robot, for that person, so audit says "automation" and names them. The robot's own roles are not asked and give nothing.
2. *The question*, for one permission in the run's one company, is yes only when all three hold: the workflow names that read or act (`grants`); whoever approved it held that permission on that resource on the day it went live (`approver_grants`, frozen then), for every company or for this one, by whichever role; the clock's person holds it NOW, asked as any page asks. What the person's roles are kept from (a hidden field, own records) is kept from the run, and what the approver's roles of that day are kept from as well. A role of that day that cannot be found gives nothing.
3. *When it is asked:* at every read and every act, in `workflow-gateway.ts`, when that step is made. Nothing is remembered from the start or from the step before, so a run that waited for weeks is asked as of the day it goes on. Between two steps it holds no lease, no lock and no rights. Before every step, also a proposal or a wait, it is asked that the person still has an active account and a live role in the company.
4. *Between the question and the write*, in the write's own transaction, in one order everywhere: live pointer, policy epoch, account, run. The epoch is compared with the one the answer was given at (`lockedPolicyVersion`, as today); every change of a role, a right or a membership moves it. The account is taken under a share lock that is NEVER WAITED FOR: whoever ends an account holds it and then asks the epoch. Busy: the step is tried again in a later pass, not counted and not called a lost right. Then the run.
5. *A right is lost:* the run stops with the reason `clock-person-no-right`, before that step does anything. What was done stays. It is told. It never goes on by itself when the right comes back: a person presses. It keeps the person it began with. While they have no active account or no role in the company, "Let it go on" is not offered to anybody; the row says who it was, that it can be put away and the clock set by somebody else, and that a new start begins at the first step, so that what was made already may be made twice.
6. *Somebody else's clock* is set by one press that ends it and makes a new one under the person who presses, in one transaction. One clock that has not ended for each company and workflow. "Go on" after a pause stays with whose clock it is.
7. *Why 0245 is not used:* its holder must have the owner's seat, each change wants a new signature, and it ends with the lease of five minutes. Its three ideas are kept: live rights, cut to a list, asked again under lock. An assistant's routine asks the same question with its own list.
8. *At each start* the database asks again whether the person may have a clock (next table). If not, the clock stops as `holder`, starts nothing, and says so. A view that is looked through at a start is asked in the same way as a read of the run; a right missing there is told as a lost right, never as "none found".

Customize refuses to keep records or a field of a type from a role while a workflow reads that type (`roleReadsProblem`, as before), so "kept from" is proven at the gateway, on a type no workflow uses.

## For the owner: grants and rights (nothing lands before your yes)
| Function | Login | New or changed | What it asks inside | In plain words |
|---|---|---|---|---|
| `platform.workflow_standing(uuid)` | north_star_runtime | NEW, reads | a member of that company; all of it for who may stop a run, else only what is theirs; closed in a signed-in store | Whoever looks after the workflows sees which clocks there are, when they come next, what became of the last time and whose they are. Who may stop a run also sees the names of the people a workflow can be given to. |
| `platform.workflow_own(uuid,text,uuid)` | north_star_runtime | NEW, writes | who may stop a run, in that company; the person named is active there and may open a workflow | You name one person for a workflow. They are told when it fails, may let it go on or put it away, and may set, pause and end its clock. Who may stop a run can also name themselves. While nobody is named and whoever approved it is gone, it is everybody's who may stop a run there. |
| `platform.workflow_approved_roles(uuid,bigint)` | north_star_runtime | NEW, reads | only a workflow's own robot, of the version that is live | A run by the clock learns by which roles its approver held their rights, to keep from the run what was kept from them. It gives the names of roles and no person. |
| `platform.schedule_create`, `schedule_save` | north_star_runtime | same functions; a trigger asks more for a clock that starts something, on a new one and a changed one | who may stop a run, or the workflow's owner; in both cases a member of that company who may open the workflow; the live workflow says that a clock may start it; one clock for each company and workflow | Not everybody in the company can set a clock that starts something, only these. Whoever sets somebody else's ends that one and has their own. |
| **"Start now"**: `platform.schedule_create` | north_star_runtime | the same function, with a clock of one day that is marked as a press | the same people | The same people can start it once, at once. Once for each press, however often the form is sent. |
| `platform.schedule_pause`, `schedule_end` | north_star_runtime | body changed | one's own, as today; and for a clock that starts something, a member of that company who may stop a run, or the workflow's owner | A clock whose person is ill or gone can be stopped by somebody else. |
| `platform.schedule_claim_due` | north_star_workflow_worker | body changed | as today; a host that names its kinds is given only those; says whose clock it is | Two programs that share the store do not end each other's work. |
| `platform.schedule_finish` | north_star_workflow_worker | body changed | as today; and stops a clock whose person may have none, which it looks up itself | The clock of somebody who left stops, and says so. |
| `platform.workflow_run_rows` | north_star_runtime | made anew with one more question (only the failed ones) and more columns; the old one is taken away | as today; the failed ones also to whose run it is | The list says by which clock a run began, whose it is, whether it can go on and, if whose rights it has is gone, who that was. |
| `platform.workflow_try_again` | north_star_runtime | body changed: a failed run goes on here itself, with the same version live; a run that a changed version stopped goes through `workflow_apply_remedy` as today, which is not changed | who may stop a run, or whose run it is; not while the clock's person is gone | A failed run can go on from the step that failed. |
| `platform.workflow_stop_run` | north_star_runtime | body changed | as today; a run that FAILED also by whose run it is | Whose workflow it is can put a failed run away, so that it is told no longer. |
| `platform.workflow_lock_runnable_effect` | north_star_runtime, north_star_workflow_worker | body changed | as today; for a run by the clock point 4 | The last look before a write also asks whether the clock's person still may. |
| `platform.workflow_record_trigger_scope` | north_star_runtime, north_star_workflow_worker | body changed, a read without locks | as today | Says by which clock a run began, whose it is and whether they are gone. |
| no function: the trigger `workflow_discard_starts` (0067) | nobody calls it | body changed | the start is of a clock, and the version that is live now lets a clock start that workflow for the same type of record | A start that waits its turn when a new version goes live is carried over to it. Any other is dropped, as today, and told. `workflow_resume_capacity` and `workflow_waiting_rows` are not changed. |

Changed as well, and called by no login: `workflow_definition_digest` and `workflow_bind_release_approval` (the clock is a part of what is approved), `workflow_run_proposals` (what a failed run asked can be answered again once it goes on), `staff_workflow_starters` (whose clock began a run counts as who entered it, so their own yes is no second person's), `workflow_started_type` (a run without a record is no goods receipt).

**Rights that become wider:** the workflow's owner may set, pause and end its clock, press "Start now", let its failed runs go on and put them away; who may stop a run may pause and end anybody's clock that starts something, and press "Start now". **Narrower:** nobody else can make such a clock. Nobody gets a right to do what the workflow does.

## What is there already (read, 29 December)
- The rule (`calendar-recurrence.ts`), the store and its lease (0143, 0162): once per schedule and civil day; late, skipped, paused, ended, all recorded. A person of the company makes, changes, pauses and ends a schedule by ordinary calls. It names a `kind` and a payload. No kind starts a workflow.
- **"The last working day" is not there**: the rule knows a day of the month and the last day.
- **Endless trying is real.** `workflow-execution.ts` `tick` puts an unexpected error in one failure for the pass; the run stays RUNNABLE, is tried every pass for ever, and nobody is told.
- A failed run (`QUARANTINED`) can not go on: `workflow_try_again` takes only `SUSPENDED` after a changed design.
- A run needs a record (`workflow_instances_trigger_source`).

## A. By the clock
**The clock is a ROW; the workflow stays in the release.** ADR-0073 pins a published schedule and says a person's schedule is no part of a release. Weighed:
| | In the release | A row that names a released workflow (recommended, for both users) |
|---|---|---|
| Made, paused, changed, ended | a change, an approval and a new release each; every open run stops | an ordinary act, at once |
| What may run | approved | approved as well: the row can only name a workflow whose released start is "a clock" |
| "Every Monday" over a change of design | counts anew | the row stays; the next Monday starts the version that is live then |

ADR-0073 is amended openly: what may run by the clock is approved with the release; WHEN is data.
- **Trigger** `{kind:'clock', triggerVersion:'v1', each?}`. It holds no time and no company.
- **Schedule** kind `start.workflow`, payload `{starts:{kind:'workflow', id}, overlap}`. The assistant's routines register `start.<their kind>` with the same payload; the store, the form and the once-only key do not change.
- **What is handed over** (`ClockSignal`, one type for all kinds): the fixed id of the occurrence, planned time, real time, late or not, company, whose clock, and the records found. The id is made from schedule and day, so every try gives the same.
- **Waking what already waits:** the same signal can carry `wakes:{kind,id}` instead of `starts`. Place left in the payload; not built.
- **Start, once:** instance, run and the end of the occurrence are one transaction, under the lease. The instance names the occurrence by foreign key; a unique key allows one per occurrence, workflow and record. A trigger reads whose clock it is and which workflow it names from the row, and refuses anything else the worker says.
- **The rule is widened** by the last of chosen weekdays in a month. The company says which days it works; closed days are not known to the rule, and the form says so.

**What a person reads and presses.** A list "Clocks": each workflow a clock can start, its clock in words, the next time, what became of the last one, whose it is. One button on the row, `setClock`: set, change, pause, go on, end. It asks days, time, first day, "If the server was down: start it late, or leave it out", "If the last one still runs: leave it out, wait, or side by side". The review shows the next three times in the company's time zone.
**Refusals, in words:** no time zone set; a day or time missing; not a workflow a clock can start; somebody else's clock; changed since you looked; ended.
**Late:** once, the last one only, marked "late". Left out: when more than an hour late. Either way it is told on the row, and never twice.
**The person leaves** (no active member any more): the clock stops as `holder`, says so, and starts nothing. Somebody else sets a new one.
**The design changes:** the workflow is gone or rests: that time is recorded as not started, with the reason, and the clock goes on. A run that is open stops as today.
**A run without a record** stands in "What your workflows did" with "By the clock" in place of a record, told to whose clock it is and to who may stop runs, by what the run had read as before.
**No limit** on how long it runs is added.

## B. It did not happen
A record with a moment of its own is proved with `scheduledOnField` and a body that looks. "Every day at 17:00, each open one without a photo" is not there. `each:{recordTypeId, view}`: the clock asks that saved view with the workflow's own rights (robot and approver both), and starts one run for each record, once for each record or once each time, as the company chose. More than 500 found: nothing starts and it says so. A view that depends on who looks is refused when drafted.

## C. A failed run
- **An end to trying.** Each unexpected error is noted in the run's journal; the next try waits longer (1 s up to 15 min); after 10 tries it is Failed, "It kept failing".
- **It keeps its place.** "Let it go on" also takes a run that failed because something refused it or it kept failing, while the same design is live: same journal, same keys; a step under way is found by its receipt first. What it still asked can be answered again.
- **The program itself is wrong** (its own error, too long, another answer than before): the button says that going on would end the same way, and that a corrected program is a new run.
- **Told once.** The source of runs gets a column "Is it yours", an answer of the person looking (`ofViewer`). `tells` is allowed on a view over a source when the view keeps to such an answer: any engine's list may tell. One failed run is one notice, for as long as it stands. The ready list of runs offers that view.
- **Owner:** the person set by `workflow_own`; until then whoever approved the release; for a run by the clock also whose clock it is.

## D. The picture
Drawn from the checked examples (`workflow_verification_evidence`): each call in the program is a box, in the program's order; an arrow stands where an example went from one to the next, with a branch where examples part. A call no example reached stands apart: "in the program, not shown by any example". It says above it that it shows the examples and not every case. On a run: the same picture with done, here and not reached. Written by `picture.ts`, beside the same in words.

## Two at once, undo, storage, cost
- Two workers: the lease and the unique key. Two people: the schedule's revision. Start against pause: a claimed one finishes, as the store has it.
- Undo: end the clock; stop the run.
- Stored: four columns on `workflow_instances` (schedule, day, planned time, late), a table of owners. No column on runs.
- 10,000 clocks: the claim goes by the index `schedules_due`. A view over 10,000 records is one list read, at most 500 found.

## Closed, and left out
- Closed in a signed-in store: `saveWorkflow`, `setClock`, going on. The scheduler stays off.
- Starting by an email or by another system (DOOR-1): one more kind of signal with the same handing over.
- Left out: several times a day; closed days in the rule; waking a waiting run; a limit a company sets on length.

## Done when
`test/postgres/workflow-clock.test.ts` and `workflow-goes-on.test.ts`, on made-up types: two workers and a restart, one run; killed in the middle and failed at step 3 of 5, nothing twice; the owner told once; the picture read; a second company sees nothing.
