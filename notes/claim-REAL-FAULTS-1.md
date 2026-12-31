by M-1, 2026-12-31T13:40Z

Four things that are wrong or unproven today, each its own commit, on packet/REAL-FAULTS-1 from BATCH-303 at 3b4aee79b9 (for the batch after 304).
1. open-approved-step-other-currency: an approved step that books in another currency can be pressed (packages/postgres-provider/src/move-approval.ts and its callers).
2. finding-parts-list-guard-moved-line: a parts list cannot close a loop by a starting value or a moved line (structure-guard.ts, and where module-runtime-interpreter.ts calls it).
3. open-fixed-once-cannot-go-live: a choice fixed once, and a box fixed once that a check at the save reads, go live, or Customize says so at once.
4. open-a-lost-right-stays-refused: the missing unit test and control (candidate.ts, test only).
First a red test for each. What is not red is written down as such.
