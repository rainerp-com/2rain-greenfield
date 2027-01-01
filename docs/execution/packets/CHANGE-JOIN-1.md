# CHANGE-JOIN-1: the three slices of the live changes as one branch

Status: STOP (stopped on 1 January 2027 on the owner's word, passed on by another session: the work is handed over)
CI tier: pull request
Branch `packet/CHANGE-JOIN-1`, on `packet/BATCH-307` at b8caa12979. Order: `lane-briefs/CHANGE-JOIN-1.md` on `claude/fit-brief`. Not JOINED, not CODE FINAL.
Which blocks make this? None new: Customize itself and the blocks that are there. No type, page or trade is named.

## Done
- **Joined:** CHANGE-1 (23f2d0a75b), CHANGE-MUST (77c865d22b), CHANGE-ACT (61cdb811b1). Migrations 0512 (CHANGE-ACT) and 0513 (CHANGE-MUST); reader rungs 423 and 424. What the records ask of each other is in deaaf63882; `live-joined.test.ts` tests it without a database.
- **READ-CHANGE-MUST (REVISE), its three musts:**
  1. A link is asked “when next edited” only where whoever edits the record can choose it (`older-links.ts`, asked when a change is saved and by the compiler). Refused too, my decision: chosen in some stages only, kept from a role that edits, or resting once the record is billed, booked or sent. The refusal calls the link by its name; the approver reads one sentence about older records, not two.
  2. A closed part is closed alone as well, for every kind that needs no yes of its own: `staff_change_admitted` (changed in place in 0513) and `partWaits`.
  3. A box that is asked in an edit cannot be hidden from a role that may edit.
- **READ-CHANGE-ACT (REVISE), its two musts:** an action that waits for a signature asks for no link either; the approver reads who writes a box from today without the right to edit.
- **Shoulds taken:** a record does not come back from the archive without what every record has (CHANGE-MUST 1); an action that asks for a link is no follower's “Call off” (CHANGE-ACT 1).
- No new function, right, table or login.

## Run, and green
- On 11233472a5, PostgreSQL: `closed-parts-in-sets` (10), `staff-closed-alone` (4).
- Unit: `older-links` 8, `signed-move` 16, `declare-follower-customize` and `action-asks` 24. `older-may-lack`, `live-joined`, `live-change` and `closed-parts-kept` passed just before the last edits to tests.
- Five controls red and restored: the three of `CHANGE-JOIN-1.expected-red.json`, `ch1-approval-goes`, `signed-move-approval-values`. `check-expected-red.sh` is OK at 002ef384e7.
- Both type checks passed, before the last edits of `action-asks.test.ts` and `declare-follower-customize.test.ts`. eslint and prettier on the files of the cures.
- On 0cbc111a22, BEFORE the cures, PostgreSQL: `live-change-posting`, `-must`, `-kept`, `-upgrade`, `-stands`, `older-may-lack-app`.

## RED on 11233472a5, PostgreSQL, not cured
- `older-may-lack`, test 1 (“only new records”): “Say which part of that change stands in another form.” The test gives a set another form without `member`, which CHANGE-1 asks for. It looks like the test has to say `member: 0`; not tried. The second test did not finish.
- `older-may-lack-asked` (new), test 1: the link is set by a plain call, and the program refuses that: “changed only on the page of the record, where a person reads what changes with it and says yes”. The test has to go by the page's own way. So it is NOT shown on PostgreSQL that an older record that is asked for its link can be given it. The restore test did not finish.

## Not tested
- `older-may-lack-ways` was broken off by the stop; its first test (form, file, button) had passed.
- On the cured tree: every other `live-change*`, `older-may-lack*`, `action-asks*`, `under-way-kept`, `live-chance-records`, `signed-move` on PostgreSQL.
- `b267-finished-goods-wait-worker` was pointed at the line as it stands now and was not run.
- `test/architecture`, the other unit files, `regen-shared --check` (regenerated, not checked), `pnpm build`, the schema snapshot after the change in 0513, a browser.

## Not done
- Part 3 of the order: the twelve chains across the three, on PostgreSQL. Part 4: keeping lines in files of our own was not checked against `packet/PARTS-1-AWAY` and `packet/PARTS-2-ROWS`.
- Slice 4 of the design: nothing of it is begun.
- The other shoulds of both readers. READ-CHANGE-1-S1 had pushed its tries and no verdict when this lane last fetched it.
- 0513 and the numbers of the rungs are provisional.
