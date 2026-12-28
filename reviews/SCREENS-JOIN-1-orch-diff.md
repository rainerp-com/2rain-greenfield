Verdict: REVISE
ff9e65fdef1f846b8006429cdc9bf18df35c9989

Read: d416cc73e (A) and 03e624a43 (B), by git only; no test was run. Both mechanisms hold. A breaks two existing tests that it did not change; both reds are certain from the code.

## Blocking
1. A, `test/integration/workflow-host.test.ts:618-650` (cause: `packages/customization/src/sandbox.ts:196` and `:214`).
   Course: the test's `startTimer` seam stores `limit = milliseconds` at each call and ends with `assert.equal(limit, 30_000)`. The first attempt now calls the seam twice in a row, with 30,000 and then with `Math.floor(30_000 / 3)`. `limit` is 10,000: red in "Compiler, integration, agent and selected tests". The quick tier does not run the integration suite, so it shows only in the full run.
   Cure: collect the calls in the test and assert `[30_000, 10_000]`; keep the SIGKILL and SANDBOX_TIMED_OUT assertions. Its test: this one.
2. A, `test/unit/production-start.test.ts:103-128` (cause: `sandbox.ts:180-186`).
   Course: the test's `launch` throws a marker and `assert.throws` expects `runSandboxRequest` to throw it at once. The launch used to stand before `new Promise`; now it is inside the executor, so the throw becomes a rejected promise. The test gets "Missing expected exception" (and an unhandled rejection) for its first kind: red in the unit job, on every tier.
   Cure: `await assert.rejects(...)` with the same marker, for both kinds. All product callers await the promise, so no product change is needed. Its test: this one.

## Attacked and holding
- A: `started` only cancels the start timer; late, repeated or beside a response it is ignored and gives no time. Total at most 4/3 of the limit. A forged answer is no easier than before: a logic block's body runs in QuickJS in a worker of the child, and parent checks of its values are unchanged.
- A: one answer only; after `settle` the first process's message, exit and timers do nothing, it gets SIGKILL before the second starts, and the second attempt has no third. The three kinds read files and compute only; nothing is written.
- A: a slow healthy machine loses at most a third of the limit and then has the whole limit, so no check that passed before is refused now. The halving in `sandbox-step-cache` still sees SANDBOX_TIMED_OUT and stays bounded.
- B1: every run that is used must have begun strictly after the last such queue run ended. Equal or missing `created_at`, a source run again, and an earlier full run behind a stopped one all refuse. A queue red on a head of the walk is still read as a full run of that head. A full run started by hand passes the same checks of merge, tree and ci.yml.
- B2: the four jobs run nothing but those files. The quick job builds, fetches the older commits of the selected files, installs Chromium and uses the same `browserSuiteConfig` (same workers, timeouts, no retries); the roll-up demands `quick-browser` evidence for each selected spec. Two such jobs, or one with more than 500 s beside it, run full.

## Filed, not blocking
- B, `pr-narrow-reuse.mjs:332`: of several queue reds, one with an unreadable `updated_at` is forgotten when a readable one follows (`!(at <= NaN)` is true). GitHub always sends the date; keep NaN once seen.
- B, comment above `BROWSER_JOBS`: the four jobs stop at 30 minutes, not 20 (ci.yml 2550, 2591, 2630, 2668); the 1,000 s estimate is near a slow run (16.5 minutes of tests plus Chromium). Too long gives a red, never an unseen failure.
- A: no test fails when a worker stops calling `sayStarted()`; every check longer than a third of its limit would then be killed and started again. Assert the message once per worker.
- A: a workflow check inside a database transaction (`workflow-admission.ts:114`) can now hold it 40 s instead of 30.
