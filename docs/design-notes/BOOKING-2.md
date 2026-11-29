# BOOKING-2 — availability search

Answers one question for any bookable record type: **which of these resources,
or how many units of this pool, are free over [start, end)?** The block knows
only resource kinds (unit, pool), occupied intervals, holds and capacity
schedules. It does not know about rooms, vehicles or equipment. ADR-0082's "Free or busy",
"Pool remaining capacity" and the bounded form of "Free units of a type" rows
are one contract: `booking.availability/v1`.

## Query shape (declared, catalog query member)

A Q2 `get` query on the resource's entity, like `booking.ownerUsage/v1`:

```
readModel: { capability: northstar.booking:capability.availability,
             binding:    northstar.booking:protocol.availability_v1,
             queries:    { resource: <Q0 get on the same entity> },
             resultFields: { availability: <metric id> } }
```

Arguments: `recordId` (the anchor resource), any company-scope parameter, and
`availability: { from, until, quantity?, among?[] }`. `among` holds up to 15
more record IDs of the same entity. It is how one read answers "which of
these rooms or trucks are free". The compiler admits the query only when the
release binds at least one active booking operation whose `resourceEntity` is
the query's entity. It also requires a separate read permission and a declared
`capability.availability` v1 requirement. The query raises the mandatory query-catalog reader floor to
**8**. Main's highest query floor is 7 (line-totals rollups). A preceding binary refuses the release
by reader name.

The release terms also include it, so screens (Surface bindings) and the agent
call it through the same Semantic Query gateway. The agent's query contract
lists the `availability` argument, and the session passes it through.

## How it reads commitments

One SQL routine, `platform.booking_availability` (SECURITY DEFINER, STABLE,
one statement, so it reads one snapshot), uses the writer's own rules:

- **Live claims**: `hold`, `confirmed` and `inUse`. A hold whose deadline is at
  or before the decision instant is free. Expiry wins at equality, even when the
  sweeper is late. Cancelled, returned, completed and no-show bookings free
  their capacity.
- **Decision instant**: `greatest(booking_now(), max(decision_floor))` over the
  candidates. This is the same floor the writer uses, captured once.
- **Overdue possession**: an `inUse` claim past its occupied end is carried
  forward without end, as `booking_check_remaining` does. The query reports
  `shortfall` and zero available.
- **Capacity**: a unit has 1. A pool uses its effective-dated
  `booking_pool_capacity`. An uncovered instant has 0. A record that was never
  registered has no claims: a unit-only declaration gives 1, and a pool or a
  mixed declaration gives 0. That errs toward showing it busy.
- **Segments**: equal-time deltas combine at each boundary inside the window,
  as in `booking_check_capacity`. Equal neighbours merge, and the result has at most
  256 segments (`booking.availabilityLimit`).

Buffers or turnaround: ADR-0082 declares none. There is room for them: occupation is
stored apart from the agreement, so a future turnaround widens the *occupied*
interval at write time and this read is unchanged.

## Isolation and grants

- The tenant and environment come from the trusted request context. The routine
  checks that the release and fence are the active pointer.
- The gateway runs the anchor `get` under the caller's grants and company scope.
  Each `among` ID goes through the declared Q0 resource `get` with the same scope
  arguments. Hidden or archived IDs are dropped and counted in `omitted`.
- The routine checks again inside PostgreSQL for every candidate. It resolves the
  record's company from storage (`booking_endpoint`) and requires **both** the
  resource read permission and the availability permission in that company
  (`booking_require_permission`). The registry row's company must match.
- Occupancy counts **all** bookings, including another company's use of a shared
  resource. The answer has no booking IDs, owners, labels or states. It returns
  only remaining quantity per segment, so a busy span from company B carries
  nothing of B's.

## Performance

New partial GiST index `booking_live_claims (resource_key, occupied_interval)
WHERE state IN ('hold','confirmed','inUse')`. The unit exclusion index is partial
on `kind='unit'`, so pools had no interval index. Bounds: 16 candidates, a 400-day
window, 256 segments per resource.

## What it returns

```
{ schemaVersion: 'booking.availability/v1', asOf, window: {start,end}, quantity,
  omitted, resources: [{ recordId, kind, unit, available, fits, shortfall,
                         segments: [{ start, end, remaining, shortfall }] }] }
```

Resources come back in record-ID order. `available` is the minimum remaining
quantity over the window, at the pool's scale. `fits` is `available >= quantity`
(default 1). The answer is a snapshot. Only an admitted hold promises capacity.

## Room for G19 (reserve by type, assign at dispatch)

A class target becomes a third `kind`. Its capacity is its member units'
diaries, which this read already computes per unit. The same routine can
answer "how many members are free throughout" by summing member answers, and
the `among` list becomes the member set. No field of v1 changes. A class
answer is a new `/v2` or a new kind, never a reinterpretation.

## Silent-harm risks (one control each)

1. **Shows free when held**: a live hold is not counted → control drops `hold`
   from the live states.
2. **Expired hold still taken / due hold counted free early**: the deadline
   comparison flips → control changes `<=` to `<`. Kills the equality case.
3. **Cancelled claim still counted**: control adds `cancelled` to live states.
4. **Cross-company read**: the in-database permission check is skipped →
   control removes the company-scoped check. Company B's principal then reads
   company A's resource.
5. **Overdue possession shown free**: the carry-forward is removed. The overdue
   unit then reads free.
6. **Pool capacity ignored**: the capacity lookup is replaced by the declared
   unit constant, so the pool answer is wrong.
