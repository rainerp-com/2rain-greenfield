VERDICT: BUILD WITH AMENDMENTS (13 numbered; slices 1 and 2 buildable once A4-A8 are folded in; slice 3 "refuse" must not be chartered until A1-A3 are resolved)

Read: origin/packet/UNIT-DOWN-DESIGN c659b4f5f = one docs commit (2 files, +371) on origin/main 79fdcdac3.
Method: static read of a git archive of the branch (code identical to the base). Nothing executed, no tests run.
Paths below are relative to the repo root. "note" = docs/design-notes/UNIT-DOWN.md.
Short names: interp = packages/postgres-provider/src/module-runtime-interpreter.ts; move = packages/postgres-provider/src/record-state-move.ts;
rules = packages/customization/src/booking-rules.ts; slot = packages/customization/src/booking-slot.ts; class = packages/customization/src/booking-class.ts;
0090 = db/migrations/0090_booking_resource_blocks.sql.

====================================================================
1. R1-R4: does S12b fail on main for the four stated reasons?
====================================================================
R1 TRUE. The S12b probe is at test/unit/rental-customize-discovery.test.ts:221, S13 at :227; S12b expects "refused".
R2 TRUE BUT INCOMPLETE. Offers come from operations' resourceEntity (rules:176-178); class operations carry resourceEntity = the class
   (class:319); the runtime operand matches on resourceEntity (0090:7-10), and booking_blocked_members asks for the operand by member
   entity (0090:50-51), so a Down member is never excluded. Missing fifth reason: see A5 (a class-only member has no availability query).
R3 TRUE in substance, wrong cite. Status is created without `required` (discovery :190). The cited apply/field.ts:286 is the date-time
   branch; a choice field gets its presence at packages/customization/src/apply/field-definition.ts:69. Offer and compiler do require
   `required` (rules:190; packages/canonical-model/src/booking.ts:462, cited as :461). Wording.
R4 TRUE. Lifecycle apply pushes a stateMachine, never a `fields` row (apply/lifecycle.ts:419,438); it skips read-model queries
   (apply/lifecycle.ts:503-507); the availability query is a one-time copy of the detail selections (slot:480-510, comment :686-687).
Not independently observable today: the probe's refusal text is the generic "no offer" sentence, which R1/R2 already cause. The note's
plan to turn each reason into its own probe is right; add R5 (A5).

Reuses booking rules rather than a repair-only status: YES. Nothing is written to the unit; no new status or field; the driver is a
predicate evaluated where X20 already evaluates blocks (0090:21-31, 45-55); "Repair" and "In repair" appear nowhere as identifiers.
Options A and B are rightly rejected (a shared written field lets the first finished repair unblock a unit a second repair holds).

Other cites opened and correct: packages/canonical-model/src/booking-binding-schema.ts:34-40,51; 0090:4-19, 21-31, 45-55, 918-925, 1035,
1066-1072, 1123-1142; booking.ts:445-479; rules:44-48, 113-116, 375-402, 424-441, 449-510; ai-draft-kinds.ts:171; apply.ts:290;
apply/booking-rule.ts:12; formula-validation-path.ts:9; X3-GUARDED-MOVES.md:17; slot:137, 515-538, 690-733;
0050_booking_commitments.sql:565-574; 0053_booking_authority.sql:186-201; booking-owner-usage.ts:24-60; booking_blocked_members callers
0091:370 and 0126:158,221,378. The 0090 bodies are still the live ones: 0091:327 only moves booking_availability into
north_star_internal behind a wrapper, and nothing after 0090 redefines booking_guard_fixed_unit, booking_block_operand or
booking_eval_block. So M1 must replace north_star_internal.booking_availability, not the platform wrapper the note names (wording).
NOT opened: apply/shared.ts:13-33, authoring-rules.ts:15-31, customization-service.ts, BOOKING-SLOT-UI.md:300, the 0090 trigger's exact
:62-104/:82 line span, and the audit file RENTAL-CUSTOMIZE-GAPS.md.

====================================================================
2. Amendments
====================================================================

A1. PRODUCTION-HARM (false code claim; lock order). §5.4 cannot get "diary lock, then driver row" from the named hook.
   Code: move:6-7 says every writer calls assertRecordStateMove "under the record's row lock"; the generic transition writer runs its
   UPDATE at interp:6021-6032 and only then calls assertRecordStateMove at interp:6037. So a call placed inside assertRecordStateMove
   (move:83) takes the unit diary AFTER the driver row. The booking writer takes diaries first, then endpoint rows
   (docs/design-notes/X20-RESOURCE-BLOCKED.md "Lock order": "Taking diaries from a status-row trigger would invert the writer's order").
   Scenario: Repair order RO-17 itself books U-3 (owner = the driver record, resource = U-3; the case §5.4 names). A clerk presses
   Hold on RO-17 (U-3's diary locked, waiting for the RO-17 row as an endpoint) while the workshop moves RO-17 to In repair (RO-17
   row locked, waiting for U-3's diary): deadlock, one side aborted at random.
   Amend: take the diary lock before the UPDATE in the transition writer (as archive does with lock_record_allocations before its row
   lock, 0050:563-574), recheck link and state after the row lock, and add the deadlock case to C6.

A2. PRODUCTION-HARM. `refuse` covers only lifecycle moves; four other ways into a blocking state skip it without a word.
   (a) D5/§5.2 allow the driver field to be "a required enum on the driver": that is an ordinary record edit, never a move, so
       assertRecordStateMove is not called. (b) A driver created already in a blocking state (initial state "Open" chosen as blocking, or
       an enum default). (c) A relink: §8.3 says the block "moves with the next decision"; RO-17 In repair is re-pointed from U-3 to U-4.
       (d) Unarchive of a driver in a blocking state. Also (e) the six capability writers that call assertRecordStateMove
       (purchasing-order-lifecycle.ts:173, fulfillment-lifecycle.ts:710, settlement-capability-executor.ts:1621,1679, document-stock.ts:365,
       open-item-capability-executor.ts:816) if such a type is ever a driver.
   Scenario: business sets "refuse". U-4 has Thursday's confirmed booking. A mechanic fixes a typo by re-linking RO-17 to U-4: accepted,
   U-4 is down, Thursday's booking is only flagged. The owner believes that cannot happen.
   Amend: either admit `refuse` only for lifecycle-state drivers and state in the preview sentence that creating, re-linking and
   restoring a {Driver} flag instead of refuse; or hook those writes too. Add a control for each path.

A3. PRODUCTION-HARM. `refuse` ignores class reservations. §5.4 refuses only when "the unit has a planned claim"; an anonymous class
   promise sits on the class diary, not the unit (§8.5 concedes it becomes a "computed shortfall").
   Scenario: Equipment type has two units and two anonymous reservations for Thursday (the walkthrough's own S11 shape). Rule is
   "refuse". RO-17 moves U-3 to In repair: accepted, one customer is short on Thursday.
   Amend: under `refuse`, also refuse when removing the member increases a class's deficiency (the X20 rule already used for a class
   confirm), or say in the preview sentence that class reservations are flagged, never refused. Add to C6.

A4. PRODUCTION-HARM. M1's function list omits the availability gate, so a driver-only business gets no flag in the picker.
   Code: booking_availability computes block_feature as "some active operation has `resourceBlocks`" (0090:1013-1014) and returns
   `blocked`/`conflict` only when it is true (0090:1035-1036, 1065-1072). §7 lists operand/eval/members, `blockedBy`, owner usage and the
   activation reader, not this gate.
   Scenario: business declares only "Equipment can't be booked while a Repair order is In repair" (no own-status rule). The picker
   shows U-3 free and fits=true; the hold is refused by the writer; the Thursday booking shows no conflict on the unit. D2's
   "flagging is never silent" is false in exactly the case the design is for.
   Amend: M1 widens block_feature to `memberBlocks` and `blockDrivers`; add a control "driver-only release: availability returns
   blocked=true and conflict=true" (red: gate left on resourceBlocks). The availability output also grows, so name the query reader
   rung (BOOKING_RESOURCE_BLOCK_QUERY_READER exists beside the operation one in packages/canonical-model/src/reader-rungs.ts:59,63), not only the operation rung.

A4b. PRODUCTION-HARM. A second evaluator is not in M1: the resource window read has its own copy of the own-status check.
   Code: north_star_internal.booking_window_blocked (db/migrations/0110_booking_resource_window.sql:8-19) calls booking_eval_block
   only for shared types; for a company-owned type it reads the status column itself (:12-18). Its caller resolves the operand
   with booking_block_operand (0110:120). The note never cites 0110.
   Scenario: Equipment is company-owned (the walkthrough creates it `entityOwned`, discovery :86). After M1, the hold on U-3 is
   refused, but the resource window (diary view) still shows U-3 as not blocked, because the company-owned branch never asks
   about drivers.
   Amend: M1 also replaces booking_window_blocked (or makes it call the shared evaluator with the company); add a control
   "company-owned unit with a driver in a blocking state reads blocked in the window" (red: 0110 body left as is). Note 0110:7
   ("a company-owned record ID only identifies a status within its company") when settling D3.

A5. WORDING-CLASS for production (no harm: S12b simply stays refused) but SLICE 1 CANNOT BE BUILT AS WRITTEN. G4 offers a class member, but a class-only member has
   no availability query, and both gates require one.
   Code: the offer returns nothing when the entity has no availability query (rules:179-180); the compiler refuses when
   `!availability.length` (booking.ts:470); the only code that mints an availability query is the named slot
   (slot:503); class.ts mints none. G2 speaks of "the minted availability query" as if it exists.
   Scenario: the walkthrough as it stands (Equipment booked only by class, S11). After G1-G5, S12b is still refused.
   Amend: add R5 to §3 and decide in G4: memberBlocks either needs no availability selection (then state which grant protects the
   member's status), or the class declaration mints the member's availability query. G5 "a slot or class" is only true for a slot.

A6. PRODUCTION-HARM (privacy; §8.4's grant claim does not cover this path). The order-page flag is exposed without the unit's grants.
   Code: booking_owner_usage (0062_booking_recovery.sql:173-179) authorises through booking_usage_owner, which checks two permissions,
   both on the owner record (0059_booking_fulfilment.sql:1052-1054); no resource permission is checked there. The unit's Q0/Q2 checks
   §8.4 relies on are in booking_availability (0090:1022-1023, 1062-1063), a different function.
   Scenario: a counter clerk who may read Rental orders but not Equipment availability opens RO-A and learns U-3 is out of
   service. §5.3 gives this path only `blocked`/`conflict` (no driver labels), so the leak is the unit's status, which X20 says to
   expose only after the target's grants ("Preserve Q0 and Q2 grants for each target and member before exposing a flag").
   Amend: either state that the owner-usage flag is a bare "this booking can no longer be served" with no driver type/state label
   and accept that as a door, or check the unit's grants before adding `blocked`/`conflict` to a claim. Extend C5 to this path.

A7. PRODUCTION-HARM (blocked forever). The "not every value" guard does not stop a blocking state with no way out.
   Code: a state is terminal when no transition leaves it (apply/lifecycle.ts:450-452). The note's own example (§1: "a carrier blocks a
   trailer while an Inspection is Failed") is that shape.
   Scenario: Inspection lifecycle Scheduled -> Passed | Failed, rule blocks on Failed. Trailer T-9 fails once; a new Inspection passes;
   T-9 stays unbookable until someone archives the old Failed record, and `blockedBy` shows only "Inspection / Failed".
   Amend: the drafter warns (or refuses) when a chosen blocking state has no path to a non-blocking state, with the sentence
   "{State} has no way out, so {Resource} stays blocked until that {Driver} is archived." Add a control that Done, Cancelled and
   archive each make the next hold succeed (today only the walkthrough covers "bookable again", and it is not a silent-harm control).

A8. PRODUCTION-HARM (a control that cannot turn red protects nothing). C3's named red is impossible under `flag`.
   Scenario: a builder breaks the diary lock in slice 3; C3 stays green because both sessions commit and the read then computes
   conflict=true from live rows; only C6's variant would notice, and it is listed as a sub-case.
   The conflict flag is computed at read time from live rows (0090:918-925, 1071); there is no stored "blocked at hold time", so
   "held with conflict=false" cannot be produced by the stated mutation once both transactions commit. C3 is real only under `refuse`
   (C6's "omit diary lock" variant). Also missing: a control for A4; a control that an unresolvable driver operand blocks rather than
   allows (red: NULL treated as false, as booking_eval_block does today for an absent operand, 0090:24); a control that losing the
   anchor operation never leaves a unit bookable (the anchor-retire chain is listed under ordinary tests). C2's red (a writer that
   cancels claims) is a mutation nobody would write; keep it but do not count it as discriminating.

A9. PRODUCTION-HARM (history; wrong record). Unblocking by re-link or archive leaves no trace on the unit, and move history is partial.
   Code: the transition writer records a move only for company-owned types (interp:6045-6064, `if (entity.legalEntity)` with no else);
   an enum-field driver changes by ordinary edit. The walkthrough's types are company-owned, so (i) below is for shared types.
   Scenario: someone with edit rights on Repair orders only re-points RO-17 from U-3 to another unit while U-3 is on the bench. U-3 is
   bookable at once; nothing on U-3 says it was ever down or who lifted it.
   Amend: state where "who put this unit down / who lifted it, and when" is answered for (i) a shared-type driver, (ii) an enum driver,
   (iii) a relink, (iv) an archive; if the answer is "nowhere", list it as a one-way door with a recommendation.

A10. PRODUCTION-HARM for D3 and D2 (scenario: company B opens a Repair order on a shared unit; company A's planner sees
   "Repair order / In repair", cannot open the record and cannot lift the block), WORDING for the rest. ONE-WAY DOORS. Not listed: (i) an archived driver unblocks (§8.3); (ii) an unknown stored value blocks (§8.9) while an
   unresolvable operand also blocks (§5.3) -- say which wins and how an administrator clears it; (iii) in-use possession never refuses;
   (iv) one rule per link, one hop only -- a Repair order whose units are on its line table cannot drive a block, because line
   tables have no list (apply/link.ts:241-245) and offers need "a Q0 list" (§5.2). That is the usual shape for multi-unit repair,
   fabrication and rental orders, so name it and its planned lift.
   Listed but unsafe as worded: D3 "any company blocks" is hard-coded, against the ruling that each business declares its rules;
   make it a declared choice on the rule (default "any company"), or record that the owner accepted it as fixed. The note does not
   check whether a company-B record can link a company-A unit ("the relation's existing scope rule, unchanged"), and C5 does not
   test company at all. I did not verify that scope rule either. D2 "never silent" depends on A4 and A6 and on someone opening the
   order: nothing notifies the Thursday booking's owner. The hard stop is real though: confirm and hand-over on a blocked unit are
   refused by the writer (0090 trigger, booking_guard_fixed_unit calls booking_require_unblocked for hold->confirmed and ->inUse), so
   the worst case is a refused hand-over on the day, not a broken unit sent out. Say that in D2 instead of "never silent".

A11. WORDING-CLASS for production (each fails loudly at build or publish), but the slices cannot land in the order given
   without them. DEPENDENCIES NOT NAMED.
   (i) Links are create-time only (apply/link.ts:39-44; discovery S04 expects the refusal). A business whose Repair order type is
       already published without a link to Equipment cannot adopt slice 2. The walkthrough avoids it by creating the type with the
       link; the note should name "links on a published record type" as a prerequisite for real tenants.
   (ii) BOOKING-SLOT-UI-1 is only a design branch (note line 6; no entry in docs/execution/ledger.md). Slice 1's "the picker shows U-3 Down", slice 2's "warning on its
       order" and C7's "reaches the order page" need it; C7 as written tests the data function only.
   (iii) The anchor-retire guard is not on main (slot.ts never mentions resourceBlocks). The note says slice 1 "should absorb" it;
       make that a hard precondition of slices 1 and 2, and extend it to class operations, which is where memberBlocks and class-member
       blockDrivers are anchored (§5.2 speaks only of "the anchor slot").

A12. WORDING / SPECIFICATION GAPS (no harm if fixed before build).
   (i) booking_require_driver_move(...) has no signature. Require tenant and environment from the trusted session
       (north_star_internal.trusted_tenant_id(), as 0050:568), the active release from the pointer, and "now" from booking_now() and
       the diary's decision_floor as the guard does (0090 trigger) -- never an argument from the caller.
   (ii) G1: say that the state column must carry its option domain in the storage payload, because the operand reads
       fieldContract.enumOptionIds (0090:13-14) and an empty domain evaluates to "blocked/invalid" for every unit (0090:29).
       Also say how G2's added selection avoids the repeat that apply/lifecycle.ts:503-507 guards against (its state selection id
       is minted at :514); I did not determine whether the two collide.
   (iii) Sentences still show raw IDs ("Unavailable ID: {id}") and the word "Retire"; the ruling is plain language.
   (iv) R3 cite (see section 1). (v) §5.3 says "one function family"; booking_availability and booking_owner_usage are also replaced.

====================================================================
3. Answers to the six questions
====================================================================
(1) Silent harm allowed: A2, A3 (policy says refuse, system flags), A4 and A4b (no flag), A6 (status leaks), A7 (blocked forever), A9 (unblocked
    with no trace). No client-supplied identity or time is trusted anywhere in the design, subject to A12(i). Existing claims are never
    cancelled or edited. Tenant and environment are filtered inside the definer functions as today.
(2) False claims about existing code: §5.4 hook and lock order (A1); §8.4 grant checks do not cover the order-page path (A6); G2/G4
    assume an availability query for a class member (A5); "one function family" misses 0110 (A4b); R3 cite (wording). The cites I
    opened and the ones I did not are listed at the end of section 1.
(3) One-way doors: A10.
(4) Controls that would not turn red: A8.
(5) Slice order: slice 1 blocked by A5 and A11(iii); slice 2 by A4, A4b, A6, A11(i)(ii); slice 3 by A1-A3.
(6) Is the Customize block generic? Mostly yes. Any record type with a link to any bookable type can drive it, the states are the
    business's own, nothing names repair, and it is a declared rule with a preview sentence that the assistant can draft. Limits to
    state plainly: the blocked side must be a booked resource or class member; the driver must be a header record with a create-time
    link (A10 iv, A11 i); the cross-company rule is fixed, not declared (A10).

E-signing ruling: not touched by this design. It adds no signing step, and S12b/S12c do not pass through one. Nothing to assess.
