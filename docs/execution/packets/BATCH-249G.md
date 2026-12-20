# BATCH-249G — "task: confirm" 25 → 19 transactions by one live read per invocation; the review's F1-F4; F6

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50675249833
Critical: authorization (the policy gateway, every operation invocation) and Tasks. Branch `packet/BATCH-249G` from `origin/packet/BATCH-249F` `ad399abe0`. No migration, no grant, role or SECURITY DEFINER function.

## Today, missing, slice (≤20 lines)
- **Exists.** Each decision an operation invocation takes outside a record write opens its own transaction (`current-policy.ts` `authorize`): the measured receive Task's Confirm took 25 transactions against 21 (BATCH-249F record, question 4). F1-F4 are in the review of `2dd525bd8`; F6 is the filed crash.
- **Slice.** `SemanticOperationGateway.invoke` opens one `InvocationDecisionRead` (`request-runtime-view.ts`) and passes it explicitly to the decisions it takes before its door (the boundary and `authorizeRequired`); `door()` ends it before each of the three doors. No ambient state: a nested invocation, a later step or another request cannot receive it. `PostgresCurrentPolicyGateway.authorize` answers such a decision from one statement returning the raw live epoch and every live grant of the person (`readLiveGrantsAtEpoch`, its own transaction, released before deciding), evaluated by the same code as before.
- **Never shared:** an AI employee (`agentDelegationOf`), a gateway with a grant ceiling (the workflow approver's narrowed delegation), a decision on a record write's held client, a read decision a page snapshot answers today, and anything after the door. The read-back query (a nested invocation) reads live as before.
- **Follow-ups (not built):** the query gateway's invocation outside a page snapshot could share the same way (3 more transactions on this flow); review items 2 and 3 were not needed.

## Ruling items 1-6
1-2. One read per invocation, taken at its first sharing decision (after the invocation began), kept under that invocation alone and only for its own view; `door()` drops it; nothing crosses invocations, steps, requests, people or views.
3. Unchanged: which decisions, their inputs and order, DENY and its wording, the attestation, every door check. All decisions of one read carry its one epoch (the `targetAccess` version check stays). **What today's doors re-check:** a record write (update, transition, set-relation) decides its operation permission again inside its write transaction on the held client (unchanged, never shared); creates and capability doors re-check the locked epoch only for quantity locks, validation reads and aggregates; stock approvals and document postings lock the epoch against the decision's version. **Not a new hole:** today a withdrawal after the last decision's commit and before the door is not seen by a create or a goods-receipt post; grouping moves the start of that same window to the invocation's first decision. Proved by `speed-fixes` (a withdrawal inside step 1's write: step 1 commits as today, step 2 is refused live) and `current-policy` (within one invocation the read stands; after the door and in the next invocation it is read again).
4. AI employee: live one by one (excluded, plus a guard that throws if one ever reaches a shared read). Grant ceiling: excluded, no equality claimed.
5. Read, release, decide: the shared read is a transaction of its own; no connection is held while another is awaited; record mutations keep their write transaction.
6. General: every `SemanticOperationGateway.invoke`; no Task, surface or capability case.

## Numbers (page-budget, warm, sandbox) — before → after
- task: confirm: transactions 25 → **19** (ceiling 21), statements 302 → 260, authorization 16 → 10, repeats 17 → 14. `page-budgets.ts` untouched.
- Unchanged: home 4/41/6/0, PO list 2/33/3/0, PO detail 2/36/3/0, new PO 2/23/3/0, stock by item 2/27/3/0, SO detail 2/56/3/0, task open and review 2/44/3/0.
- Confirm's 19 (meter trace): view 1; journal open 1; create receipt: shared read 1, door 1; journal 1; create line: read 1, door 1; journal 1; post: read 1 (six decisions), receiving preparation read 1, command read 1, posting 1; read-back query 4 (three live decisions and the query); journal finish 1; result page 2.

## F1-F4, F6
- **F1 fixed.** The first-step close never runs on a resumed session (`surface-composition.ts`, `!current.resumed`); Dismiss or the sweep resolves it. Two-server test in `tasks-refused` (F1).
- **F2 fixed.** `journalsCanExist`: a record page with any action reads its journals, so a Task cut to one step keeps its box (`tasks-survive-today` n). No page-budget change.
- **F3 fixed.** Each kill of `tasks-survive-step-input-written-first` declares its own reason (regular expressions, measured): b, c, d, e, f, h, i, k, l and the new m, n. j no longer dies under that mutation (measured).
- **F4 fixed.** A failed finishing statement after every step committed shows "done" with the receipt and a note, never "moved on"; the journal stays marked so Finish claims it from the store and only closes it (`tasks-survive-today` m).
- **F6 fixed.** pg emits `error` on a checked-out client whose backend ends, with no listener: the process died. `survivePoolClientErrors` (`composed-application-runtime.ts`) gives every client of the ERP's pools a listener; pg-pool drops a broken client on release. `backend-terminated.test.ts`: red before (busy case: no answer, `Client._handleErrorEvent`), green after.

## Proofs (sandbox PostgreSQL 16, Node 22.23.5; final code)
- page-budget 1/1 (19/21). current-policy 2/2. tasks-refused 10/10. tasks-survive-today 17/17 (the F3 control's clean run on this head; a separate run was OOM-killed). tasks-survive-staff 8/8. confirmation-grant-rows 6/6, -stock 6/6, -survive 7/7. speed-fixes 1/1. backend-terminated 1/1. ai-employee 11/11.
- Policy-topic PostgreSQL files (`git grep -l -E 'PostgresCurrentPolicyGateway|withdraw|agentDelegation|ai_employee|aiEmployees|workflow identity|approval limit|approvalLimit' -- test/postgres`: the 4 above plus 43 more, run one or two at a time): 42/43 files green, 452 subtests (the six that first ran before the read became explicit were re-run on the final code: green). `record-import` fails identically on base `ad399abe0` ("UTC−07:00 is not an offset of America/Edmonton": the sandbox's time-zone data).
- test:unit 3,257/3,257: compile-perf 5, core:1 939, core:2 847, core:3 987 (language-conformance-ledger was OOM-killed under load; 24/24 alone), walkthroughs 479. test:compiler 234/235: `determinism` wants Node v22.22.2 (sandbox v22.23.5). test:integration 461/465: three byte-for-byte reviews fail identically on base (Node version); `document-pdf` failed under load and passes alone (6/6).
- Browser (Playwright, one worker, local wrapper pointing at `/opt/pw-browsers/chromium`, uncommitted): operations 12/12, inventory 12/12.
- typecheck, `eslint .`, `prettier --check .`, expected-red validate, `regen-shared --check`, `pack-postgres-shards --check`, `git diff --check origin/main HEAD`: green. Architecture files naming touched files: 138/139 after the fix below; the red is `repository-hygiene` "matrix lock … bounded deadline" (`docker ps` unavailable to that script). No SQL change: no schema snapshot.

## Fixes found by the proofs
- The shared read first stored a formatted version that was formatted again: a reviewed stock document's door refused (`confirmation-grant-stock`). Fixed with a control.
- The first design kept the read in an `AsyncLocalStorage`; Freeze D forbids ambient state in `request-runtime-view.ts`. Now passed explicitly.

## Controls (each run red, `node test/helpers/expected-red.mjs run`)
- `BATCH-249G` 6/6: invocation read never from the page snapshot; the door ends the read; nothing carried to the next invocation; revoked grants dropped; one version equal to a single decision's; an AI employee's decisions stay live (6 ai-employee kills: grouped, the guard refuses its writes).
- `TASKS-SURVIVE-1` `tasks-survive-step-input-written-first` re-run red: 11 kills, each its own reason. No other existing anchor moved (validate: all live).

## Test it yourself (10 min)
1. Sandbox PostgreSQL (brief's setup), then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/performance/page-budget.test.ts`: the table shows "task: confirm | 19 / 21".
2. `… test/postgres/current-policy.test.ts` (seconds): the second test withdraws a grant inside an invocation, after its door, between invocations and under a page snapshot.
3. `… test/postgres/backend-terminated.test.ts`: kill a busy database connection; the server answers and the next page loads.

## Decisions (one line each)
- The grant-ceiling gateway is excluded rather than proved equal (brief item 4 allows either).
- F1's test withdraws the operation boundary (a record write decides its own permission inside its write, after the request-key lock, so withdrawing that would queue B behind A). A's own step is then refused inside its write (the epoch moved) and commits nothing; the test asserts the harm (never half done without a journal), not A's success.
- An AI employee's control kills through the guard (grouped, its writes are refused): the exclusion has no path where grouping would silently allow.
- F2 reads journals on every record page with an action: one more statement inside the snapshot on pages without a multi-step Task; no budgeted page changed.

## Not verified
- Full CI (no workflow dispatched). The PostgreSQL proofs ran on sandbox PostgreSQL 16 with Node 22.23.5, not the pinned 22.22.2.
- The browser suites ran through a local config wrapper (executable path only), so their unfiltered-run reporter exits 1 by design.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BATCH-249G","base":"ad399abe0417082471bc2675ca29001c3f41d4fe","head":"8a97aac518fba98bd25050ac9255679ad9462159","changedPaths":["apps/web/src/surface-composition.ts","docs/execution/packets/BATCH-249G.md","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/request-context.ts","packages/runtime/src/request-runtime-view.ts","packages/runtime/src/semantic-operation-gateway.ts","test/evidence/BATCH-249G.expected-red.json","test/evidence/TASKS-SURVIVE-1.expected-red.json","test/postgres/backend-terminated.test.ts","test/postgres/current-policy.test.ts","test/postgres/speed-fixes.test.ts","test/postgres/tasks-refused.test.ts","test/postgres/tasks-survive-today.test.ts"],"symbols":[{"path":"packages/runtime/src/request-runtime-view.ts","name":"InvocationDecisionRead"},{"path":"packages/runtime/src/request-runtime-view.ts","name":"withInvocationDecisionRead"},{"path":"packages/runtime/src/request-runtime-view.ts","name":"invocationDecisionReadOf"},{"path":"packages/postgres-provider/src/current-policy.ts","name":"readLiveGrantsAtEpoch"},{"path":"packages/postgres-provider/src/request-context.ts","name":"readSnapshotAcceptsReads"},{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"survivePoolClientErrors"},{"path":"apps/web/src/surface-composition.ts","name":"journalsCanExist"}]}
```
