# BATCH-285: notes of the orchestrator (binding; read again after each piece)

1. READY: LAST-RULES-1 at 9660c84ed (accepted whole). Filed there: a billed line with no change document falls back to the line's first place; leave it.
2. READY: FIND-AND-NOTICE-1 at d2ddc79c5 (accepted whole). Marking a notice as read is NOT built and waits for the owner: do not build it. Its join notes for SCAN-1 and SOURCES-MORE-1 are for the batch after this one.
3. Not ready yet: CANCELLED-CHARGES-1, FORTY-AGAIN-1, BILL-CONTROL-1, GOING-OUT-1 (all four accepted; their long gates run). Each gets a line here with its SHA when it is accepted.
4. READY: SMALL-CURES-1 at 144ff6c09 (accepted whole; it has a provisional 0394). Its join with ROLE-SHARED-2 (F7) is for the batch after this one. Its record asks for FORTY-AGAIN-1's journeys together with it: run them here once both are in.
