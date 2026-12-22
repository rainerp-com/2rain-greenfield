# BOOKING-EDGES-1 — A booking follows its order in plain sight, says what is not free, and a unit two records hold waits for both

Status: BUILT (gates green in lane at 2adf695ab; review round 1 says REVISE and is being fixed; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BOOKING-EDGES-1` from `packet/BATCH-253`, with `claude/older-controls-254` and `packet/THREE-IN-ONE-1`. Critical by path: migration 0237 (provisional). No permission, grant, table, Customize change kind, AI exception or dependency added.

**Open from review round 1 (`claude/review-BOOKING-EDGES-1`); until they are fixed the claims below are too wide:**
- B1: a rule on a move made BEFORE its linked step can leave a unit that nobody can bring back (claim 1).
- B2: two holders with different blocked stages: one can never let go (claim 1).
- B3: dates that become empty or reversed after booking are not said on the page (claim 3).
- B4: a warning is not shown when the assistant makes the move (claim 2).

## Start
- **Exists, reused:** linked steps between moves; "Rule on an action" (`guardMove`), which only refuses, also when nothing is linked; blocked states of a bookable type; the availability read; the `addBookingSlotTasks` setting of a role; the read of an owner's open bookings (0205).
- **Missing:** nobody asked who else holds a unit; a rule could not warn, pass an empty link or look at bookings; Hold asked for the hours again; the list offered every unit; a billed line showed the agreed start.
- **Built:** two existing change kinds widened (`guardMove`, `addBookingSlotTasks`), in the form and for the assistant; the rest needs no setting.

## Claims
1. **Both let go.** A record between its "take in" and "give back" moves holds the record it links to. While another holds it, one record's step finishes that record only, and the unit's own move by hand is refused, under the row lock, on every route. The holder is named only to a person who may read it. A type with no "give back" move never holds.
2. **N8.** Per action the owner chooses refuse or warn, on (a) the linked record's stage, where a record that links to none is not affected, or (b) this record's own bookings (held, confirmed, out). Refusing is the state writer's, in the move's transaction. A warning stands on the confirmation, also when the move is made by another record's linked step.
3. **N3.** The owner names two date-and-time fields of the booking record. Hold starts from them; other hours are compared in the review; a later change of the dates is said on the page with both. No booking is moved.
4. **N7.** The list separates what is not free for the hours shown, with the reason, as the engine answers it. Chosen all the same, the review says it will be refused, and the engine refuses it.
5. **N5.** The review of Generate charges shows hand-over and return, with the agreed time beside them where they differ. The amount is untouched.
6. **C1.** No two boxes of the role screen read the same. **C2.** A used code: `"SKU" already has this value on another record, which may be archived. Enter a different one.`, beside the field.

## Rental-day gaps
| Gap | State | Shown by |
|---|---|---|
| N3, N7, N8, C2, the two-job unit | closed | `three-in-one-service` (clicked) and the three `booking-edges-*` files |
| N5 | closed in the review of Generate charges; **not** on the invoice line itself | `three-in-one-rental` (clicked), `billing-binding-possession` |
| C1 | closed | `three-in-one-setup` (unit, the function the screen calls) |

## Left, listed
- The invoice line stores no period text. RATE-CARD-1 writes a reason there; the period belongs in the same field after the join.
- The page has no "Change hours" button: to follow new dates a person cancels and holds again.
- A date without a time cannot be a booking's start or end.
- A warning is worked out when the confirmation is shown; a booking made between that and Confirm is not warned of. Choose refuse where that matters.
- A unit sent in by hand is held by nobody: the last record to let go frees it.
- A rule on an action can be added, not removed (as before).
- More than 160 units, or a person without the availability read: the page says it could not check which are free; the engine still refuses.
- A unit booked for hire still looks like free stock to a sale, and one order carries one hand-over (THREE-IN-ONE-1 review): not in this brief.

## Join notes
- Migration 0237 replaces 0205's `booking_move_open` body (same name, arguments and grants; `open` and `named` unchanged, `booked` added). Two CANCEL-EFFECTS-1 controls now point at 0237. `db/schema.snapshot.json`: that one definition.
- Reader rungs 145 (surface, `periodFrom`) and 147 (operation, `conditions`) are provisional; RATE-CARD-1 also claims 145. Shards 221 to 229 are provisional.
- RATE-CARD-1 edits the same rows of `ChargesPreviewed`: keep its reason column and this packet's From/To words.
- THREE-IN-ONE-1 is being revised: its rows N3, N5, N7, N8, C1, C2 are marked here; its fleet journey now reads the list's own words.
- Edited outside the topic, kept small: `staff-role-selection.ts` (words), `billing-quote.ts` and `billing-generate.ts` (words).

## Controls (`test/evidence/BOOKING-EDGES-1.expected-red.json`; 9/9 red for the declared reason and restored in the sandbox)
`be-hold-of-another-record-forgotten`, `be-hold-only-on-the-step`, `be-guard-only-on-the-page`, `be-booking-named-to-a-stranger`, `be-taken-named-to-a-stranger`, `be-blocked-offered-as-free`, `be-booking-differs-without-a-word`, `be-other-hours-without-a-word`, `be-wording-changes-the-amount`. Re-pointed because their lines moved, same meaning, 4/4 red and restored here too: `cancel-effects-hold-ignored`, `cancel-effects-line-booking-ignored`, `bl2-revoked-grant-read`, `board-hides-held-money`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium; at 2adf695ab, before `packet/BATCH-254` was merged: nothing was run on the merged tree, nor the production build gate)
- PostgreSQL, 0 failed: new `booking-edges-holds` 4, `-moves` 4, `-hold` 2, `three-in-one-service` 1 (240 s beside other jobs); extended `three-in-one-fleet` 1 (287 s beside others), `-rental` 1 (281 s beside others), `billing-binding-possession` 16; with the changed configuration `three-in-one-repair` 1, `-distribution` 1 (252 s alone, 309 s beside others), `-together` 1 (271 s alone, 331 s beside others).
- Neighbours, 0 failed: `booking-slot-ui` 3, `-ui-states` 6, `-ui-tasks` 4, `booking-times` 5, `unit-down` 1, `guard-move` 7, `x3-guarded-moves` 9, `linked-step-move` 14, `-move-controls` 4, `linked-move-approval` 7, `cancel-effects` 6, `-lines` 4, `builtin-links-2` 6, `board-held-money` 1, `party-runtime` 2, `owner-clicks-rental` 1, `customer-price-form` 15. They ran once, most of them before the last small changes (the review of a unit that is not free, the place of `billed-period.ts`).
- Unit, all 282 files: green, after five files were run again (three compile tests passed their 90 s limit only once the machine was less busy: 89.1 s on the starting commit and 89.7 s here, side by side; two needed a fix or a committed tree).
- Architecture, whole suite: 398 of 404 after one fix; the six reds are the known ones that need a real docker or a non-root user.
- `tsc` (5120 MB), eslint, prettier, `regen-shared --check`, expected-red `validate` (5095 entries): clean.
- **Not verified:** full CI and hosted runners; the two new forms sent, approved and published by clicks (form, assistant and compile are tested; the journeys install the result); a blocked class member's hold; warnings on a board card.
- `three-in-one-together` compared two rows its list does not order, and failed two of three runs here; it now compares them sorted.

## Test it yourself
1. Customize, on the type that is booked, "Rule on an action: ... while it is booked": choose the action and Refuse or Warn. On the type that books, "Hours of ...": choose its start and end dates. Send, approve, wait for Live.
2. Take one unit into two jobs; let the first go. It says which job still holds the unit, and the unit stays in repair until the second lets go.
3. On an order press Hold: the hours are filled in and the list says which units are not free. Book one, then change the order's end date: the page shows both.
4. Or run it (about 4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/three-in-one-service.test.ts`.

## Decisions
- When one of two holders finishes, its own move goes ahead and only the unit stays: refusing it would leave neither able to let go.
- The hold is read from the two linked steps and the blocked states the owner already chose, so nothing new is configured.
- A rule on an action covers every move into the same stage, except one whose own linked step brings the linked record there.
- Test helper `refused` (owner-clicks) takes out only a 422 a journey expects; every other journey stays as strict.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKING-EDGES-1", "base": "daac0dec852d240092fc3759bacb999340809228", "head": "2adf695ab5151e54462bc64a857acffe2cacebd5", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/board.ts", "apps/web/src/booking-task.ts", "apps/web/src/customize-screen.ts", "apps/web/src/linked-step-review.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/validation-refusal.ts", "db/migrations/0231_booking_booked_record.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/billed-period.ts", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/linked-step.ts", "packages/canonical-model/src/move-condition.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-composition.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/booking-slot-period.ts", "packages/customization/src/booking-slot.ts", "packages/customization/src/change-member.ts", "packages/customization/src/guard-move.ts", "packages/customization/src/index.ts", "packages/customization/src/render.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/postgres-provider/src/booking-availability.ts", "packages/postgres-provider/src/linked-step-runner.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-conditions.ts", "packages/postgres-provider/src/record-holds.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-EDGES-1.expected-red.json", "test/evidence/BUILTIN-LINKS-2.expected-red.json", "test/evidence/CANCEL-EFFECTS-1.expected-red.json", "test/evidence/OWNER-DEPOSIT-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/BOOKING-EDGES-1.json", "test/helpers/booking-edges-world.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/billing-binding-possession.test.ts", "test/postgres/booking-edges-hold.test.ts", "test/postgres/booking-edges-holds.test.ts", "test/postgres/booking-edges-moves.test.ts", "test/postgres/three-in-one-fleet.test.ts", "test/postgres/three-in-one-rental.test.ts", "test/postgres/three-in-one-service.test.ts", "test/postgres/three-in-one-together.test.ts", "test/unit/booking-edges.test.ts", "test/unit/customization-booking-slot.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/record-holds.ts", "name": "holdersOfMove"}, {"path": "packages/postgres-provider/src/move-conditions.ts", "name": "unmetConditions"}, {"path": "packages/customization/src/booking-slot-period.ts", "name": "slotPeriodTargets"}, {"path": "apps/web/src/booking-task.ts", "name": "notAvailable"}]}
```
