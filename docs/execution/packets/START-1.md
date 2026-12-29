# START-1 — workflows that start by the clock, tell when they fail and go on, and can be read as a picture

Status: BUILT
CI tier: pull request
Branch `packet/START-1` from `packet/BATCH-286` d13877511. Critical: rights, company separation, once only. Migration 0403 here (0440 at the join), reader 291 (both provisional).

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The workflow (`saveWorkflow`, one more way to begin), lists over the engines' sources with buttons on their rows (`engine-sources.ts`, `step-catalog.ts`), the views that tell somebody (`notice-source.ts`), and the platform's own drawing (`picture.ts`). Yes, on types it made itself. No page, no second scheduler, no change kind.

## Whose rights a run by the clock has (ruling: ADR-0073, the owner, 11 December 2026)
**The rights TODAY of the person whose clock it is, cut to what was approved for the workflow.** A run that a record begins stays as it is.
1. *Who does it:* it READS as the clock's person, so that "own records only" and a reading that asks the database find theirs; it WRITES as the workflow's own robot, for that person, so audit says "automation" and names them. The robot's own roles are not asked and give nothing.
2. *The question*, for one permission in the run's one company, is yes only when all three hold: the workflow names that read or act (`grants`); whoever approved it held that permission on that resource on the day it went live (`approver_grants`, frozen then), for every company or for this one, by whichever role; the clock's person holds it NOW, asked as any page asks. What the person's roles are kept from (a hidden field, own records) is kept from the run, and what the approver's roles of that day are kept from as well. A role of that day that cannot be found gives nothing.
3. *When it is asked:* at every read and every act, in `workflow-gateway.ts`, when that step is made. Nothing is remembered from the start or from the step before, so a run that waited for weeks is asked as of the day it goes on. Between two steps it holds no lease, no lock and no rights. Before every step, also a proposal or a wait, it is asked that the person still has an active account and a live role in the company.
4. *Between the question and the write*, in the write's own transaction, in one order everywhere: live pointer, policy epoch, account, run. The epoch is compared with the one the answer was given at (`lockedPolicyVersion`, as today); every change of a role, a right or a membership moves it. The account is taken under a share lock that is NEVER WAITED FOR: whoever ends an account holds it and then asks the epoch. Busy: the step is tried again in a later pass, not counted and not called a lost right. Then the run.
   A role or right of somebody else that changes between the question and the write is no lost right: the step is asked again in the next pass, not counted.
5. *A right is lost:* the run stops with the reason `clock-person-no-right`, before that step does anything. What was done stays. It is told. It never goes on by itself when the right comes back: a person presses. It keeps the person it began with. While they have no active account or no role in the company, "Let it go on" is not offered to anybody; the row says who it was, that it can be put away and the clock set by somebody else, and that a new start begins at the first step, so that what was made already may be made twice.
6. *Somebody else's clock* is set by one press that ends it and makes a new one under the person who presses, in one transaction. One clock that has not ended for each company and workflow. "Go on" after a pause stays with whose clock it is.
   *Asking for a yes* (`requestApproval`): a workflow by the clock may. Its company is the run's own. Who is asked is asked as for a record's run, and never the person whose clock it is: their yes would be a yes to their own entry. While it waits, the row of the clock says so to whoever looks after the workflow. A yes for something that has to be linked to a record, in a run without one, is refused when it is drafted.
7. *Why 0245 is not used:* its holder must have the owner's seat, each change wants a new signature, and it ends with the lease of five minutes. Its three ideas are kept: live rights, cut to a list, asked again under lock. An assistant's routine asks the same question with its own list.
8. *At each start* the database asks again whether the person may have a clock (next table), and once more when that time is finished, whatever the look at the view gave. If not, the clock stops as `holder`, starts nothing more, and says so. A view that is looked through at a start is asked in the same way as a read of the run; a right missing there is told as a lost right, never as "none found".

Customize refuses to keep records or a field of a type from a role while a workflow reads that type (`roleReadsProblem`, as before), so "kept from" is proven at the gateway, on a type no workflow uses.

## For the owner: grants and rights (nothing lands before your yes)
| Function | Login | New or changed | What it asks inside | In plain words |
|---|---|---|---|---|
| `platform.workflow_standing(uuid)` | north_star_runtime | NEW, reads | a member of that company; all of it for who may stop a run, else only what is theirs; closed in a signed-in store | Whoever looks after the workflows sees which clocks there are, when they come next, what became of the last time and whose they are. Who may stop a run also sees the names of the people a workflow can be given to. |
| `platform.workflow_own(uuid,text,uuid)` | north_star_runtime | NEW, writes | who may stop a run, in that company; the person named is active there and may open a workflow | You name one person for a workflow. They are told when it fails, may let it go on or put it away, also where somebody else's clock started it (then both are told and either may), and may set, pause and end its clock. Who may stop a run can also name themselves. While nobody is named and whoever approved it is gone, it is everybody's who may stop a run there. |
| `platform.workflow_approved_roles(uuid,bigint)` | north_star_runtime | NEW, reads | only a workflow's own robot, of the version that is live | A run by the clock learns by which roles its approver held their rights, to keep from the run what was kept from them. It gives the names of roles and no person. |
| `platform.schedule_create`, `schedule_save` | north_star_runtime | same functions; a trigger asks more for a clock that starts something, on a new one and a changed one | who may stop a run, or the workflow's owner; in both cases a member of that company who may open the workflow; the live workflow says that a clock may start it; one clock for each company and workflow | Not everybody in the company can set a clock that starts something, only these. Whoever sets somebody else's ends that one and has their own. |
| **"Start now"**: `platform.schedule_create` | north_star_runtime | the same function, with a clock of one day that is marked as a press | the same people | The same people can start it once, at once. Once for each press, however often the form is sent. |
| `platform.schedule_pause`, `schedule_end` | north_star_runtime | body changed | one's own, as today; and for a clock that starts something, a member of that company who may stop a run, or the workflow's owner | A clock whose person is ill or gone can be stopped by somebody else. |
| `platform.schedule_claim_due` | north_star_workflow_worker | body changed | as today; a host that names its kinds is given only those, and none of a company it is still busy with; says whose clock it is | Two programs that share the store do not end each other's work, and one company's long list does not hold up another's. |
| `platform.schedule_finish` | north_star_workflow_worker | body changed | as today; and at every end, whatever its worker says, looks up itself whether the clock's person may still have one, and stops the clock if not | The clock of somebody who left stops, and says so. |
| `platform.workflow_run_rows` | north_star_runtime | made anew with one more question (only the failed ones) and more columns; the old one is taken away | as today; the failed ones also to whose run it is: the clock's person and who looks after the workflow | The list says by which clock a run began, whose it is, whether it can go on and, if whose rights it has is gone, who that was. |
| `platform.workflow_try_again` | north_star_runtime | body changed: a failed run goes on here itself, with the same version live; a run that a changed version stopped goes through `workflow_apply_remedy` as today, which is not changed | who may stop a run, or whose run it is, either of the two; not while the clock's person is gone | A failed run can go on from the step that failed. |
| `platform.workflow_stop_run` | north_star_runtime | body changed | as today; a run that FAILED also by whose run it is, either of the two | Whose workflow it is can put a failed run away, so that it is told no longer. |
| `platform.workflow_lock_runnable_effect` | north_star_runtime alone | body changed | as today; for a run by the clock point 4 | The last look before a write also asks whether the clock's person still may. |
| `platform.workflow_record_trigger_scope` | north_star_workflow_worker alone | body changed, a read without locks | as today | Says by which clock a run began, whose it is and whether they are gone. |
| `platform.workflow_approval_worklist`, and through it `workflow_asked_rows` and `workflow_decide_approval`, which are not changed | as today | body changed | as today; and a run by the clock too, of its own company, but never for the person whose clock it is | What a workflow by the clock asks can be answered by whoever may do that act and says yes to others today, not by whose clock it is. |
| no function: the new table `platform.workflow_owners` | nobody: no grant, row security forced | NEW | only the functions above read and write it | Keeps who was given a workflow, by whom and when. Nothing in it is changed or deleted. |
| no function: two new columns of `platform.workflow_definitions`, `clock` and `drawn` | north_star_runtime and north_star_workflow_worker read them, as the rest of that table today | NEW | as that table today | How a clock may start it, and what its picture is drawn from: names of acts and lists, nobody's figures. |
| no function: the trigger `workflow_discard_starts` (0067) | nobody calls it | body changed | the start is of a clock, and the version that is live now lets a clock start that workflow for the same type of record | A start that waits its turn when a new version goes live is carried over to it. Any other is dropped, as today, and told. `workflow_resume_capacity` and `workflow_waiting_rows` are not changed. |

Changed as well, and called by no login: `workflow_definition_digest` and `workflow_bind_release_approval` (the clock is a part of what is approved), `workflow_run_proposals` (what a failed run asked can be answered again once it goes on), `staff_retry_terms` (a run by the clock is found by its own company; only a signed-in store asks it, where no clock starts anything, so nothing reaches that line yet), `staff_workflow_starters` (whose clock began a run counts as who entered it, so their own yes is no second person's), `workflow_started_type` (a run without a record is no goods receipt).

**Rights that become wider:** the workflow's owner may set, pause and end its clock, press "Start now", let its failed runs go on and put them away; who may stop a run may pause and end anybody's clock that starts something, and press "Start now". **Narrower:** nobody else can make such a clock. Nobody gets a right to do what the workflow does.

## What a company does with it
1. *Writes a workflow* that starts "by the clock", itself or with the assistant (`saveWorkflow`), either once for each time or once for each record of a saved view ("It did not happen"): once for a record as long as this start stands, also when it leaves the view and comes back, or each time it is found. Whoever approves it reads it, with its picture.
2. *Presses "Clocks"* in Customize, under the ready lists. It brings the list with a row for each workflow, in words: when, the next time, what became of the last time (started, waiting, dropped, late), whose it is; and four buttons: Set the clock, Start now, Pause go on or end, Give it to somebody. The form asks days, time, first day, "if the server was down" and "if the last one still runs". The review shows the next times in the company's time zone.
3. *Presses "Runs that failed"*: a row for each run that failed, why, how far it came, and one button: go on from the step that failed, or put it away.
4. *Is told* on the list of notices, by the ready views "It did not start" and "Yours" of these two lists. Any view over an engine's list may tell a person now, when it keeps to rows of the person looking; the notices name no workflow.
All of it is taken off again as any list, button or workflow is.

## The blocks
| Block | What |
|---|---|
| Workflow (`saveWorkflow`) | WIDENED: one more way to start, `clock` |
| Schedule store 0143, 0162 | WIDENED: a kind that starts something, `start.<kind>`; the last of chosen weekdays in a month |
| `engine-sources.ts` | two more sources, `northstar.clocks` and `northstar.workflow:source.failed` |
| `STEP_CATALOG` | five more entries behind buttons |
| `notice-source.ts`, `notice-read.ts` | WIDENED: a view over a source may tell; one view that is too long, or too slow, is named and never keeps the others from being told |
| `picture.ts` | used: `workflow-picture.ts` draws with it |
No page, no change kind, no second scheduler, no package.

## How it holds
- **Once.** The occurrence of a schedule is one for a civil day; a unique key allows one run for it and a record. "Once for a record" is asked by the database at each start, one after the other: a run, or a start that waits its turn, stands for its record; a start that was dropped gives it back. Its clock and a press take turns under one lock. A lease lost, a worker killed after the start, two workers: one run.
- **Late.** Made up for once, the last time only, marked late; or left out when more than an hour late. "The last one still runs": leave out, wait, or beside it. The limits of 0067 stay: 120 starts of one workflow in an hour; the rest wait their turn and the row says how many.
- **A new version.** What waits its turn is carried over, if a clock may still start it for the same type; else it is dropped and told. A run that is open stops, as today.
- **Failure.** Ten tries at one step, the first at once and then up to 15 minutes apart. A lost connection, a deadlock, a lock that is taken: not counted (`operation-fault.ts`); a statement that takes too long is. Going on: the same journal and keys, a step under way is found by its receipt.
- **Side by side.** The clocks have lanes of their own beside the other work of the worker: one time under way for each company, three companies at once, each its turn before one has a second, four minutes at the most for one. A look waits two seconds and lets the rest go on. With three long ones at once a fourth company waits for the first of them to end.
- **Whose.** For a run: whose clock started it and whose workflow it is, both. Whose workflow it is: the person named; else who approved it; when both are gone, everybody who may stop a run in that company, and the row says "Nobody looks after this workflow; name somebody". Whoever looks after it learns of a failure also where they may not read its record: then without its name.
- **The picture** shows the examples the program was checked with and says so. A place no example reached stands apart. A run is marked on it only where each of its steps fits one place; else that is said.
- **A workflow without a record** may link nothing to a record by itself, and that is said when it is drafted.

## Done when
`test/postgres/workflow-clock.test.ts`: two workers and a restart, one run; whose rights, five ways of losing them; a yes that somebody else gives, and never whose clock it is; the clock's person and the workflow's person apart; who may set, pause and end; killed after a write, and failed at step 3 of 5, nothing twice; an end to trying; put away; the picture for who approves, in Customize and on a run; a new version. `test/postgres/workflow-clock-each.test.ts`: once for each record, 130 records, "Start now" beside the clock; a dropped start whose record starts later; a person who left, with something there and with nothing; a long view beside another company's clock; told once, to whom, and with more than 500 rows; a second company sees and gets nothing. Types Tally, Errand and Round, made up. Without a database: `workflow-clock`, `workflow-picture`, `calendar-recurrence` under `test/unit`.
Ran green, on this code or on the commits just before it: the two files above, 24 older database tests that touch the scheduler, workflows, notices and grants, the unit and architecture tests of what changed, types, lint, the schema. Red here and not from here: two values of `company-rule-pins.json` (prompt and targets) and one line of `workflow-record-created-approval.test.ts` (green with their line), both cured in BATCH-286 since; four architecture checks that need real Docker.
**The join with BATCH-286 is made and tried** (at 1542cb513, its code read and accepted): migration 0404, reader 292, shards 853 and 854. It is pushed when that record says BUILT.
Two values of `company-rule-pins.json` (the words and the schema of the change kinds) are taken anew: the only difference is the new way to start in `saveWorkflow`.
Controls: `test/evidence/START-1.expected-red.json`, nine; 27 of older packets now name 0403, which holds the text they guard.

## Limits, said where a person meets them or here
- Several chosen weekdays (Mon, Wed, Fri) are known to the rule and not offered by the form. Not several times a day. Closed days are not known; the form says so.
- After a change of the company's time zone the next time still comes by the old one, once. The row says so.
- A clock needs a person with an account of their own who may stop a run or looks after the workflow. The names of the local demo (manager, buyer) are none of these, so there the lists are empty and nothing can be set by clicking; the tests make such people. The picture shows there.
- "What your workflows did" still says "too many" above 500 steps. The list of failed runs says the same above 500 runs.
- A workflow of an earlier version has no picture until its next release.
- Of a workflow by the clock there is no case yet in the assistant's paid evaluation (dated exception in `workflow-triggers.test.ts`): its scorer runs on the event of a record.
- Left out: waking a run that waits; starts by email or another system (DOOR-1); the assistant's routines. The payload and the signal have their place.

- With several pages in one look and "leave it out", a press of "Start now" between two pages can end the rest of that time as "the last one still ran". It is told.
- A write that links to a record, by a person who sees only their own records, is judged in the robot's session: it is refused, never let through. No test shows it.
- The control `start1-in-that-company` goes red through a second wall (`schedule.unavailable`).

## Rights and closed parts
The scheduler stays off, and `saveWorkflow` closed, in a signed-in store; there the database refuses such a clock as well, and every start of one.

## Not checked
The live model's drafts; the form of a clock in a browser (its parts are those every list and button uses; the picture was looked at on the Customize page); 10,000 clocks (the claim goes by the index `schedules_due`).
