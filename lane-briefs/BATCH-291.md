# BATCH-291: planning, tracing, starts by the clock, approvals in steps (integrator lane, no new feature)

BLOCKS-ROUND.md holds for you whole; read BLOCKS-JOIN-NOTES.md (every line that names a piece below) and docs/execution/packets/BATCH-288.md as the pattern of the record. Branch packet/BATCH-291 from ddb98f5aaf3c0a4b69dba1b91280c7f554bc1c70 (packet/BATCH-288). Another lane joins BATCH-290 at the same time from the same commit: do not touch its branch. Critical: stock, rights, migrations.

## The pieces, all accepted, in this order, each its own merge commit
1. LOT-TRACE-1 af66ab735a
2. BUY-ENOUGH-1 0195f3f0f2, then DEMAND-1 (stands on it): fec4b622d7, or its newer head whose message begins "CODE FINAL DEMAND-1 LAST" when a note on your branch says that it is accepted
3. REPORT-TWO-1 878bb123f9 (its two cures and MADE-COST-1 are in batch 288 already: take the newer text of 288 where both state one thing)
4. START-1 387144df39
5. APPROVAL-STEPS-1 e6ed97484a, or its newer head "CODE FINAL APPROVAL-STEPS-1 LAST" when a note says so
6. CODE-ROOM-1 (newest head of its branch), its three small points in the notes with it
7. Then merge packet/BATCH-290 when its message begins "JOINED BATCH-290" or "BUILT BATCH-290"; look for it every 15 minutes, and go on testing until then.

Run the PostgreSQL files of a group while you merge the next one.

## By meaning, not by lines
- The points of each piece in the notes: `staff_part_waits` with every closed part of every piece; BUY-ENOUGH-1 plans from the same "Usable" as LOT-TRACE-1's hold; `listRows` is the one reader of whole lists, all portions of one list in one snapshot, with its test; START-1's `WorkflowTryLater`.
- LOT-TRACE-1 and BUY-ENOUGH-1 are older than the program without built-in orders: a claim that rested on one stands on a company's own records now, unchanged in what it says; the frozen design only with a reason.
- Every function that two pieces state in full: compare the final text with each piece's own; list them in the record.
- One company of its own types: 5 of a lot on hold, a need of 12 with 10 on the shelf: the plan asks for 7, starts by the clock at 6 in the morning, goes through two steps of approval, and every figure is worked out by hand.

## Numbers and gates
Migrations after 0407 for now, renumbered after 290 and 289 with `node scripts/regen-shared.mjs --after-merge`. Readers, shards, regen, schema pictures made again. The gates before the push are those of BATCH-290.md, word for word.
Record docs/execution/packets/BATCH-291.md with one table for the owner: each piece in one plain sentence; EVERY new login, function, tick and right in one plain sentence, all of them named as NOT approved yet; everything stays closed in the real sign-in as each piece left it.
When all pieces are in and green in the lane: push JOINED BATCH-291 (one read of the join follows), then its points, then BUILT BATCH-291. Open no pull request.
