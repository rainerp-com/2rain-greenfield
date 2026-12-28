# BATCH-285: notes of the orchestrator (binding; read again after each piece)

1. READY: LAST-RULES-1 at 9660c84ed (accepted whole). Filed there: a billed line with no change document falls back to the line's first place; leave it.
2. READY: FIND-AND-NOTICE-1 at d2ddc79c5 (accepted whole). Marking a notice as read is NOT built and waits for the owner: do not build it. Its join notes for SCAN-1 and SOURCES-MORE-1 are for the batch after this one.
3. Not ready yet: FORTY-AGAIN-1, BILL-CONTROL-1, GOING-OUT-1 (all three accepted; their long gates run). Each gets a line here with its SHA when it is accepted.
4. READY: SMALL-CURES-1 at 144ff6c09 (accepted whole; it has a provisional 0394). Its join with ROLE-SHARED-2 (F7) is for the batch after this one. Its record asks for FORTY-AGAIN-1's journeys together with it: run them here once both are in.
5. READY: CANCELLED-CHARGES-1 at 43cbb4b14 (accepted whole, no migration). It and LAST-RULES-1 both speak of what is billed of a stopped record: compare `reviewArrearsCharges` and the draft lines by meaning.
6. Batch 283 left the queue at 14:14Z for one test that failed by chance; its head is now 229fb6a5a (three tests, a helper and the record, no product code). It lands about 16:10Z. Merge that head whenever it suits you; when it is on main merge origin/main.
7. packet/BATCH-283 has a new CI job, `unit-upgrade`, with a producer and a script of its own (customization-upgrade.test.ts runs alone). Take it with the merge; it stays in every list that names `unit-walkthroughs`.
8. READY TO JOIN NOW: FORTY-AGAIN-1 at 1d6304bd7 (code accepted). Its long gates still run in its own lane: join this SHA now, do not wait; when it says CODE FINAL, merge its last small difference as a second merge before 'all pieces joined'.
9. READY TO JOIN NOW: BILL-CONTROL-1 at c767acbd0 (code accepted). Its long gates still run in its own lane: join this SHA now, do not wait; when it says CODE FINAL, merge its last small difference as a second merge before 'all pieces joined'.
10. GOING-OUT-1: code accepted at ee83dea5b, three small changes are on their way. Join it last, at its next pushed head by the lane itself (not the orchestrator's note commit); if nothing new is there when all else is joined, join ee83dea5b and take the rest as a second merge.
