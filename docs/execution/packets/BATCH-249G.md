# BATCH-249G — "task: confirm" 25 → 19 transactions by one live read per invocation; the review's F1-F4; F6

Status: STOP (in progress)
CI tier: pending full
Critical: authorization (the policy gateway, every operation invocation) and Tasks. Branch `packet/BATCH-249G` from `origin/packet/BATCH-249F` `ad399abe0`. No migration, no grant, role or SECURITY DEFINER function.

## Today, missing, slice (≤20 lines)
- **Exists.** Each decision an operation invocation takes outside a record write opens its own transaction (`current-policy.ts` `authorize`): the measured receive Task's Confirm took 25 transactions against 21 (BATCH-249F record, question 4). F1-F4 are in the review of `2dd525bd8`; F6 is the filed crash.
- **Slice.** `withInvocationDecisionRead` (`request-runtime-view.ts`) scopes one read to one `SemanticOperationGateway.invoke`; the gateway ends it with `door()` before each of its three doors. `PostgresCurrentPolicyGateway.authorize` answers a decision inside that scope from one statement that returns the live epoch and every live grant of the person (`readLiveGrantsAtEpoch`, its own transaction via `withTrustedRequestTransaction`, released before deciding), evaluated by the same code as before.
- **Never shared:** an AI employee (`agentDelegationOf`), a gateway with a grant ceiling (the workflow approver's narrowed delegation), a decision on a record write's held client, a read decision a page snapshot answers today, and anything after the door. Each `invoke` makes a new read; a nested invocation (the read-back query) has none, so it reads live as before.
- **Follow-ups (not built):** the query gateway's invocation outside a page snapshot could share the same way (3 more transactions on this flow); review items 2 and 3 were not needed.

## Ruling items 1-6
1-2. One read per invocation, taken at its first sharing decision (after the invocation began), scoped to that invocation's view; `door()` drops it; nothing crosses invocations, steps, requests, people or views.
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
- **F3 fixed.** PENDING: each kill of `tasks-survive-step-input-written-first` declares its own reason.
- **F4 fixed.** A failed finishing statement after every step committed shows "done" with the receipt and a note, never "moved on"; the journal stays marked so Finish claims it from the store and only closes it (`tasks-survive-today` m).
- **F6 fixed.** pg emits `error` on a checked-out client whose backend ends, with no listener: the process died. `survivePoolClientErrors` (`composed-application-runtime.ts`) gives every client of the ERP's pools a listener; pg-pool drops a broken client on release. `backend-terminated.test.ts`: red before (busy case: no answer, `Client._handleErrorEvent`), green after.

## Proofs (sandbox PostgreSQL 16, Node 22.23.5)
- PENDING

## Controls (each run red)
- PENDING

## Test it yourself (10 min)
1. Sandbox PostgreSQL (brief's setup), then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/performance/page-budget.test.ts`: the table shows "task: confirm | 19 / 21".
2. `… test/postgres/current-policy.test.ts` (seconds): the second test withdraws a grant inside an invocation, after its door, between invocations and under a page snapshot.
3. `… test/postgres/backend-terminated.test.ts`: kill a busy database connection; the server answers and the next page loads.

## Decisions (one line each)
- The grant-ceiling gateway is excluded rather than proved equal (brief item 4 allows either).
- F1's test withdraws the operation boundary (a record write decides its own permission inside its write, after the request-key lock, so withdrawing that would queue B behind A).

## Not verified
- PENDING
