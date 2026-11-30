# G19 · Reserve a quantity now, name the units later

A class booking promises an integer number of distinct, eligible units for its entire
half-open occupied interval. A rental line requesting two compressors, a hotel stay,
a fleet pickup and a meeting-room reservation use the same claim. A declaration
identifies the class and its membership relation. Stored endpoints determine scope.

## Claim and assignment

Keep one booking ID, owner slot, requested class, agreed quantity and revision.
A quantity of three opens three places. Assigning one place pins one member and
leaves two places open. Each pinned member consumes one unit diary for the full
occupied interval. Assign-unit checks the expected revision and records a new
revision of the same booking. Retries use the ordinary booking receipt.

Before handover, a breakdown moves the pin under the locks on the old unit, new
unit and class. Validate the replacement and the remaining promises before releasing
the old pin. Refusal preserves the booking. Record the outage as a maintenance
booking. If the outage makes a promise impossible, expose the shortfall to dispatch.
After handover, Swap closes the old use leg and opens the replacement leg at transfer.
Keep the original request, both assignments, reasons, effective times and receipts.

## Availability and admission

Use BOOKING-2's release-bound `booking_availability` read, live-state predicate,
hold deadline equality, overdue possession and one decision instant over the
participating diaries. A class result reports the maximum **additional** units that
can serve the whole window. Each segment can also report its own feasible quantity.
Additional direct demand fixes the proposed unit. A current pin fixes its member.
For each unassigned place the writer must find one eligible unit free throughout
that place's interval, preserving a simultaneous solution for every other place.
Use the same feasibility question for class holds, named holds, assignment, quantity
or interval changes, swaps, kit writes, member removal and archive.

With A, B and C, two one-place claims plus a direct booking of A leave zero.
Assigning B consumes one anonymous place and leaves zero. Three anonymous places
use all three members and refuse a direct hold on C. The reverse order refuses the
third anonymous place. With A busy 9–10 and B busy 10–11, neither serves 9–11.
Counting the least number free at an instant would promise a unit nobody can deliver.

## Serialization and authority

At READ COMMITTED, start with the stored target and requested member, discover the
connected class/member and held-kit diaries, lock them in increasing resource-key
order, and rediscover the set under lock. Changed discovery retries the transaction.
Use BOOKING-1's sequence thereafter (idempotency key, endpoint tree, policy epoch,
approval, ordered owner cursors, booking revision). Use post-lock decision time.
Two direct writes to different siblings still meet on the same class. A waiting
dispatcher reads the winner's pin and revision before choosing. A sweep that would
invert the order uses NOWAIT or SKIP LOCKED. Membership edits must lock old and new
closures and recheck their contents and outstanding promises before publishing.

Resolve tenant and environment from trusted context, company from the owner and
resource records, and eligibility from stored membership. For shared diaries count
all companies' occupancy. Return anonymous capacity only after the class Q0 and Q2
checks. At assignment require owner write and endpoint reads in their actual scopes,
the pinned release and fence, exact decision approval, and the expected booking
revision. Write history, assignment evidence, outbox and receipt in the transaction.
Runtime roles receive execution on the governed entry points only.

## What the PostgreSQL skeleton exercises

The test installs a private SQL prototype beside the released writer. A pool booking
supplies the existing quantity, owner, lifecycle and receipt envelope. Three static
unit members supply the capacity. Real direct holds and anonymous holds enter
through `platform.booking_apply`. The class read uses BOOKING-2's scoped member
answers. Assignment runs on independent database sessions as the fixture owner.
Only the test installs the prototype. Production activation requires the distinct
class declaration, governed assignment, membership writer and scoped v2 query.

The skeleton admits equal or disjoint class windows. The whole-window unit check
admits arbitrary direct windows. For mixed overlapping class windows the proposed
general solver searches the connected interval component, expanding anonymous
quantities into places and treating existing pins as fixed. Bound search and refuse
explicitly on exhaustion. A per-segment sum cannot certify feasibility.

## Questions for the design read

1. Should the general solver recompute a bounded witness for each affected interval
   component, or persist movable private witnesses? Which limit can callers recover from?
2. Does diary closure cover membership moves, kits, archive and concurrent direct writes
   without introducing a second lock order? Can fresh discovery miss a changed edge?
3. Should the v2 read distinguish segment capacity from continuous assignability when
   member availability rotates? Does assignment plus maintenance need one atomic command?
