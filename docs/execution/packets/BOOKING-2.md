# BOOKING-2 — availability search

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46229403241

## Status

**BUILT. Critical:** migration 0080 adds a SECURITY DEFINER routine and grants EXECUTE on it to
`north_star_runtime`. A silent-harm review is owed before merge (prompt:
`2rain-missions/prompts/review-BOOKING-2.txt`).

A cloud lane built the packet and was cut off at its last step. The finish lane merged main
(DOCUMENT-POSTING), renumbered the migration, re-ran the local gates and dispatched the evidence.

## Tip

- Evidence SHA (code and tests): `d5079e94bfa156557d7df8b5c72ba92477c406fa`.
- This record is a docs-only commit on top of it.

## Numbers

- **Migration `0080_booking_availability.sql`.** The orchestrator reserved 0081, but the migration
  loader refuses gaps (`migrations.ts` "migration stream must be contiguous"). Main ends at 0079, so
  0081 could not load on this branch. The orchestrator agreed: the branch carries 0080, and whichever
  of BOOKING-2 and TAX-2 lands second renumbers and regenerates both schema snapshots.
- **The migration is needed.** It adds the read routine `platform.booking_availability` (STABLE,
  SECURITY DEFINER, `search_path = pg_catalog, pg_temp`, `REVOKE ALL FROM PUBLIC`,
  `GRANT EXECUTE TO north_star_runtime`). It also adds the partial GiST index `booking_live_claims`:
  pools had no interval index, because the unit exclusion index is partial on `kind='unit'`.
- **Query-catalog reader floor 8** (`BOOKING_AVAILABILITY_QUERY_READER`). Main's highest floor is 7
  (`ROLLUP_QUERY_READER`).
- **No surface or reader rung is used.** Rung 63 is released. The branch changes only the
  query-family maximum in `request-runtime-view.ts`.

## Evidence

| Run | What it covers | Result |
| --- | --- | --- |
| [46211572824](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46211572824) | Regenerate both schema snapshots at `d5079e94` | success; both identical to the committed files |
| [46212238654](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46212238654) | The six expected-red controls at `d5079e94` | success: all six controls went red for their stated reason (hold-live, expiry-equality, cancelled-frees, company-read, overdue-carry, pool-capacity) |

Local gates at `d5079e94`, all green:

- `node scripts/preflight.mjs`
- `test:architecture` (313/313)
- `test:unit` (661/661)
- `test:compiler` (217/217)
- `test:agent` (98/98)
- `test:integration` (400/400, 2 skipped)
- `check:language-coverage` (PASS, 3747 obligations)

`test/postgres/booking-serving.test.ts` has not run on the merged tree. The controls run only
`booking-availability.test.ts`, so the serving test's first PostgreSQL run after the
DOCUMENT-POSTING merge is the train's full run.

The six controls are in `test/evidence/BOOKING-2.expected-red.json`. They cover: hold counted as
taken, hold expiry at deadline equality, cancelled frees, the company-scoped availability permission,
overdue carry-forward, and pool capacity.

## Rule 17

- **Most general form:** "over [from, until), how much of each of these bookable records remains free?"
  It applies to any record type bound as a booking `resourceEntity`, whether a unit or a pool. It is a
  declared Q2 `get` query (`booking.availability/v1`), served through the Semantic Query gateway to
  screens and to the operations agent. It has no tenant code.
- **What uses it unchanged:** equipment rental units, hotel rooms (pool by room type or unit per room),
  meeting rooms and vehicle fleets. They differ only in the entity and the declaration.
- **What stays narrower, and why:**
  - At most 16 candidates per read (anchor plus up to 15 in `among`), a window of at most 400 days,
    and at most 256 segments per resource. These bounds keep the routine one statement over one snapshot.
  - No buffers or turnaround. ADR-0082 declares none; a future turnaround widens the stored occupied
    interval at write time, and this read stays unchanged.
  - No reserve-by-type with assignment at dispatch (G19). The shape leaves room for it: a class
    becomes a third `kind` whose answer sums its member units' answers. That is a new `/v2` or a new
    kind, never a reinterpretation of v1.

## What stays narrow

- The answer is a snapshot. Only an admitted hold promises capacity.
- Occupancy counts every company's bookings on a shared resource. The answer has remaining quantities
  only: no booking IDs, owners, labels or states.
- A record that was never registered reads 1 free only when every active declaration for the entity
  is unit-only. A pool or mixed declaration reads 0, so an unregistered record errs toward busy.
- There is no Customize authoring member or AI drafter case for the availability query. This matches
  owner usage: composing booking bindings in Customize is BOOKING-1 slice 3.

## Review focus

1. **Definer hygiene.** Is every reference schema-qualified under `search_path = pg_catalog, pg_temp`?
   Can a runtime caller influence the trusted tenant, environment or principal GUCs?
2. **Grant check.** Each candidate is checked in its own stored company, and both the source Q0
   query's permission and the availability permission are required there. Can a forged `qid`, a
   source query whose permission equals the Q2's, a NULL company, or an ID absent from
   `booking_resources` reach an answer without both grants? Does "hidden" differ from "missing" in a
   way that works as an existence oracle?
3. **Side channel.** On a shared single unit, do segment boundaries reveal another company's booking
   times beyond what ADR-0082 allows?
4. **Agreement with the writer.** Do the decision instant (`greatest(booking_now(), max decision_floor)`),
   the hold deadline `<=` rule, the overdue `inUse` carry-forward and `out_quantity` match
   `booking_check_capacity` and `booking_check_remaining` exactly? A difference would show free what
   a commit would refuse, or the reverse.
5. **Checks without a control.** The source-query permission, the `booking_resources` company-mismatch
   refusal, the active-pointer and fence check, and the gateway's `among` filtering have no control.
   Are any of these silent-harm checks?

## Owed before first tenant

- The preceding production reader's refusal of a release at query-catalog floor 8 (rule 21(c), a
  preceding-binary proof). It is listed in the orchestrator's `2rain-missions/FIRST-TENANT-OWED.md`.
- The migration renumber against TAX-2 (0080) at merge, with both schema snapshots regenerated.
