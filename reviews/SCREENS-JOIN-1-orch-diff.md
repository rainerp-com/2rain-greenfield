Verdict: ACCEPT
5d69050cee4eb698479c61aff2a10e97d215c5cb

Read: d416cc73e and 03e624a43 at ff9e65fde (REVISE, two points), then the difference ff9e65fde..5d69050ce, by git only; no test was run by the reviewer.

## Blocking
None. Both earlier points are cured:
1. `test/integration/workflow-host.test.ts`: every timer is collected and `[30_000, 10_000]` asserted; SIGKILL and SANDBOX_TIMED_OUT are still asserted.
2. `test/unit/production-start.test.ts`: `await assert.rejects` with the same marker, for both kinds.

## Filed points, cured
- `pr-narrow-reuse.mjs`: a queue red with an unreadable date is kept in either order, and then no full run counts as later than it. The new test covers the undated one before the dated one.
- `test/unit/customization.test.ts`: each of the three workers must send `started` as its first message. A request that makes a worker refuse or stop does not disturb that: the word is sent before the request is handled.

## Accepted by the orchestrator
- A workflow check inside a transaction (`workflow-admission.ts:114`) can hold it 40 s, only when the process never came up.

## Filed, not blocking
- Comment above `BROWSER_JOBS`: "17 minutes at most" is lower than what ci.yml notes beside those jobs (17.9 and 20.2 minutes on slow runners). It changes no behaviour.
