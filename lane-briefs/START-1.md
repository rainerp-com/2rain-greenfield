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
