# BOOKING-EDGES-1 — A booking follows its order in plain sight, says what is not free, and a unit two records hold waits for both

Status: PARTIAL (review round 3 is built; its last gates are running)
CI tier: pending full
Branch `packet/BOOKING-EDGES-1` from `packet/BATCH-253`, with `claude/older-controls-254`, `packet/THREE-IN-ONE-1` (daac0dec8) and `packet/BATCH-254` (round 1: 165de04eb; round 2: a7000a33c). Critical by path: migration 0237 (provisional). No permission, grant, table, Customize change kind, AI exception or dependency added.

## Start
- **Exists, reused:** linked steps between moves; "Rule on an action" (`guardMove`), which only refused; blocked states of a bookable type; the availability read; `addBookingSlotTasks`; the read of an owner's open bookings (0205).
- **Missing:** nobody asked who else holds a unit; a rule could not warn, pass an empty link or look at bookings; Hold asked for the hours again; the list offered every unit; a billed line showed the agreed start.
- **Built:** two existing change kinds widened, in the form and for the assistant; the rest needs no setting.

## When a record holds a unit (the rule, review round 3; `holdSteps` in `record-hold.ts`)
A record holds from the move that takes the unit out until the move that gives it back or passes it on. The move that brought the record to its stage decides:
- free to stopped **takes**; stopped to free **gives back**; a move without a step changes nothing; cancelling lets go.
- stopped to stopped: a record that holds nothing **takes** (a job that takes a unit out of a hire); one that holds **passes on** (to a check, a repair), unless the step is on the way to its own give-back (made ready, then out). A later step back to where the record has been (an undo, "failed again") is no such way.
- A stage after which the record never moves the unit again holds nothing.
- A stage reached both with and without the unit: the design is **refused** at Customize and at compile, naming the action to change.

## Claims
1. **Both let go, and a unit is never stuck.** Whoever holds a unit can always finish: its own hold ends, wherever the unit was moved since. While others hold it the unit stays and the page says who, to those who may read them. The last one brings it back by the move the unit's own design has from where it stands; if there is none, or only one a person must press, the review says so and the press by hand is open. The state writer refuses a press by hand while somebody holds it, under the row lock. A step that takes a unit out is refused when the unit is not where it starts; an undo also while another record holds the unit. "It is not moved" is said only of a step that gives back or passes on.
2. **The order of two changes decides nothing.** A rule is kept on every move into the stage; a move whose own linked step does what it asks does not wait, decided from the design as it stands. A step taken off brings the rule back, and the preview says so. A design in which two records wait for each other for good is refused when drafted and at compile, naming both changes.
3. **N8.** Per action: refuse or warn, on the linked record's stage or on this record's own bookings. Refusing is the state writer's. A warning is read before the yes on the record page, in a linked step's review, on a board, in a Task (also on a line's action), where an approval is asked for, by the approver, and in the assistant's plan; the assistant's receipt keeps it, no AI-employee setting passes it, and one that arose after the yes stops the assistant's move. `signed` with `warn` is refused.
4. **N3.** Hold starts from the order's two dates; other hours are compared. When the dates change, become empty, half empty, turned round or unreadable, the page and the review say so with the booked hours. No booking is moved.
5. **N7.** The list separates what is not free for the hours shown, with the reason, as the engine answers it; the engine refuses it all the same.
6. **N5.** The review of Generate charges shows hand-over and return beside the agreed time. The amount is untouched.
7. **C1.** No two boxes of the role screen read the same. **C2.** A used code gets a sentence beside its field.

## Rental-day gaps
N3, N7, N8, C2 and the two-job unit: closed (`three-in-one-service`, clicked, and the `booking-edges-*` files). N5: closed in the review of Generate charges, **not** on the invoice line. C1: closed (`three-in-one-setup`).

## Left, listed
- **Routes that ask nobody, so nobody is warned:** "Save and ..." of the document editor, which makes the follow-up move at once. A workflow can only create records, so it makes no move and asks for none. Choose refuse where it matters.
- A Task that moves a record it creates itself: the record is not there to be looked at, and the review says so.
- On the pages a warning is as old as the confirmation shown; a booking made between that and Confirm is not warned of. The older warning about money held is not in the assistant's plan (OWNER-DEPOSIT-1).
- The capability writers and the customer's Decide door do not ask who holds a unit; no bookable type found moves that way.
- A move added later into a stage does not carry that stage's rules. An undo and its linked step must come in one change (the assistant drafts such a set; the form for one action alone is refused). A design with two undos at once whose first stage can be come back to is refused although a person could tell (5 of 1,139 in the test).
- Two records may still take one unit together when the first step of each finds it already taken (two jobs on one unit, ruled in round 254); only a step that takes it *again* is refused then.
- The unit's own warning is not read where its other move runs instead of the step's, and is read although the unit stays with another holder; "a record this Task creates first" is also said of a booking or a clock. A unit archived while held leaves its job's return refused.
- A rule that always refuses (also with nothing linked) on the giving-back move itself is refused with the way out, not adapted. A rule can be added, not removed (as before).
- The invoice line stores no period text; there is no "Change hours" button; a date without a time cannot be a booking's start or end.
- Above 160 units, for types with eligibility rules, or without the availability read, the page says it could not check; before hours are chosen only blocked units are marked.
- Plural type names read badly in sentences. A booked unit still looks like free stock to a sale, and one order carries one hand-over: not in this brief.

## What changes on the day this code runs
Nothing about holds is stored, and round 3 has no migration, grant or data change: holds are read from the live design. Against main, where no record holds anything, every live record that now stands between its taking and its giving move holds its unit at once, so a press by hand on that unit is refused until it finishes. Against round 2: finished records whose return or check can be undone stop holding, and a handing-out step whose unit is elsewhere is refused. A live design that is unclear keeps running (such a stage holds, unless a step gave back on the way into it), but its next Customize change is refused until the named action is changed.

## Join notes
- Migration 0237 replaces 0205's `booking_move_open` body (same name, arguments, grants; `booked` added). GREEN-TAG-1 replaces it again: its migration must come after this one and carry this body.
- Reader rungs 145 (surface, `periodFrom`; RATE-CARD-1 also claims it) and 147 (operation, `conditions`), shards 221 to 232: provisional. On batch 256 the review names 0241, 152 and 153; `move-condition.ts` keeps 147 there without a conflict. RATE-CARD-1 edits the same rows of `ChargesPreviewed`: keep its reason column and these From/To words.
- `tio-return-wrong-cost` (THREE-IN-ONE-1) named a line batch 254 rewrote: re-pointed at the same amount.
- BOOKED-STAGES-1 renames `settleSignedTerms` to `settleEditLimits`: `guard-move.ts` calls it here.
- GREEN-TAG-1 holds this branch up to 4e435dfe6 and takes this tip (none of the hold files conflict). THREE-IN-ONE-1's `three-in-one-one-unit` part 1 turns: after job A returns, the unit stays In repair until job B lets go.
- Outside the topic, kept small: `staff-role-selection.ts`, `billing-quote.ts`, `billing-generate.ts` (words), `session.ts` (the plan's warning).

## Controls (`test/evidence/BOOKING-EDGES-1.expected-red.json`, 32)
Round 3: running.

## Gates, round 3 (Node 22.22.2, sandbox PostgreSQL 16)
- Running: the PostgreSQL files that reach a linked step or a hold, unit, architecture.

## Test it yourself
1. Customize, on the type that is booked, "Rule on an action: ... while it is booked": choose the action and Refuse or Warn. On the type that books, "Hours of ...": choose its two dates. Send, approve, wait for Live.
2. Take one unit into two jobs; let the first go. It says which job still holds the unit; the unit comes back with the second.
3. On an order press Hold: the hours are filled in and the list says which units are not free. Book one, then empty the order's end date: the page shows it beside the booking.
4. Ask the assistant to send a booked unit to repair: its plan names the order that waits, before you say yes.
5. Or run it (about 4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/three-in-one-service.test.ts`.

## Decisions
- When one of two holders finishes, its own move goes ahead and only the unit stays. Letting go without moving the unit needs no right on the unit, whether another record still holds it or no move is left.
- An approver who may not make the move reads its warning if they may read the record. No right was added.
- A finished stage reached by a plain "Write off" lets go, as before: the unit stays Out for a press by hand. With an undo after it, that design is refused.
- By hand, the unit may still go between two blocked stages while it is held: that frees nothing.
- A mutual wait is found by walking one record of each type through every order of moves; a dead end that is not mutual (a scrapped unit) stays the owner's choice.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOOKING-EDGES-1", "base": "a7000a33cf04600663333cf7f3796be203e757cd", "head": "ea295b0c4ee5e04360296295d783bf83ef975278", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/board.ts", "apps/web/src/booking-task.ts", "apps/web/src/customize-screen.ts", "apps/web/src/linked-step-review.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/validation-refusal.ts", "db/migrations/0237_booking_booked_record.sql", "db/schema.snapshot.json", "docs/execution/packets/BOOKING-EDGES-1.md", "docs/execution/packets/THREE-IN-ONE-1.md", "package.json", "packages/canonical-model/src/billed-period.ts", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/linked-step.ts", "packages/canonical-model/src/move-condition.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/record-hold.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-composition.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/documents.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply.ts", "packages/customization/src/booking-slot-period.ts", "packages/customization/src/booking-slot.ts", "packages/customization/src/change-member.ts", "packages/customization/src/guard-move.ts", "packages/customization/src/index.ts", "packages/customization/src/render.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-replay.ts", "packages/operations-agent/src/session.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/postgres-provider/src/booking-availability.ts", "packages/postgres-provider/src/linked-step-runner.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-conditions.ts", "packages/postgres-provider/src/record-holds.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-EDGES-1.expected-red.json", "test/evidence/BUILTIN-LINKS-2.expected-red.json", "test/evidence/CANCEL-EFFECTS-1.expected-red.json", "test/evidence/OWNER-DEPOSIT-1.expected-red.json", "test/evidence/THREE-IN-ONE-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/BOOKING-EDGES-1.json", "test/helpers/booking-edges-world.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/billing-binding-possession.test.ts", "test/postgres/booking-edges-back.test.ts", "test/postgres/booking-edges-check.test.ts", "test/postgres/booking-edges-hold.test.ts", "test/postgres/booking-edges-holds.test.ts", "test/postgres/booking-edges-moves.test.ts", "test/postgres/booking-edges-stages.test.ts", "test/postgres/three-in-one-distribution.test.ts", "test/postgres/three-in-one-fleet.test.ts", "test/postgres/three-in-one-rental.test.ts", "test/postgres/three-in-one-repair.test.ts", "test/postgres/three-in-one-service.test.ts", "test/postgres/three-in-one-together.test.ts", "test/unit/booking-edges-order.test.ts", "test/unit/booking-edges.test.ts", "test/unit/customization-booking-slot.test.ts", "test/unit/linked-step-move.test.ts", "test/unit/record-hold-model.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/record-holds.ts", "name": "holdersOfMove"}, {"path": "packages/postgres-provider/src/move-conditions.ts", "name": "unmetConditions"}, {"path": "packages/customization/src/booking-slot-period.ts", "name": "slotPeriodTargets"}, {"path": "apps/web/src/booking-task.ts", "name": "notAvailable"}, {"path": "packages/canonical-model/src/record-hold.ts", "name": "mutualWaitProblem"}, {"path": "packages/canonical-model/src/move-condition.ts", "name": "doneByOwnStep"}, {"path": "packages/canonical-model/src/record-hold.ts", "name": "holdSteps"}, {"path": "packages/canonical-model/src/record-hold.ts", "name": "recordHoldProblem"}, {"path": "packages/postgres-provider/src/record-holds.ts", "name": "stepHold"}]}
```
