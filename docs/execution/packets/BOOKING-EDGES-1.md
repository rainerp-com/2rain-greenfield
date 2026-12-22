# BOOKING-EDGES-1 — A booking follows its order in plain sight, says what is not free, and a unit two records hold waits for both

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BOOKING-EDGES-1` from `packet/BATCH-253`, with `claude/older-controls-254`, `packet/THREE-IN-ONE-1` (daac0dec8) and, in round 1, `packet/BATCH-254` (165de04eb). Critical by path: migration 0237 (provisional). No permission, grant, table, Customize change kind, AI exception or dependency added.

## Start
- **Exists, reused:** linked steps between moves; "Rule on an action" (`guardMove`), which only refused; blocked states of a bookable type; the availability read; `addBookingSlotTasks`; the read of an owner's open bookings (0205).
- **Missing:** nobody asked who else holds a unit; a rule could not warn, pass an empty link or look at bookings; Hold asked for the hours again; the list offered every unit; a billed line showed the agreed start.
- **Built:** two existing change kinds widened, in the form and for the assistant; the rest needs no setting.

## Claims
1. **Both let go, and a unit is never stuck.** A record between its "take in" and "give back" moves holds the record it links to; one that is cancelled does not. Whoever holds it can always finish: its own hold ends, wherever the unit was moved since. While others hold it the unit stays and the page says who, to those who may read them. The last one brings it back by the move the unit's own design has from where it stands; if there is none, or only one that a person must press (an approval, values, no right), the review says so and the press by hand is open. The generic state writer refuses a press by hand while somebody holds it, under the row lock.
2. **The order of two changes decides nothing.** A rule is kept on every move into the stage; a move whose own linked step does what it asks does not wait, decided from the design as it stands. A step taken off brings the rule back, and the preview says so. A design in which two records wait for each other for good is refused when drafted and at compile, naming both changes.
3. **N8.** Per action: refuse or warn, on the linked record's stage or on this record's own bookings. Refusing is the state writer's. A warning is read before the yes on the record page, in a linked step's review, on a board, in a Task, where an approval is asked for, by the approver, and in the assistant's plan; the assistant's receipt keeps it, no AI-employee setting passes it, and one that arose after the yes stops the assistant's move. `signed` with `warn` is refused.
4. **N3.** Hold starts from the order's two dates; other hours are compared. When the dates change, become empty, half empty, turned round or unreadable, the page and the review say so with the booked hours. No booking is moved.
5. **N7.** The list separates what is not free for the hours shown, with the reason, as the engine answers it; the engine refuses it all the same.
6. **N5.** The review of Generate charges shows hand-over and return beside the agreed time. The amount is untouched.
7. **C1.** No two boxes of the role screen read the same. **C2.** A used code gets a sentence beside its field.

## Rental-day gaps
N3, N7, N8, C2 and the two-job unit: closed (`three-in-one-service`, clicked, and the `booking-edges-*` files). N5: closed in the review of Generate charges, **not** on the invoice line. C1: closed (`three-in-one-setup`).

## Left, listed
- **Routes that ask nobody, so nobody is warned:** "Save and ..." of the document editor, which makes the follow-up move at once. A workflow can only create records, so it makes no move and asks for none. Choose refuse where it matters.
- On the pages a warning is as old as the confirmation shown; a booking made between that and Confirm is not warned of. The older warning about money held is not in the assistant's plan (OWNER-DEPOSIT-1).
- The capability writers and the customer's Decide door do not ask who holds a unit; no bookable type found moves that way.
- A move added later into a stage does not carry that stage's rules. A closed stage with a "Reopen" back to repair counts as holding; a stage with a second taking move ("Resume") does not. A unit archived while held leaves its job's return refused.
- A rule that always refuses (also with nothing linked) on the giving-back move itself is refused with the way out, not adapted. A rule can be added, not removed (as before).
- The invoice line stores no period text; there is no "Change hours" button; a date without a time cannot be a booking's start or end.
- Above 160 units, for types with eligibility rules, or without the availability read, the page says it could not check; before hours are chosen only blocked units are marked.
- Plural type names read badly in sentences. A booked unit still looks like free stock to a sale, and one order carries one hand-over: not in this brief.

## Join notes
- Migration 0237 replaces 0205's `booking_move_open` body (same name, arguments, grants; `booked` added). GREEN-TAG-1 replaces it again: its migration must come after this one and carry this body.
- Reader rungs 145 (surface, `periodFrom`; RATE-CARD-1 also claims it) and 147 (operation, `conditions`), shards 221 to 230: provisional. RATE-CARD-1 edits the same rows of `ChargesPreviewed`: keep its reason column and these From/To words.
- `tio-return-wrong-cost` (THREE-IN-ONE-1) named a line batch 254 rewrote: re-pointed at the same amount.
- BOOKED-STAGES-1 renames `settleSignedTerms` to `settleEditLimits`: `guard-move.ts` calls it here.
- Outside the topic, kept small: `staff-role-selection.ts`, `billing-quote.ts`, `billing-generate.ts` (words), `session.ts` (the plan's warning).

## Controls (`test/evidence/BOOKING-EDGES-1.expected-red.json`, 25)
@@CONTROLS@@

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium)
@@GATES@@

## Test it yourself
1. Customize, on the type that is booked, "Rule on an action: ... while it is booked": choose the action and Refuse or Warn. On the type that books, "Hours of ...": choose its two dates. Send, approve, wait for Live.
2. Take one unit into two jobs; let the first go. It says which job still holds the unit; the unit comes back with the second.
3. On an order press Hold: the hours are filled in and the list says which units are not free. Book one, then empty the order's end date: the page shows it beside the booking.
4. Ask the assistant to send a booked unit to repair: its plan names the order that waits, before you say yes.
5. Or run it (about 4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/three-in-one-service.test.ts`.

## Decisions
- When one of two holders finishes, its own move goes ahead and only the unit stays. Letting go without moving the unit needs no right on the unit.
- An approver who may not make the move reads its warning if they may read the record. No right was added.
- A mutual wait is found by walking one record of each type through every order of moves; a dead end that is not mutual (a scrapped unit) stays the owner's choice.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKING-EDGES-1", "base": "daac0dec852d240092fc3759bacb999340809228", "head": "2adf695ab5151e54462bc64a857acffe2cacebd5", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/board.ts", "apps/web/src/booking-task.ts", "apps/web/src/customize-screen.ts", "apps/web/src/linked-step-review.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/validation-refusal.ts", "db/migrations/0231_booking_booked_record.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/billed-period.ts", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/linked-step.ts", "packages/canonical-model/src/move-condition.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-composition.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/booking-slot-period.ts", "packages/customization/src/booking-slot.ts", "packages/customization/src/change-member.ts", "packages/customization/src/guard-move.ts", "packages/customization/src/index.ts", "packages/customization/src/render.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/postgres-provider/src/booking-availability.ts", "packages/postgres-provider/src/linked-step-runner.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-conditions.ts", "packages/postgres-provider/src/record-holds.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-EDGES-1.expected-red.json", "test/evidence/BUILTIN-LINKS-2.expected-red.json", "test/evidence/CANCEL-EFFECTS-1.expected-red.json", "test/evidence/OWNER-DEPOSIT-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/BOOKING-EDGES-1.json", "test/helpers/booking-edges-world.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/billing-binding-possession.test.ts", "test/postgres/booking-edges-hold.test.ts", "test/postgres/booking-edges-holds.test.ts", "test/postgres/booking-edges-moves.test.ts", "test/postgres/three-in-one-fleet.test.ts", "test/postgres/three-in-one-rental.test.ts", "test/postgres/three-in-one-service.test.ts", "test/postgres/three-in-one-together.test.ts", "test/unit/booking-edges.test.ts", "test/unit/customization-booking-slot.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/record-holds.ts", "name": "holdersOfMove"}, {"path": "packages/postgres-provider/src/move-conditions.ts", "name": "unmetConditions"}, {"path": "packages/customization/src/booking-slot-period.ts", "name": "slotPeriodTargets"}, {"path": "apps/web/src/booking-task.ts", "name": "notAvailable"}]}
```
