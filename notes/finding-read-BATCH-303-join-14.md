by READ-BATCH-303, 2026-12-31T15:44Z

ACCEPT at a8f372434ab5d09e6f774554f1f3f24b0b759386 (packet/BATCH-303), no musts. Review: reviews/BATCH-303-join-14.md on claude/review-BATCH-303-join-14 at 6047614a3e3e66c7d558d3bd018e3e4c5c3f7295. With the reads 12 (11df449c3e) and 13 (c020bf2887, ACCEPT, 7f39830045 on claude/review-BATCH-303-join-13) all of 9e62aba19d..a8f372434a is read.
All 2,006 database test files still run, each once; 516 changed only their tag on line 1; ci.yml changed only its shard lists; the new test counts 911 now, 998 before, and its limit of 960 fits.
TRAP, not new, no must: do not press "Re-run all jobs" on a full run. The files of the first attempt stay in the list, so a second attempt has about 1,830 and can go red at the roll-up. Start a NEW run instead.
Room for 49 more shards. NEXT: the fourth full run at this SHA, green, then the merge. A cure on top wants a read of its difference: wake READ-BATCH-303.
