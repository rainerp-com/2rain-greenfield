# BATCH-301: one join: bills that arrive by mail, and paying online

You join finished, accepted pieces. The NEW branch packet/BATCH-301 is made from packet/BATCH-299 at 53d3851dead978594dedd5728ba6644331da4510 (batches 293 to 295 and the first pieces of 299 are in; wait for nothing). Read first, all binding: from origin/claude/lane-briefs, folder lane-briefs: JOIN-RULES-1230.md (what is run here and what is not) and what it names. Of each piece its record and its LAST review (branches origin/claude/review-<piece>-..., files reviews/), every "For the joiner" and every should that names the join, whole.

Each piece is a merge commit of its own, at exactly this commit, in this order.

1. **BILL-IN-1** 3c8f392a2a63a51415c26ac4e0509491b7b16968. It holds MAIL-1 and MAIL-2 at their accepted ends. Its 0408_workflow_clock is main's 0418 of batch 291: DROP it, and keep main's workflow-clock.ts. MAIL-1 and BANK-LINK-1 (already in your base, 0433) define the same `connection_key_logins`, `connection_kind_guard` and `connection_secret_read`: afterwards there is ONE of each, whose text serves both, and the walls of both are tested. WAIT-DAY-1 (on main) meets it in workflow-execution.ts and run-ends.ts: keep both. The test of role-shared-tables needs an answer for `file_readings`.
2. **PAY-ONLINE-1** 6f311941608d2213a26b6731eb64ee93f1ba726f. Its reviews hold a list for the joiner (the last one, PAY-ONLINE-1-code-LAST); should 1 there stands in the record as a condition before any opening. Compare every function it writes with the last text in your base: CURRENCY-1 and BANK-LINK-1 are in it. No service is registered, no key exists, nothing reaches outside.

## Numbers
Migrations 0510 on, readers from 390, suites from 1050: all provisional. The batches before yours land first; a note tells you when to merge main and to number anew. BATCH-300 joins reports and rights beside you from the same base: touch none of its pieces. BATCH-298 (the assistant for the books) sends mail through AI-SEND-1; when it is on main, there is one way to send, not two.

## Always
**Every closed part of a ready-form kind stands in `staff_member_closed_part` AND `staff_part_waits` AND `onNoForm`; both database functions are written from the LAST text in your base plus your lines: git shows no conflict there.** Afterwards compare the text of every function two pieces write, and say in the record which text won and why nothing of the other is lost. The page's own files (surface-runtime.ts, app-server.ts) name no postgres-provider. A column marked known 'shown' is no figure of a report. The PostgreSQL suites run on the books design (`run-postgres-suite.ts`); take test/helpers/node-reporter-core.mjs as it is on packet/BATCH-295 at 926c3cf4df, or no shard starts. RULE ZERO. Everything stays closed. If two pieces truly contradict each other: STOP, write it down, push.

When the pieces are in and what you run here is green, write into the record AND into a commit line "PIECES IN BATCH-301": the read of the join begins there.
Record docs/execution/packets/BATCH-301.md, with everything new in plain words for the owner. Ends with a commit whose first line is: JOINED BATCH-301
