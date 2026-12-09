# BOOKING-START-GUARD-1 — a booking that has been handed over can no longer have its start moved

Status: BUILDING
CI tier: full — the run URL replaces this line once the full run is green

Tier Critical (a migration; booking writes). Base `origin/main` `37f50ee`; branch `packet/BOOKING-START-GUARD-1`. Owed by BOOKING-SLOT-2 ("BLOCKS the Change hours page Task"). New shard postgres-74. Stops: none.

## Design (written before the fix)
- **The fact.** A booking is *handed over* once it has an unvoided use leg (latest revision of each leg; the service-use protocol's test, the same one BILLING-BINDINGS-1B2's `booking_possession_state` reads per record) or its state is `inUse`/`returned`. A class place carries no legs of its own; it follows its class claim, which is checked first and refused first. The *start* is `lower(agreed_interval)`: what the person agreed and the diary shows.
- **The guard, at the write.** A `BEFORE UPDATE` trigger on `platform.booking_commitments` raises `booking.startHandedOver` when an update changes `lower(agreed_interval)` of a handed-over row. Every writer (`booking_apply`, `booking_apply_kit`, `booking_apply_class`, the class-place mirror, a future calendar drag, a hand-written SQL fix) goes through that table, so none can bypass it. `booking_apply`'s existing handler turns a raised `booking.*` into `{refused}`, so the caller gets the code, not a fault. The end is untouched by the guard; the overlap exclusion and `booking_check_remaining` still decide whether a longer end fits.
- **Not guarded (deliberate).** Swap moves `occupied_interval`'s start to the swap instant on the new unit (occupancy, not the agreement); Return trims the occupied end; `correctActuals` moves a use leg's start — that *is* "correct the hand-over", the path the sentence sends people to.
- **The friendly check.** `BookingCapabilityExecutor` asks one trusted read, `north_star_internal.booking_start_after_handover` (definer, owner read permission like `booking_apply`, scoped to the released operation's owner record and slot), whether this Change hours would move a handed-over booking's start; if so it refuses `booking.startHandedOver` before any approval is attested, carrying `handedOverAt` (the earliest current use leg's start). Booking refusal sentences (`apps/web/src/booking-task.ts`): "This booking was handed over on {date}; its start can no longer change. Correct the hand-over instead." A replayed request key answers before the check, as in `booking_apply`.
- **Write paths that can move a start** (by `grep agreed_interval`, `changeInterval`, `booking_apply` over `db/migrations`, `packages`, `apps`):
  1. `north_star_internal.booking_apply` `changeInterval` (unit, pool, class claim) — reached by the executor from the page, the API, workflows, composed actions and the assistant/drafter (all via the semantic operation gateway). Guarded (trigger + executor).
  2. `north_star_internal.booking_mirror_places` (0088) copies a class claim's interval to its named places. Guarded (the claim's own update is refused first; each place row is checked too).
  3. Kit and exact-set members (`booking_apply_kit`): group commands are hold/confirm/cancel only, and `booking_apply` refuses a member's own `changeInterval` (`booking.groupOperationRequired`). Each member row is still checked on its own state by the trigger.
  4. Calendar drag/reschedule: none on `main` (no web or API path writes a booking interval except via 1). A future one is covered by the trigger.
  5. Import/replay: `recordExisting` inserts a new booking (an INSERT, never a move); receipt and source-key replays return the prior result and write nothing. `linked-step-runner` only hands over.
  6. Sweeps (`booking_sweep_due`, expire, finalize) change state and deadline, never the agreed start.

## Claims
1. The database refuses `booking.startHandedOver` when any update moves the start of a booking that has been handed over (unit, pool or class claim; returned included), whichever caller writes it (P `the database refuses…`).
2. Change hours that would move a handed-over booking's start is refused by `BookingCapabilityExecutor` before any approval is attested, carrying `handedOverAt`; the page sentence names it: "This booking was handed over on 2031-03-04 09:30; its start can no longer change. Correct the hand-over instead." (P `once handed over…`, U `a moved start…`).
3. Extending or shortening the end of a handed-over booking is still accepted, and still refused `booking.noLongerAvailable` when it would overlap another booking (P).
4. A booking not yet handed over moves its start as before (P).
5. BOOKING-SLOT-2's Change-hours-while-out test now pins the refusal and an unchanged start.

## Decisions
- RED first: `82d92e48f` added the P tests alone; run locally against PostgreSQL 16, test 1 passed, tests 2 and 3 failed (start move accepted; direct write accepted).
- Guard on `lower(agreed_interval)` only: swap moves the occupied start on purpose; `correctActuals` (the "correct the hand-over" path) touches legs, not the agreement.
- Trigger named `booking_guard_already_handed_over` so it fires before `booking_guard_fixed_unit` and the refusal names its reason.
- BILLING-BINDINGS-1B2 (`booking_possession_state`) is not on `main`; its read is per record and slot, and this guard needs one booking, so a booking-scoped trusted read (`booking_start_after_handover`) with the same scoping, permission and receipt-replay rule. When 1B2 lands the two coexist; nothing of it is duplicated.
- The executor's read answers NULL for anything booking_apply would refuse for its own reason (unknown booking, past start, malformed interval), so booking_apply keeps the last word.
- Migration 0134 (next after `main`'s 0133); 1B2 also holds 0134 on its branch, so whichever lands second renumbers.
- No reader rung, no table, no grant beyond EXECUTE on the new read to `north_star_runtime`; `expectedTableCount` unchanged.

## Controls (`test/evidence/BOOKING-START-GUARD-1.expected-red.json`, 2)
- `booking-start-guard-db-refusal` (claim 1): the trigger's condition `AND false`; a direct write moves the start — "Missing expected rejection: a direct write moved the start of a handed-over booking".
- `booking-start-guard-executor-refusal` (claim 2): the executor's refusal off; the database still refuses, unnamed — "the refusal does not name the hand-over".
- CLASSIFIED 636 → 637 (one migration-targeted control).

## Gates

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/booking-start-guard.test.ts` (3 tests, ~5 min with the fake-docker shim; CI shard 74).
2. `node --import tsx --test --test-name-pattern="hand-over" test/unit/booking-slot-ui.test.ts`: the sentence.
3. In the app (BOOKING-SLOT-2 steps 2-4): hold and confirm a unit, Hand over, then ask the assistant to change its hours to start an hour later: refused, naming the hand-over time. Ask to end it two hours later: accepted.
