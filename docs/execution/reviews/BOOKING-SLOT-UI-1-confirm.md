FIX (record only, one item). All five items of the first review are fixed and no new harm was found in 54ebf950f. The code can merge as it is; the record-claim block cannot pass the record gate.

1. docs/execution/packets/BOOKING-SLOT-UI-1.md, the record-claim block (last block of the file): the declared head carries no `Packet:` trailer and is no longer the last executable commit.
   - Scenario: the integrator runs `pnpm preflight` (scripts/preflight.mjs:199 runs scripts/check-records.sh). test/architecture/record-claim-fidelity.ts:418-428 reads the declared head's commit message and requires one `Packet: BOOKING-SLOT-UI-1` line. The declared head 299035f2c has only Co-Authored-By and Claude-Session lines, so the check answers RECORD_CLAIM_RANGE_UNOWNED ("its declared head carries no single `Packet:` trailer") and stops before it compares any path. No commit of this packet that I read carries the trailer (299035f2c, 4107eb249, 4fa424740, 54ebf950f, 35fb77702).
   - The rule: .agents/skills/mission-cadence/SKILL.md:50-53 (head is "the last executable commit, which carries a `Packet:` trailer"; "`scripts/check-records.sh` must be green") and .agents/skills/git-workflow/SKILL.md:21-22.
   - The fix round made it staler: 54ebf950f is now the last executable commit, and its new file test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json is not in changedPaths.
   - Why CI did not catch it: check-records.sh is run by preflight only; no workflow calls it. The record's Gates line lists the local checks and check-records is not among them. This was already true at b14cc89d8; the first review missed it.
   - Fix: one record commit that carries `Packet: BOOKING-SLOT-UI-1`, with the block's head set to a commit that carries the trailer and changedPaths extended by the fixture path. BILLING-BINDINGS-1A did it this way: its declared head 71981e611 is its fix-round record commit, with the trailer. Then run check-records.sh and name it under Gates.
   - Not run by me: I read the gate, I did not execute it.

Packet BOOKING-SLOT-UI-1, tip 35fb77702 (origin/packet/BOOKING-SLOT-UI-1), fix commit 54ebf950f, base 79fdcdac3.
Method: read-only. git archive of the tip into /tmp/claude-1000/mythos-work/booking-confirm, read there; git show for the two commits since the first review (54ebf950f: 5 files; 35fb77702: the record only). Nothing was run locally: no tests, no pnpm, no record gate. The two CI runs in the record were opened with gh (results below); both are on 54ebf950f. I could not list runs for the tip 35fb77702 (the listing command was not permitted), so whether CI ran on the record commit is not known. The golden digest was not regenerated.

ITEMS OF THE FIRST REVIEW

1. S9 reaches the page: FIXED.
   - Test `a person who cannot read the unit gets a refusal at Confirm and no confirm button` (test/postgres/booking-slot-ui-tasks.test.ts:329-371) posts through taskDriver, which calls submitCompositionAction (test/helpers/booking-slot-ui-world.ts:156-166), the same path the other Task tests use. It does not call bookingReview() itself.
   - It revokes the Equipment read after the hold, keeps the bookings read and the Confirm permission, opens Confirm and posts taskStage=prepare. Confirm is still offered because the live state is readable; only the unit's title is missing.
   - Control `booking-review-refusal-reaches-the-page` mutates apps/web/src/surface-composition.ts:3107 (`if (!error && reviewedBooking && 'refusal' in reviewedBooking)` to `false &&`). The original string occurs once in the file, at :3107, inside the 3107-3111 block.
   - With the mutation the code falls into the `if (!error)` branch at :3112 and renders an ordinary review with no unit line. It does not throw. The only other place that prints data-booking-refusal is :3409, which needs a refused operation at confirm and is not reached by a prepare. So the first assertion fails with the declared text "a booking was offered for confirmation without its unit".
   - CI: evidence run 47692524451 at 54ebf950f, "killed with the declared reason ... restored green" for this control.

2. v1 replay pinned: FIXED, with one limit on what I could check.
   - Fixture test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json holds a four-patch chain and a sha256. The test (test/unit/booking-slot-ui.test.ts:352-379) applies the chain on the tip, hashes the whole authored package with sorted keys and compares.
   - The slot patch is a real v1 patch: its choices have no taskIds and no bookings, and apply recomputes slotRevision under the 'booking.slot/v1' domain and refuses a mismatch (packages/customization/src/booking-slot.ts:201-203, :673). A hand-edited fixture would not apply.
   - The chain is applied on apps/web/release/app.authored.json. No commit between 79fdcdac3 and the tip touches apps/web/release (git log over that path is empty), so the same input is hashed on base and tip.
   - Not reproduced: that the digest was generated on base. I could not run base code. It is consistent by reading, and the unit suite is green on 54ebf950f (full run 47692502152).
   - The record's claim 3 now says "replays to the digest generated on base 79fdcdac3", which is exactly what the test shows.

3. One role per Task: FIXED.
   - packages/canonical-model/src/surface-composition.ts:683-709 collects the slot of every booking value in the Task's conditions and step bindings and refuses when there is more than one, when the first step's operation has no booking slot, or when that slot is not the one named. Refusal: "a Task reads the bookings of one role, the role its first step books". Plain enough.
   - The property name is right: operation.booking.slotId is the same field bookingSlotDeclared reads typed at :536, and the commitment binding carries it (booking-binding-schema.ts:44-48).
   - Unit test `a Task whose booking values name two roles, or not the role of its first step, is refused` (test/unit/booking-slot-ui.test.ts:241-297) covers both shapes on a two-role page and matches the refusal text. The unmutated one-role page is validated at :224. For the two-role page the evidence is the control itself: under the mutation nothing throws, so the other five Tasks of that page pass the rule.
   - Control `booking-task-reads-one-role` (`size > 1` to `size > 99`): on the mixed model the first step's role is still in the set and both slots are declared, so nothing else throws; the test fails on "a Task that books one role while reading another was accepted". CI: same evidence run, killed as declared and restored.
   - Every Task Customize writes passes: writeBookingTasks uses one slotId for conditions and bindings, and each step's operation is that role's own (booking-slot.ts:1034-1126).

4. Owed sentence: PRESENT VERBATIM.
   docs/execution/packets/BOOKING-SLOT-UI-1.md, first line under Owed: "Until slice 3, booking is offered in every state of the owner; a rental setup must not go to a tenant before limitBookingStates lands." Identical to the review's sentence.

5. Wording: DONE.
   a. Controls line no longer reads eight as one; it explains that the run's "1" is one test per control.
   b. Step 4 says that with a lifecycle the Tasks sit in the Record actions menu.
   c. Decisions line says "Any page with a presentation and neither context nor progression".
   Extra, from the first review's C5 gap: the placed-button test now also renders the served page through renderSurfaceRuntimeWithData, shown before the hold and gone after. The record says honestly that the fragment-after-Task call site is still uncovered and fails closed.

NEW HARM CHECK ON 54ebf950f

- Existing Tasks refused: none. The only authored booking values in the tree are the ones booking-slot.ts:981 writes; no fixture or shipped page carries one (grep for source 'booking' in ts and json). A Task with no booking value skips the new check.
- Migration: not touched. Neither commit changes db/, .github/ or scripts/.
- Shards: by the repository's rule (sum of file estimates, test/helpers/postgres-shard-budget.ts) shard 58 is 200 + 260 = 460 s and shard 59 is 310 s, both within 480 s. See note 2 for the measured time.
- Full CI 47692502152: success, head 54ebf950f. Evidence 47692524451: success, head 54ebf950f, three controls run (the two new ones and booking-placed-button-resolves), each killed as declared and restored.

NOTES (no fix needed to merge)

1. The new compiler rule is wider than the hazard and narrower than the design note says T3 is. The orchestrator's call, since it narrows a design row.
   docs/design-notes/BOOKING-SLOT-UI.md:83 gives T3's generic use as "conditions and steps of any Task on a booking owner (e.g. "Sign contract" can require a confirmed unit)". surface-composition.ts:700-708 now refuses that Task, because its first step is not a booking operation. It also refuses one Task gated on two roles (for example "Dispatch" only when van and installer are both confirmed).
   Nothing built today does this, and the rule is what the first review offered as a fix, so it is not a regression. But the hazard only exists when a step binds bookingId (apps/web/src/surface-composition.ts:2900-2904 takes a review role only then). When a later slice needs a booking-gated Task, limit the rule to Tasks whose steps bind a booking value, or amend the design note's T3 row. The record's Decisions do not mention the narrowing.

2. Shard 59 measured 474 s in the final full run, against the 310 s estimate.
   Run 47692502152, "Run PostgreSQL shard 59": four tests at 212, 91, 87 and 81 s. The earlier run (47686057381, three tests) was 257 s in total: 149, 53, 52. So the three old tests ran about 1.5 times slower in this run, which is within the runner variation the estimates file describes (up to 1.7), and the new test would then be about 50 s on a normal runner (my inference from that ratio, not a measurement). The estimate of 310 s is plausible and the budget rule passes; the shard is a single file, held to the 1100 s ceiling. One measured run is close to 480 s, so re-measure on the next full run. Shard 58 measured 449 s in the same run.

3. Small.
   - The control on item 3 guards only the "more than one role" arm. The "not the first step's role" arm has a unit assertion and no control.
   - The record's Controls line says 10 and names 8; the two new names are in the fix-round table. The Decisions line still says shard 59 is "290 s; first run 279 s"; the footer says 310. Both can ride in the record commit of FIX 1.
