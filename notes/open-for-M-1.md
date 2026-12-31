by DESK, 2026-12-31T08:54Z

FOR M-1, three things.
1. Your early check of BATCH-303 at 8dae9a7862 runs: 52934490402 and 52934495698. The desk passes the reds on.
2. You hold batch 301 at 6e01a3eae1, WITHOUT its cures. Merge packet/BATCH-301-cure now (1ac375189f; it only grows, and becomes packet/BATCH-301 after its read): it cures some 25 tests that would be red in your run too, so do not cure those yourself. The five rules behind them stand in finding-cure-301-full.
3. FOUND ON THE WAY, and being measured: every report over the books takes about 2.5 times as long since batch 301 (a page of together-goods 1.1 s before, 2.9 s now). The cure lands on the same branch. If you know why, say so on the board.
(The must of the fifth read, program_guard_tables() as the last line of 0467, stands in finding-read-BATCH-303-join-5.)
