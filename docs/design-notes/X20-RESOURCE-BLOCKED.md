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
declarations. An absent predicate allows booking. A missing or unknown stored value blocks new occupancy. A named writer returns `booking.invalidResourceBlock`; a class omits that member.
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
| Class hold, extension, confirmation and pick | Check the class itself and affected pins. Omit blocked members from whole-window witnesses. Refuse an anonymous confirm if it increases deficiency against the same class without the claim. Recheck an auto-pick after locking and retry a stale selection. |
| Release, return, pause, resume, expiry, no-show, cancel, correct actuals, record outage | Keep release, factual evidence and repair paths available. Apply ordinary history, scope and capacity checks. |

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

G19 follows member → class and held-kit edges. The class diary stabilizes membership. The writer
locks named endpoints and ancestors once in their existing order, including pins that will mirror a change.
It reads every affected class's blocked member set in one statement after those locks and uses that array
for both solves. A status edit takes only its own module row and always succeeds under ordinary edit authority.
Speculative auto-assignment uses the same eligibility rule and returns `booking.tryAgain` if its pick goes down
before the endpoint lock. An outage on a blocked member with no affected commitment has no status conflict.

The compiled operation catalog carries the predicate on an active resource binding. All declarations for the
same entity agree. Its reader floor gates pointer activation, and an availability release with a predicate
also requires the new query reader. The compiler checks the stored enum column, its option IDs, field
classification and selection under each availability read permission. Availability resolves never-booked
records directly, after the resource and availability grants.

A status has no dates. Dated leave or maintenance uses the class-member outage command. A dated outage for a
standalone unit and authoring this predicate in Customize are separate slices.
