Verdict: ACCEPT
3d81a289304cc5a5637e619d70705272f3e5b07e

What BATCH-305 changed to put ROAD-SIGNED-2 (b4a598ed73, accepted by its own read) on BATCH-307 at 5c094e9643. By BATCH-306, who wrote none of ROAD-SIGNED-2 and nothing of this difference; by git only. I made the merge again by git and read everything that differs from it: thirteen files, eight of them derived, renumbered or records.

## Musts
None.

## What was looked at
- **The sender counts as a certain maker.** Text 3 of 0511 puts `staff_upgrade_answered_by` into `staff_upgrade_maker`. In the picture of the database the function reads: named on the row, or sent these answers, or wrote a change that is replayed. A sender is TRUE also where the row names nobody. Where nothing is known it is still NULL, so `staff_upgrade_made_by` keeps that person away and the stuck owner waits for them, as 0503 wants. A version that is not there gives no row, as before.
- **It cannot be bent to open the owner's road.** Somebody becomes a sender only by their own session, and may never approve that version afterwards, also after withdrawing. So nobody is counted out who could have approved.
- `staff_release_target` asks the sender by itself (text 2), after the step back has gone its own way and after `upgrade` is set.
- **The wait that is lifted** (`#prepareAgain`): it goes only where a version was made or the reason why not was written. In both cases the next pass finds that row and stops, for the question and the preparation leave out the same answered versions (`#canBeApproved`). What broke gives no report and keeps its wait. So no pass repeats the work.
- **The test** tries three things on real rows: the owner decides where the other sender is the only one left; that sender reads that the owner can; the owner waits as soon as somebody without a part can approve. The control takes the line out and names the reason.
- Migrations 0503, 0507, 0509 and then 0511: each text is found once, or the migration stops. Answering stays shut: both triggers of 0490 stand.
- 83721e0ff: the order of the pinned controls, and the way to "Arrange the menu" in the test of every form. Tests alone, and right.
