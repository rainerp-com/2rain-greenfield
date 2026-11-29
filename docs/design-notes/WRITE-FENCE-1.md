# WRITE-FENCE-1 — no business write commits under a release that is no longer live

Status: SKELETON (design read owed). Owed from X12-check B1. Critical: hot write
path, release swap, locking.

## The race (B1)

A UI create is admitted under release R1 (pinned view, fence f). It computes a
stored value under R1's rule and is still uncommitted when the activation
kernel swaps to R2. The swap's live-row check (`assertNoLiveRowsUnderSwap`) sees
an empty table and swaps; the write then commits a row R2 would have computed
differently. Before this packet only workflow writes (`assertWorkflowWriteFence`)
and some capability executors held the pointer. The same race defeats any
admission check made at the swap: computed values, validation rules, line
transitions, uniqueness scopes.

## The fence (most general form)

Every fresh business write, in its own transaction and before it touches a
record, runs

    SELECT 1 FROM platform.active_release_pointers
     WHERE tenant_id=$1 AND environment_id=$2
       AND pointer_id=$3 AND release_id=$4 AND fence=$5 FOR SHARE

with the pointer, release and fence of the view that admitted it, and holds
that row lock until commit. No row: refuse by name (below). The kernel swap
already takes the same row `FOR UPDATE` (`lockPointerForReconciliation`)
before its live-row check and compare-and-swap. So exactly one of two things
happens for every write: it commits before the swap's lock is granted (the
swap's check sees the committed row), or it reaches its fence after the swap
committed (the fence moved; it refuses and stores nothing). It cannot straddle.
Receipt replay returns before the fence (no fresh write), as today.

## Lock order — pointer before record, everywhere

    [stock serializer] -> idempotency key (advisory) -> POINTER (FOR SHARE)
      -> policy epoch (FOR SHARE) -> company/legal entity -> record rows
      (record before header, ADR-0094 obligation 9) -> evidence rows

For every writer: the generic writer (UI, AGENT/AI operator, import), workflow
actions (already, `assertWorkflowWriteFence`, now sharing the generic fence),
and capability executors. Several executors already fence in this position
(billing-terms, billing-generate, document-attachments, address-geocodes, the
booking, open-item and ledger SQL functions: pointer, then
`lock_current_policy_epoch`, then rows). Not yet fenced by grep: receiving
order, purchase-order approval, settlement, stock count, fulfilment lifecycle,
saved filters. Final form (BUILD): the fence moves into
`PostgresTrustService.executeIdempotentAcceptedMutation`, after the replay
lookup and before `mutate`, with the binding carrying `pointerId` and `fence`;
a binding without them is a type error, so no executor can opt out. The
booking executor's own `withIdempotentTransaction` call keeps its SQL fence.
An architecture test pins that the fence is the first statement of `mutate`'s
transaction after the replay lookup.

## Why there is no deadlock

- Writers only ever take the pointer in SHARE mode; SHARE is compatible with
  SHARE, so writers never wait on each other for it.
- The swap holds the pointer FOR UPDATE and then takes nothing a writer holds:
  no record row, no idempotency advisory lock, no stock serializer, no policy
  epoch lock (it reads `release_activation_authority_epochs` unlocked); the
  live-row probe is a plain read (ACCESS SHARE, compatible with a writer's ROW
  EXCLUSIVE). Every wait edge out of the swap points at a writer, and no
  writer waits on the swap while holding anything the swap needs, so no cycle.
- A writer that re-takes the fence later in the same transaction (a capability
  executor's SQL function under the generic path) already holds it: no wait.
- Storage DDL (materialization) runs in its own transaction before the swap,
  not under the pointer lock; it is unchanged.
The order is still named and pinned so a future swap step that locks a record
row cannot introduce a cycle silently.

## A long transaction blocking a swap

A swap waits for every write holding the old fence. Writes are request-bounded
(`setTransactionDeadline` sets `statement_timeout`; one closure per request,
no user think-time inside a transaction), so the wait is normally milliseconds.
PostgreSQL does not queue compatible row lockers behind a waiting FOR UPDATE,
so a continuous stream of overlapping writes could starve a swap. BUILD sets
`SET LOCAL lock_timeout = '5s'` on the swap transaction before the pointer
lock. A timeout is `55P03`, already in `RESUMABLE_DATABASE_ERROR_CODES`: the
attempt stays non-terminal, nothing is recorded as swapped, and reconciliation
retries it. The operator sees the activation as "still switching — waiting for
changes in progress to finish" (retryable, no partial state); after repeated
timeouts the existing alarm (`alarmDue`) fires. A writer that arrives while the
swap holds the lock waits only for the swap itself (probe + CAS + facts).

## Refusal

`MODULE_WRITE_RELEASE_MOVED` — "The live release changed before this change
was saved; retry it". Retryable: nothing was written (the transaction rolls
back, no receipt), so re-entering with a fresh view, under the same
idempotency key, recomputes under the new release. The gateway may retry once
transparently (BUILD decides; a retry re-runs admission, so a now-invalid input
refuses on its own terms). Workflow keeps `WORKFLOW_STALE_FENCE`
(`stale-release-pin`) so its existing handling and tests are unchanged.

## Performance

One extra single-row index lookup and one shared row lock per write. A shared
lock writes the locker into the tuple's xmax (a page dirty + WAL record); with
two or more concurrent writers per tenant it becomes a MultiXact. That is the
same cost the workflow path, billing and ledger posting already pay on this
row; reads are unaffected. Pointer rows are one per tenant environment, so
contention is per tenant, never global. If MultiXact churn shows in the
SPEED meters, the fallback is FOR KEY SHARE plus making the swap's UPDATE
conflict with it (it changes non-key columns, so today it would not) — not
taken now.

## Skeleton (this push)

- `assertBusinessWriteFence` in `module-runtime-interpreter.ts`, run first in
  the generic create/update callback for every non-workflow channel;
  `assertWorkflowWriteFence` now calls it with its own code.
- `test/postgres/write-fence.test.ts`: two interleavings forced by a blocker
  session — (B) a write paused before its fence while the swap commits refuses
  `MODULE_WRITE_RELEASE_MOVED` and stores nothing; (A) a write paused after its
  fence makes the swap wait, commits, and the swap's check then refuses
  `CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS`.

Owed in BUILD: the trust-service placement and binding fields; the six unfenced
executors; `lock_timeout` on the swap; API/UI mapping of the refusal as
retryable; expected-red controls (fence removed -> (B) commits a row); the X12
record's claim widened from "committed rows at the swap" to every row.
