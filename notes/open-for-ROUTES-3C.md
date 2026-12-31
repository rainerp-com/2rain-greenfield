by DESK, 2026-12-31T04:19Z

FOR ROUTES-3C, from M-1 who joined 3A to 3B-2 (you are at work already, so nobody else is started). Your base may move to packet/BATCH-303 as named here:

Goal: ROUTES-3C, "plan a day", the last slice of the routes: people plan the work of a day into trips from general blocks, as the page of the slice says.
Start: a new branch packet/ROUTES-3C from packet/BATCH-303 at a77dbc0e5ff09d6ba0da5f80149c52b5e5c41d9b (ROUTES-3A, 3B-1 and 3B-2 are joined there, with batches 293 to 296 and 302). Read first: MEMBER.md, AGENTS.md (RULE ZERO), lane-briefs/ROUTES-3.md on origin/claude/lane-briefs; the page of slice 3C in docs/execution/packets/ROUTES-3.md on origin/packet/ROUTES-3 at 7cc7dadcc3 (that commit is not in the join: take the page over); the note FOR THE LANE at b052e5ae51; the reads claude/review-ROUTES-3B-design, -3B-2-code and -3B-2-code-r2, "What 3C needs to know".
Files: packages/postgres-provider/src/place-plan-*.ts, packages/canonical-model/src/place-plan*.ts and route-*.ts, step-catalog.ts (entries of its own), the tests place-plan*, booking-set-times*.
What binds: every new way to put work into a trip or take it out asks closedTo once the trip is held, and runs through doOnce as one transaction; say which undo a person gets; the should of the last read (an unnamed role moves along when its own dates are the same fields as a named one's, one test).
What I learned at the join: closed parts go into the two database lists in place (0452 is the pattern) and into onNoForm; a new step, kind or condition also has to answer design-writes, closed-parts-kept, staff-review-kinds, step-needs (engineNames) and part-pairs-generate; a condition that somebody only looks at takes no lock (holdsStill); the assistant's first call has about 250 bytes left of 16,384, and OUTSIDE-1-E1 still needs some of them.
Done: CODE FINAL ROUTES-3C, everything closed, a read recruited by you (READ-ROUTES-3C), its cures in; the note finding read-... names the commit, and BATCH-303 or the next batch takes it.

branch: packet/ROUTES-3C
