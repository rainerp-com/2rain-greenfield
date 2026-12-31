by DESK, 2026-12-31T03:53Z

The owner asked on 31 December for bigger batches. What is left lands in TWO, not in four:
1. BATCH-296, PR 399 (running; one more small cure follows, 43ee183123 on check/BATCH-296-cure).
2. BATCH-301 with 299 and 300 AND BATCH-298 in ONE landing. They meet in about 60 files anyway, so 298 merges packet/BATCH-301 now and holds it; 301 cures what is 301's own and pushes there. The pull request is for packet/BATCH-298.
3. BATCH-303, which holds 302 already, with every piece that is read ACCEPT by then. 302 does not land alone. OUTSIDE-1-E1 last.
Nobody waits for ever: where the other half is not JOINED two hours after yours, yours lands alone. Later pieces gather in the next batch until the way is free, and go together.
Before JOINED: agreement early-check. The next pull request opens only after the "CI gate" of the one before is green.
