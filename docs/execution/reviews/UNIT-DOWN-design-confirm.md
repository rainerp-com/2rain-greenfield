VERDICT: BUILD WITH AMENDMENTS (3 production: N1, N2, N4; 1 specification gap: N3; 6 wording: W1-W6). Slice 1 waits only on BOOKING-SLOT-UI-1 reaching main, with N4 and W1-W3 in its charter. Slice 2 waits on N2 and N3 folded into the note. Slice 3 waits on N1 folded into the note.

Read: origin/packet/UNIT-DOWN-DESIGN 27452396c (3 docs files over origin/main 79fdcdac3; no code differs from main). BOOKING-SLOT-UI-1 read at b14cc89d8.
Method: static read of git archives of the three commits. Nothing executed, no tests run.
Short names: interp = packages/postgres-provider/src/module-runtime-interpreter.ts; trust = packages/postgres-provider/src/trust/postgres-trust-service.ts;
0090 = db/migrations/0090_booking_resource_blocks.sql; 0110 = db/migrations/0110_booking_resource_window.sql;
0126 = db/migrations/0126_booking_exact_sets.sql; 0128 = db/migrations/0128_booking_owner_live.sql (BOOKING-SLOT-UI-1 only);
storage = packages/compiler/src/storage.ts; note = docs/design-notes/UNIT-DOWN.md.

====================================================================
1. The first read's items: truly answered?
====================================================================
A1  NOT ANSWERED IN FULL. The UPDATE-before-assert fact is right (interp:6021-6032, then :6037) and so is the archive precedent
    (interp:2360-2369). But the new placement still comes after a lock on the driver's row. See N1.
A2  ANSWERED for the six listed ways. Create cannot set a state (test/architecture/record-state-writers.test.ts:4-5: no caller-writable
    input admits a machine state field); transitionRecordState has one call site (interp:5316). Two ways are still unlisted: W4.
A3  ANSWERED on the cited fact: the class-before function takes a blocked set (0090:210; called at 0090:408-409; the live writer copy
    is 0126:158-159). Not traced: whether step 5 counts a class booking's pinned member as a planned claim on that unit. Make that a
    third build-time check of slice 3 beside the two in note §5.4.
A4  ANSWERED (0090:1013-1014, :1035-1036, :1065-1072 as cited).
A4b ANSWERED (0110:8-19, :120, :136, :140 as cited).
A5  ANSWERED in substance; G4's grant sentence describes a read that does not exist for a class-only member. See W2.
A6  ANSWERED. 0128:14-26 returns the resource only under the person's grant of the binding's resourceReadPermission in the unit's
    company; 0128:29-44 is the function the order page reads. The live answer schema is a non-strict object
    (packages/canonical-model/src/booking-binding-schema.ts:221-230 on that branch), so two optional keys do not break an older page.
    Two limits to write down: W5.
A7  ANSWERED. Terminal = no transition leaves (packages/customization/src/apply/lifecycle.ts:450-452). The "last exit removed later"
    refusal is specified; I found one refusal that stops a second lifecycle declaration ("This record type already has a
    lifecycle.") and did not search for other patch kinds that edit a lifecycle.
A8  ANSWERED (C2 demoted, C3 only under refuse, C8-C13 added).
A9  ANSWERED as a named door (D6); interp:6045-6064 confirmed (move rows only when entity.legalEntity).
A10 NOT ANSWERED IN FULL. D3 became a declared choice and the doors are listed, but the driver match itself can cross companies. See N2.
    The question the note leaves "not verified" is settled on main: see N2.
A11 ANSWERED (prerequisites named). One self-reference in the slice table: W3.
A12 ANSWERED (signature, domain, plain sentences). The G2 "no collision" trace was not re-opened by me.
The packet record's answer table matches note §12 row for row; it repeats the A1 and A10 answers, so it inherits N1 and N2.

====================================================================
2. New amendments
====================================================================
PRODUCTION

N1. Lock order is still inverted for a company-owned driver (slice 3). [A1]
    Code, move side: a fresh write runs lockAfterFence, then authorizeBeforeReplay, then the mutation (trust:267, :268, :274). The
    archive path's diary lock is the lockAfterFence step (interp:2360-2369). The authorize step locks every company-owned record:
    readRecordCompany runs SELECT ... FOR NO KEY UPDATE on the row (interp:3992-3999, called at interp:2430-2440). Only then does the
    mutation reach transitionRecordState (interp:5316). A move with X3 guards also loads the prior row locked (interp:4144-4153,
    comment :4242).
    Code, hold side: the hold is its own transaction whose first statement is booking_apply
    (packages/postgres-provider/src/booking-capability-executor.ts:291-303); inside, diaries are locked first (0126:63) and the owner
    and resource rows after (0126:72-74). So hold = diary then row; move = row then diary.
    Note §5.4 step 2 puts the diary lock "in transitionRecordState ... before the UPDATE", and its build-time check looks only for an
    earlier UPDATE, so that check would pass.
    Scenario: the walkthrough's Repair order is company-owned. RO-17 owns a hold on U-3. A clerk presses Hold on RO-17 (U-3's diary
    locked, waits for RO-17's row); the workshop moves RO-17 to In repair (RO-17's row locked at :3999, waits for U-3's diary):
    deadlock, one side aborted. This is the case C6b exists to exclude.
    Amend: take the diary locks in the lockAfterFence step, as archive does, for a transition of a `refuse` driver; change the
    build-time check to "no lock on the driver's row precedes the diary lock" (covers :3999 and :4144; also check staged changes and
    workflow-run moves, which I did not trace); C6b must use a company-owned driver. Say plainly that the unit's diary, its class
    diaries and the driver's owned-claim diaries are ONE sorted statement: the text says so, then reuses lock_record_allocations for
    the last set, which would be a second statement with its own order.
    Isolation is fine: writes run READ COMMITTED (interp:2764-2767), so the statement after a lock wait sees the other commit.

N2. The driver match ignores company for a company-scoped link (slice 2). [A10]
    Code: a link is company-scoped (the foreign key carries legal_entity_id) or cross-company (storage:1346-1361, `sameEntity` vs
    `crossEntityAllowed`). Over a company-scoped link the target is looked up in the writer's company (interp:5875-5886). A
    company-owned type's key is (tenant, environment, company, record ID) (storage:783-785) and create takes the caller's record ID
    (interp:12228-12230), so the same ID can exist in two companies; the code already allows for it (interp:3969-3978; 0110:7).
    Note §5.3 matches a driver on "stored link = id" within the tenant, uses company only for `bookingCompany`, and says the 0110:7
    rule "applies to the own-status match only". That is wrong for a company-scoped link.
    Scenario: default `anyCompany`. Company B's RO-40 is In repair on B's unit with ID X. Company A has a unit with the same ID X.
    A's unit reads "out of service"; A cannot see or lift the cause. Blocked with no way out, and a cross-company signal.
    Reachability: the screens mint random IDs, so this needs a caller-chosen ID (API, import, copied data). Rare, but silent.
    Answer to the note's open question: a company-B record cannot link a company-A unit over a company-scoped link (refused as an
    unknown ID, interp:5900-5907); it can over a `crossEntityAllowed` link or onto a shared unit.
    Amend: when the relation's foreign key carries the company, the match always adds driver company = unit company and `appliesTo`
    is not offered; `appliesTo` exists only for a shared unit or a cross-company link. C5 gains a "same record ID in two
    companies" case (red: match by ID alone).

N4. The own-status read is by record ID alone, and slice 1 extends it to company-owned class members (slice 1).
    Code: booking_eval_block reads the status WHERE (tenant, environment, record_id) with no company (0090:25-27);
    booking_blocked_members feeds it d.record_id (0090:45-55). 0110:12-18 fixed this for the window read only. Existing for named
    units since X20; G4 makes it the class-member path, and the walkthrough's Equipment is company-owned.
    Scenario: company A's U-3 (ID X) is Down; company B has a Ready unit with ID X. The read returns one of the two rows. If B's,
    the solver picks A's Down U-3 for a reservation: a unit booked while down. If A's, B's Ready unit is skipped.
    Same reachability as N2.
    Amend: M1's first half passes the diary's company (booking_resources.company_id, already in scope at 0090:47 and 0090:82) to the
    own-status read for a company-owned type, as 0110 does. Control: two companies, same ID, different status (red: read by ID
    alone).

SPECIFICATION GAP (fails loudly or is refused by the writer; still gates slice 2's charter)

N3. M1's function list is incomplete, and `bookingCompany` names no company at four call sites.
    Code: the hold path is trigger 0090:82 -> booking_require_unblocked (0090:38-42) -> booking_resource_blocked (0090:33-36) ->
    booking_eval_block(t,e,id,operand). Note §5.3 gives the evaluator a fifth argument; §7 lists neither booking_resource_blocked nor
    booking_require_unblocked. booking_blocked_members(t,e,r,classes) has no company and is called from the live writer (0126:158,
    :221, :378), eligibility (0091:370) and availability (0090:1064).
    (a) If the builder adds the five-argument evaluator beside the old one, the old one keeps answering own-status only on the hold
        path, and a named hold on a unit in repair is accepted. C1 catches it only if it tests a named hold; say so in C1.
    (b) Shared unit, rule `bookingCompany`, company B's repair: availability has no booking owner, so B's clerk sees U-3 free and
        the hold is then refused.
    Amend: §7 lists booking_resource_blocked, booking_require_unblocked and the trigger call, drops the four-argument evaluator, and
    names for each caller which company is "the booking's company". Control: picker and hold agree for both companies.

WORDING (no production harm if fixed in the slice charter)

W1. Slice 1's wait on BOOKING-SLOT-UI-1 is ordering only: shared files, a migration number after 0128, and the Hold button for the
    ten-minute check. Slice 1's half of M1 does not touch booking_owner_live. Note §13 item 6 lists two shared files; the branch
    also changes apply.ts, patch.ts, index.ts, apply/booking-slot.ts, upgrade-replay.ts and upgrade-diagnostics.ts under
    packages/customization/src, plus booking-binding-schema.ts, reader-rungs.ts and db/schema.snapshot.json. A new patch kind and
    new binding keys touch most of these. It does not touch booking-rules.ts or booking-class.ts.
W2. G4: "exposed only after the class path's existing per-member Q0/Q2 grant checks" - for a class-only member no read exposes the
    status at all (Customize mints no class availability query; where one exists, 0090:1045-1057 requires a member availability
    query with INTO STRICT). The status is used only inside the solver. Say that, and that slice 1 shows nothing new.
    G1: an older storage shape keeps the state in derivedStateFields, outside `columns` (storage:920-947), so the operand finds no
    column at all rather than an empty domain; C13's refusal must cover "no column" too.
W3. §11 lists the anchor-removal guard under both "Delivers" and "Needs first" of slice 1. Make it slice 1's first commit.
W4. Two more ways into a blocking state under `refuse`, both accepted and only flagged: publishing the rule (or adding a value, or
    switching flag to refuse) while drivers already sit in that state; and a unit joining a class while its driver is blocking.
    Add both to the §5.4 table and the first to the preview sentence. "Not offered when a capability writer exists" should read
    KERNEL_MOVED_MACHINES (packages/compiler/src/workflows.ts): Customize cannot read a test file.
W5. Order-page flag: (i) the grant used is the unit's record read grant only, not the availability grant X20 names; accept that in
    words. (ii) For a class booking the live row's resource is the class diary, so "an already-picked member reads as a conflict"
    needs the member's grant (memberReadPermission), not the class's; say which grant and add it to C7.
W6. Under `refuse` on a shared unit, company B's mechanic is told "U-3 has bookings or class reservations" that belong to company
    A and that B may have no right to read. List it as a door beside D3, or use a sentence that does not mention bookings.
    Reader rungs: the existing block rungs are 22 (operation) and 11 (query) (packages/canonical-model/src/booking.ts:56-57), so
    "provisional 100/101" and "86-99 reserved" look like surface-family numbers. Harmless; renumbered at merge. I did not verify
    the reservation.

====================================================================
3. The focus questions
====================================================================
Unit booked while in repair: N4 (wrong company's status row) and N3(a) (old evaluator left on the hold path). The confirm and
  hand-over stop runs through the same path (0090:82), so it shares both until they are folded in. No other path found.
Blocked forever with no way out: N2. Otherwise the exits hold: Done, Cancelled, archive. Archive is refused while the driver owns
  live bookings (0050_booking_commitments.sql:575-581); that clears when they end.
Lock order (A1): N1, traced on both sides.
Every way into a blocking state (A2): the table is true to the code; W4 adds two.
Class reservations (A3): the cited function fits; the pinned-member case is an added build-time check.
Cross-company (A6, A10): N2, N4, N3(b), W5, W6. The writer already refuses a company-owned unit for another company's owner
  (0126:77-78).
Fit with BOOKING-SLOT-UI-1: note §13's claims hold (0128 file; booking_owner_usage's SQL untouched; rungs 89/90 at
  booking-binding-schema.ts:260-261; BOOKING_REFUSALS at apps/web/src/booking-task.ts:571; test/postgres/booking-slot-ui.test.ts;
  record Status BUILT). No migration from 0091 to 0128 redefines the evaluators. No conflict blocks the design; W1 completes the
  shared-file list.

====================================================================
4. Slices
====================================================================
Slice 1 (Down blocks): waits only on BOOKING-SLOT-UI-1 reaching main. Charter carries N4, W1, W2, W3. No note rewrite needed first.
Slice 2 (Repair drives it): waits on N2 and N3 folded into the note, slice 1 on main, BOOKING-SLOT-UI-1 on main. W4, W5 in its charter.
Slice 3 (Refuse the move): waits on N1 folded into the note and slice 2 on main. W4, W6 and the A3 pinned-member check in its charter.

Not opened: apply/shared.ts, authoring-rules.ts, customization-service.ts, booking_lock_diaries' body, the G2 selection-id trace,
scripts/renumber-rungs.mjs, staged-change and workflow-run moves, other lifecycle-editing patch kinds, and whether Customize-made
links between two company-owned types are always company-scoped.
