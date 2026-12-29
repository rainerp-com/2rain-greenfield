Verdict: REVISE
569d635577190eb5deb899fd78a8494b8d6580ca

Read: only `2c3f923a9..569d63557` of `docs/execution/packets/START-1.md`, against the code at that commit. Git reads only, no tests run.

## My faults 1, 2 and 3
- **1 (anybody could set a clock): cured.** Asked in the database when it is made or changed, and again at each start.
- **2 (whose rights): cured as a rule.** The person's rights now, cut to the workflow's grants and the approver's. Faults 1 to 4 below are in how it is done.
- **3 (a clock whose person is ill or gone): cured.** Others may pause and end; a start for somebody who may have no clock stops it as `holder`. What is left is in fault 6.

## Faults

**1. The robot reads, so "own records only" gives an empty list, and hours give an endless error (points 1 and 2).**
The policy question can be put to the person, but the statement asks the session's principal. `ownRecordsPredicate` (`module-runtime-interpreter.ts` 26325) uses `staff_linked_record_read()` (0125), which takes `north_star.principal_id`: the robot, linked to nobody. A clock of a salesperson who sees only their own orders finds none, does nothing and ends as done. That is silent.
The same for reads that ask the right in the database: `time_entries_read` (0399) raises `timeClock.readRefused` for a robot without a role. That is no `WorkflowEffectRefusal`, so it is tried again and never told as a lost right. "The robot's own roles are not asked" is untrue there.
*Cure:* a READ of a run by the clock is made with the clock's person as principal and view, still cut by the workflow's grants and the approver. The WRITE stays the robot's. No database function changes. `actorIssuer` refuses any principal but the robot today: let it take the person for a read. Tests: a person with own records only gets exactly theirs; an hours source answers; a write that links to such a record either works or stops with words, never in silence.

**2. The approver's cut, taken over as it is, locks out ordinary people.**
`activationPolicy` (`workflow-gateway.ts` 178 to 190) compares permission, resource, the exact company AND the role. That works because it compares the approver with themselves. For the clock's person it refuses everybody with another role, and everybody whose role is for one company while the approver's is for all (null).
*Cure:* compare permission and resource; the approver's company is null or the run's; leave the role out. Ask the person through the ordinary gateway, not through new SQL: a read that names no company needs a role for all companies there, which "a role that reaches the company" would widen. Tests: other role; one company against all; a role in two companies with "own records" in only one of them.

**3. What the approver was kept from falls away. This lets something through.**
Today `heldRoleGroups` of the robot and of the approver are joined (READ-SCOPE-1, lines 246 to 252). `approver_grants` holds permissions and role ids, not hidden fields or own records. The text keeps only the person's limits, so a run could read a cost its approver never could, and put it in a record the approver sees.
*Cure:* keep the approver's group, made from the frozen role ids (id to role key, revoked ones too), beside the person's. One sentence in point 2 and one test with a hidden field.

**4. The order of locks is not one order, and it can circle (point 4).**
The sentence says run, then account; the order says epoch, account, run. Neither is safe, because every write holds the live pointer before all of these:
- *Ending or recovering an account:* `staff-identity.ts` 1240 locks the account, then `staff_can_manage` (0047, line 112) takes the epoch FOR UPDATE. The write holds the epoch and waits for the account. Circle of two.
- *A go-live:* a passkey decision holds the person's account, then takes the pointer FOR SHARE. The write holds the pointer and waits for the account; a go-live waiting for the pointer stands between them. Circle of three. 0111 says it: "identity and account rows come before the pointer".
A change of a role alone does not circle: it takes the epoch only.
*Cure:* never wait for the account. In `workflow_lock_runnable_effect`: `FOR SHARE SKIP LOCKED` on the account, then the run. Account busy: the step is tried again in the next pass, not counted as a failure and not called a lost right. Write the order once: pointer, epoch, account (never waited for), run. The lock is needed: recovery sets the account to `pending` without moving the epoch.

**5. "Never goes on by itself" is right, but a dead end when the person has left for good (point 5).**
"Let it go on" asks the same person's rights again, so it stops again each time, whoever presses. The text does not say so.
*Cure:* the run keeps the person it began with, stored on the instance. While that person has no active account or role in the company, "Let it go on" is not offered; the row says who it was, and that the run can be stopped and the clock set by somebody else. It also says that a new start begins at the first step, so what was made already may be made twice. Somebody whose right came back: any of the named people presses, as written.
Letting whoever presses take the run over under their own rights would be a new right. Not recommended now.

**6. "A clock belongs to who set it last" and "somebody else sets a new one" do not work with "same functions".**
`schedule_save` refuses anybody but its owner, the trigger `schedules_identity_fixed` refuses a new owner, `schedule_resume` is for the owner alone, and refuses `holder`. With one clock for each company and workflow, a paused or stopped clock would block its successor.
*Cure:* setting somebody else's clock is one press that ends the old one and makes a new one under the person pressing, in one transaction. The one-clock rule counts only clocks that are not ended. "Go on" stays with the owner; for others it is "set". No body changes. The row of `schedule_create`/`schedule_save` says this in words.

**7. The owner's table is not complete, and three sentences are not true.**
- Missing: **"Start now"** (ruling 14), with its function, login, who, and "once for each press". It also belongs under "Rights that become wider".
- Missing: what carries a waiting start over to the live version and tells it (rulings 4 and 11): `workflow_resume_capacity`, `workflow_discard_starts`, `workflow_waiting_rows`, as far as their bodies change.
- Missing in the row of create and save: the person setting it may open the workflow (ruling).
- `workflow_try_again` calls `workflow_apply_remedy`, which asks for a release approver, the reason `stale-release-pin` and a higher fence. Either that function gets its own row, or the row says that `workflow_try_again` no longer goes through it.
- `workflow_record_trigger_scope` does not do point 4: it is a read without locks, made when a run is loaded. Its own row: "says by which clock a run began and whose it is".
- `approver_grants` is written at the go-live (trigger of 0070), not on the day of approval. Say "on the day it went live", in point 2 also.
- Pause and end: say "a member of that company who may stop a run". `workflow_may_stop()` knows no company.

**8. Section B still says the old rule.** The `each` view is asked "with the workflow's own rights (robot and approver both)". It must be the clock's person, cut as in point 2, in the clock's company. A right missing there is told as a lost right, never as "none found".

## Two notes for building
- The trigger that asks more must fire on a new schedule and a new revision only. The worker updates the same rows at each claim and has no person in its session.
- The question at each start is about a named person; `workflow_may_stop()` reads the session. It needs an inner form that takes the person.

## Without another read
The lane can take all eight as written. Faults 1 to 4 are looked at in the read of the code, with the tests named here. Before the table goes to the owner the coordinator looks at two things: the completed table (7) and the words of fault 5.
