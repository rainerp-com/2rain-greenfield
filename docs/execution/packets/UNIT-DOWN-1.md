# UNIT-DOWN-1 — a unit in repair cannot be booked, and is bookable again when the repair is done

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48120238402

Tier Critical (booking availability, `db/migrations/**`). Base `origin/main` `4588d4711`; branch `packet/UNIT-DOWN-1`, no PR. Design `docs/design-notes/UNIT-DOWN.md` (AMENDED; copied here with its reads from `packet/UNIT-DOWN-DESIGN`) §5.1 and the slice-1 row; reads `UNIT-DOWN-design-read.md`, `UNIT-DOWN-design-confirm.md` (N4, W1-W3 in this charter). Migration `0131_booking_member_blocks.sql` (orchestrator ruling 2026-12-08; chartered as 0132). Shard postgres-66 (65 reserved). No reader rung.

## Claims
1. A unit's lifecycle state is offered as its status (G1): "Equipment can't be booked while it is In repair". The block compiles because v5+ materializes the state as a required enum with its states as the domain (`normalize.ts:2806`), so the compiler's rule needs no new branch (U).
2. Applying a unit block adds the field to every availability read of the unit that lacks it (G2, `growAvailability`), so a lifecycle or a field added after the role works. Replay reproduces the bytes (U).
3. An optional choice field is refused with its cause: "{Field} can be left empty, so it cannot decide whether {Unit} is down. Make it required, or use {Unit}'s status." (G3, U).
4. A class member is blocked through its class (G4, OR-1): `booking.class/v1` carries `memberBlocks`, written on one class operation, no availability query minted. The compiler requires the member's Q0 get (the grant that protects its status) to select the field, and every carrier for one entity to agree (U, control `unit-down-member-read-grant`). The status is used only inside the solver; slice 1 shows nothing new (W2).
5. Removing the class or role that carries a block is refused: "The booking of {Class} carries the rule that blocks {Unit}. Remove that rule first, then remove the booking." (W3, C11; first commit, U).
6. A unit moved to In repair by a person-confirmed move refuses Hold and Confirm (`booking.resourceBlocked`), keeps its confirmed booking, which availability reports as `blocked` + `conflict`, and is bookable again after the move back. A replayed move (same key) moves nothing, before or after the repair (P `unit-down`).
7. A down class member is never auto-picked or assigned, and is bookable again when ready; marking down twice then ready once leaves it bookable (P, control `unit-down-member-operand`).
8. Once a unit has a diary, its company-owned status is read in the diary's company (N4): another company's record with the same ID never blocks or frees this company's unit (P, control `unit-down-company-read`). The record-ID-only evaluator and its two wrappers are dropped; all six callers pass the company. Not claimed: which company's record an as-yet-unregistered ID names (`booking_endpoint` looks up by ID alone; see Owed).

## Decisions
- Main moved since the design: S12b (named slot + required Status) already landed in BOOKING-SLOT-2, so R1, R3 and G5 need nothing; R2, R4, R5 still held at `0090:4-55`, `booking-rules.ts:176-195`, `apply/lifecycle.ts:503-507`.
- "Refusal names the repair record" in slice 1 is the unit and its state ("U-3 is marked unavailable"); naming a separate repair record type is slice 2's driver (§6), not built.
- No reader rung: `memberBlocks` counts as a resource block (floor 22, activation trigger widened); an older reader strict-parses `booking.class/v1` and refuses the key loudly.
- The availability gate also opens for `memberBlocks`; its answer shape is unchanged, so no query rung.
- A member type also booked by named record keeps the unit rule, which the solver already reads; it is not offered twice.
- `booking_window_blocked` keeps its signature and delegates to the company-aware evaluator.
- A NULL diary company reads `legal_entity_id IS NULL` (fixture shared rows), never "any company".
- 0131 replaces three live bodies, so 15 older controls (BOOKING-2, G19, X17, X20) now mutate them there; X17's company-scope mutation drops `companyOwned`. All 18 changed controls kill on CI.
- Resume fixes: `END IF` off a line start (the loader read it as transaction control); the company-read scenario used unseeded resources 80/81 (now 73/74); a random test UUID tripped gitleaks repo-wide (low-entropy literal, `.gitleaksignore` fingerprint for 4ce7e841a).

## Controls (`test/evidence/UNIT-DOWN-1.expected-red.json`, 3)
`unit-down-member-operand` (P), `unit-down-company-read` (P), `unit-down-member-read-grant` (U, reproduced locally: killed with its message and restored). All three kill on CI (evidence run 48037339165).

## Gates
- Local: typecheck, eslint, prettier clean; `test/unit/unit-down.test.ts` 6/6; `test:unit` 1156/1170: all 14 reds are `git show 9853af4f7` on this shallow clone (`fatal: path ... not in` that commit), none touches this change; `check-expected-red.sh` validates.
- Snapshot: `db/schema.snapshot.json` from evidence `mode=snapshots` run 48032592993 (applied from its printed diff; blob `043cf971c` equals the artifact). Replay snapshot unchanged.
- CI: full green at `981de2559` (run 48037333256), shard postgres-66 included; controls run 48037339165, 18/18.

## Stops
Resolved (history): STOP (c), a gap at 0131 because the charter gave this packet 0132. Orchestrator ruling 2026-12-08: UNIT-DOWN-1 takes 0131; BILLING-BINDINGS-1B2 renumbers if it ever needs a migration.

## Integration
Merged `origin/main` (PR #216, CI quality split) into the branch; one `.gitleaksignore` conflict (same fingerprint, main's comment kept). Migration and schema snapshot unchanged by the merge, so `CLASSIFIED = 612` stands. Review `reviews/UNIT-DOWN-1-review.md`: MERGE; N1, N2, N4 (class case), N6 fixed here; N3, N5 and role removal in Owed. Local: typecheck, eslint, prettier clean; `test:unit` 1254/1254. CI full green at `352b79cf1` (run 48120238402); controls run 48120283499 green.

## Test it yourself
1. `node --import tsx --test test/unit/unit-down.test.ts` (6 tests, about 1 min).
2. `corepack pnpm dev`, open Customize. Make "Equipment" (Name) and "Rental order" (Name), one company. Ask: "Each rental order books one equipment unit." Activate.
3. Ask: "Equipment has a lifecycle Ready, In repair; Send to repair moves Ready to In repair, Repair done moves it back." Then: "Equipment in repair can't be booked." The preview says it blocks new bookings while it is “In repair” and each move is confirmed by a person. Activate.
4. Hold a unit on an order and Confirm. Open the unit, Send to repair, confirm. Holding it on another order says it is marked unavailable; the first booking is still there.
5. Repair done, confirm. Hold succeeds.
6. With Docker: `node --import tsx --test test/postgres/unit-down.test.ts test/postgres/unit-down-members.test.ts`.

## Owed
- Slice 2 (drivers, N2, N3, W4, W5) and slice 3 (refuse, N1, W6) are not built.
- A class member that goes down after it was assigned keeps its place; the first sign is a refused Confirm or hand-over, because no class availability query is minted (N1; design §8.5-8.6, D2 "flag"). Tested in postgres `unit-down-members`; showing it is slice 2.
- `booking_endpoint` (0050) resolves an unregistered record ID by ID alone, taking the first row; availability for two companies' same-ID unregistered units can show either's status (display only; the hold refuses on company mismatch). Separate packet (review N2).
- Compiler invariant "blocking field is a stored enum column" (`compiler.ts:2864`) covers `resourceBlocks` only; member blocks fail closed (review N3).
- Retiring a unit block leaves the availability selection G2 grew, under the availability grant (review N5).
- Role removal while a block is carried is not tested; only class removal is (review N4, the guard keys on the anchor operation).
- The picker's "Down" label needs the picker (UI design's later slice).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIT-DOWN-1","base":"4588d471175cd6ef401f51ad62a2ecc0edba4841","head":"352b79cf1a6babf2eccdd679fcc1685b20aadb09","changedPaths":[".github/workflows/ci.yml",".gitleaksignore","db/migrations/0131_booking_member_blocks.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/booking-binding-schema.ts","packages/canonical-model/src/booking.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/booking-rules.ts","packages/customization/src/booking-slot.ts","packages/customization/src/render.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/BOOKING-2.expected-red.json","test/evidence/G19-CLASS-RESERVATION.expected-red.json","test/evidence/UNIT-DOWN-1.expected-red.json","test/evidence/X17-DISPATCH-S1.expected-red.json","test/evidence/X20-RESOURCE-BLOCKED.expected-red.json","test/fixtures/g2/language-conformance/decisions/UNIT-DOWN-1.json","test/helpers/reachability-producers.ts","test/postgres/unit-down-members.test.ts","test/postgres/unit-down.test.ts","test/unit/unit-down.test.ts"],"symbols":[{"path":"packages/customization/src/booking-rules.ts","name":"lifecycleStateField"},{"path":"packages/customization/src/booking-slot.ts","name":"bookingAvailabilitySelectionId"}]}
```
