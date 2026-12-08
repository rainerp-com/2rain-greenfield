# UNIT-DOWN-1 — a unit in repair cannot be booked, and is bookable again when the repair is done

Status: STOPPED (STOP c: migration 0132 leaves a gap at 0131; see Stops)
CI tier: none, blocked: every PostgreSQL suite refuses a non-contiguous migration stream

Tier Critical (booking availability, `db/migrations/**`). Base `origin/main` `4588d4711`; branch `packet/UNIT-DOWN-1`, no PR. Design `docs/design-notes/UNIT-DOWN.md` (AMENDED, on `packet/UNIT-DOWN-DESIGN`) §5.1 and the slice-1 row; reads `UNIT-DOWN-design-read.md`, `UNIT-DOWN-design-confirm.md` (N4, W1-W3 in this charter). Migration `0132_booking_member_blocks.sql` (as chartered; 0131 is BILLING-BINDINGS-1B2's). Shard postgres-66 (65 reserved). No reader rung.

## Claims
1. A unit's lifecycle state is offered as its status (G1): "Equipment can't be booked while it is In repair". The block compiles because v5+ materializes the state as a required enum with its states as the domain (`normalize.ts:2806`), so the compiler's rule needs no new branch (U).
2. Applying a unit block adds the field to every availability read of the unit that lacks it (G2, `growAvailability`), so a lifecycle or a field added after the role works. Replay reproduces the bytes (U).
3. An optional choice field is refused with its cause: "{Field} can be left empty, so it cannot decide whether {Unit} is down. Make it required, or use {Unit}'s status." (G3, U).
4. A class member is blocked through its class (G4, OR-1): `booking.class/v1` carries `memberBlocks`, written on one class operation, no availability query minted. The compiler requires the member's Q0 get (the grant that protects its status) to select the field, and every carrier for one entity to agree (U, control `unit-down-member-read-grant`). The status is used only inside the solver; slice 1 shows nothing new (W2).
5. Removing the class or role that carries a block is refused: "The booking of {Class} carries the rule that blocks {Unit}. Remove that rule first, then remove the booking." (W3, C11; first commit, U).
6. A unit moved to In repair by a person-confirmed move refuses Hold and Confirm (`booking.resourceBlocked`), keeps its confirmed booking, which availability reports as `blocked` + `conflict`, and is bookable again after the move back. A replayed move (same key) moves nothing, before or after the repair (P `unit-down`).
7. A down class member is never auto-picked or assigned, and is bookable again when ready; marking down twice then ready once leaves it bookable (P, control `unit-down-member-operand`).
8. A company-owned status is read in the diary's company (N4): another company's record with the same ID never blocks or frees this company's unit (P, control `unit-down-company-read`). The record-ID-only evaluator and its two wrappers are dropped; all six callers pass the company.

## Decisions
- Main moved since the design: S12b (named slot + required Status) already landed in BOOKING-SLOT-2, so R1, R3 and G5 need nothing; R2, R4, R5 still held at `0090:4-55`, `booking-rules.ts:176-195`, `apply/lifecycle.ts:503-507`.
- "Refusal names the repair record" in slice 1 is the unit and its state ("U-3 is marked unavailable"); naming a separate repair record type is slice 2's driver (§6), not built.
- No reader rung: `memberBlocks` counts as a resource block (floor 22, activation trigger widened); an older reader strict-parses `booking.class/v1` and refuses the key loudly.
- The availability gate also opens for `memberBlocks`; its answer shape is unchanged, so no query rung.
- A member type also booked by named record keeps the unit rule, which the solver already reads; it is not offered twice.
- `booking_window_blocked` keeps its signature and delegates to the company-aware evaluator.
- A NULL diary company reads `legal_entity_id IS NULL` (fixture shared rows), never "any company".

## Controls (`test/evidence/UNIT-DOWN-1.expected-red.json`, 3)
`unit-down-member-operand` (P), `unit-down-company-read` (P), `unit-down-member-read-grant` (U, reproduced locally: killed with its message and restored). The two P controls are owed on CI.

## Gates
- Local: typecheck, eslint, prettier clean; `test/unit/unit-down.test.ts` 6/6; `test:unit` 1156/1170: all 14 reds are `git show 9853af4f7` on this shallow clone (`fatal: path ... not in` that commit), none touches this change; `check-expected-red.sh` validates.
- CI: not dispatched for the final gate; see Stops.

## Stops
STOP (c). `loadMigrations` (`packages/postgres-provider/src/migrations.ts:243-249`) and `expectedMigrationNames` (`test/helpers/migration-list.ts`) refuse a gap, and main ends at 0130. The charter gives this packet 0132 and reserves 0131 for BILLING-BINDINGS-1B2, whose branch has no migration yet. Renaming to 0131 (build mode renumbers at merge) was refused in this run. Unblock: allow 0131 on this branch, or land 1B2's 0131 on main and this branch merges main. Then: full CI and evidence on the final SHA, Status BUILT.

## Test it yourself
1. `node --import tsx --test test/unit/unit-down.test.ts` (6 tests, about 1 min).
2. `corepack pnpm dev`, open Customize. Make "Equipment" (Name) and "Rental order" (Name), one company. Ask: "Each rental order books one equipment unit." Activate.
3. Ask: "Equipment has a lifecycle Ready, In repair; Send to repair moves Ready to In repair, Repair done moves it back." Then: "Equipment in repair can't be booked." The preview says it blocks new bookings while it is “In repair” and each move is confirmed by a person. Activate.
4. Hold a unit on an order and Confirm. Open the unit, Send to repair, confirm. Holding it on another order says it is marked unavailable; the first booking is still there.
5. Repair done, confirm. Hold succeeds.
6. With Docker: `node --import tsx --test test/postgres/unit-down.test.ts test/postgres/unit-down-members.test.ts`.

## Owed
- Full CI and the two P controls on CI (blocked above).
- Slice 2 (drivers, N2, N3, W4, W5) and slice 3 (refuse, N1, W6) are not built.
- The picker's "Down" label needs the picker (UI design's later slice).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIT-DOWN-1","base":"4588d471175cd6ef401f51ad62a2ecc0edba4841","head":"ad39a523b071c926e0fc14f2ff642b945dcd8b23","changedPaths":[".github/workflows/ci.yml","db/migrations/0132_booking_member_blocks.sql","package.json","packages/canonical-model/src/booking-binding-schema.ts","packages/canonical-model/src/booking.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/booking-rules.ts","packages/customization/src/booking-slot.ts","packages/customization/src/render.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/UNIT-DOWN-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/unit-down-members.test.ts","test/postgres/unit-down.test.ts","test/unit/unit-down.test.ts"],"symbols":[{"path":"packages/customization/src/booking-rules.ts","name":"lifecycleStateField"},{"path":"packages/customization/src/booking-slot.ts","name":"bookingAvailabilitySelectionId"}]}
```
