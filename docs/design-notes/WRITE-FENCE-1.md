# WRITE-FENCE-1 — no business write commits under a release that is no longer live

Status: SKELETON (design read owed). Owed from X12-check B1. Critical.

## The race (B1)

A UI create admitted under R1 computes a stored value under R1's rule and is
still uncommitted when the kernel swaps to R2; the swap's live-row check sees
an empty table, and the write then commits a row R2 would reject. Only workflow
writes and some executors held the pointer. The same race defeats every
admission check made at the swap (computed values, validations, transitions).

## The fence (most general form)

Every fresh business write, before it touches a record, takes
`SELECT 1 FROM platform.active_release_pointers WHERE (tenant, environment,
pointer, release, fence) = (its admitting view) FOR SHARE` and holds it to
commit; no row refuses by name. The swap already takes that row FOR UPDATE
(`lockPointerForReconciliation`) before its live-row check and CAS. So a write
either commits before the swap's lock is granted (the check sees the row) or
reaches its fence after the swap committed (refuses, stores nothing).
Receipt replay returns before the fence (no fresh write), as today.
Release verification is exempt: its own interpreter (sentinel numbers)
arranges records for a candidate that is not live by design, under the
verifier's own pointer lock (`lockPointerForVerification`). CI found this.

## Lock order — pointer before record, everywhere

    [stock serializer] -> idempotency key (advisory) -> POINTER (FOR SHARE)
      -> policy epoch (FOR SHARE) -> company/legal entity -> record rows
      (record before header, ADR-0094 obligation 9) -> evidence rows

Every writer: the generic writer (UI, AGENT/AI operator), workflow actions
(`assertWorkflowWriteFence`, now on the generic fence), capability executors.
Already fenced this way: billing, attachments, geocodes; booking, open-item and
ledger SQL (pointer, epoch, rows). Unfenced by grep: receiving order, PO
approval, settlement, stock count, fulfilment lifecycle, saved filters. Final form (BUILD): the fence moves into
`PostgresTrustService.executeIdempotentAcceptedMutation`, after the replay
lookup and before `mutate`, with the binding carrying `pointerId` and `fence`;
a binding without them is a type error, so no executor can opt out. The
booking executor's own `withIdempotentTransaction` call keeps its SQL fence.
An architecture test pins the position.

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

## A long transaction blocking a swap

A swap waits for every write holding the old fence. Writes are request-bounded
(one closure per request, `statement_timeout` set), so normally milliseconds.
PostgreSQL does not queue compatible row lockers behind a waiting FOR UPDATE,
so a continuous stream of overlapping writes could starve a swap. BUILD sets
`SET LOCAL lock_timeout = '5s'` on the swap transaction before the pointer
lock. A timeout is `55P03`, already in `RESUMABLE_DATABASE_ERROR_CODES`: the
attempt stays non-terminal, nothing is recorded as swapped, and reconciliation
retries it. The operator sees the activation as "still switching — waiting for
changes in progress to finish" (retryable, no partial state); after repeated
timeouts the existing alarm (`alarmDue`) fires. A writer arriving meanwhile
waits only for the swap itself (probe + CAS + facts).

## Refusal

`MODULE_WRITE_RELEASE_MOVED` — "The live release changed before this change
was saved; retry it". Retryable: nothing was written (the transaction rolls
back, no receipt), so re-entering with a fresh view, under the same
idempotency key, recomputes under the new release (the gateway may retry once;
BUILD decides). Workflow keeps `WORKFLOW_STALE_FENCE`
(`stale-release-pin`) so its existing handling and tests are unchanged.

## Performance

One extra single-row index lookup and one shared row lock per write. A shared
lock writes the locker into the tuple's xmax (a page dirty + WAL record); with
two or more concurrent writers per tenant it becomes a MultiXact. That is the
same cost the workflow path, billing and ledger posting already pay on this
row; reads are unaffected. Pointer rows are one per tenant environment, so
contention is per tenant, never global. If MultiXact churn shows in SPEED
meters, revisit (FOR KEY SHARE would not conflict with the swap's UPDATE).

## Skeleton (this push)

- `assertBusinessWriteFence` in `module-runtime-interpreter.ts`, run first in
  the generic create/update callback for every non-workflow channel;
  `assertWorkflowWriteFence` now calls it with its own code.
- `test/postgres/write-fence.test.ts`, interleavings forced by a blocker session:
  (B) paused before its fence while the swap commits -> refuses by name, stores
  nothing; (A) paused after it -> swap waits, then refuses over the committed row.

Owed in BUILD: the trust-service placement and binding fields; the six unfenced
executors; `lock_timeout` on the swap; API/UI mapping of the refusal as
retryable; expected-red controls (fence removed -> (B) commits a row); the X12
record's claim widened from "committed rows at the swap" to every row.
