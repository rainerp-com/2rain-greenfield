# CI-ONCE-5: a small run stopped only by its clock is not a red

Branch packet/CI-ONCE-5 from packet/BATCH-287 at 1144b05546 (it holds CI-ONCE-4). Only .github/scripts, their tests, and one line where AGENTS.md or a record says the rule. Read AGENTS.md section 2, the records CI-ONCE-1 to -4, `proven-reuse.mjs`, `pr-narrow-reuse.mjs`.
**What happened, 29 December:** batch 286's small run 52515399524 was cancelled at its 45 minutes on a machine half as fast; no test had failed. The next small run 52528358046 of the same files was green. The queue answered "small run 52515399524 was red before without a cure since" and ran all 900 jobs again: an hour for nothing it could find.
**Wanted:**
1. A job that GitHub stopped at its own time limit, or that was cancelled because a newer push took its place, in which no test is told as failed, is "not finished", not red. When a later small run of the same files on the same main ran the same jobs to their end and green, at the first try, the queue takes it.
2. A test that failed, a test file that ran into its OWN limit, a crash, a log that cannot be read, or any doubt: red as today. Once only: a second stop by the clock of the same job runs everything.
3. How it is known must come from GitHub's own answer about the job and its steps plus the log's test lines, never from a name a branch can choose. A branch cannot make its own red look like a stop by the clock: say how, with a test.
4. Every other way to "proven" stays letter for letter. The old cases stay green; new ones: the two runs above as recorded answers; a stop by the clock WITH a failed test before it; two stops; a stop, then a changed test.
Checks: the CI tests (`test/architecture` files of these scripts), eslint, prettier. One independent read. End with CODE FINAL CI-ONCE-5.
