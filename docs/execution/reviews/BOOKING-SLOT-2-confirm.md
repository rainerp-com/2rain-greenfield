# BOOKING-SLOT-2 — confirm review of fix round 1 (Mythos, read-only)

**MERGE** — no new production defect in fix round 1. Reviewed tip `6a068e4fe` (remote tip confirmed), code `be3e976a1`. I read the code and both CI runs and ran no tests myself.

## Checks

- **0-day sentence:** true. `render.ts:269` now says "It can be recorded later the same day, with a reason; not on a later day." That matches `0059_booking_fulfilment.sql:218-221`: with 0 days only a calendar-date difference above 0 in the business zone is refused, and an earlier instant needs a reason.
- **PostgreSQL 0-day test** (`test/postgres/booking-slot-tracked.test.ts:252-321`): proves all three cases by exact message.
  - Previous day with a reason: `booking.effectiveTimeOutsideBound`.
  - Same day earlier, no reason: `booking.backdateReasonRequired`.
  - Same day earlier with a reason: accepted, state `inUse`.
- **New control `booking-slot-zero-day-wording`:** kills for the stated reason. The mutation restores the old sentence, and the unit test fails on its `includes` assertion with the message the manifest expects. The job is green in controls run 47752448944 on `be3e976a1`.
- **v2 fixture:** really a v2 patch. It is the v1 fixture's chain with only `taskIds` and `bookings` added to the slot, and it has no `changeInterval`, so it parses as v2. The test pins the literal revision, recomputes it under the `booking.slot/v2` domain (same string as on main), and pins the authored digest.
  - Limit: the digest was frozen from branch code. It pins future drift, not equality with what main produces for v2 today.
- **Scheduled `maxBackdateDays` refusal:** cannot break replay or upgrade. It lives only in `draftBookingSlot` (`booking-slot.ts:518`), whose sole production caller is the drafter's tool-input conversion (`ai-draft.ts:1167`, via `convertMember`). Patch validation (`booking-slot.ts:813-830`) has no such check and the v3 schema still accepts 0-31, so an existing v3 scheduled role holding a value replays to its own revision.
- **Shard 64:** wired everywhere.
  - `ci.yml` matrix and step; shard 64 green in the full run.
  - Both `package.json` chains, after 60.
  - `run-matrix.sh:264`, hygiene `:884`, lock list `:1169`, producers `:201`.
  - Gap rule reserves 55 and 61-63; the test file header names `postgres-64`.
- **`test:unit` order:** equals the producer unit order (101 = 101, same order, all files on disk listed).
- **`CI tier: pending`:** not clean in the strict sense, but nothing comes from this packet. All three hits are also on main.
  - `docs/execution/packets/X21-S1-COST-OBJECT.md:4` is a live marker ("CI tier: pending full.").
  - `ledger.md:354` and `packets/CI-8.md:31` are prose describing the marker.
- **Full CI 47752446401:** success on `be3e976a1`; the tip adds only the record.
- **Nit f:** fixed at the call site; the pinned catalog field is `booking.operation` (`surface-composition.ts:2919`).

## Change hours while handed over: acceptable as Owed

- **Billing does not read the moved hours.**
  - The service-use decoder builds engagements from use and pause legs only (`packages/canonical-model/src/booking.ts:1000-1011`).
  - The usage read also selects a booking by its legs' own times (`0062_booking_recovery.sql:211-213`).
  - The billing agreed end comes from the billed record's fields, not the booking (`packages/domain/src/billing/arrears.ts:182`).
  - The CI test moves the hours and then asserts the single leg from hand-over to return (`booking-slot-tracked.test.ts:225-243`).
- **Availability does read them.** The diary window reads `occupied_interval` (`0110_booking_resource_window.sql:155-162`), and the unit exclusion constraint is on it too (`0088_booking_class_reservation.sql:81-82`).
- **Scenario:** the engine lets the start move only to now or later (`0053_booking_authority.sql:82-86`). A person confirms Change hours on an out unit with a later start. The gap from now to the new start shows free, and a second booking can be held and confirmed there.
- **What stops it:** the second hand-over is refused with `booking.capacityTaken` (`booking_open_unit`, `0059:142`; `booking_check_handover`, `0088:488-498`). Return before the new start still works (`0088:531-532`).
- **Why not a blocker:** the harm is a false "free" in the diary after a person-confirmed edit, stopped loudly at hand-over, with no money effect. The engine branch (`0126_booking_exact_sets.sql:226-229`) is unchanged by this packet and a guard needs a migration.
- **Caveats:**
  - The API and assistant path is live at merge; Owed only blocks the page Task.
  - A blanket in-use refusal would also stop extending the end of a running rental. The Owed line should target moving the start.

## Nits (not blocking)

- Record line 6 still says "no new shard (P in postgres-60…)" and the Controls heading still says 10.
- The estimate is 160 s in the `ci.yml` comment and 200 s in the test file header.
- The Change hours test accepts either outcome and asserts only the state, so it will not fail when the guard lands or pin the moved hours.
