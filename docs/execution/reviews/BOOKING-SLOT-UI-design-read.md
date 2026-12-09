# BOOKING-SLOT-UI — Critical design read (Mythos 5.2, 2026-12-06)

```text
VERDICT: BUILD WITH AMENDMENTS
Read-only read of docs/design-notes/BOOKING-SLOT-UI.md at ddef28348 against origin/main 3ce189bc5 and origin/packet/BOOKING-SLOT-1 eef32dda3. Nothing was run except one read-only count over apps/web/release/app.authored.json. "main:" paths are origin/main; "note:" is the design note.
The shape is right (generic Task block, executor-enforced state rule, one wire shape). No route to a double booking or a cross-company leak was found. Findings 1-3 are silent harms as written, read in code; 4 is inferred from the order of checks. Fix the note before slice 1 (1, 2) and slice 3 (3, 4) are built.

FINDING 1 (b) - T5 as written removes shipped Tasks from non-booking pages. note:75; main:apps/web/src/surface-composition.ts:390-410; main:apps/web/src/component-registry.ts:2668-2679.
  T5 offers a Task "only when each step operation's precondition holds on the record", with no schema key and no reader floor. In the shipped app 12 of 20 multi-step Tasks have a later step with a real precondition (counted by structure, not evaluated; the four named here were reasoned through). It cannot hold on the page's record at offer time: either an earlier step makes it true (counter_sale_paid: confirm, then sales_order_release) or it reads another type's field (ship_lines, invoice_shipped, order_record_payment: reservation/invoice/payment state), which fails closed.
  Scenario: slice 1 merges; "Counter sale", "Ship lines", "Invoice shipped" and "Record payment" vanish from order pages. No test in note §4 covers a non-booking Task.
  Amendment: apply T5 only to step 1, and only when that step binds recordId from the record and its operation reads back the page's own type (the same Tasks taskOwnsCommand covers, restoring the check the bare command had at component-registry.ts:1377). Add control: "every Task offered before is offered after" over the shipped release; mutation = check every step. No booking operation carries a precondition before slice 3, so T5 can simply move to slice 3.

FINDING 2 (a) - Confirm and Cancel cannot show which unit, so a person can confirm a colleague's hold on a different unit. note:123-138; main:db/migrations/0126_booking_exact_sets.sql:472-492.
  booking_owner_usage adds nothing to booking_usage_terms (main:db/migrations/0062_booking_recovery.sql:215-217), which returns resourceId only for exact-set bookings (0126:482-492) and never the hold deadline. For a plain role it gives internal diary keys, not a record id. The note lists this as "not verified" and falls back to dropping holdUntil; it has no fallback for the unit. The read also needs a from/until window (0062:181); the note names none.
  Scenario: A holds U-9 on RO-1042; B opens the order meaning U-7, presses Confirm, the review shows hours only, B confirms U-9. Pinned revision does not help: nothing moved.
  Amendment: slice 1 includes a migration adding resourceId (under the resource read grant, as the exact-set branch does) and deadline for plain slots, with its reader floor, and states the read window. Confirm/Cancel/assistant card refuse to render when the unit title cannot be shown. "No migration is needed" (note:238) then holds for §3.6 only. Also cite the live-booking index at 0088_booking_class_reservation.sql:116-117 (0059:139-141 is superseded; the rule still stands for plain roles).

FINDING 3 (d) - limitBookingStates is bypassed by an exact set, and changeInterval is left open. note:226-240; main:packages/canonical-model/src/booking.ts:664-672; BOOKING-SLOT.md §3.4 (:186-190).
  A set's root operations are separate operations whose members are the roles' own operations. The note writes the precondition only on the role's hold/confirm and admits it only on booking.commitment/v1. prepareAuthorization runs for every binding version (booking-capability-executor.ts:147-226) but would see the root's precondition, which is true.
  Scenario: handyman limits "van" to Scheduled, later declares the all-or-none set; the set Hold books the van on a Draft visit, from the screen, the API and the assistant.
  Amendment: for exactSet (and kit) roots the executor evaluates every member operation's precondition; control "set hold of a Draft visit is refused", mutation = root-only check. Apply must also write the limit on changeInterval when the role has one (the compiler line admits it, apply and owner Q4 do not mention it), and a role widened later must inherit the limit. Slice 3 needs its own reader floor: an older executor silently ignores the precondition (main:packages/runtime/src/semantic-operation-gateway.ts:1328-1360 admits structure only; confirmed).

FINDING 4 (d, replay; inferred) - the state check sits before the idempotent receipt. note:234-238; main:0126_booking_exact_sets.sql:101-112.
  booking_apply returns a prior receipt before it checks the owner revision. The new check in prepareAuthorization runs earlier.
  Scenario: Book's Confirm commits but the answer is lost; the order moves on; "Retry same request" (surface-composition.ts:3214) answers "can be booked only while Reserved". The unit is confirmed and the person is told it is not.
  Amendment: do the state check inside the write path after the receipt lookup, or have the executor look up the receipt first. Say a revision mismatch is booking.staleOwnerRevision, never ownerStateNotAllowed (note:236-237 reads either way). Control: "retry of a committed confirm after a transition returns the receipt".

FINDING 5 (b) - "The popup block needs no change" is false. note:62-65, 253-255; main:packages/runtime/src/popup-actions.ts:45-50; main:packages/canonical-model/src/popup-actions.ts:188, 305.
  availablePopups drops any popup whose Task has a condition that is not a record field. Every booking Task carries a T3 condition, so "Reserve excavator" is offered in Customize, published, and never shown. Separately the popup's contract version digests the operation's precondition, so declaring a state limit changes it for a placed Hold/Confirm popup (effect on the placed button not traced).
  Amendment: either teach availablePopups the booking source, or leave these Tasks out of popupOptions until it does. State what limitBookingStates does to an existing popup and test it.

FINDING 6 (g, a) - "no booking" and "cannot see bookings" are not told apart. note:123-127, 271-274; main:surface-composition.ts:626-636.
  Only all-permission roles get <own>_bookings (DEFECT 3). If an unreadable read gives state null, a dispatcher can Hold or Book, then never sees Confirm or Cancel (the bare commands are hidden too), and the assistant says "RO-1042 has no held Equipment". Today's rule is "an unavailable value never holds".
  Amendment: unreadable is unavailable: no booking Task is offered and the page says "You cannot see this {Owner}'s bookings". The assistant says the same. T3 must also ignore set bookings (same slot id, groupId set; Confirm would answer booking.groupOperationRequired, 0126:200) and Cancel's condition must be hold or confirmed (0126:231 refuses inUse). Give the permission its own label (NOTE 4).

FINDING 7 (a, f) - the refusal table names the wrong codes, and "keep the inputs, refresh the list" is a sixth Task extension. note:128-132, 183-200, 303; main:0126:215-218; main:0050_booking_commitments.sql:126-141; main:surface-composition.ts:3179-3214.
  A Confirm after expiry (expiry sets 'cancelled', main:0053_booking_authority.sql:352) or after another person's Cancel answers booking.closed (checked before staleRevision), not staleRevision. An ambiguous or missing local time answers booking.unresolvedBoundary. Neither has a sentence; nor has groupOperationRequired. Today a refused step throws a fixed "The operation was refused." and offers only "Retry same request".
  Amendment: add the three rows; rename S3 to the stale case and add "confirm after expiry says the hold ran out"; name the refusal-to-entry-step behaviour as T6 with a test that other Tasks keep today's behaviour. Good news on (f): the server never picks an offset (booking_boundary requires exactly one match), so API and assistant are safe; S6 guards the widget only. Say so.

FINDING 8 (h, i) - replay and slots published before this packet; do not remove the DEFECT 2 skip. note:91-107, 119-120, 321.
  The patch's choices do not record that Tasks and <own>_bookings are written, so replaying a BOOKING-SLOT-1 patch under the new code yields different bytes (inferred; replay code not read), and removing the skip brings back three dead buttons on any slot that has no Tasks. Tasks read the operation catalog, not the page's command list (surface-composition.ts:3064), so the skip can stay for good; it does not conflict with taskOwnsCommand.
  Amendment: keep the skip. Record the Task and bookings ids in the patch (new choice keys or a v2 hash domain) and say how an existing role gains Tasks. The Generate precedent needs a custom "<type>_detail" record page (BILLING-BINDINGS-1A apply/billing-binding.ts:512-516); say what a first-party owner gets (NOTE 7). BOOKING-SLOT §3.4/§7 name no <own>_bookings id (the set takes usageQueryId as a choice), so "the IDs are shared" must be written into both notes.

FINDING 9 (i) - NOTE 11 must be settled with the fix round now. note:218-221; BOOKING-SLOT-1-review.md NOTE 11.
  The review asked for a reserved null key inside the role's hashed choices; this note uses a separate rule member. If the fix round reserves the key, the role revision carries a dead key for ever and there are two places for one rule. The separate member is the better design. Amendment: tell the fix round not to reserve the key (or record the key as never used) before it merges.

FINDING 10 (e) - assistant gaps. note:264-282; main:packages/operations-agent/src/session.ts:1924-1940, 2398-2406; risk.ts:66.
  Confirmed: every o1 step needs the person's yes; the grant is issued only for an approved plan step and is matched on the exact input (0126:94-99). Missing: (1) Hold and Confirm in one plan has no booking id when the card is drawn; refuse it ("hold first, then confirm") or offer the Book pair with the card saying so; (2) the card must print unit title, both times with offsets when given, the zone by name (the calendar is the tenant's, 0126:145-146, not "company time"), and the pinned revision's state, and S5 must compare every wire key, not only the offset; (3) say what the child-read snapshot protected before widening the skip to all booking bindings.

FINDING 11 (h) - controls, slice order and doors. note:299-325.
  No test or control for: Cancel is never blocked by a limit (mutation: write the precondition on cancel); retiring a limit reopens booking; a listed lifecycle state is later retired (refuse, name the rule); T2 never lists an unreadable unit; A2's one-live-booking rule on a member-built role. S2 and A6 have no control.
  Weak controls: S4's mutation (action 'update') is already refused by the compiler (booking.ts:389-395) and the named assertion compares ids, so it does not kill that assertion; mint under the owner's own read id instead. S5 goes red only if the scripted case supplies an offset; use a daylight-saving overlap. S1 must keep reading the state and ignore the outcome, not delete the read.
  Slice order: buildable 1-4 with two gaps. Slice 1's "Held until 10:15" needs the capability result, which the Task does not keep today (surface-composition.ts:3191); T4 is slice 2. T3's "retired slot with an active Cancel" and the resourceBlocked/resourceIneligible rows need BOOKING-SLOT slice 2 (retirement, blocks); say which lands first.
  The note has no one-way-doors section. Name: the four Task ids, <own>_bookings ids (shared with sets), the 'booking.states/v1' hash domain, the code booking.ownerStateNotAllowed, the assistant's flat Hold form, the three reader floors, and that the role revision never carries the state rule.

Not a finding (c): availability is safe as designed. Candidates are re-read under the caller's own grants and company scope, unreadable ones are only counted, the owner record is re-read (main:packages/postgres-provider/src/booking-availability.ts:76-154), and Hold stays the authority. A unit shared across companies shows another company's hours as anonymous Busy time by the existing rule (BOOKING-SLOT §7); the SQL answer itself was not read.

OWNER QUESTIONS
 Q1 Hold without per-step confirmation: SAFE. Review plus press in the app; plan approval in the assistant; the hold expires. Matches BOOKING-SLOT §12 ruling 6.
 Q2 Offer Book: SAFE once Findings 2 and 4 are in. Hold does not move the owner revision in booking_apply as read, so step 2 is not stale by construction (booking_record_change not read).
 Q3 Separate setting: SAFE and preferred; act on Finding 9 before the fix round merges.
 Q4 One list, Cancel always allowed: SAFE with Finding 3 (sets and changeInterval covered) and the Cancel control of Finding 11.
 Q6 Admin-only walkthrough now: SAFE only with Finding 6; otherwise UNSAFE for any non-Admin who can edit the order.
 Q5 Busy units shown, not choosable: SAFE. Q7 Hours only: SAFE. Q8 Prefill later: SAFE (after Finding 5). Q9 Exact set for all-or-none: SAFE with Finding 3.

COULD NOT VERIFY
 - The BOOKING-SLOT-1 fix round: the branch tip is still the review commit, so its DEFECT 2 skip and NOTE 11 change were not seen.
 - Any screen, test or CI run. Finding 4 and the popup digest effect are from reading, not a run (the gateway calls prepareAuthorization at semantic-operation-gateway.ts:1462; I found no receipt lookup before it).
 - Whether a lifecycle transition moves the owner revision (S2 rests on it), and whether the executor can read a derived state field from the owner row by SQL.
 - Whether an existing Admin member receives a newly minted permission (sealed role versions), the picker's page size, and FORMS-UX class-name pins (FORMS-UX.md not compared line by line).
 - booking_record_change, the kit path, platform.booking_availability SQL, and whether the assistant reaches the gateway other than through its planner. The rule text behind "keeps bound parameters referenced" was not found in AGENTS.md on main; controls were judged as "the mutation must still read what the guard reads".
```
