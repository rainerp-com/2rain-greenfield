LANE NOTES-253: one machine, four small fix rounds, in this order: BOOKING-TIMES-1, STAFF-PICKERS-1, STARTER-INSTALL-1, AI-NEW-RECORD-1.
All four packets are ACCEPTED; only their review notes and unfinished records are left. For each ID in turn do exactly what lane-briefs/FIX-252.md says (general part, environment part, the entries for that ID), on that packet's own branch packet/<ID>, with the review in reviews/<ID>.md on origin/claude/review-<ID>.
- Set the machine up once, reuse it: switch branches with a clean tree, and rerun the install only if the lockfile differs.
- Finish and push one ID before you start the next. Keep the long tests of one ID running in the background only while you read for the next one, and never switch the branch under a running test (use a second worktree).
- Finishing commit of each ID starts with: fix(<ID>): review round 1 done
- Each branch's building lane may still push record commits: fetch before every push, merge, never force. If that lane has already filled in the record with real results, leave its text.
- Do not merge the four branches into each other and touch no other branch.
Final message: per ID the SHA, what changed, what ran, what is not verified.
