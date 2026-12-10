# SHIFTS — design read (Mythos 5.2)

```text
VERDICT: BUILD WITH AMENDMENTS (15 numbered; A1-A7 must be in the note before any slice-3 code, A8 before slice-4 code, A9-A11 before slice-1 code; A12-A15 before the slice each names)

Read: docs/design-notes/SHIFTS.md and docs/execution/packets/SHIFTS-DESIGN.md at origin/packet/SHIFTS-DESIGN 0a9e14671, checked against origin/main 506750fd6. Read-only; nothing edited, committed or pushed.

The core choice is sound and should stand: approved time off as a confirmed booking on the worker's unit diary. The exclusion is on the table, so every writer meets it, and a unit hold also pulls in every class the worker belongs to (0088:190-198), so "any technician" promises are in the locked set too. The problems are in how slices 3 and 4 reach that writer, and in what happens around it.

=====================================================================
1. ANSWERS TO THE QUESTIONS ASKED, IN ORDER
=====================================================================

Can time off and a dispatched job double-book?
  Not through the diary itself. Yes through five gaps the note leaves open:
  (a) by-hand slot Tasks on the Time off page (A1);
  (b) an approval the writer refuses because the time off has already started, with no decided fallback (A2);
  (c) a "whole day" resolved by a different day rule than the diary's (A3);
  (d) an ended time off whose record can still be edited (A6);
  (e) slice 4, where main records the decision without running the move (A8).

Can the move-books step bypass the exclusion, start guard, company scoping or by-hand rules?
  - Exclusion: no bypass if the step calls platform.booking_apply. The live text is 0088:80-82 (hold, confirmed, inUse; recordOutage excluded); nothing later redefines it. The note quotes the 0050:71 text.
  - Start guard: a table trigger (0137:29-30), cannot be bypassed. Inert for time off: a scheduled role cannot be handed over (0059:431).
  - Company scoping: enforced in the writer (0126:75-79). A company-owned worker must be in the request's company; a shared worker (no company) is bookable from any company. No bypass.
  - Permissions and grants: the writer checks the actor's own permissions (0126:82-84) and, for Confirm and Cancel, a single-use grant on exact command bytes (0126:94-108). The step cannot skip them, and as written it cannot satisfy them either (A4).
  - Resource blocks, eligibility, outages: SQL triggers and writer checks (0131:114-127; 0091:136). The step inherits them.
  - By-hand rules: ONE is bypassed. The second-possession refusal lives only in the TypeScript executor, on the stated ground that every door that creates a booking passes through it (booking-capability-executor.ts:225-229, :468-469). The step would be the first creator that does not (A7).
  - And the reverse: by hand bypasses the record (A1).

Time zone, DST, midnight-crossing shifts: three holes, A3, A9 and A10.

Breaks rewriting recorded entries: no. M3 is a read; C1 (byte equality of time_entry_revisions) is the right control. Pay-correctness issues in A13.

Refuse vs warn; can a warn silently commit: yes on non-page channels (A12). It does not end in a double-book, because the later approval is refused over the held job.

Migration, RLS, grants: M1 as sketched has an invalid constraint and unspecified definer reads (A9, A10, A11). M2 cannot be "SQL that calls hold and confirm" (A4).

=====================================================================
2. AMENDMENTS
=====================================================================
Each: failing scenario / what main does / what the note must say.

--- Booking correctness (slice 3) ---------------------------------------

A1. MUST. A slot booked by a move must be move-only.
  Scenario 1: Bea opens her own Requested time-off record and presses Hold, then Confirm. Her vacation is on the diary with no approval; C12 never fires. A later Approve is refused booking.slotOccupied.
  Scenario 2: a lead presses Cancel on an Approved request, or runs Change hours on its booking. The record still says Approved Tue-Thu, the diary is free on Thursday, dispatch books Bea, payroll still counts Thursday as vacation. C7 only locks the record's fields, not the booking.
  Main: declareBookingSlot mints Hold, Confirm, Cancel and Change hours, all on the owner's WRITE permission (booking-slot.ts:977), Hold with confirmation 'none' (:981), and puts Hold, Confirm and Cancel as Tasks on any Customize owner page (:550). The Time off type is exactly that. Whoever can edit a request can book it.
  Note must say: a slot named by addBookingOnMove gets no Tasks; its operations are refused on every channel (page, assistant, API, workflow, desk move) except from the move step; compile refuses addBookingOnMove on a slot that already has Tasks, and addBookingSlotTasks on a move-booked slot. Say where the refusal sits. Add control C13 (section 4).

A2. MUST. Time off that has already started or ended is refused by the writer; the note says it is admitted.
  Scenario: Ivo phones in sick at 07:30 for today 06:00-16:30; the lead approves at 08:00. Sent as a time, refused booking.startInPast. Bea's 13:00-17:00 Friday appointment approved at 13:05: refused. Sick yesterday: refused booking.elapsedInterval, always. (A whole-day 'date' for today is admitted and clipped to now; see A3 for why 'date' is not safe to use.)
  Main: on Hold, booking_resolve_window refuses end <= now, a 'time' start before now, and a 'date' start before today (0053:80-86, called with no previous agreement at 0126:189). maxBackdateDays is read only for a hand-over's effective instant (0126:224), never on Hold. So section 8 "Slice 3 admits up to 31" and Q9 cannot be met with "zero new SQL in the booking writer" (section 3).
  Note must decide one: (i) book only from the approval instant on, and nothing if it has fully passed; the record's From/To stay the source for hours; C7 compares the diary with the clipped interval. The writer already has interval kind 'now' (0053:65, :77: start is the writer's own decision instant), so (i) needs no writer change. Or (ii) change the writer to admit past starts, which makes M2 a real Critical writer change. Recommend (i): blocking the past has no dispatch value. Either way this is a one-way door that section 14 lacks.

A3. MUST. Say what a "whole day" is, by which day rule, and how the step encodes the interval.
  Scenario 1 (day rule): the tenant's business day starts at 06:00. module_civil_days gives civil midnight. A "Tuesday" sent as a 'date' books 06:00 Tue - 06:00 Wed on the diary, while the record and the hours treat Tuesday as 00:00-24:00. Bea can be dispatched Tue 00:00-06:00 on her day off. (If company calendar overrides are in use, the zone can differ too; 0073:14-15 says nothing grants the override setter in that migration, and I did not find a later grant.)
  Scenario 2 (night worker): Bea works 22:00 Thu - 06:30 Fri and takes "Thursday" off. Civil-day bounds end at 24:00 Thursday, so dispatch can hold her Friday 00:00-06:30, inside the shift she is on leave for, and her time-off hours come out as 2 instead of 8.
  Scenario 3 (DST): a zone that skips midnight. A local midnight sent without an offset has no instant; booking_boundary raises booking.unresolvedBoundary (0050:126-142) and the approval is refused.
  Main: Hold resolves in platform.inventory_tenant_calendars, the frozen mirror of the tenant default (0126:187-189; 0073:9-13), with its business_day_boundary for 'date' (0053:69-70). module_civil_days gives civil midnight at the calendar in force at one instant (0113:6-10), is granted only to north_star_module_runtime (0113:14), and is not "the version in force on each civil day" as section 6 says. TIME-CLOCK's work_day uses the business-day boundary (0133:310-312).
  Note must say: the step never sends 'date'; it sends 'time' with both offsets computed from instants, or 'now' for a start that has passed (A2); which day rule applies (civil day, business day, or the shifts starting on those days when a schedule exists); which role reads the calendar. Flag the day rule as a one-way door. Add controls C15, C16.

A4. MUST. Hold and Confirm in one move cannot run "with the move's attested grant".
  Scenario: the step holds, then confirms. Confirm needs a grant row matching its exact input, which contains the bookingId and revision the Hold just produced. No grant attested before the transaction can match, so Confirm answers booking.approvalRequired. If the step tolerates that, the hold expires after holdSeconds (up to a day) and the record stays Approved with a free diary.
  Main: grant matched on operation, request key, input bytes and channel, then consumed (0126:94-108); booking_id is generated in the insert (0050:43); attest is granted to the issuer login only (0053:32; 0105:68-69), so SQL in M2 cannot attest; the by-hand executor attests before its transaction (booking-capability-executor.ts:489-504), as LINKED-STEP does (linked-step-runner.ts:425). There is no one-step verb: binding operations are hold, confirm, cancel, changeInterval, setCapacity (booking-binding-schema.ts:55-61) and book is null (booking-slot.ts:96-101). Also expectedOwnerRevision must be the revision after the move's own update (0126:110-112).
  Note must decide one: attest the Confirm grant from the issuer login mid-transaction with derived keys (and say why a grant left behind by a rollback is harmless), or add an atomic book command to the writer (then M2 is a Critical writer change and section 3's claim goes). Section 16 lists this as unverified; as written it is not admitted. Add control C14.

A5. MUST. State the move's own rules.
  Scenario: the assistant channel runs Approve with no reviewed page; or Bea widens To while the lead is on the review screen.
  Main: LINKED-STEP requires one active move that a person confirms (canonical-model linked-step.ts:243-251), page channel only (linked-step-runner.ts:40), reviewed values re-derived in the transaction. Section 4.4 states none of this.
  Note must say: bookOn and cancelOn moves are humanRequired, page-only in slice 3, and the review carries the record revision, person and interval that the step re-checks.

A6. MUST. Every way out of a booked state must cancel, and the note must say what happens once the time off has ended.
  Scenario 1: the owner later adds "Reopen: Approved -> Requested", not in cancelOn. The record is Requested, the diary stays blocked, the fields stay locked.
  Scenario 2: Bea's Tue-Thu vacation has ended. Main has already closed the booking as 'completed'. She now edits To on the still-Approved record to the following Thursday. The lock is "while a booking is live", so it no longer applies: the record shows an approved extra week with no booking, dispatch is not blocked, and the hours count as time off.
  Scenario 3: on Monday the lead cancels that ended request because Bea in fact worked Thursday. The cancel step meets a closed booking and the writer answers booking.closed. Section 8 says Cancel "cancels that booking in the same transaction"; here it cannot.
  Main: any writer on the diary completes a scheduled confirmed booking once its agreed end has passed (0059:95-101, :385-405; same in 0088:395-401), and a closed booking refuses every command but a correction (0126:215-217).
  Note must say: compile refuses any transition out of a booked state that is not in cancelOn; the field lock is keyed on the record's state, not on a live booking; a cancelOn move over a completed booking succeeds without a booking step (and say what that does to hours); what "remove: true" does while bookings are live.

A7. MUST. The step creates a booking outside the executor that main relies on for a create-time rule.
  Scenario: addBookingOnMove is generic. An owner uses it on a slot that is also a billing source (the note's own example, a truck's maintenance window, or any rental role). The step calls booking_apply directly, so the second-possession refusal never runs and a record that already has use on that role gets a second booking by a move.
  Main: refuseSecondPossession runs in the executor only (booking-capability-executor.ts:242-299, called at :469), and its comment states the invariant the step breaks: every creator reaches booking_apply through the executor, and the linked-step runner creates nothing (:225-229). The handed-over start check beside it is backed by the 0137 trigger; this one has only the billing backstop the comment names.
  Note must say: either the step runs the executor's create-time checks, or compile refuses addBookingOnMove on a slot that a billing plan reads. Add control C22.

--- Approval (slice 4) --------------------------------------------------

A8. MUST, before slice-4 code. On main a worklist decision does not run the move.
  Scenario: the lead approves on Monday. The approval row says APPROVED; the record is still Requested and the diary is free until someone performs the move. A dispatcher holds Bea for Wednesday. When the move is finally performed it is refused over R-204. Bea was told yes. If the person performing it is Bea, the booking runs under her permissions.
  Main: move_approval_decide only writes the decision (0119:240-284); for a move, the gateway calls approvals.decide and nothing else (serving-gateways.ts:478-485); the decision is consumed later in the move's own transaction (0119:363-401). Only a proposed change is applied as the decider in one transaction (serving-gateways.ts:448-476). I did not read who performs the move afterwards.
  Note must say: for an addBookingOnMove move, the decision, the move and the booking commit together as the decider, and a diary conflict leaves the request undecided with the refusal sentence. Slice 4's test ("the lead decides from the worklist; the diary shows Time off") depends on this. Add control C17.

--- Schedules, zones, migration (slices 1-2) ----------------------------

A9. MUST, before slice-1 code. Schedule windows can overlap in instants and double the hours.
  Scenario: Bea's nights schedule ends Sunday; her days schedule starts Monday. Sunday's 22:00-06:30 shift and Monday's 06:00 shift overlap by 30 minutes; scheduled and time-off hours count it twice. Same for an 'extra' exception over a pattern shift, two exceptions on one day, and the last cycle day's night against day 1 (the compile rule names "same or next day", not the wrap).
  Also: the heads exclusion as written, "(tenant_id,environment_id,worker_entity_id,worker_record_id) WITH =", is not valid; a row value has no gist operator class. List the four columns, each WITH =.
  Also: the exclusion covers state='active' only, and the note does not say whether an ended schedule still counts for past dates. If not, past scheduled and time-off hours vanish on End. If so, a new schedule can overlap an ended one, which C9 claims to prevent.
  Note must say: schedule_windows returns merged, non-overlapping intervals; the wrap is checked at compile; ended rows keep their dates and stay in the exclusion (end by setting effective_to). Add control C18.

A10. MUST, before slice-1 code. One schedule per worker across companies is an unflagged one-way door, and it leaks.
  Scenario: Bea is a shared worker. Company A sets "Day shifts". Company B's lead sets a schedule and reads "Bea Kovač already follows Day shifts from 7 Dec." Q11 says company B never sees the pattern.
  Design: the heads key has no company, and manage is checked in the schedule's company_id.
  Note must say: whether a shared worker has one schedule tenant-wide or one per company; which company's permission governs; and an anonymous refusal across companies.

A11. MUST, before slice-1 code (and again for slice 2). The definer reads have no stated authorization.
  Scenario: a company B dispatcher calls schedule_windows with Bea's key and receives the shift label "Night" or an exception reason; or reads "Bea Kovač has asked for time off" for a request owned by company A.
  Note must say: schedule_windows and schedule_for_record take tenant and environment from the trusted settings, check the caller's read permission on the worker type per company, and return bare intervals outside the schedule's company; the pending-request warning needs read permission on the request. Extend C8 to cover these.

--- Warn, breaks, hours, sentences --------------------------------------

A12. Before slice 2. A warn can commit unseen.
  Scenario: the assistant, or a kit set, holds Bea on a Saturday or over a pending request. Hold has confirmation 'none' (booking-slot.ts:981), so there is no review step; the only trace is a mark on the desk.
  Note must say: the warnings are returned in the Hold result on every channel and shown again on the Confirm review; and state plainly that the safety net for a pending request is the refused approval. Add control C19.

A13. Before slice 5. Break rules.
  (a) Cliff. With "after 6 h deduct 30": 5:59 worked pays 5:59; 6:00 worked pays 5:30. One more minute costs 29. Either cap the deduction at (worked - threshold) or name the cliff in door 3 so the owner chooses it.
  (b) Day key. work_day is set per entry from the record's company calendar and boundary (0133:310-312), while the person and the rules are tenant-wide. Once companies can have their own calendars, one shift worked for two companies lands on two work days. Say what the day line groups by.
  (c) C3 cannot run on main. time_apply refuses any overlap mode other than 'refuse' (0133:246), so overlapping entries cannot exist yet. Mark C3 as owed when 'allow' ships, or build its fixture another way and say how.

A14. Before slice 3 shows hours. Time-off hours are underspecified for pay.
  Scenario 1: Friday 13:00-17:00 off against a 06:00-16:30 shift with a 30-minute unpaid break: 3.5 hours or 3.0? The note says "minus planned unpaid breaks" with no rule for a part shift.
  Scenario 2: the request showed 30.00 hours at approval; a lead then adds an exception or re-sets the schedule from an earlier date; the export says 20.00. C11 covers pattern edits only.
  Note must say: the part-shift break rule, and the instant at which time-off hours freeze.

A15. Before slice 3. Refusal sentences for Approve cover only a named job.
  Scenario: Bea is one of three technicians and three unnamed places are promised for Wednesday. Her time off would be refused by the class check (0126:143-159, :239; I did not read booking_class_check itself), and "Bea is booked on R-204" does not apply. Same for a worker marked Inactive (booking.resourceBlocked), an outage (booking.unitOutage, 0131:124-127), a cross-company link (booking.endpointUnavailable), booking.slotOccupied.
  Note must say: one sentence per code the step can receive, or a named generic.

=====================================================================
3. CLAIMS ABOUT MAIN THAT ARE FALSE OR STALE
=====================================================================
F1. Sections 2 and 8, maxBackdateDays. It does not bound a Hold's start; it bounds a hand-over's effective instant (0126:224). And "slot choices fix scheduled and 0 (booking-slot.ts:89-90)" is true of the v1/v2 shape only; the v3 shape already admits tracked and 0..max (booking-slot.ts:131-142).
F2. Section 3, "zero new SQL in the booking writer". Contradicted by Q9 and by section 16 item 1 (A2, A4). It can be made true by A2(i) plus mid-transaction attestation.
F3. Sections 4.4 and 5, "as LINKED-STEP's runner does (linked-step-runner.ts:357)". :357 is prepareLinkedSteps, which runs before the transaction; the in-transaction half is runLinkedSteps at :468. LINKED-STEP does one pre-attested Hand over on an existing booking, never a create (A4, A7).
F4. Sections 11 and 13, "the X30 approved-move path (serving-gateways.ts:442-448)". Those lines are the worklist lookup. An approved move is only recorded (:478-485; 0119:240); no move runs (A8).
F5. Sections 2 and 6, module_civil_days. DST-correct, yes; but civil midnight, one calendar version per call, module role only, and not the day rule the diary or the time clock uses (A3).
F6. Section 7 and C3, "under overlap: 'allow'". Not on main (0133:246).
F7. Section 2, the exclusion text at 0050:71. The cite exists but the live constraint is 0088:80-82.
F8. Section 8, the lock and Cancel assume the booking stays live. Main completes it at its agreed end (0059:385-405) (A6).
F9. Section 4.4, "a second live booking per role is impossible anyway (booking_live_owner_slot)". True, and it is what lets a by-hand Hold block the Approve (A1).

Verified as cited: 0133:18-61, :98, :201, :372, :398; time-clock.ts:66; 0126:2, :242; booking-slot.ts:412-425, :94-104; booking-binding-schema.ts:34-40, :64, :184-195; booking-rules.ts:43-47; 0090:1-42, :918-925; 0131:1-30, :120-125; patch.ts:332-361, :369-388, :502-506; apply/linked-step.ts:38; canonical-model linked-step.ts:230-233; 0119:26, :240; 0113:3; schemas.ts:2609.

Not verified:
- The content of the cited note sections (TIME-CLOCK 4.3, 5.2, 8; X17 "Who can see a row"; BOOKING-SLOT 3.6; UNIT-DOWN 2). The headings exist; I did not read them against the claims.
- Who performs an approved move after the worklist decision (A8).
- Whether company calendar overrides are reachable on main (A3, A13b).
- The class check's own code and refusal code (A15).
- Whether a company-scoped lead passes the resource read check on a shared worker: 0050:243 admits only tenant-wide memberships when the resource has no company. This applies to every booking of a shared worker today, not just time off.

=====================================================================
4. MISSING EXPECTED-RED CONTROLS (silent harm)
=====================================================================
C13 (A1) Remove the move-only guard: by-hand Cancel on an Approved request leaves the record Approved and a dispatch Hold succeeds; by-hand Hold+Confirm books an unapproved request.
C14 (A4) Step holds but does not confirm: after holdSeconds a dispatch Hold succeeds while the record is Approved.
C15 (A3) Send whole days as 'date' under a non-midnight business day: diary interval differs from the record's day bounds.
C16 (A3) Send a local midnight without an offset on a day that skips midnight: approval refused, or the wrong instant booked.
C17 (A8) Decision commits without the move: approval APPROVED, record Requested, no booking, dispatch Hold succeeds.
C18 (A9) Return unmerged windows: scheduled hours across a schedule change or an extra shift are counted twice.
C19 (A12) Drop warnings from the non-page Hold result: an off-shift hold by the assistant returns no warning.
C20 (A6) Add a transition out of Approved that is not in cancelOn: record not Approved, diary still blocked. And key the lock on a live booking: after the time off ends, To can be extended on an Approved record with no booking behind it.
C21 (A2) Whichever rule is chosen: approve after the start; assert the diary holds exactly the decided interval.
C22 (A7) Let the step create on a billed role without the executor's check: a second booking on a record that already has use.
Extend C4: add a class-place assignment naming Bea, an unnamed class promise that her time off would short, Change hours or a desk move onto the time off, and a swap to Bea. Today it lists Hold on three channels only.
Extend C7: assert both directions (record fields and the booking's own interval).
Extend C8: schedule labels, exception reasons and the pending-request sentence (A11).

=====================================================================
5. ONE-WAY DOORS NOT FLAGGED IN SECTION 14
=====================================================================
D1. What a whole day is and which day rule resolves it (A3). Changes every stored time-off interval.
D2. The past part of time off is not on the diary, or the writer admits past starts (A2).
D3. Move-booked slots are move-only for good (A1). Changes what a declared slot means.
D4. One schedule per worker tenant-wide versus per company (A10).
D5. When time-off hours freeze (A14). Feeds payroll.
D6. What an ended time off is: main closes the booking as completed, so the lock, Cancel and the hours need a rule that does not depend on a live booking (A6).
D7. Door 3's paid-time formula has the threshold cliff (A13a); the owner should see that when ruling on it.
D8. patternId, blockId and slotId are marked permanent in section 4 but not listed as doors.

=====================================================================
6. SOUND, DO NOT REDESIGN
=====================================================================
- Time off as a diary booking rather than declareResourceBlock; the reasoning in section 3 is correct against 0090 and 0131.
- Refuse only what was approved; warn for off-shift and pending (Q1, Q2), given A12.
- Breaks as a derived day line with no entry revision; union of intervals for worked time; freeze at TIME-CLOCK approval in an append-only table of its own.
- Frozen pattern per schedule; length from instants across DST; append-only schedule rows with a schedule_apply writer on the time_apply pattern.
- Slice order, and shipping the diary block (slice 3) before approval (slice 4), once A1 closes the by-hand path that would otherwise make slice 3's permission-guarded Approve optional.
```

## Orchestrator ruling (2026-12-10)
BUILD WITH AMENDMENTS accepted: all 15 folded into the note, in the order the read requires (A9-A11 before slice 1; A1-A7 before slice 3; A8 before slice 4; A12-A15 before their slices). No confirm read; the same lane amends then builds slice 1; slices 3-4 (time off booking) get a Critical code review that checks every amendment.
