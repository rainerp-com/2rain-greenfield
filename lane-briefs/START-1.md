YOUR ID: START-1
WORKFLOWS THAT START BY THE CLOCK, TELL WHEN THEY FAIL AND GO ON, and can be read as a picture. DESIGN FIRST. Migration 0440.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

STANDS TODAY (read, not run): six ways to begin (WORKFLOW_TRIGGER_MEMBERS, packages/canonical-model/src/schemas.ts); a date in a record's field is one. A repeating rule with weekdays, time zone and clock change exists (packages/canonical-model/src/calendar-recurrence.ts), and a store that gives each occurrence once (packages/postgres-provider/src/schedules.ts). A run whose program was killed goes on by itself (workflow-consumer.test.ts). "Let it go on" takes only runs stopped by a changed design (workflow-execution.ts, `workflow_try_again` in 0394). A run that failed is QUARANTINED for good; one with an unexpected error seems to be tried for ever without a word (check this first).
BUILD
A. **By the clock, with no record:** "every Monday at 7", "the last working day of the month at 16:00", in the company's time zone. Use the rule and the store that exist; no second scheduler. Settle in the design: what ADR-0073 says against a schedule that lives in a release (amend it openly); the company and the person whose rights hold (they leave: it stops and says so); missed while the server was down: late or skipped, as the company chose, told, never twice; where a run without a record stands in "What your workflows did"; "every Monday" across a change of design.
   The assistant's routines will use THIS block: the same trigger must be able to start something other than a workflow later. Say how, build only the workflow.
B. **It did not happen:** "no photo by 5 o'clock": a clock with a condition over records, one run for each record it finds, once. If the conditions there today already do it, prove it instead.
C. **A failed run** keeps its place, tells the workflow's owner through the notices of batch 285 (widen those so that a list an engine gives may tell; name no workflow in it), and goes on from the failed step on that person's press, doing nothing twice. If the program itself is wrong, say so: a corrected program is a new run. A workflow gets an owner. Endless trying gets an end.
D. **The picture:** a drawing of start, reads, questions, waits, acts and branches, made from the program itself or from its checked example runs; never drawn by hand and never claiming what it cannot know. In Customize, for the approver, and on a run: where it stands.
Starting by an email and by another system come later through the door (lane DOOR-1): leave the place for them.
DONE WHEN: a clock starts a run once with two workers and a restart between; a run killed in the middle and a run failed at step 3 of 5 do nothing twice; the owner is told once; people read the picture. On a made-up type.

WHAT ELSE WILL USE THIS TRIGGER (the runs of the assistant, packet/AI-BASE-1, not on the remote yet). Leave room for it in the DESIGN; build only the workflow.
1. What is started is a kind and an id, not only a workflow. The starter gets: a fixed id of this occurrence (one start for each id), the planned and the real time, late or not, the company, whose rights hold; for "it did not happen" the ids of the records found.
2. The same signal can wake something that already waits (for a time, or for a happening with a topic), not only begin something.
3. A schedule must be possible as a ROW: made, paused, changed and ended by an ordinary operation, without a new release for each. This matters most. ADR-0073 says a person's schedule is no part of a release: weigh a schedule as data that names a released workflow against a trigger inside the release, and recommend one for both users.
4. The last one still runs when the next is due: skip, wait or side by side, as the company chose.
5. No built-in cap on how long the started thing runs; a company may set one.
6. Whose rights hold when nobody is signed in: ONE answer for workflows and for runs. Write the choices with your advice for the owner; build nothing that settles it.

THE READ OF THE DESIGN: REVISE at 6adb50f58 (29 December, 02:00Z). Full text: `git show origin/claude/review-START-1-design`. The shape stands: the clock as a row, one block. Take the cure of each fault and each "take along". RULINGS where there is a choice:
- 2. NOT a question for the owner: ADR-0073 has the answer of 11 December 2026. A run begun by a clock works with the CURRENT rights of the person whose clock it is, cut to what was approved for the workflow; a right lost stops it, and it says so. The same for an assistant's routine. A run begun by a record stays as it is today (its robot within what the approver may). Nothing is "built as 1"; no robot with a role. Because 0245 cannot simply be reused (owner's seat, new signature, the lease), write in at most 25 lines how these rights are asked at every step of a run that waits for weeks, and push that part first as "RIGHTS READY START-1"; the same reader reads only that part. Build everything else meanwhile.
- 1 and 3. Who may set, pause and end a clock: whoever may stop a run in that company, and the workflow's owner; asked in the database too, and again at each start. Whoever may set one needs the right to open the workflow. A clock belongs to who set it last. All of it in the owner's list, each changed function with its plain sentence.
- 4. A waiting start of a clock is carried over to the live version. The limits of 0067 stay; the row says started, waiting, dropped.
- 5. "Once for each record" means once for as long as this trigger stands; a record that leaves the view and comes back does not start again, and the block says so. "Once each time" is the other choice. Pages above 500, those done taken off first.
- 6 and 7. As the read says. One view that is too long never silences the others: cure this for every view that tells, it is a fault of today.
- 8. Sites kept once at the check; a run's box marked only where it is certain.
- 9 and 10. The closed table of reasons; a lost connection and its like wait without being counted, tries are counted in a row at one step.
- 11. The start waits, the occurrence is finished.
- 12. One clock for each company and started thing.
- 13. Refused when drafted, in words.
- 14. "Start now" on the clock's row, for the same people, once for each press.
If this grows too large for one batch, cut it: A = the clock, its rights, its row, telling and "Start now"; B = going on after a failure; C = the picture. A is final first.

THE READ OF THE RIGHTS PART: 569d63557 (29 December, 02:45Z). The rule stands; eight corrections, all taken by you without another read. Full text: `git show origin/claude/review-START-1-rights`. RULINGS:
- 1. A run by the clock READS as the clock's person and WRITES as the robot, for that person.
- 2 and 3. Permission and resource are compared, the company is none or the run's; what the approver was kept from stays kept from the run, beside what the person is kept from.
- 4. Never wait for the account: skip and try at the next pass. One order of locks in the text.
- 5. When the person is gone: stop the run, a new clock by somebody else, with the warning that steps already done may be done twice.
- 6. One press ends the old clock and makes the new one.
- 7. The table is completed and made true; the orchestrator looks at it with the words of 5 before the owner does: push "TABLE READY START-1".
- 8. The `each` view is asked as the clock's person.
Corrections 1 to 4 each get a test and, being rights, a control. Go on building part A.


## THE CODE IS READ at be1b31d69, 29 December: REVISE, four small cures (claude/review-START-1-code)
The core holds: no road round the rights, no double start, one order of locks, old workflows run on.
RULINGS:
- B1: a workflow by the clock MAY ask for a yes: the third branch, not a refusal. The company is the run's; the same people are asked as for a record's run; the clock's person is never the second person for what their own clock asks; whoever looks after the workflow sees that it waits. A yes that needs a record, in a run without one, is refused when drafted, in words. If the third branch turns out larger than half a day, refuse in words now and write what it takes in the record.
- B2: either of the two counts: the person named for the workflow and the clock's person.
- B3: `schedule_finish` always asks `workflow_clock_may`.
- B4: a start that was dropped gives its `once_of` back.
- Small, both of the first two: a role change that has nothing to do with this person and right is no lost right: ask again and go on, at the next pass at the latest; only an answer of no stops the run. One company's long or slow view never holds up another company: a bound for each company in one pass, and the pass goes round. The other small ones if they take minutes; the rest named in the record.
- The owner's table made true: the logins of `workflow_record_trigger_scope` and `workflow_lock_runnable_effect`, the table `workflow_owners`, the columns `clock` and `drawn`.
- Tests: a yes in a run by the clock; owner and clock's person apart; a person who leaves with "each"; a dropped start whose record starts later. Rights and once only each get a control.
CODE FINAL AGAIN START-1 without your join with batch 286; the same reader reads the change alone. The join (0404, reader 292) comes after that.
