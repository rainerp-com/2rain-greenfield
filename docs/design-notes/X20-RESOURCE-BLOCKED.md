# X20 · A resource record can block new planned occupancy

A rental fleet can mark a compressor down, a hotel can close a room, and a carrier can put a truck in the shop.
The same booking declaration covers technicians on leave and machines under maintenance. Dispatch, Semantic
Operations and the availability query all use the stored value at decision time. Dated maintenance uses G19's
`recordOutage`. A status block lasts until the record changes and supplies no historical or scheduled interval.

## Declaration and release

Declare one optional predicate per resource entity in the release, shared by every slot, kit and class that uses it.
Bind a stable field ID and a nonempty set of stored values. Equality is a one-value set. Start with a required
enum on the resource's own row, including a materialized lifecycle state. This gives the decision one lockable
source. Validate the field, value IDs, operand read policy and storage column at compile time. Reject conflicting
declarations. An absent predicate allows booking. An unresolvable declared operand refuses the decision.
Pin the active release and fence. Resolve the entity, field and physical names from verified artifacts.

## Writer decisions

| Operation | Recommended behavior when the predicate matches |
| --- | --- |
| Hold, kit hold | Refuse the target. Check every kit member in the group's atomic decision. |
| Confirm, kit confirm | Refuse renewal beyond the hold deadline. A losing hold can still expire or be cancelled. |
| Change interval | Refuse any added part of the future occupied interval, including a move. Allow a contained interval. |
| Change quantity | Refuse an increase. Allow a reduction that passes the ordinary quantity and pin rules. |
| Start, including late start | Refuse a new handover on the target or any named place. |
| Swap, assignUnit | Check the destination. Allow release or replacement of a blocked source. A failed replacement keeps its original pin or use leg. |
| Record existing | Check every newly imported planned remainder, including the actual destination of a swap. Refuse a mixed import atomically if its remainder is blocked. Accept reviewed historical legs and already-out possession with an elapsed agreement under the existing recovery checks. |
| Class hold, extension, confirmation and pick | Check the class itself and affected pins. Omit blocked members from whole-window witnesses. Confirm only if the expiring promise can be served. Recheck an auto-pick after locking and retry a stale selection. |
| Release, return, expiry, no-show, cancel, correct actuals, record outage | Keep release, factual evidence and repair paths available. Apply ordinary history, scope and capacity checks. |

Run new checks after authorized receipt replay, including the import's source-key replay, and inside the writer's
decision block. Compare proposed demand with the stored revision. A refusal preserves the original allocation.

## Existing commitments and reads

Accept the status edit, even during possession. Keep holds, confirmations, pins, open use legs and history.
Show a live conflict for affected named claims and a computed shortfall for infeasible anonymous promises.
Keep G19's per-claim shortage allowances when comparing old and new demand. Clearing the status re-evaluates
serviceability. The status editor needs no authority over other owners. Persisted short places, released pins and
scoped notifications remain effects of separately authorized booking commands such as `recordOutage`.

`booking_availability` evaluates the same predicate on its read snapshot, including never-registered records.
A blocked target returns `blocked=true`, `fits=false`, zero available and zero free capacity in each segment.
A class with a healthy record can still have zero eligible members. Exclude blocked members from both continuous
capacity and segment counts. Keep the target's blocked flag distinct from a busy diary or a conflicting promise.
Use trusted tenant and environment, stored owner and resource companies (including parents), and G19's
shared-or-owner-company member eligibility. Count all occupancy on shared diaries. Preserve Q0 and Q2 grants
for each target and member before exposing a flag or aggregate. Omit status values and other owners' identities.

## Lock order at READ COMMITTED

`booking_apply` in 0084 registers targets, locks the sorted diary closure, then the request key, endpoint trees,
policy epoch, approval and ordered owner cursors. The 0056 endpoint lock takes managed rows FOR UPDATE in
descending entity height then entity/record order and rechecks ancestry. A same-row module UPDATE (including
a lifecycle transition) conflicts directly. Read the predicate in a fresh statement after that wait. If booking
wins first, its hold stands and the later status edit makes the conflict visible. Ordinary edits bypass
`lock_record_allocations`. The module archive path calls it before locking its record. Taking diaries from a
status-row trigger would invert the writer's order.

G19 follows member → class and held-kit edges. A class diary lock stabilizes membership but does not lock every
member's module row. For production, under the locked diary closure, gather all members consulted by any
affected solver plus pins, kit endpoints and owning ancestors. Lock the union once in endpoint order, bound
its size, recheck discovery and reread values. A changed set retries. Use this for unnamed admission and direct
or kit writes affecting a sibling's promise. Side-table, linked and computed operands require their own protocol.

## Scope of the proof and reader floor

Two fixture-only cases use the real hold and assignUnit entry points. One observes the holder's backend blocking
the waiter, its committed refusal and a later receipt replay. The other tests class admission, named refusal,
empty auto-pick and a healthy replacement. The class test is sequential. The full endpoint union and availability
result are design work for the next slice. This skeleton consumes no reader rung. The production declaration
needs an operation-catalog floor and the changed availability contract a query-catalog floor, allocated at merge.

## Questions for the design read

1. Does the bounded union of member and ancestor rows cover every solver input without inverting any module writer's lock order?
2. Should a status edit preserve every commitment and expose live shortfalls until a dispatcher authorizes a repair?
3. Should confirm and start recheck serviceability, and should an import with only already-out possession survive a current block?
4. Do the proposed reader floors and scoped blocked flag cover unregistered targets, kits and classes with hidden members?
