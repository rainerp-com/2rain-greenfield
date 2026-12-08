VERDICT: BUILD WITH AMENDMENTS (A1-A8) for slices 1-4. Slices 5 and 6 are not covered: they need their own design read (A8).
NEW PRODUCTION HARM: none that is silent, and none in slices 1-4. One new visible harm in slice 5: the amendment's
Q11 rule can leave corrected hours that nobody may approve, so they are never invoiced (A8).
One harm from the first read (item 11, a person who cannot clock out) is fixed in SQL only and is still open at the
gateway (A1). It fails closed and is visible, not silent.

Confirming read of origin/packet/TIME-CLOCK-DESIGN @ 3f4e46938 against origin/main @ 79fdcdac3.
Read-only: nothing edited, committed, pushed or checked out; no pnpm. Code was read from a git archive of origin/main.
`git diff acf892078 3f4e46938` was blocked by the session sandbox, so I read both amended files in full and compared the
design note with its acf892078 version by plain diff (953 changed lines: the note is largely rewritten, so the whole
note was judged, not only hunks).
"TC:n" = line n of docs/design-notes/TIME-CLOCK.md at 3f4e46938. "PKT:n" = the packet record. Other paths are origin/main.

================================================================================
A. AMENDMENTS
================================================================================

A1. [Slice 1 scope, NOT wording alone. Original harm 11, still open at the gateway. Fails closed.]
    Where: TC:443-446 ("authorised by principal_id alone"), TC:537-538 ("no permission and no record read grant"),
    control C20 at TC:671.
    Code: before any capability executor runs, the gateway requires the operation's permission
    (packages/runtime/src/semantic-operation-gateway.ts:1576-1579), the query boundary permission (:1581-1590) and the
    read-back query's permission (:1591-1600). A denial throws (:1495-1500). A company read scope is also required
    for each company the executor's own `prepareAuthorization` returns (:1601-1606), so that one depends on the new
    executor. `permissionId` is mandatory on every operation (:2184). The SQL writer is reached only after these
    (:1615).
    Scenario: Ben is clocked in on a company B order. His company B membership is removed. He taps Clock out on the
    indicator. The gateway denies the request before `time_apply` runs, so the SQL rule "own entry needs no permission"
    never applies. Under `refuse` he cannot clock in anywhere until a lead corrects the entry (slice 2).
    Control: C20's mutation is in SQL, so a SQL-level test is green while the real path denies. C20 must run through
    the serving gateway.
    Amend: name the mechanism. A suggestion, not checked for feasibility: own clock-out from the indicator is a
    platform call that takes the principal from the trusted request context, as `time_my_open_entries()` does
    (TC:438-439), and does not go through the record type's operation permission. It still needs the release, the
    fence, a catalogued operation and the actor envelope, and still writes the four trust rows. Do not add a general
    skip of `authorizeOperation`. STOP if the build needs one.
    Rides in the slice 1 brief only if the brief names the mechanism and the STOP. It does not need another design
    round.

A2. [Wording, slice 1] §8 does not follow `booking_apply` where it says it does (TC:518).
    - Clock in has no SQL permission step. `booking_apply` locks the policy epoch, compares the actor's policy version
      and requires the operation and read permissions in SQL (db/migrations/0050_booking_commitments.sql:454-458).
      TC:520-546 lists none of these for clock in. The gateway check (A1) stays, so nothing is open today; add the
      step so the writer does not rely on one caller.
    - Step 5 (TC:526) looks up the receipt before any lock. `booking_apply` takes the diary lock and an advisory lock
      on the request key first (0050:437, 0050:444) and looks up the receipt after (0050:460).
      Scenario: Ana double-taps Clock in. Both requests miss the receipt. The first commits. The second finds her open
      entry and answers "Ana Ruiz is already clocked in here", or fails on the receipt key, after a successful
      clock-in. One entry is written, so this is a wrong sentence, not wrong hours. Take the key lock before the
      lookup, and give C10 a two-connection case.
    - Step 6 (TC:527) says "the operation's company". There is none: the company is read from the record row
      (`legal_entity_id`, 0050:214-233). Say so.

A3. [Wording, slice 1 buildability] The rules payload has no named home.
    Where: TC:294-298 ("the pinned release's capability configuration").
    Code: no such thing exists on main (zero case-insensitive matches for "capability config" / "capabilities config"
    in any .ts file under packages/ and apps/). `booking_projection` reads two payload kinds only (0050:210-211).
    The design says where the rules will compile to, so this is an unnamed home, not a false statement about code.
    Amend: name it. Recommended: a member of the storage payload, as `accountLinkTarget` is
    (db/migrations/0123_staff_record_links.sql:35), which needs no new projection family. A new family is a reader
    floor change and must be listed at TC:594-596.
    Also: TC:252-253 lists the added rules member under "Apply mints", and TC:332-333 says the draft step adds it.
    Say it is added at draft, so replay stays byte-equal.

A4. [Wording] Controls that would stay green, or cannot be built as written (TC:656-686).
    - C7 (TC:664): the worker columns are now NOT NULL (TC:147), so "row written with a NULL worker" cannot happen and
      "writes nothing" is true with the mutation in. Assert the code `worker.notLinked`.
    - C24 (TC:673): same shape; the calendar columns are NOT NULL (TC:152). Assert `timeClock.calendarUndeclared`.
    - C23 (TC:672): the compiler refuses the release this test needs (TC:290-291). Name the fixture: a pinned release
      written past the compiler.
    - C2 (TC:659): the two clock-ins must be on two different records. On one record the partial unique index
      (TC:165-166) keeps the test green without the lock.
    - C26 (TC:674): the actor must hold memberships in both companies. With one, the gateway's permission check
      (A1) refuses with and without the mutation.
    - C20: through the gateway (A1).

A5. [Wording, slice 1] A late clock-out has no stored mark, and slice 1 sentences promise a fix it does not have.
    Where: TC:454-455 ("the head records that it closed past the flag"); no such column at TC:162-163 or TC:139-160;
    the "Open too long" mark at TC:423 is for open rows.
    Scenario (slice 1): Ben forgets on Tuesday. On Wednesday the only thing he can do is tap Clock out. A 23 h 45 min
    entry closes with source `clock` and is in the total until slice 2. The Hours column shows it, so it is visible;
    the promised mark is not designed.
    Amend: define the mark (for example "Closed after 23 h 45 min", computed by the read when a clock-closed entry is
    longer than the declared limit) and add a control.
    Also: TC:48-49 ("Ask a lead to fix that entry, or set its end") and TC:269 ("stays open until a lead fixes it")
    are false in slice 1 (corrections are slice 2, `selfCorrect` is `none`). Slice 1 says "Clock out there first."
    This is the second half of first-read item 7.

A6. [Wording, slice 2]
    - `addTimeEntries` has one `correct` slot (TC:233-236), but Correct, Add and Void are three Tasks and operations
      (TC:389-391). A block published in slice 1 carries `correct: null`; a second block is refused (TC:258) and the
      `blockId` is permanent. Say how an existing block gains them (a superseding revision of the same block) and add
      the IDs.
    - Add time's input "Person (reference over linked staff)" (TC:390): a reference input points at a record query
      (packages/canonical-model/src/schemas.ts:932-938). Staff accounts are identity rows
      (db/migrations/0045_staff_signin.sql:21-30). Say: pick the Worker Party; the writer finds the sign-in from the
      link live at the stated start.
    - `time_worker_of` (TC:183-188) checks eligibility with `staff_record_target`, which tests the Party as it is now
      (0123:44-48). If the Party was archived since, the refusal says "was not linked on Tuesday", which is untrue.
      Give that case its own sentence.
    - Say that an open entry counts as running to now in the stated-time overlap check (TC:197-200).

A7. [Wording, slice 3] The switch review variant (TC:399-402) is a per-block Task written by a tenant-wide member.
    `taskIds` has no slot for it (TC:234), the action-limit refusal counts "2 more" (TC:259), and a block added after
    `switch` was declared is not covered. Simplest: `addTimeEntries` always mints both variants (3 actions) and T7
    exposes the declared overlap rule to their conditions. Two conditions per Task are available (schemas.ts:1054).

A8. [Slices 5 and 6: own design read before build]
    - TC:559-561 defers how approval freezes rounding for a person/record/day group, while cost is frozen per entry
      (TC:555-556). "Billable seconds" (TC:570) is undefined.
    - Q11 (TC:557-558, TC:648) is not safe as a fixed rule. It was introduced by the fix for first-read item 9.
      Scenario: a sole-trader handyman (owner ruling, TC:15) forgets to clock out and corrects his own end. He stated
      the bound, so he may not approve it, and there is nobody else. The hours are never costed or invoiced. The same
      happens in a workshop where one person is the only holder of both `correct` and `approve` and corrects someone
      else's entry. The state is visible, so this is unbilled work, not silent harm. Make it a declared rule in
      `setTimeClockRules`; that also keeps the "rules are settings" ruling.

================================================================================
B. FIRST-READ ITEMS 1-24
================================================================================

The design rejects none. Addressed in full: 1, 2, 3, 4, 5, 8, 10, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 24.
Addressed in part:
  6  - rules are always declared, with no default in code; where they live in the release is still unnamed (A3).
  7  - corrections moved to slice 2 (an accepted option); two slice 1 sentences still promise a fix (A5).
  9  - `ownUnapproved` waits for slice 5 and stated time blocks cost; the new "approved by someone else" rule is A8.
  11 - SQL rule and indicator button added; the gateway path is not designed (A1).
  14 - picker split out, T8, prefill, `note`, two source columns and the two pinning tests are in; the Add person
       input and the add/void IDs are not (A6).
  23 - all six missing controls were added; C7, C23, C24, C26 need the wording in A4.

Owner doors and questions: the recommendations at doors 1-13 and Q1-Q10 are safe. Q11 is not safe as fixed (A8).

================================================================================
C. THE FOUR CHECKS
================================================================================

New silent harm: none found. New visible harm: Q11 in slice 5 (A8).
False claims about code: "its order follows booking_apply" (A2). No others found. A3 is an unnamed home, not a false
claim.
Controls that cannot turn red: C7, C24, C2, C26 as worded, C20 at the wrong layer, C23 without a fixture (A4).
Slice order: 1 -> 2 -> 3 -> 4 is buildable in that order once A1 and A3 are in the slice 1 brief. External gates, as
the design states them: slice 1 waits for BOOKING-SLOT-UI slice 1 on main (it is not there) and starts with its two
pinning tests; slice 4 waits for BOOKING-SLOT-UI slice 3. 5 and 6: see A8.
Generic block: yes. Nothing in the tables, members, T7 or sentences is tied to a record type; rules are declared
members with no default in code (TC:288-293). The one fixed rule is Q11 (A8).

================================================================================
D. CLAIMS CHECKED TRUE THIS SESSION
================================================================================

0123:3-18 link rows with `linked_at`/`unlinked_at` and two live unique indexes, so at most one link per sign-in at
any instant (unlink is an UPDATE of `unlinked_at`, 0123:90-91; 0125:5-17 refuses any other rewrite); 0123:97-111
resolves the session principal only (:101); 0045:24 `display_name` exists for T7 `myName`; no grant of module data to
`north_star_identity` in any migration on main (its grants are staff, contact and decision tables and functions);
0050:202 and 0050:427 projection; 0050:247-256 receipts and the invocation FK; 0050:460-464 four-value replay compare;
0050:429-435 target re-derived from the fact; booking-capability-executor.ts:303 and :344-349;
serving-gateways.ts:899 HUMAN; workflow-gateway.ts:214 AUTOMATION; the actor's kind reaches SQL in the actor JSON
(executor :309-315); billing-binding.ts:209-220; staff-protocol.ts:51-62; schemas.ts:826-847, :871-875, :932 (an
`instant` input type exists), :950-960 (`defaultFrom` is for reference inputs), :1054; gateway :3177-3179 and
:2571-2575; docs/execution/reviews/TIME-CLOCK-design-read.md exists on the branch; 17.45 h arithmetic.

NOT CHECKED: ai-draft-kinds.ts, lifecycle.ts:196, popup-actions.ts and 0073 line numbers (carried from the first
read); the assistant channel's actor; the composition validator for a step with no `expectedRevision`; whether a Task
label can interpolate a value; whether a child dataset can call a platform read; the Customize draft path for two
members in one change set; `withIdempotentTransaction`, which may already serialise the double tap in A2;
billing-binding.ts:553; the packet record's own pre-amendment diff (read at the tip only); the packet's gates
(PKT:68 cites a CI run on cf09fae78; none is recorded for 3f4e46938, docs only); no tests run.
