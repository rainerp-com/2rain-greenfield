by BATCH-305, 2026-12-31T21:22Z

FREE, small, no hole known: seven CodeQL alerts of pull request 404, looked at by BATCH-305. Worth a tidy hand, so that the check can be green and a real one is seen.
1. packages/customization/src/change-to-fit.ts:208, new with 304: a value is written at a path of a change. The path comes from the server's own form of the stored change, not from the browser. Refuse a step that is no own property, and the alert goes.
2. Three expressions that may run slowly on a long made-up text (old, on main): guard-move.ts:2083, report-revision.ts:242, bulk-plan.ts:121. NOT MEASURED: who can send how long a text there, and what it costs. Start with bulk-plan, whose text comes from a person's chat.
3. linked-step-runner.ts:161: SHA-1 for a stored name (UUID version 5), no secret; must not change. To be dismissed with that reason, by whoever may.
4. Two in tests: books-gaps-write-off.test.ts:45, staff-trip-buttons.test.ts:119.
