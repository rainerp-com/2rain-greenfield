# WRITE-FENCE-1 — no business write commits under a release that is no longer live
Status: BUILT (ruled shape: design read `reads/WF1-read.md`, LEAD-C rulings A1-A8;
fix round `reads/WF1-review.md`, LEAD-C2 rulings F1-F5, S1, N4).
Owed from X12-check B1. Critical.

## The race (B1)

A write admitted under R1 computes a stored value under R1's rule and is still
uncommitted when the kernel swaps to R2; the swap's live-row check sees an empty
table, and the write then commits a row R2 would reject. Only workflow writes and
some executors held the pointer. The same race defeats every admission check made
at the swap (computed values, validations, transitions).

## The fence (most general form)

One exact-generation fence, `platform.hold_business_write_fence(pointer, release,
fence)` (migration 0111), shared by BOTH transaction owners (A1):
`PostgresTrustService.executeIdempotentAcceptedMutation` (the generic writer for
UI and AGENT, workflow, every capability executor) and
`PostgresInventoryPostingService.#post`. It holds the pointer row of the
admitting generation FOR SHARE to commit; no row refuses
`MODULE_WRITE_RELEASE_MOVED` and nothing is stored. The swap takes that row FOR
UPDATE before its live-row check and CAS, so a write either commits before the
swap's lock is granted (the check sees the row) or reaches its fence after the
swap committed (refuses). `IdempotentMutationBinding` carries `pointerId` and
`fence` as required fields and posting takes a required `PostingAdmission`
(the request view's pointer), so no writer can opt out, and R1 -> R2 -> R1
refuses too: the fence is a new number although the release is live again.

A third transaction owner (X30-APPROVAL-BLOCK merge ruling 1.6, 2026-12-02):
`MoveApprovalService.#begin` opens its own `withTrustedRequestTransaction` for
approval rows (`move_approval_request`, `move_approval_decide`). Its writers
(request, propose, decide) hold the same definer first, before the pinned
catalog read, any record lock or approval row, with the request view's pointer,
release and fence; no row refuses `MODULE_MOVE_APPROVAL_RELEASE_CHANGED` and
nothing is stored. Its reads (review, worklist) take no fence.
`move_approval_release_is_active` stays as the second check. The record writes
under approval (the move, the staged change, the consume) already run inside
`executeIdempotentAcceptedMutation`. `write-fence-placement` pins the order.

The definer (A2) exists because a pilot store revokes the runtime's UPDATE on the
pointer, which FOR SHARE needs; it takes the scope from the trusted session
(never from arguments) and requires a principal. Billing, attachments, geocodes
and report CSV issuance took the pointer FOR SHARE directly; they now call the
same definer (pilot-safe). An architecture test (`write-fence-placement`)
refuses a raw pointer lock anywhere outside the activation kernel.

## Placement (A3, A7)

Under the request-key lock, branch on the stored receipt:

- hit: `authorizeBeforeReplay` (path-specific: template open, owner and policy),
  principal and digest checks, return the receipt. No fence: no fresh write. An
  ordinary replay across a swap returns its receipt (tested); booking and
  template creation keep their own live-generation checks before their receipts.
- miss: the fence, then `lockAfterFence` (archive's booking allocations, which
  used to precede the key), then `authorizeBeforeReplay` (owner row FOR NO KEY
  UPDATE, policy epoch), then `mutate`.

Posting: trusted identity and staff session -> stock serializer -> request key -> receipt (hit returns) ->
`assertActiveRelease` (unlocked; keeps `INVENTORY_POSTING_RELEASE_MISMATCH` for a
non-live registration) -> fence -> posting rows. Workflow keeps
`WORKFLOW_STALE_FENCE` (the interpreter translates the fence refusal for that
channel) and its policy and run checks under the fence.

## Lock order — one order, everywhere (A5; fix round LEAD-C2)

PRINCIPLE: the pointer FOR SHARE is the LAST non-business lock a writer takes
before its business rows, and the swap holds the pointer FOR UPDATE for the
shortest time; no transaction waits on an identity, stock or migration lock
while holding the pointer. The one written order:

    identity / account / staff session -> stock serialization -> request key -> authority epoch
      -> POINTER -> policy epoch -> business rows

    writers:  identity / staff session -> [stock serializer] -> request key (advisory) -> POINTER (SHARE)
      -> allocations / owner / template rows -> policy epoch (SHARE)
      -> record rows (record before header, ADR-0094 obligation 9) -> evidence
    posting:  identity / staff session -> stock serializer -> request key -> POINTER (SHARE) -> posting rows
    passkey decision: account (UPDATE) -> session (UPDATE) -> policy epoch -> POINTER (SHARE)
    swap:     lock_timeout -> attempt -> approver account (SHARE) -> authority
      epoch (SHARE) -> POINTER (UPDATE) -> policy epoch (SHARE, staff
      eligibility) -> live-row probe (migration lock tried ONCE) -> CAS
    reconciliation: lock_timeout -> attempt -> POINTER (UPDATE); recording
      the reconciliation age: lock_timeout -> attempt

- F1: a forward staff activation used to hold the pointer FOR UPDATE and then
  wait for the approver's account FOR SHARE (`staff_activation_member`), while
  the same approver's passkey decision holds that account FOR UPDATE and waits
  for the pointer FOR SHARE: a deadlock. The swap now takes the approver's
  account FOR SHARE first (`platform.staff_activation_lock_approver`, migration
  0111); the membership and policy-epoch check stays after the pointer.
- F2: a stock-affecting capability (fulfillment) takes the stock serializer in
  the trust service's `serializeBeforeRequestKey` hook, before the request key
  and the fence, so a reservation waiting behind a posting holds no pointer and
  an unrelated activation does not time out on it. Archive allocation locking
  stays after the fence (`lockAfterFence`, A3).
- F3: the X12 probe tries the SHARED form of the materializer's migration
  advisory lock ONCE under the pointer (an X12 probe holding ACCESS SHARE on one
  table must never wait on a materializer holding ACCESS EXCLUSIVE on the next).
  On contention it fails at once with 55P03, the swap rolls back, and the
  back-off happens outside the transaction (Customize retries the same attempt).
- N4: reconciliation inspection holds the attempt lock and waits for the
  pointer; it and the age-recording transaction set the same transaction-local
  `lock_timeout` before their first lock, so `activate` never blocks unbounded
  before its timed swap.

Owed before first tenant (WF1-check N): passkey decisions lock the policy
epoch before the pointer. Staff activation can wait on the staff-clock advisory
lock under the pointer when the approver has `decisions_after` set.

Writers take the pointer only in SHARE mode, compatible with SHARE; every wait
edge out of the swap points at a writer holding the pointer, and no such writer
waits on anything the swap holds.

## Isolation (A4)

The swap reads after its pointer lock. At REPEATABLE READ its snapshot predates
the wait and the live-row check sees an empty table after a fenced writer
committed. The swap begins `BEGIN ISOLATION LEVEL READ COMMITTED`
(`atIsolation`, honoured by every trusted transaction runner) and asserts
`transaction_isolation` before its first lock; tested on a pool whose default is
REPEATABLE READ.

## Starvation and the operator (A8)

`lock_timeout = 5s` (transaction-local) is the swap's first statement. A timeout
is `55P03`, already resumable: the attempt stays non-terminal, nothing is
swapped, the kernel answers `RECONCILING`/retryable and keeps the durable
five-minute age alarm. After a retryable result, Customize reads the attempt at
asserted READ COMMITTED. It locks the attempt before reading the swap and
verification receipts. With no swap receipt, it retries the same attempt with
250/500/1000/2000 ms backoff and reports `CUSTOMIZE_ACTIVATION_WAITING` when
those retries are exhausted. An unreadable record is read again with backoff
and reports `CUSTOMIZE_ACTIVATION_UNCONFIRMED` if it stays unreadable.
A swap without successful verification for that attempt and generation reports
`CUSTOMIZE_ACTIVATION_UNVERIFIED`. A verified swap returns its release ID and
root. Recovery can explicitly verify a pending swap.

## Refusal and its mapping

`MODULE_WRITE_RELEASE_MOVED` — retryable by contract (the transaction rolled back,
no receipt). Trust service: `BusinessWriteFenceError` (`retryable: true`);
interpreter: `ModuleRuntimeInterpreterError`; posting: `InventoryPostingError`.
UI: `OPERATION_RELEASE_MOVED` ("App updated, save again"), not a refusal code.
AI operator: the step is `not-run` and the plan returns `replan` on the current
release, as for a release change seen before the step. F5: the partial
`plan.execution` (committed steps, the rest not run) is saved before the release
view is refreshed; if that read fails the saved execution is reported as it
stands, and a same-key retry replays it.

## Verifier exemption (A6)

Release verification arranges records for a candidate that is not live by design
(the candidate loader reads the pointer unlocked; probe writes commit in their
own transactions; `lockPointerForVerification` belongs to post-swap
verification). Its writes are the only unfenced ones, reachable only through
`PostgresModuleRuntimeInterpreter.forReleaseVerification` and (fix round S1)
`PostgresSavedFilterExecutor.forReleaseVerification`, each built on
`PostgresTrustService.forReleaseVerification`. No option, binding field or mode
disables the fence. The architecture test (write-fence-placement) confines every
`forReleaseVerification` caller to release-verification-service.ts and test/.

## Performance

One single-row index lookup and one shared row lock per fresh write (replays
take none). A shared lock writes the locker into the tuple's xmax; with two or
more concurrent writers per tenant it becomes a MultiXact. Per tenant
environment, never global; the same cost billing and ledger posting already
paid. Revisit with SPEED meters (FOR KEY SHARE would not conflict with the
swap's UPDATE).
