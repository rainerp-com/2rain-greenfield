VERDICT: MERGE, on two integration conditions (not code fixes): (a) integrate by a real merge into the current TRAIN-2 head, because the packet merged an older train that still contained UI-POLISH-1; (b) the train's full CI run must be green, because fix round 1 has no green full run yet.

Plain-language summary:
- The fault the review found is fixed: every kind of booking role (a named unit, an equipment type or crew, a pool) can now be limited, and the database refuses a booking outside the allowed states on every path.
- I found no way to take a booking in a forbidden state, no way Cancel can be blocked, and no gap in tenant, company or permission checks.
- Merging the train did not change how bookings behave. The 90-second compile limit is unchanged; that the compile now fits is a local measurement, not yet shown by CI.
- The three safety controls are real: each one breaks exactly the rule it names and the right test fails for the stated reason.

Read: origin/packet/BOOKING-SLOT-UI-3 @ 48538b4e4, origin/packet/TRAIN-2 @ 72a9839de, origin/main @ aae9fe1a0. Read-only. Nothing was run (no pnpm, no PostgreSQL, no CI query: `gh` and a trial merge were not permitted in this session). Every statement is from reading code, except those marked [scripted] (small text checks on an exported copy of the branch).

====================================================================
1. REVIEW ITEMS
====================================================================
FIX 1 (class and pool roles could not be limited): CLOSED. Commit 8f5367445.
- Compiler: packages/canonical-model/src/booking.ts:759-772. The `kind !== 'unit'` condition is gone; a limit is admitted on any booking.commitment/v1 role, only on hold/confirm/changeInterval (BOOKING_LIMITED_COMMANDS, :73-77), only over the owner's active lifecycle field and its own states.
- Customize: packages/customization/src/booking-states.ts:80-89 and :158-191 offer and write every commitment role. Only the three limited commands are written (:103-104, :384-393), so a pool's Set capacity and every Cancel stay open.
- Test: test/postgres/booking-slot-ui-states.test.ts:349-412. A class Hold and a pool Hold are refused booking.ownerStateNotAllowed at Quote and at Order, and held at Contract.
- Rental walkthrough S13b now limits Unit, Truck, Equipment type and Crew (test/unit/rental-customize-discovery.test.ts:266-272) and asserts those four are exactly what is offered.

Migration 0140, the weighted points:
- booking_apply refuses at 0140:159-160, after the receipt replay (:146-150) and after the owner revision check (:155-157). This main body serves unit, class and pool roles alike; only booking.class/v1 commands (assign, membership, outage) and set roots leave earlier (:72-78).
- booking_apply_kit refuses at 0140:436-437 for each member, with that member's own precondition (carried in the plan at :336) at its own owner row, after the receipt replay (:390-394) and the member's revision check (:434). The refusal is inside the block at :404, so members already written in the same call are rolled back: a set refuses at its limited member and holds nothing.
- No silent skip: any other non-true shape, a limit on any other command, or a field the storage target lacks is booking.unsupportedBinding (0140:28-33, :40). Set roots and class/v1 commands are not read by SQL at all; the compiler refuses a non-true precondition on them (booking.ts:750-772 sits in the one loop over every booking-bound operation), so that is compiler-guarded, not SQL-guarded.
- Class members in a set: not applicable (a kit refuses a class member, 0140:333; exact sets are unit only, :378).
- [scripted] 0140 against the latest earlier definitions (0126; nothing in 0127-0139 redefines booking_apply, booking_apply_kit or a helper they call): identical apart from the three marked insertions. The rename 0138 -> 0140 changed no byte. Against the 0138 the review read, the only change is line 26 (JSON null counts as "no precondition").

Other review items:
- B1 (T5 not fail-open on an absent value): CLOSED. semantic-operation-gateway.ts:717-740 (`absentUnknown`), passed only at surface-composition.ts:578. [scripted] no other caller, so no server-side evaluation can use it.
- B2 (unit test did not test T5): CLOSED. test/unit/booking-slot-ui-states.test.ts:678-743 calls firstStepGuardHolds for holds / fails / absent / null.
- B3 (C3 not a plain sentence): CLOSED. booking-states.ts:282-283, :296-305; test :223-241 asserts the exact sentence and that it carries no code and no ID.
- B4 (four refusal causes unreached): PARTLY. Test :177-221 now reaches unknown role, no lifecycle, wrong field, unknown state, stale revision and nothing-to-open, each with a fresh revision and its exact sentence. `preconditionTaken` (booking-states.ts:384-390) is still asserted nowhere; deleting that check leaves every test green. Not blocking: the compiler would still refuse a foreign shape.
- B5 (set test did not pin the reason): PARTLY. The sentence is pinned (booking-slot-ui-states-set.test.ts:87-91). Still no test for Confirm of a set outside the states, Cancel of a set outside them, or a retry after a receipt on the set path. The SQL is correct by reading; nothing would turn red if the set path's ordering changed.
- B6 (refusal sentence never rendered end to end): CLOSED. booking-slot-ui-states.test.ts:297-323: the state is moved without a revision change, so the writer (not the revision check) refuses, and the page shows "Equipment can be booked only while this Visit is Contract."
- Hardening (JSON null precondition in a set plan refused everything): CLOSED. d8d5effe1, 0140:26.
- C1 (form omitted "moved"): CLOSED. booking-states.ts:101-102, :446-453.
- C2 (state ID fragment as a word): CLOSED. surface-composition.ts allowedStates returns null unless every state has a label.
- C3 (a refused set named neither member nor states): CLOSED. allowedStates reads the members' limits; surface-runtime.ts bookingSetTask renders it.
- C4 (drafter exception wording): OPEN, unchanged; a live scorer for BS06 is still recorded as owed. Not blocking.

The two commits after the record-claim head (ab0e2292b, e1a6f3d82) change only the packet record.

====================================================================
2. NEW DEFECTS
====================================================================
None found. What I checked:
- Race between an owner state change and a booking: the owner row is locked FOR UPDATE before the revision read on all three routes (single: booking_lock_endpoints; class with named places: booking_lock_resource_endpoints; sets: booking_lock_kit_endpoints; all go through 0091:105-119 to the row lock in 0059). Under READ COMMITTED (enforced, 0140:62) the state read after the lock sees a transition that committed first; one that arrives second waits. The helper's own FOR SHARE read (0140:41) is a second guard.
- Stale page: an older release is booking.staleRelease (0140:66-67); an older record is staleOwnerRevision; a same-revision state move is refused by the state check.
- Assistant and API: both reach the same SQL check; the API test proves it for unit, class and pool.
- Cancel: never blocked. Its precondition is `true`, so the helper returns at 0140:26 before any read, on both paths. Return, Hand over and the other fulfilment commands likewise.
- Tenant and company isolation: the helper reads by tenant, environment and record (0140:41-42); company checks are the unchanged 0126 text.
- Permissions: booking_apply keeps SECURITY DEFINER, its search_path and all permission checks. The new helper is not a definer function and is revoked from PUBLIC (0140:45). booking_apply_kit is unchanged in that respect.
- Other writers of bookings, by a file-level scan of the migrations (not a function-by-function map): the latest definitions that insert a booking are booking_apply and booking_apply_kit (0140) and booking_apply_class (0131, naming a unit for a place already reserved). Import (recordExisting) runs inside booking_apply. Class assignment and import are excluded by the design, as before.

Two notes, neither blocks:
- N1. Change quantity (pool and class only) is not limited and cannot be: the compiler and 0140 both refuse a limit on it. No Customize member declares a Change quantity command today, and the shipped release has none, so nothing reaches it. If a later slice offers it, a reservation held at Contract could be enlarged at Quote; that slice would need a ruling and a new migration replacing the helper.
- N2. A set refused for its state returns a refusal after the approval grant is consumed (0140:396, then :437 inside the block), while a single booking raises and rolls the grant back. This is how sets already treat a stale revision; the person approves again.

====================================================================
3. THE TRAIN-2 MERGE
====================================================================
- Booking semantics: unchanged. Range checked: everything the merge brought in (e1a6f3d82..d4b608810, which includes what main gained since the packet's base). No booking file in packages was touched and no booking writer was redefined. The migrations are 0138 (signature consent) and 0139 (linked-step Return: a state read and a run record; its header states no change to booking_apply). The other commits in that range that touch shared files (LINK-SET-LATER-S1 and LINKED-STEP-S2 in semantic-operation-gateway.ts; FAB-GAPS-2 in Customize's derived-value, document and link appliers) are not booking code; I did not read them line by line. The compiler's booking rules were changed only by this packet. Linked steps use Hand over and Return, which are never limited.
- Renumber: [scripted] no reference to 0138_booking_state_limit remains outside docs; all 17 controls that mutate 0140 match their text exactly once; no control is left pointing at superseded 0126 text; rung 109 follows 107 and 108 (document-posting-engines.ts:100-108).
- CONDITION (a): the packet merged TRAIN-2 at d4b608810. The train is now 72a9839de, where UI-POLISH-1 was reverted (2e59f3443). The packet head therefore still contains UI-POLISH-1. The revert and the packet both edit apps/web/src/surface-composition.ts and surface-runtime.ts, in different places by my read of the hunks (closest: import lines about 9 apart in surface-runtime.ts), so a merge into the train head should be clean and keep the revert; I could not run a trial merge. Do not replace the train with the packet branch. The revert also changes apps/web/release/app.authored.json and app.compiled.json, which this packet's unit tests, its fixture and the rental walkthrough read as their base. So the record's local results (unit 1528/1528, the PostgreSQL files, the compile times) were measured on a tree the train no longer has and do not carry over; the train's full run must stand in for them. The record's "9 shared files resolved" and the 691 / 59 / 47 counts were not re-derived against the new train head.
- Compile: the limit is unchanged. packages/customization/src/sandbox.ts:23-26 still says 90_000 ms and 1024 MB; the file is byte-identical on main, both train commits and the packet; the walkthrough test overrides neither, and [scripted] every caller that passes its own limits can only lower them (sandbox.ts:137-144 and sandbox-step-cache.ts:102-109 take the smaller of the option and the default). That the compile fits is the record's local figure (slowest isolated request 21.3 s; the 93 s is the whole test file, not one request). CONDITION (b): the last full CI on this packet's code (48565521802 on 8f5367445) was red on exactly this limit, and no full run exists on the merged head.

====================================================================
4. THE THREE CONTROLS
====================================================================
All three are real discriminators. The helper's EXECUTE keeps $1, $2, $3 bound and used in every mutation, because each mutation still calls the helper with all its arguments.
- booking-state-limit-enforced: the check becomes a call whose answer is ignored. A Quote hold then succeeds and the test fails with "Missing expected rejection: a Quote visit was held". The class and pool test would also fail under it.
- booking-state-limit-after-receipt: the same check is added before the receipt lookup. A retry of a committed Confirm after the record moved back is then refused booking.ownerStateNotAllowed instead of returning its receipt.
- booking-state-limit-kit-members: the set checks the root's precondition (always true) instead of the member's. The set then holds on a Quote work order and the test fails with "a set held a Quote work order".
Gap, as in B5: no control covers the receipt ordering on the set path.

## Orchestrator ruling (2026-12-11)

MERGE (Fable confirm read). Integrates into TRAIN-4 by a real two-parent merge onto the current train head (not the stale TRAIN-2 it merged); its migration is renumbered to the next free number at integration; it lands only after that train's full CI is green with its three controls. The two later notes (change quantity on pool/class roles; a refused set consumes the approval grant) go to the record as follow-ups.
