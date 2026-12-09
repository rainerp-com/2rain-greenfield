# BOOKING-START-GUARD-1 — a booking that has been handed over can no longer have its start moved

Status: FIX ROUND 1 DONE
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48358212603

Tier Critical (a migration; booking writes). Base `origin/main` `03a2edd9c` (was `37f50ee`; merged once, no conflicts); branch `packet/BOOKING-START-GUARD-1`. Owed by BOOKING-SLOT-2 ("BLOCKS the Change hours page Task"). Migration renumbered 0134 → 0137 and shard 74 → 75 by the renumber lane (after #223, #227, #229). Stops: none.

## Design (written before the fix)
- **The fact.** A booking is *handed over* once it has an unvoided use leg (latest revision of each leg; the service-use protocol's test, the same one BILLING-BINDINGS-1B2's `booking_possession_state` reads per record) or its state is `inUse`/`returned`. A class place carries no legs of its own; it follows its class claim, which is checked first and refused first. The *start* is `lower(agreed_interval)`: what the person agreed and the diary shows.
- **The guard, at the write.** A `BEFORE UPDATE` trigger on `platform.booking_commitments` raises `booking.startHandedOver` when an update changes `lower(agreed_interval)` of a handed-over row. Every writer (`booking_apply`, `booking_apply_kit`, `booking_apply_class`, the class-place mirror, a future calendar drag, a hand-written SQL fix) goes through that table, so none can bypass it. `booking_apply`'s existing handler turns a raised `booking.*` into `{refused}`, so the caller gets the code, not a fault. The end is untouched by the guard; the overlap exclusion and `booking_check_remaining` still decide whether a longer end fits.
- **Not guarded (deliberate).** Swap moves `occupied_interval`'s start to the swap instant on the new unit (occupancy, not the agreement); Return trims the occupied end; `correctActuals` moves a use leg's start — that *is* "correct the hand-over", the path the sentence sends people to.
- **The friendly check.** `BookingCapabilityExecutor` asks one trusted read, `north_star_internal.booking_start_after_handover(release, fence, operation, command, key)`, whether this Change hours would move a handed-over booking's start; if so it refuses `booking.startHandedOver` before any approval is attested, carrying `handedOverAt`. Fix round 1 (L1): it answers only where `booking_apply` would itself reach the start check (same release and fence, unreplayed key, booking on this owner record/slot/resource entity, one company, operation permission without excluded roles plus both reads, owner and booking revisions, top-level, not closed/returned); everything else, and any error, is NULL. Sentence (`packages/runtime/src/refusal-sentences.ts`, read by the page Task and the assistant): "This booking was handed over on {date}; its start can no longer change. To change when it actually went out, correct the hand-over."
- **Write paths that can move a start** (by `grep agreed_interval`, `changeInterval`, `booking_apply` over `db/migrations`, `packages`, `apps`):
  1. `north_star_internal.booking_apply` `changeInterval` (unit, pool, class claim) — reached by the executor from the page, the API, workflows, composed actions and the assistant/drafter (all via the semantic operation gateway). Guarded (trigger + executor).
  2. `north_star_internal.booking_mirror_places` (0088) copies a class claim's interval to its named places. Guarded (the claim's own update is refused first; each place row is checked too).
  3. Kit and exact-set members (`booking_apply_kit`): group commands are hold/confirm/cancel only, and `booking_apply` refuses a member's own `changeInterval` (`booking.groupOperationRequired`). Each member row is still checked on its own state by the trigger.
  4. Calendar drag/reschedule: none on `main` (no web or API path writes a booking interval except via 1). A future one is covered by the trigger.
  5. Import/replay: `recordExisting` inserts a new booking (an INSERT, never a move); receipt and source-key replays return the prior result and write nothing. `linked-step-runner` only hands over.
  6. Sweeps (`booking_sweep_due`, expire, finalize) change state and deadline, never the agreed start.

## Claims
1. The database refuses `booking.startHandedOver` when any update moves the start of a booking that has been handed over (unit, pool, class claim, class place via its claim, kit member; returned included), whichever caller writes it (P `the database refuses…`, P `fix round 1…`).
2. Change hours that would move a handed-over booking's start is refused by the executor before any approval is attested, carrying `handedOverAt`; the page Task and the assistant's failed step read the sentence naming it (P `once handed over…`, U `a moved start…`, A `BOOKING-START-GUARD-1: a refused step…`). Elsewhere `booking_apply` keeps its own reason (closed, groupOperationRequired, classPlaceOperationRequired, stale*) (P `fix round 1…`).
3. Extending or shortening the end of a handed-over booking is still accepted (kind `time` and `date`), and still refused `booking.noLongerAvailable` on overlap (P).
4. A booking not yet handed over moves its start as before (P).
5. BOOKING-SLOT-2's Change-hours-while-out test pins the refusal and an unchanged start.
6. Generic: a capability refusal with a known code and a person-facing sentence reaches the assistant as that sentence plus its details (`personFacingRefusal`).

## Fix round 1 (review `docs/execution/reviews/BOOKING-START-GUARD-1-review.md`, FIX (1))
| Item | Fix | Evidence |
|---|---|---|
| FIX 1 | Sentence table moved to `packages/runtime/src/refusal-sentences.ts`; `session.ts` `#failedStepText` hands the assistant the sentence and details for any known code | A `BOOKING-START-GUARD-1: a refused step…` red with the session change off |
| L1 a-c | Read takes release+fence+command; NULL unless booking_apply reaches the start check | P `fix round 1…`; mutants on fence, permission, revision, group/parent, closed each red |
| L2 | Accepted: only a writer skipping the executor's read sees `resourceIneligible` first | none |
| C1 | Pool, kit member (tracked by constructed row), class claim and named place | P `fix round 1…`; mutant `coalesce(parent_id,…)`→`booking_id` red |
| C2 | Constructed row: use leg, state `confirmed` → still refused | mutant `OR false` red ("a use leg alone…") |
| C3 | Read negatives: stale fence, other release, replayed key, other owner, stale revisions, end-only, malformed, unknown, other company (`scoped`), no permission (`visit-only`, `usage-only`), non-runtime role | P `fix round 1…` |
| C4 | Kind `date` end extension on a handed-over booking keeps its start | P `once handed over…` (pins existing behaviour) |
| C5 | Returned via the executor: `booking.closed`, no `handedOverAt` | P `once handed over…`; mutant red |
| C6 | Named: booking_apply answers the trigger's refusal as `{refused}` | P `fix round 1…`; control 1 now kills it too |
| C7 | Covered by FIX 1's agent test | as FIX 1 |
| W1, W3 | W1 sentence as ruled; W3 gone (returned answers `closed`) | U `a moved start…` |
| W2, W4 | W2 kept "on" per ruling; W4 in Owed | none |

## Decisions
- RED first: `82d92e48f` (build). Fix round: the agent test red with the session change off; each new P assertion red under a migration mutant (7 mutants, local).
- Guard on `lower(agreed_interval)` only: swap moves the occupied start on purpose; `correctActuals` touches legs, not the agreement.
- Trigger named `booking_guard_already_handed_over` so it fires before `booking_guard_fixed_unit`.
- Booking-scoped trusted read beside 1B2's per-record `booking_possession_state`; nothing duplicated. The executor runs both before approval.
- The assistant cannot plan Change hours today (nested `interval`, BOOKING-SLOT-1's assistant test), so its path is tested at the session's failed-step text.
- No reader rung, no table, no grant beyond EXECUTE on the read to `north_star_runtime`.

## Controls (`test/evidence/BOOKING-START-GUARD-1.expected-red.json`, 2)
- `booking-start-guard-db-refusal` (claim 1): trigger `AND false` — "Missing expected rejection: a direct write moved the start…" and "booking_apply did not answer the trigger refusal as a refused result".
- `booking-start-guard-executor-refusal` (claim 2): executor refusal off — "the refusal does not name the hand-over".

## Gates
- Full CI on `1d4921935`: the run on line 4, verified with `gh run view --json conclusion`.
- Controls (evidence.yml controls mode on `1d4921935`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48358218083. Snapshots mode on `2068f8098` (same migrations): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48356153196, both IDENTICAL. Controls: both killed as declared, restored green.
- Local (Node 22.22.2, PostgreSQL 16 via a fake-docker shim): P file 4/4; agent test; typecheck, `tsc -p tsconfig.build.json`, eslint, prettier clean; `test:unit` 1354/1355, the one red the tree-frozen control (uncommitted tree).

## Owed
- The Change hours page Task (BOOKING-SLOT-2 Owed): an end-only change must resubmit the exact start as kind `time`; a kind `now` start or a minute-rounded start is a moved start and is refused once handed over (W4).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/booking-start-guard.test.ts` (4 tests; CI shard 75).
2. `node --import tsx --test --test-name-pattern="hand-over" test/unit/booking-slot-ui.test.ts`: the sentence.
3. `node --import tsx --test --test-name-pattern="BOOKING-START-GUARD" test/agent/business-map.test.ts`: the assistant's failed step carries the sentence and the hand-over time.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOOKING-START-GUARD-1","base":"44dbde5aac3737b39655eb793a101ebab41fe69c","head":"1d4921935683a16f66a354b745ada569642cd3bb","changedPaths":["apps/web/src/booking-task.ts","db/migrations/0137_booking_start_guard.sql","db/schema.snapshot.json","packages/operations-agent/src/session.ts","packages/postgres-provider/src/booking-capability-executor.ts","packages/runtime/src/refusal-sentences.ts","test/agent/business-map.test.ts","test/evidence/BOOKING-START-GUARD-1.expected-red.json","test/postgres/booking-start-guard.test.ts","test/unit/booking-slot-ui.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/booking-capability-executor.ts","name":"refuseHandedOverStart"},{"path":"packages/runtime/src/refusal-sentences.ts","name":"personFacingRefusal"},{"path":"packages/runtime/src/refusal-sentences.ts","name":"bookingHandedOverAt"}]}
```
