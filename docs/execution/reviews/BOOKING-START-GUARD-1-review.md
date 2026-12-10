VERDICT: FIX (1) - the start guard itself is sound and I found no path that still moves a handed-over start, no false refusal and no refused end change; but on the assistant path, the only one the record tells a person to test, the refusal is a bare code without the hand-over time.

Reviewed: origin/packet/BOOKING-START-GUARD-1 @ 4a507000f against merge-base 03a2edd9c (origin/main is still at 03a2edd9c). Read-only, via git archive; all 17 changed files diffed.
Not run by me: no tests, no CI. Run 48261481158 and the evidence runs are taken as stated, not re-checked. Every finding below is by reading.
Paths are repo-relative; "0134" = db/migrations/0137_booking_start_guard.sql.

======================================================================
1. PRODUCTION
======================================================================
FIX 1. The assistant shows no sentence and no hand-over time.
  packages/operations-agent/src/session.ts:2492-2503 records a failed step as
  `${error.name}: ${error.message}`, so the assistant is handed "Error: booking.startHandedOver". The
  handedOverAt the executor attaches (packages/postgres-provider/src/booking-capability-executor.ts:221-224)
  is dropped there. The sentence lives only in apps/web/src/booking-task.ts:685-689 and is consumed only by
  the Task refusal in apps/web/src/surface-composition.ts:3686-3711 (first step of a page Task). Nothing in
  packages/operations-agent maps a booking.* code to words.
  Failing scenario: the record's own "Test it yourself" step 3. Hold, confirm, hand over, ask the assistant
  to start an hour later. The record says "refused, naming the hand-over time". The write is refused, but
  what the person reads is whatever the model makes of a code, and it cannot name the time because it never
  receives it. The Change hours page Task is still owed (record, Owed), so the assistant is today the way a
  person reaches Change hours; the stated intent ("a plain sentence naming the hand-over") is met only for a
  page Task that does not exist yet.
  This is how every booking.* code reaches the assistant, so it is not a regression. Either carry the
  sentence (or at least handedOverAt) into the assistant's step error, or correct claim 2 and step 3 and
  list it under Owed.

Low, not blocking (each is a refusal either way; none moves a start or blocks a valid change):

L1. The friendly read can replace booking_apply's refusal, contrary to the record's "booking_apply keeps
    the last word". It runs first for every changeInterval, handed over or not
    (booking-capability-executor.ts:333).
    a. 0134:46-47 raises booking.endpointUnavailable when release r is not the active pointer;
       booking_apply raises booking.staleRelease for that (0126_booking_exact_sets.sql:21-22).
       Scenario: a release is activated between the request pinning its view and the call. Change hours
       used to answer staleRelease (no booking sentence, ordinary retry). Now it answers
       endpointUnavailable, rendered by apps/web/src/booking-task.ts:722 as "This booking is not this
       order's, or it can no longer be found ... reload". Wrong reason, race-only. RETURN NULL there instead.
    b. For a start-moving change the read answers startHandedOver before booking_apply would answer
       booking.closed on a returned booking (0126:217; an end-only change on the same booking still says
       closed), booking.groupOperationRequired on a kit member (0126:200),
       booking.classPlaceOperationRequired on a class place (0126:202), or booking.staleRevision.
    c. The read checks ownerReadPermission only (0134:53-54), not the operation's permissionId or excluded
       roles (0126:82) nor resourceReadPermission. A principal who may read the order but not change hours
       learns that the booking is out and when.

L2. Trigger order. 0134:27-28 says the guard fires before booking_guard_fixed_unit. True, but
    booking_check_eligibility (0091_booking_resource_eligibility.sql:146) sorts earlier and fires first.
    A write that moves the start and also extends the end on a slot with required eligibility can be
    refused resourceIneligible instead. Only for a writer that skips the executor's read.

======================================================================
2. CONTROL AND TEST GAPS
======================================================================
C1. Claim 1 says "unit, pool or class claim"; only a tracked unit is tested
    (test/postgres/booking-start-guard.test.ts). No class claim, place mirror, pool or kit member. The
    coalesce(f.parent_id, f.booking_id) branch (0134:14) is unexercised.
C2. Half the trigger condition would not turn red. Every booking with an unvoided use leg is in state inUse
    or returned (hand-over sets inUse; import requires exactly one open use leg for inUse,
    0059_booking_fulfilment.sql:686; a use leg cannot be voided, 0088_booking_class_reservation.sql:590).
    Deleting "OR north_star_internal.booking_handed_over_at(OLD) IS NOT NULL" (0134:25) survives all three
    tests and both controls. Test it with a constructed row, or record it as belt-and-braces.
C3. The definer read has no negative test: no owner read permission, another owner record, another company,
    a non-runtime role, and the "replayed request key answers first" rule (0134:55-56) are claimed and
    untested.
C4. Only kind 'time' intervals are tested. Untested: a kind 'date' end extension on a handed-over booking
    (passes by reading; it also rewrites the occupied start to the decision instant,
    0053_booking_authority.sql:85, existing behaviour), and kind 'now'.
C5. A returned booking is tested by direct SQL only; nothing pins the executor's answer for it (L1b).
C6. That the database refusal travels through booking_apply as {refused} is shown only inside the
    executor control's mutant run, not by a named assertion.
C7. Nothing tests the assistant path (FIX 1).

The two declared controls do work by reading: "AND false" lets the direct write through ("Missing expected
rejection: ..."); "handedOverAt && false" leaves the trigger's refusal with no time ("the refusal does not
name the hand-over").
Test infrastructure changes are wiring only: CLASSIFIED 636 -> 637, shard 74 added to ci.yml,
run-matrix.sh, package.json, the hygiene / lock / reachability lists and reachability-producers. No
exemption, skip or loosened assertion. db/schema.snapshot.json: 102 lines added, 0 removed.

======================================================================
3. WORDING
======================================================================
W1. "... its start can no longer change. Correct the hand-over instead." Correcting the hand-over changes
    when the unit actually went out (the use leg), never the agreed start, and nothing else can change it.
    Someone who wanted the booked start moved is sent to a command that does not do that. Suggest: "To
    change when it actually went out, correct the hand-over."
W2. "handed over on 2031-03-04 09:30": "on" before a date and time reads oddly; "at 09:30 on ..." or "at".
W3. The same sentence is shown for a returned booking (see L1b).
W4. Owed to the Change hours page Task: a booking entered as kind 'now' has a sub-minute start. An end-only
    change must resubmit that exact start as kind 'time'; kind 'now' or a minute-rounded start is a moved
    start and is refused once handed over.

======================================================================
4. WHAT WAS CHECKED AND HOLDS
======================================================================
Writers of the agreed start. Searched every migration for agreed_interval in single-column and tuple SET
forms. Two live statements assign it on an existing row:
  - booking_apply changeInterval, 0126:228 (0050:517, 0053:331, 0059:1013, 0088:839, 0090:478 are
    superseded bodies of the same function). Trigger fires; refused.
  - booking_mirror_places, 0088:155. The claim's own UPDATE is refused first; each place row is checked too.
Not writers of it:
  - booking_fulfil (0088:616-618) writes state, revision, quantities, resource, occupied_interval,
    short_places. So start, return, swap, pause, resume, noShow, changeQuantity and correctActuals neither
    move the agreed start nor trip the guard.
  - Kit / exact-set: a member's changeInterval is refused (0126:200); the kit writer changes state and
    deadline only, and kit cancel needs every member in hold or confirmed (0126:416), so no
    cancel-and-rehold of a handed-over member.
  - Cancel refuses anything not hold / confirmed (0126:231). No function deletes from booking_commitments.
  - recordExisting is an INSERT (0059:698) and accepts only confirmed or inUse; its replay returns the
    prior receipt.
  - Finalize and sweeps (0059:399-401) write state and revision.
  - packages/postgres-provider/src/linked-step-runner.ts:547, the only other caller of
    platform.booking_apply, sends a hand-over only.
  - No web or API path writes an interval except through the executor.
Start and end together: the trigger compares lower() only; the direct-SQL test moves both in one UPDATE.
Direct SQL from app roles: not possible. db/schema.snapshot.json relationPrivileges lists postgres alone
for booking_commitments and booking_use_revisions; both are FORCE ROW LEVEL SECURITY with no policy. A
superuser DELETE plus INSERT, or DISABLE TRIGGER, is outside a BEFORE UPDATE guard; no app role can do it.
False refusals: a booking not handed over passes; returned is refused as intended; there is no way to undo
a hand-over (use legs cannot be voided, nothing returns inUse to confirmed), so that case cannot arise.
End changes: for kind 'time' and 'date', booking_resolve_window (0053:51) accepts a past start only when it
equals the previous agreed start, so the same start with a new end resolves to the same instant.
Instants and zones: the trigger compares timestamptz. The read lacks booking_apply's SET timezone='UTC',
but booking_resolve_window and booking_boundary (0050:126) use the booking's stored calendar zone
explicitly, so the session zone does not enter. The read uses booking_now() where booking_apply uses the
decision floor; that differs only for kind 'now', which is a moved start in both.
The two halves agree: the read refuses exactly when the trigger would on the same row. I found no input it
refuses that booking_apply would have accepted.
Company boundary: tenant and environment come from the trusted settings; the owner's company comes from
booking_endpoint; ownerReadPermission is required in that company; the cursor join pins company
(0134:57-60). Another owner's or company's booking answers NULL, not a time.
The fallback coalesce(handed, lower(occupied_interval)) (0134:69) is unreachable: every inUse or returned
booking has a use leg.

Migration safety: additive only. Three CREATE FUNCTION (not OR REPLACE), one CREATE TRIGGER, REVOKE from
PUBLIC, one GRANT EXECUTE to north_star_runtime. No writer is replaced, as the record says. search_path is
pinned on all three. The trigger function and booking_handed_over_at run with the writer's rights; a role
later granted UPDATE would get "permission denied" when moving a start, which fails closed. Existing rows
are not rewritten or validated. The direct grant on a north_star_internal function has precedent
(0132_linked_step_runs.sql:91).
Renumbering at landing must change together: the file name, the path in
test/evidence/BOOKING-START-GUARD-1.expected-red.json:8, the record (lines 34 and 49). The snapshot stores
definitions, not the file name.
