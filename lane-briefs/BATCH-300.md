# BATCH-300: one join: tax boxes, year slips, a role that only looks, a first guess, one copy

You join finished, accepted pieces. The NEW branch packet/BATCH-300 is made from packet/BATCH-299 at 53d3851dead978594dedd5728ba6644331da4510 (batches 293 to 295 and the first pieces of 299 are in; wait for nothing). Read first, all binding: from origin/claude/lane-briefs, folder lane-briefs: JOIN-RULES-1230.md (what is run here and what is not) and what it names. Of each piece its record and its LAST review (branches origin/claude/review-<piece>-..., files reviews/), every "For the joiner" and every should that names the join, whole.

Each piece is a merge commit of its own, at exactly this commit, in this order.

1. **TAX-BOXES-1** 6d001f89667c063b9f448f28c06035d06d6c9b73. Its should at line 1738 of its own 0408 (the example with CAD and USD): CURRENCY-1 is in your base, so cure it here with its test. A made-up pair of currencies in the test, no name of a currency in code.
2. **YEAR-SLIPS-1** 84b09f4e1e03a29487fa37f44fff1b43a577eaa9. For the join: refuse `papers` on a report of two sides; handle `empty: stop` and `leaveOut`; `companyBy` goes into `sourcePageQuery`. Its follow-up YEAR-SLIPS-2 is not yours: the condition "before opening" stays in the record.
3. **LOOK-ONLY-1** 324ce51b27bc41003787d52de17e7978a1e5015f. Its lines are missing in `staff_choice_grants` and in `staff_part_waits`: add them from the last text, with the test that a set cannot bring the closed right in.
4. **FIRST-GUESS-1** 0f91cb195e6889ceef1d399b7dfd86b09f5ab8d5.
5. **ONE-COPY-3** a12afb1c375ba39e343a09d068335ecf6d8bd4c0, last. It holds ONE-COPY-4 and ONE-COPY-1. Only the two generated files collide (`regen-shared`). Its architecture test counts copies: a new copy out of your other pieces is replaced by the shared function, never added to the list, unless it is truly another rule.

## Numbers
Migrations 0490 on, readers from 370, suites from 1000: all provisional. The batches before yours land first; a note tells you when to merge main and to number anew. BATCH-301 joins the mailbox and payments beside you from the same base: touch none of its pieces.

## Always
**Every closed part of a ready-form kind stands in `staff_member_closed_part` AND `staff_part_waits` AND `onNoForm`; both database functions are written from the LAST text in your base plus your lines: git shows no conflict there.** Afterwards compare the text of every function two pieces write, and say in the record which text won and why nothing of the other is lost. The page's own files (surface-runtime.ts, app-server.ts) name no postgres-provider. A column marked known 'shown' is no figure of a report. The PostgreSQL suites run on the books design (`run-postgres-suite.ts`); take test/helpers/node-reporter-core.mjs as it is on packet/BATCH-295 at 926c3cf4df, or no shard starts. RULE ZERO. Everything stays closed. If two pieces truly contradict each other: STOP, write it down, push.

When the pieces are in and what you run here is green, write into the record AND into a commit line "PIECES IN BATCH-300": the read of the join begins there.
Record docs/execution/packets/BATCH-300.md, with everything new in plain words for the owner. Ends with a commit whose first line is: JOINED BATCH-300
