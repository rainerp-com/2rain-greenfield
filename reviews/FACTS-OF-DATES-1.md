Verdict: ACCEPT
fcf5f4564d7a753fab8f87a18a7c97f7995701e4

# FACTS-OF-DATES-1: code review

## Second reading: 3b8c2ea82 to fcf5f4564 only

Both blocking points are cured, and reading finds nothing the cures break. By reading only; nothing was run.

- **B1, cured.** `ownButton` carries `gateWhen` along and `withCopies` leaves a record out with the owner's sentence, in the press and in its preview. The button itself and the press for many now ask by one function (`conditionHolds`: company, not archived, one query for all rows). It is read after each row's revision, and the rows are held at that revision before anything is made, so a change in between is refused. Records of another company or that the person may not see are still only counted, never named. A press sent again still replays what it made. By hand: sections of 450.00, 450.00 and 1,200.00, the third waiting: two made, the third named. Test and money control are there.
- **B2, cured.** `statedOn` counts "not visible to you" as filled in; an empty link stays empty, a link the page does not state stays unknown. Nothing new is told. Unit test there.
- **Also changed, both right.** A link asked for itself now needs the "When ..., then ..." mark on an action too; `guardMove` does not go through that check, so it is not refused. The approver reads that the same date twice is 0 days.

Filed: the press for many still does not ask a linked record's own button that copies NO lines, for the stage or the condition (`ownButton` looks only at buttons with lines). For the stage this was so before this packet. The lane names it. A small follow-up, since an owner may expect the condition to hold there too.

**Join note, a ruling since:** included hours count until the CHARGE ENDED (RENT-STOPS-1), not until the return. RENT-STOPS-1 already has the one answer: `north_star_internal.booking_charge_ended` (stopped, else collected, else back; empty while it goes on). At the join `back_at` in `platform.booking_moments_for_records` takes it instead of the last end of use; a clean merge does NOT do this. Four things go with it: (a) the function must stand in a migration after RENT-STOPS-1's; (b) a hire that is stopped and still out then has a figure, where today it is empty; (c) that function also answers for a stop still to come, so settle whether such a day counts already; (d) the words "to the last return" (`booked-time.ts:49`), the reason for an empty figure and the approver's sentence that stopped time is not taken out must change. Example for the test: out 3 June, stopped 13 July, back 20 July is 1 month, 1 week and 3 days: 160 + 40 + 24 = 224, not 264.

The first review follows as it was written, on 3b8c2ea8273f6c8c30ac2ec6b06d198356b3d2f0; its "Blocking" part is closed by the above, and its join notes stand except note 4, which the ruling replaces.

# First review (REVISE, closed)

Base: f40dd0efc4008a360416bb4daa1ac3e989d22122 (merge-base with BATCH-276). By reading only: no test, build or database was run. All names and amounts are invented.

Two blocking points, both in the condition on a button. Each is a few lines in one place. The calculation and the rules on saves and actions are right as far as reading shows.

## What is right

- **The amounts of the brief, by hand.** 3 June to 20 July: one month to 3 July, then 17 days: 2 weeks and 3 days. 160 + 80 + 24 = 264; 280 used is 16 over. Two plain dates give 47 days, and so does the same clock hour; five minutes later gives 48 (1, 2, 4), a started day, as in the price block.
- **Calendar edges.** 31 January to 28 February is one month; leap years hold; a clock change neither adds nor loses a day, because days are counted on the company's wall clock. End before start, a missing date, a booking still out or with a gap: empty, never 0.
- **One meaning.** `BillingCalendar` now stands on the same `AnchoredCalendar`; its own cache and pinned boundaries are kept, so an old rating replays as before.
- **Dates through a link or the header** arrive in the same form as the record's own dates, with a time too: `readHeaderOperands` uses the same row reader. The header's change recalculates its lines; a posted or issued document is not recalculated.
- **The time of a booking** (0348) is read, never stored. The permission is asked for each company, for an assistant also for the person it acts for; without it the value is "Hidden", not smaller. Issued invoices do not move.
- **Rules on a link** are asked at create, edit, import, by the assistant, on actions, and when a link is set later (against the new target). The right is decided before "empty", so an empty and a filled link give the same refusal to a person who may not read the linked record. The linked record is read in the record's own company.
- **The press of a button** asks `gateWhen` before every kind of target (bill, clocked time, collect, credit, corrected time, undo, create). The writers compare the revision after it, so a change in between is refused. An undo is one commit: a refused condition undoes all of it.
- **Older releases.** The new rungs are asked only by designs with the new parts; what those designs say was refused by the older compiler.

## Blocking

### B1. The press for many passes the condition of the linked record's own button

`packages/postgres-provider/src/docgen-copied-lines.ts:256-268` (`ownButton`) and `:327-337` (`withCopies`); used by the press (`docgen-capability-executor.ts:527`) and by its preview (`:1290`).

A button with `perLinked` makes each record as the linked record's own button makes it, with its lines. `ownButton` takes that button's `gateStateIds` along and leaves a record out where the stage refuses it, or where the person may not press it. It does not take `gateWhen` along. `requireGate` (`docgen-capability-executor.ts:403`) asks only the pressed button, of the pressed record.

Scenario. A job has three sections. "Make work order" on a section copies its tasks, and the owner sets: only while "Order number" is filled in. Sections A and B have one (450.00 of tasks each); section C has none (1,200.00). On section C the button is gone and a press is refused. "Make all work orders" on the job makes three, C's 1,200.00 included, and the preview names C with its lines and no word of the condition. Expected: two, 900.00, and C left out by name with the owner's sentence.

Both parts are still closed in the real sign-in, so nobody there meets it today; it is open everywhere else. This is the "button on a linked record" door of the brief. It also undoes the ruling in SECTIONS-ONE-BILL-1: the press for all never goes further than the section's own button. The approver reads that a press "by anybody else, the assistant or another action is refused", which is then not so.

Cure: carry `gateWhen` in `OwnButton.buttons`, read its facts for each linked row, and leave a row out with `gateWhen.message` where `recordConditionHolds(...) !== true`, beside the stage in `withCopies`. Preview and press then agree. One test with three sections as above, and its control (money).

### B2. The page hides a button although its link is filled in, for a person who sees only their own records

`apps/web/src/surface-composition.ts:1066-1072` with `packages/postgres-provider/src/module-runtime-interpreter.ts:23151-23155`.

Where a role sees only its own records of the linked type, a link to somebody else's record is stated as `{ label: 'not visible to you', recordId: null }`. `firstStepGuardHolds` reads the null as an empty link.

Scenario. "Make work" on a quote is there only while "Customer" is filled in. A salesperson sees their own quotes and their own customers. Their quote of 1,350.00 is for a colleague's customer. The page shows "not visible to you" beside Customer and leaves "Make work" out, without a word, although the condition holds and the press would not be refused by it. The record says "filled in" and "empty" answer for everybody.

With "only while Customer is empty" the button is offered and the press refuses; that is harmless, and the same cure settles it.

Cure: a label equal to `NOT_VISIBLE_TO_YOU` counts as filled in (the interpreter states it only where a link stands). It tells nothing new: the same words are on the page already. One unit test.

## Filed (no round needed)

- `packages/customization/src/apply/validation.ts:49-58`: the "When …, then …" mark is asked only where all operations of the rule are saves. A hand-written `addValidation` on an action with a link in it carries no mark, so the list of closed parts does not see it. The forms and the assistant do not write one. Cure: ask a link operand for the mark on actions too.
- Two plain dates on the same day count 0 days, while the text says a started day counts; a booking out and back on one day counts 1. Say it in the text.
- A button that a "record follows" rule presses: with a condition that is not met, the person's own action is refused whole. The stage of such a button is checked when the design is drafted; the condition is not. A caution there would help.
- "Ready to bill" and the preview of an undo do not know the condition; the press refuses.
- A press sent again after the record changed is refused by the condition, as by the stage today.
- A person without the right to read the linked record cannot save a watched field where a rule looks at its stage, also when the choice does not need it. Said in the approver's text.
- No test counts between dates with a time that are read through a link.
- Ten older controls were validated, not run red (the record says so).

## Join notes (these merge WITHOUT a conflict)

1. **Migrations.** 0348 and 0349 are taken: BATCH-277 has 0347 to 0352 (`0348_bill_price`, `0349_paper_names`), BATCH-278 adds `0353_link_rests`, RENT-STOPS-1 has `0348_rent_stops`, CLOCKS-1 has `0348_clocks`. The file names differ, so git says nothing. On BATCH-278 the next free numbers are 0354 and 0355.
2. **`staff_member_closed_part` and `staff_part_waits`: the last text wins, silently.** BATCH-278's last text (0352) lacks this packet's five rows (`booking`, `calendarCount`, `whenThen` twice, `condition`) and `condition` in `staff_part_waits`. This packet's text lacks 278's `via`, `byKind`, `billPrice`, `savedRecords`, and `byKind` in the second one. RENT-STOPS-1 states both again too. The closing migration must be the last file and hold every row; the controls that point at 0349 move with it.
3. **Operation readers.** 256 and 257 here. 256 is also `BILL_PRICE` (277), `BOOKING_MOMENTS` (RENT-STOPS-1) and `CLOCK_START` (CLOCKS-1); 277 has 258 to 260, 278 has 261. `reader-rungs.ts` and `document-posting-engines.ts` merge clean with equal numbers. From 262 on is free on 278. Query reader 256 is not taken by another branch.
4. **RENT-STOPS-1** records "stopped" and "collected" as pauses, and 0348 reads only use: the figures stay "out to back" after a clean merge. If the time should end at the stop, only 0348 changes. `booking_moments` there and `booking_moments_for_records` here are two different functions.
5. **BATCH-278, a link set later.** The record says a link is chosen when a record is made; after 278 more links can change. `linkSetBindings` and `watchedRelationIds` are both still there in a trial merge, so the rule is asked again. Run the "customer / ourselves" test once with a link set later. A stored value still refuses a date through such a link.
6. **B1 after the join.** The trial merge with BATCH-278 leaves `docgen-copied-lines.ts` as it is here; it does not cure B1.
7. **Text conflicts that do show** with 278, among others: `derived-value.ts` (keep `savedRecords` and `calendarCount` / `booking`), `staff-review-kinds.ts`, `release-verification-service.ts`, `component-registry.ts`, `document-editor.ts`, `package.json`, `ci.yml`, the schema snapshot, `company-rule-pins.json`, `staff-kind-fields.json`.

## Not checked

No test, control, type check, browser page or production build was run. The release byte-for-byte claim, the speed figures and the snapshot are taken from the record.
