VERDICT: BUILD WITH AMENDMENTS (amendments 1-16: 11 production-harm, 5 wording; control fixes 17-23; packet record note 24)

Read of origin/packet/TIME-CLOCK-DESIGN @ 566d1da1d (docs/design-notes/TIME-CLOCK.md, docs/execution/packets/TIME-CLOCK-DESIGN.md)
against origin/main @ 79fdcdac3. Read-only: nothing edited, committed, pushed or checked out; code read from a git archive.
"TC:n" = line n of docs/design-notes/TIME-CLOCK.md. Other paths are origin/main.

Option C (a platform capability with append-only revisions, one SQL writer, server time, server identity) is the right shape
and should not be redesigned. Most file:line claims about existing code are true (list at the end). The amendments below are
what the design would let go silently wrong, plus claims and controls that do not hold as written.

================================================================================
A. AMENDMENTS
================================================================================

1. [PRODUCTION-HARM] `switch` invents hours from a forgotten clock-out.
   Where: TC:359-360 (switch closes the open entry at instant T), against TC:348 and door 5 at TC:481 ("nothing closes an
   open clock automatically ... inventing hours is silent harm").
   Scenario: the business chose "switch". Ben forgets to clock out of RO-1042 on Tuesday at 17:10. On Wednesday at 08:00 he
   taps Clock in on RO-1050. The writer closes RO-1042 at Wednesday 08:00: a 23 h 45 min closed entry with source `clock`,
   no "Stated time" mark, and the "Open too long" mark gone because the entry is no longer open. It is in the total and, in
   slice 5, is costed and invoiced.
   Amend: under `switch`, an open entry older than `flagOpenAfterHours` is not closed by the switch. Clock in refuses with a
   sentence ("You are still clocked in to RO-1042 since Tuesday 08:15. Fix that entry first.") or the closed entry carries
   a permanent "closed by switch after N h" mark that blocks approval. Add a control.

2. [PRODUCTION-HARM] One-tap Clock in on a shared device records the wrong person.
   Where: TC:24-27 (Ana and Ben both use "the workshop tablet"), TC:307-308 (single step, no input, no review, one tap),
   TC:316 (promises a review line "This also clocks you out of RO-1042" that a no-review Task cannot show).
   Scenario: the tablet is still signed in as Ana. Ben taps Clock in. The entry is Ana's (principal and worker frozen,
   TC:114-115). Under `switch` the same tap also closes Ana's real entry on another order. Nothing on screen named a person
   before the write.
   Amend: the Clock in and Clock out buttons and the result always name the person ("Clock in as Ana Ruiz"), resolved by
   the server; under `switch` with an open entry elsewhere the Task has a review step. State whether a shared-device mode
   is out of v1 as an owner question (a one-way door on identity, not listed in §11).

3. [PRODUCTION-HARM] "Add time" and "Correct" for another person have no way to resolve that person's worker.
   Where: TC:115 (worker "from staff_linked_record()"), TC:353-356 and TC:495-496 (a lead adds time for someone else).
   Code: db/migrations/0123_staff_record_links.sql:97-109 resolves only the session principal
   (`north_star.principal_id`, line 101); there is no by-principal resolver on main.
   Scenario: Carla adds 4 h for Ben. Calling the existing resolver writes Carla's worker record on Ben's entry, so slice 5
   costs Ben's hours at Carla's rate. If a new resolver reads Ben's link "now", an entry stated for last Tuesday takes the
   worker Ben is linked to today, not the one he was linked to then.
   Amend: name the new function (a locking by-principal resolver), say which link applies (the link live at the stated
   start, from the append-only link rows), and add a control "added entry carries the subject's worker, not the actor's".

4. [PRODUCTION-HARM] Stated times are never checked against the person's other entries.
   Where: TC:143-146 (bounds are only "not in the future, end >= start"); the overlap rule at TC:357-362 runs only at
   clock-in on open heads (TC:421-422).
   Scenario: rule is "one job at a time". Ben has 08:15-17:10 on RO-1042. Carla adds 08:00-17:00 for Ben on RO-1043, or
   corrects his RO-1041 end from 12:00 to 14:00 while his next entry started at 12:31. Ben now has 17 h in a 9 h day; both
   are approved, costed and invoiced.
   Amend: `correct` and `add` take the person lock (they must anyway) and, when overlap is `refuse` or `switch`, refuse a
   stated interval that overlaps another non-void entry of the same person (`timeClock.overlapsOtherEntry`, with the
   sentence naming the record). Add a control.

5. [PRODUCTION-HARM] A company with no declared calendar has no work day, and no refusal is designed.
   Where: TC:119, TC:424. Code: `business_calendar_at` returns no row when nothing is declared
   (db/migrations/0073_business_calendar.sql:125-143); the existing refusing wrapper `business_day` (0073:159-165, "there is
   no UTC default") is bypassed by calling `business_calendar_at` + `business_day_of` directly. §7's refusal list
   (TC:397-406) has no calendar code.
   Scenario: a tenant without a calendar clocks in. The writer either raises a raw error or stores a NULL `work_day`; in
   slice 5 the rate "on the work day" is then selected on NULL.
   Amend: `work_day`, `calendar_id`, `calendar_version` NOT NULL; a `timeClock.calendarUndeclared` refusal with a sentence;
   a control. Also state that a correction that moves `started_at` recomputes `work_day` with the calendar version in force
   at the new start (TC:151 and TC:366 say "frozen" and do not cover a corrected start; slice 5 rates hang on that day).

6. [PRODUCTION-HARM] The default rules are hard-coded, against the owner ruling.
   Where: TC:222-225 ("the default is written in the binding's reader"), TC:460 (`0135` carries "the `refuse` default").
   Owner ruling: each business decides its rules as declared settings, nothing hard-coded.
   Scenario: a later migration changes the reader's default from `refuse` to `switch`. Every business that never declared
   rules changes behaviour with no release, no preview and no history; amendment 1 then applies to all of them.
   Amend: the first `addTimeEntries` in a tenant writes an explicit rules member (shown in the preview, TC:224) into the
   release; `time_apply` refuses a release with a time block and no rules. This is also an unlisted one-way door.
   Related gap: the design never says where the tenant-wide rules live in the pinned release that `time_apply` reads
   (TC:461 says "from the pinned catalog", but the catalog holds operations and rules belong to no operation).

7. [PRODUCTION-HARM] Slices 1-3 ship with no way to fix a wrong entry, while the preview promises one.
   Where: TC:542-545 (corrections are slice 4), TC:224-225 (slice 1 preview: "a person may set the end of their own open
   entry"), TC:543 (the "open too long" flag is slice 2).
   Scenario after slice 1: Ben forgets on Tuesday. Under the default `refuse` he cannot clock in anywhere on Wednesday until
   he taps Clock out, which closes a 23 h 45 min entry. It is in the total (TC:329), unmarked, and nobody can correct or
   void it until slice 4.
   Amend: move the lead's Correct end and Void (and their control C15) into slice 1 or make them slice 2, ahead of rules.
   Do not state a self-correct sentence in the preview before the slice that implements it.

8. [PRODUCTION-HARM] Clock out checks too little, and step 5 contradicts §7.6.
   Where: TC:427 (checks only `head.principal_id` and `head.revision`); TC:417-418 (step 5 "live, not archived" is not
   marked clock-in-only) against TC:376-378 and C13 (clock out works on an archived record).
   Precedent: `booking_apply` re-derives the target from the fact and checks it against the bound record and the released
   binding (db/migrations/0050_booking_commitments.sql:429-435).
   Scenario a: the clock-out operation of block A (a delivery) is called with an entry id from block B (a repair order).
   The entry closes under a permission, release operation and audit trail that belong to another record type.
   Scenario b: an order is archived while Ana is clocked in; step 5 as written refuses her clock-out and, under `refuse`,
   she cannot clock in anywhere.
   Amend: clock out requires `head.record_id = recordId`, `head.block_id = binding.blockId`, `head.state = 'open'`; step 5's
   archived check is clock-in only. `timeClock.alreadyClockedOut` ("You already clocked out at {time}", TC:385) is also
   the wrong sentence when the revision moved because a lead corrected the open entry.

9. [PRODUCTION-HARM] `ownUnapproved` is unbounded until slice 5, and a self-stated end needs nobody else.
   Where: TC:214, TC:350-356; approval arrives in slice 5 (TC:546).
   Scenario: with `ownUnapproved` in slice 4, every entry is "unapproved" for ever, so a person may restate the start and
   end of any of their past entries. With the default `ownOpenEnd`, Ben sets Tuesday's end to 23:59 the next morning.
   Both are marked "Stated time", so this is visible, not silent; the harm is that before slice 5 nothing reviews it.
   Amend: do not offer `ownUnapproved` before slice 5; state that a `stated` bound always blocks cost until approved.

10. [PRODUCTION-HARM] Invoiced entries can still be unapproved, corrected or voided; and the invoice quantity is undefined.
    Where: TC:444-451, TC:547.
    Scenario a: RO-1042 is invoiced with Ben's 8.92 h. Carla unapproves and corrects the entry to 6 h. The invoice keeps
    8.92 h and, because of the "at most once" key, nothing can invoice the difference or flag it.
    Scenario b: "a line per worker" covers several entries, but the uniqueness is described as one source key per line
    (TC:449-450); a per-entry source table is needed or two lines can cite the same entry.
    Scenario c: the design's own total is wrong by rounding. Ana 08:02-12:00 and 12:31-17:05, Ben 08:15-17:10 are
    14,280 + 16,440 + 32,100 = 62,820 s = 17.45 h, but TC:329 shows "Total 17.46 h", the sum of the three rounded
    figures (3.97 + 4.57 + 8.92). The same choice decides the invoice quantity.
    Amend: Unapprove, correct and void refuse while a live invoice line cites the entry (and say what a credited invoice
    releases); one source row per entry; totals and line quantities are computed from summed seconds and rounded once, with
    the quantity scale stated. Fix TC:329 to 17.45 h.

11. [PRODUCTION-HARM, access] A person can lose the only place they may clock out.
    Where: TC:245-246 ("clock out is never limited"), TC:333 (no permission, no Tasks), TC:338-339 (the indicator only
    links to the record page).
    Scenario: Ben is clocked in on a company B order; his company B membership or his role's minted permission is removed.
    The record page no longer opens, so the Clock out Task is gone; under `refuse` he cannot clock in anywhere.
    Amend: clock out of one's own open entry is authorised by `principal_id` alone and is reachable from the indicator;
    the indicator shows the record title only when the viewer can still read the record. `switch` closing an entry in a
    company the person can no longer access should be stated too.

12. [WORDING] §2 "What exists and is reused" lists things that are not on main.
    - `limitBookingStates` (TC:61): zero matches in packages/customization/src/patch.ts, apply/booking-slot.ts and
      ai-draft-kinds.ts on main. It is designed in BOOKING-SLOT-UI §3.6, slice 3, on branch packet/BOOKING-SLOT-UI-DESIGN.
    - `returnsToEntry` / T3 / T6 (TC:62): no `returnsToEntry` in any .ts file on main; docs/design-notes/BOOKING-SLOT-UI.md
      is not on main.
    - "confirmation `o0`" (TC:307): `o0` is an operation tier (packages/customization/src/apply/lifecycle.ts:196);
      confirmation is `none | humanRequired` (packages/canonical-model/src/schemas.ts:2839).
    - `headsAt` (TC:57, TC:433): a private TypeScript function over instants and a publication cut-off
      (packages/domain/src/billing/terms.ts:67-88). The cost freeze is in SQL on a date, so slice 5 writes a new SQL
      selection that copies the rule; it is not a reuse. C17 must test the SQL.
    - `time_receipts` (TC:136) keys the result by request key only. `booking_apply` also stores and compares actor,
      operation, input and release on replay (0050:247-251, 0050:460-464). Say the same, or a reused key returns another
      person's result.
    - The trust rows the executor returns (change document, domain event, invocation, outbox:
      packages/postgres-provider/src/booking-capability-executor.ts:344-349) are not mentioned in §4 or §8.
    - "no hard delete (AGENTS.md §5)" (TC:376): the rule is at AGENTS.md:114, inside §5 Gates. True.
    Split the table into "on main" and "designed elsewhere, not built".

13. [WORDING, slice order] Slices 2 and 4 are not parallel-safe, and `0136` is shared.
    Where: TC:549-550 ("no shared mount beyond the writer's migration chain"), TC:461 (`0136` serves slices 2-3).
    Both slices replace the whole `time_apply` body (house pattern: db/migrations/0126_booking_exact_sets.sql:2 is a full
    CREATE OR REPLACE of `booking_apply`). The later one silently drops the earlier one's branch unless it is rebased on it.
    Amend: serialize 2 -> 3 -> 4 (or 4 first, per amendment 7), one migration per slice.
    Also: slice 4 lists only slice 1 as its dependency (TC:545), but Correct time's offer condition is "the T5 offer rule"
    (TC:303), and T5 is BOOKING-SLOT-UI slice 3, which is not built. Name it, or give Correct its own offer rule.

14. [WORDING, unnamed work] Work the slices need that the design does not name.
    - Staff-page worker picker (TC:74-76, slice 1, "a small bridge"). The Staff page is a static form in the identity
      process (apps/api/src/staff-identity-http.ts:206-209). A composition `reference` input belongs to the app runtime.
      The eligibility reads are granted to runtime roles only (db/migrations/0125_staff_record_link_reads.sql:99, 118), and
      the boot check keeps serving roles away from the identity role (apps/api/src/staff-protocol.ts:48-53). I found no
      module-data grant to `north_star_identity` (not exhaustively checked). This crosses a security boundary; scope it as
      its own item or drop it from slice 1.
    - Time list (TC:320-333): a total footer, a per-row history popover, a "Show void" toggle, a running timer and row
      marks. `compositionDataset` has none of these (packages/canonical-model/src/schemas.ts:1082-1135). Only T7 is named
      as an extension.
    - Correct time (TC:303): date-time inputs "prefilled" from the row. `defaultFrom` exists for reference inputs only
      (schemas.ts:945-960). "The T5 offer rule" is about step 1's precondition on the page record and cannot express
      "this row is mine" for `selfCorrect`.
    - Clock out's Note (TC:302): no `note` column in TC:107-126; `reason` is for correct/add/void only.
    - `time_source` (TC:123) is one column in the table and two ("start_source, end_source") in its own description.
    - Minted `custom_` permissions grantable to a non-owner role is listed as "not verified" (TC:554). If it is false,
      no technician can clock in: it is a slice 1 dependency, not a footnote. Pin it with a test first.
    - Popup (TC:310-313): the filter requires both system bindings (packages/canonical-model/src/popup-actions.ts:108-114,
      265-271) and re-adds `expectedRevision` when it builds the Task (popup-actions.ts:451). "A one-line rule" understates
      it. The gateway's input parser accepts an absent `expectedRevision`
      (packages/runtime/src/semantic-operation-gateway.ts:3177-3179). I did not check the composition validator or a
      registered capability's input contract (moves require the key: semantic-operation-gateway.ts:2571-2575), so
      slice 1 should pin "a capability step with no expectedRevision is admitted" with a test first.

15. [WORDING, genericity] The block is generic for Customize-built, company-owned types only, and has no Customize entry.
    - TC:172-174 says `taskIds` null means "first-party owner", while TC:193 refuses every first-party type. One of the two
      is wrong. The refusal has precedent (packages/customization/src/apply/billing-binding.ts:213-220), but the owner
      ruling names "deliveries" (TC:10); if a first-party delivery type is meant, this is an owner question, not a detail.
    - No section says how the Customize screen offers the block. BOOKING-SLOT-UI has one (§3.7). TC:252-274 covers the AI
      drafter only, and slice 1 ships with the drafter excepted, so in slice 1 the "block" has no stated way in.
    - Nothing in the stored shape, the three members, T7 or the sentences is repair-specific: block per type, any
      lifecycle state field, generic Task labels. That part meets the ruling.
    - Only people with a sign-in linked to a Party with the Worker role can have time (TC:114-115, 0123:103-108). A
      subcontractor without a sign-in cannot, even through "Add time" (`principal_id` is required). Say so as a door.

16. [WORDING] Smaller points.
    - Clock-in input (TC:143-145) refuses three named keys. Use a closed list of accepted keys instead.
    - `switch` "closes the open entry" (TC:359) is singular; after a change from `allow` to `switch` a person may have
      several. Say all are closed at T.
    - A new start can fall before the same person's previous end if the host clock steps back between a clock-out and
      the next clock-in (TC:147-150 covers only one entry). Use greatest(now, the person's latest end).
    - "Same record twice refuses in every mode" (TC:362) can be a partial unique index on heads (principal, record) where
      open. `overlap` cannot be an index because `allow` exists.
    - The workflow channel executes as an AUTOMATION principal
      (packages/postgres-provider/src/workflow-gateway.ts:212-216). `staff_linked_record()` requires an active staff
      account for the session principal (0123:103-105); if the automation principal is not one (my inference, not
      checked), clock-in fails closed as `worker.notLinked`, a misleading sentence. State a HUMAN-only refusal in step 1
      of `time_apply`, and that `approvingHumanId` is never used as the entry's person. The serving gateway issues HUMAN
      actors (packages/postgres-provider/src/serving-gateways.ts:898-899); which actor the assistant channel issues I
      did not check, so TC:390-392 ("the assistant can clock a person in only as that person") is unverified.
    - `platform.time_apply` (TC:410): the precedent writer is `north_star_internal.booking_apply` (0050:398) behind a
      platform wrapper.

================================================================================
B. CONTROLS THAT WOULD NOT TURN RED AS WRITTEN (TC:505-524)
================================================================================

17. C1 (TC:507) [production-harm] The mutation "writer reads input.startedAt" cannot be reached: the `clientTimeRefused`
    check (TC:144-145) refuses the request first, so the test is green with the mutation in. Make the mutation "remove
    the refusal" and assert the refusal code, plus a second assertion that the stored instant equals the injected clock.
18. C6 (TC:512) [production-harm] Both examples stay green on an Auckland fixture. 23:30 in Auckland is 10:30 or 11:30
    UTC on the same date. 02:00 Auckland on the 9th is 13:00 UTC on the 8th, which is by chance the correct business day
    for a 04:00 boundary. Use an Auckland morning (08:00 is the previous UTC date) for the zone, and for the boundary a
    time whose UTC date differs from the business day (for example 02:00 in a zone west of UTC).
19. C9 (TC:514) [production-harm] In slice 1 an entry has revision 1 (open, `seconds` NULL) and revision 2 (closed).
    Summing revisions equals summing heads, and there are no corrections until slice 4, so "a corrected entry counted
    twice" cannot be built in slice 1. Assert the row count of the Time list in slice 1 and move the totals assertion to
    the corrections slice.
20. C2 (TC:508) [production-harm] On a person's first use, the insert of the `time_clock_people` row already makes the
    second transaction wait, so dropping FOR UPDATE can stay green. The test must start with the row present and hold
    the two transactions at a known point (two connections, not two awaits).
21. C10 (TC:515) [wording] "Remove the receipt lookup -> two entries": the same-record refusal (TC:362) and the receipt
    primary key stop a second entry anyway. Assert that the replay returns the first result and the same entry id.
22. C5 (TC:511), C12 (TC:519) [wording] C5 must run as the table owner (the runtime role has no table grants, TC:101, so
    the UPDATE fails with or without the trigger). C12 needs a test clock that advances on every call.
23. Missing controls [production-harm]: the entry's company is the record's company (write side of C4); the worker stays
    frozen after a relink (TC:115); clock out refuses an entry of another record or block (amendment 8); stated-time
    overlap (amendment 4); switch never closes an over-age entry (amendment 1); undeclared calendar refuses
    (amendment 5).

PACKET RECORD (docs/execution/packets/TIME-CLOCK-DESIGN.md)
24. [wording] The base SHA `79fdcdac3` (line 8) is the merge-base with origin/main: true. The control list (lines 32-36)
    inherits the C1, C6 and C9 defects; "C3 only the owner clocks out" (line 32) reads as the business owner and means
    the entry's person. Claim 4 (lines 24-25) inherits the picker problem in amendment 14. Decisions (lines 40-45) record
    none of doors a-f in section C. The gates on line 59 (Prettier, check-records.sh, the CI run) I did not verify.

STOCK: the design has no stock path (no movement, reservation or valuation is written), so "stock moved twice or never"
does not apply. The cost and quantity risks are amendments 1, 3, 4 and 10.

================================================================================
C. ONE-WAY DOORS (TC:470-485)
================================================================================

Listed doors 1-4, 7 and 8 are safe as recommended, with these conditions:
  door 5 (nothing closes automatically) is contradicted by `switch`: amendment 1.
  door 6 (tenant-wide overlap) is safe; the default living in code is not: amendment 6.
  door 8 (person frozen at clock-in) does not cover entries added for someone else: amendment 3.
  door 3 (round once at approval): rounding is per entry, so under `switch` many short entries each round up. Say per
    entry or per person per day before slice 5.
Not listed, and they are doors:
  a. The default rules and where they live (amendment 6).
  b. Time exists only for linked sign-ins; no shared-device or no-sign-in worker (amendments 2, 15).
  c. The entry's company is the record's company, frozen at clock-in (TC:112) - stated in §4, absent from §11.
  d. Open entries are excluded from totals and cost (TC:329).
  e. What an invoice does to an entry: locks it or not (amendment 10).
  f. One block per record type, with a permanent `blockId` (TC:167, TC:194) - half listed in door 7.

================================================================================
D. CLAIMS ABOUT EXISTING CODE THAT I CHECKED AND FOUND TRUE
================================================================================

0123:3-26 link table and two live unique indexes (update-refusal trigger is in 0125:5-17); 0123:30-50 target eligibility;
0123:97-111 locking resolver granted to north_star_runtime; 0125:19-57 ceremony-gated writer; 0125:84-99 lock-free twin;
0125:103-118 link state; compiler storage.ts:1556 and 1673 `accountLinkTarget`; staff-identity-http.ts:208 "Record ID to
link to this staff ID"; staff-protocol.ts:55-57 boot check; account-link-read-model.ts:14-53; surface-presentation-
schema.ts:83-101 viewer operands; 0050:120-122 `booking_now`; 0050:114-118 immutable trigger; 0050:27-38 owner cursors;
0050:398-430 and 0126:2 `booking_apply` (READ COMMITTED, principal against actor, fence FOR SHARE, operation from the
pinned catalog); booking-capability-executor.ts:303; 0073:128 and 0073:147; 0113:16 `module_civil_date` uses the zone
only; schemas.ts:826-847 value sources; schemas.ts:1279-1280 limits 12 and 24; apply/shared.ts:66 and :69;
billing-binding.ts:507-553; apply/editor.ts:118 and :191; ai-draft-kinds.ts:405-420; patch.ts:645; popup-actions.ts:
254-311; conditions accept `null` compares (schemas.ts:871-875); RENTAL-CUSTOMIZE-GAPS rows S12, S15, S32; X6-WORKERS
"party and its role are tenant-shared"; main ends at migration 0127; docs/design-notes/BILLING-SUPPLY-SEAM.md exists.
Files that exist as cited (contents not read): ADR-0047, ADR-0066, ADR-0074, ADR-0094, 0059_booking_fulfilment.sql,
0118_staff_company_memberships.sql, X21 and X30 design notes, test/unit/rental-customize-discovery.test.ts,
apps/web/src/message-catalog.ts.
Named dependencies that are not on main and are named as such: BOOKING-SLOT-UI slices 1 and 3 (build branch
packet/BOOKING-SLOT-UI-1 is in progress) and X5-DOCGEN (branches only).

NOT CHECKED: whether a minted `custom_` permission can be granted to a non-owner role; every grant to
`north_star_identity` (amendment 14, first bullet); whether a child dataset can use a platform read function with no
relation to the record (a possible slice 1 dependency; read-model wrappers exist, for example
packages/postgres-provider/src/booking-owner-usage.ts, but I did not confirm the dataset side); the composition
validator for a step with no `expectedRevision`; the assistant channel's actor; the state of X7 and X12; the contents
of the ADRs and of 0118; the web runtime's handling of a no-input Task as one tap; the packet's gates; no screen
walkthrough; no tests run (read-only, no pnpm).
