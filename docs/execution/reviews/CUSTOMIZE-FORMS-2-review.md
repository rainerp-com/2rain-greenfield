VERDICT: FIX (3 production items, all small and all in the two new forms; the FORMS-1 owed items on the rate plan path are closed)

Reviewed: origin/packet/CUSTOMIZE-FORMS-2 at ce70604c8 against its merge-base with FORMS-1, b8c893ba4. LIGHT, one review; the
booking Tasks part read as Critical.
How: read-only, by reading. Nothing was run (no pnpm); CI was still running. `git diff a...b` is blocked in this session, so the
change list is a whole-tree comparison of `git archive` of b8c893ba4 and ce70604c8: 19 paths, the record's 17 changedPaths plus
RENTAL-CUSTOMIZE-GAPS.md and the record itself.
Merge mechanics: FORMS-1 has moved to e206c7ce9 (one commit after b8c893ba4) and FORMS-2 does not contain it. Both sides changed
the same line of the line stock form (customize-screen.ts:3167): FORMS-1 renamed the label to "Stock location", FORMS-2 kept
"Take from" and split the string. That line will conflict; decide which label wins. The reachability-producers change is
identical on both sides.

PRODUCTION ITEMS (FIX)

1. Document generation form: two source line tables into one target line table share field names, so the first-listed table can
   never be drafted. apps/web/src/customize-screen.ts:3351 names each line copy select `line <to table> <to field>` with no
   source table in the name, and the submission reads it the same way (:3398). A record type may have several line tables
   (apply/line-table.ts:74 refuses only a repeated label). The server keeps the last value of a repeated
   name (app-server.ts:1012-1016, Object.fromEntries over URLSearchParams).
   Scenario: Inspection has line tables Findings and Labour; Repair order has Lines. The form shows two fieldsets, "Findings
   into Lines" and "Labour into Lines", with identical select names. The owner picks "each Findings line as a Lines line" and
   chooses Part from Part in the Findings fieldset. The Labour fieldset posts the same names after it, so every Findings choice
   is replaced: an optional copy arrives empty (then `copy: []` fails `pairs.min(1)` and the owner reads "Some choices on that
   form are missing or were not offered"), a required one arrives as a Labour field ID (refused "can be copied only from ...").
   Nothing wrong is authored, but the form cannot do what it offers and the sentence blames the owner.
   Fix: put the source table in the name (`line <from> <to> <field>`) and read it back with both.

2. Document generation form: the P1 class is back. Two pre-selections by field order, one of them invisible.
   a. Link back (customize-screen.ts:3346): `<select name="backLink">` has no empty choice, so the first reference link from
      the new type to the source is selected. Neither sentence names it: the form preview says "creates a Repair order that
      links back" (document-generation-draft.ts:446) and the Approve text says "linked back to it" (render.ts:2239).
      Scenario: Repair order has links "Return inspection" and "Re-inspection", both to Inspection. The button is drafted with
      whichever was declared first; the owner has no text anywhere that says which. Every created repair order is then linked
      through the wrong link, and lists or totals that read the other link stay empty.
   b. Required copies (customize-screen.ts:3338-3342): a required field or link has no "Not copied" and no "Choose…", so
      `copy.from[0]` is selected. Scenario: Work order requires link "Customer"; Project phase has "Customer" and "Billing
      customer", declared in that order or the other. The form opens already bound to the first. The form preview does name it
      ("Billing customer into Customer"), but the Approve text names a copied link only by its target type (render.ts:2210-2216:
      both read “Customer”), so at Approve it cannot be told apart.
   Fix: as done for Starts/Ends: an empty "Choose…" unless exactly one choice or a label match (same label on both sides), the
   draft already refuses a missing required copy with a sentence; name the back link in both sentences when there is more
   than one.

3. Booking Tasks (read as Critical): the form and the drafter entry ship ahead of `limitBookingStates` and say nothing about
   when booking is allowed. Hold, Confirm and Cancel are written with a condition on the booking state only
   (booking-slot.ts:1283, 1321, 1334-1338), so after "Review booking Tasks" a Rental order offers Hold Equipment at Quote, at
   Order and at Contract alike. The repo's own record says so (BOOKING-SLOT-UI-1.md:52) and the member that would limit it,
   `limitBookingStates`, is in the design note only (BOOKING-SLOT-UI.md:331; I found no code for it).
   This is not wider than the hand path, and a role declared today already gets the same Tasks, so no new behaviour is
   introduced. But: the removed DRAFTER_EXCEPTION said these targets land "with limitBookingStates" (ai-draft-kinds.ts, old
   lines 444-449); BOOKING-SLOT-UI-1 records as owed "Until slice 3, booking is offered in every state of the owner; a rental
   setup must not go to a tenant before limitBookingStates lands"; and this packet's record, sentence and guidance carry none
   of it. `declareBookingSlot`'s guidance does say "this member does not decide it"; `addBookingSlotTasks`'s does not
   (ai-draft-kinds.ts:211-215), and the form sentence reads "so a person books it from the record" (booking-slot-tasks-draft.ts:155).
   Scenario: a rental business that books only at contract presses the one-button form; staff can now hold a unit against a
   quote, and nothing on the screen or in the review said so.
   Fix (text only): the form sentence and the guidance state that the Tasks are offered in every state of the owner until a
   state limit exists; the packet's Owed carries the BOOKING-SLOT-UI-1 sentence. No code gate is asked for here.

BOOKING TASKS: WHAT I CHECKED AND FOUND SOUND
- Start / end / resource. The form authors no binding. It sends one slot ID; the draft rebuilds taskIds and the bookings read
  from the role's own operation IDs (booking-slot-tasks-draft.ts:140-150) and apply writes the Tasks: interval input ->
  arguments.interval, resource input -> arguments.resourceId against the resource type's list query, quantity literal 1,
  Confirm and Cancel pinned to the role's booking ID and revision (booking-slot.ts:1284-1357). No pre-selection exists.
- Same member as the hand path. taskIds = bookingTaskIds(operationIds), bookings = ownerBookingsIds(owner), revision =
  slotTasksRevision: the three things applyBookingSlotTasks re-derives and compares (booking-slot.ts:1425-1434). The catalog's
  operation IDs come from live `booking.commitment/v1` unit operations keyed by slotId, which are the recorded role's IDs.
- Permission. The form calls service.draft(member, 'visualBuilder', undefined, actor) (customize-screen.ts:660-670), passing
  the same actor as the screen's general draft path (:819) and the FORMS-1 forms; I did not read the service behind it. The
  operations and their permissions are untouched. For a v1 role apply mints "See <Owner> bookings" from the owner's read
  permission (ownerBookingsRead), exactly as the hand path does.
- Server-side. The hidden slotId is re-checked against the catalog; an unlisted or empty one is refused before apply.
- Missing Tasks and page room are read as apply reads them: page.composition.actions, which is what recordComposition
  returns when the page has a composition and an empty list when it has none (apply/editor.ts:118-140).
- Not mirrored by the catalog (dead end, not a wrong authoring): `resourceNoList` (the resource type has no list to pick from),
  `bookingsTaken`, `capability`. A listed role can still be refused at apply with apply's own sentence; unlike docgen there
  is no trial apply.
- A tracked (v3) role without Tasks would get Hold, Confirm and Cancel but not Hand over or Return: the member only carries
  the three. I found no ordinary way to reach that state (a tenant type has its record page at declaration); noted only.

DOCUMENT GENERATION: WHAT I CHECKED AND FOUND SOUND
- Member shape: documentGenerationMember builds kind/schemaVersion/label/source/gate/target{kind create, entity, backLink,
  header, lines{from,to,map}, repeat} and parses it with the member's own schema; `ids` and any amount key are refused by the
  strict draft schema. `bill` cannot be drafted (no key for it); apply still refuses it by name and S36b asserts that sentence.
- Listing uses the binder's own per-pair rule (pairProblem split out of mappingProblem with no change of order or wording
  that I could see; the duplicate-target check and unfilledProblem stay in mappingProblem).
- The trial apply does not mutate the live release: apply works on structuredClone and only assigns keys onto the shallow copy.
- Server-side: every posted ID is checked against the catalog in draftDocumentGeneration; the screen only gathers values.
- Narrower than the hand path, by design or by accident:
  * (By reading, not run.) A pair is hidden when the trial of its first choices fails; the binder takes the currency copy
    from the button's own copies (canonical-model document-generation.ts:463-467). A required amount in a stored currency whose currency field is
    optional (or whose first listed currency source is not the amount's own) fails the trial, so the whole pair is not offered
    and nothing says why. Hand-typed JSON for the same pair applies.
  * Lines with no copy at all are refused by the draft (`pairs.min(1)`), with the generic sentence; the Approve text handles an
    empty line map, so the member seems to allow it.
- Cost: every Customize load runs a clone + normalize + binder per pair of types with a link back, and the drafter prompt gets
  every pair's full copy matrix as JSON. Fine at fixture size; watch it on a large tenant.

FORMS-1 OWED ITEMS
P1  CLOSED. Starts/Ends are selected only on a unique label match (strong words, then weak), else "Choose…"; an empty value is
    refused server-side (customize-screen.ts:3280-3288). Residual, acceptable: a label can still mislead ("Delivery window
    start" beside "Rental from"/"Rental to" selects the delivery field as Starts); the review names both fields.
P2  CLOSED. render.ts:1880-1896 adds "Reads the customer from …, the currency from … and the quantity from …".
P3  CLOSED. draftRatePlanBinding now requires a role per component when the invoice lists roles, a tax code when taxed, refuses
    a tax code on an untaxed invoice and two lines for one component (billing-binding-draft.ts:341-385).
Gap 1  CLOSED. { posting, lines: revenue } and taxed TAXED_LINES go through the form (invoice+role choice, taxCode), bytes
       asserted and applied.
Gap 2  CLOSED. Customers, start/end pairs, tracked slots, invoice-role pairs over all four cases; quantities in their own test.
Gap 3  CLOSED. All three FORMS-1 screen tests apply drafted[0].
Gap 4  CLOSED. addRatePlanVersion + bindRatePlan drafted as one change set with `definition`, bytes asserted, applied.
Gap 5  PARTLY. Rate plan: twelve empty or tampered submissions through the screen. Linked step and line stock still have none
       (empty step, tampered lines ID); only their draft functions are tested.
Wording 1 CLOSED (ZodError -> sentence). 2 CLOSED (role offered with its invoice, by label; role or tax code with "No invoice"
refused). 3 CLOSED (type filtered out, tested). 4 OPEN (`lines` in the catalog row, `lineTable` in the draft; unchanged).
5 OPEN and repeated (the two new EVAL_CASE_EXCEPTIONS are also dated 2026-12-10). 6 CLOSED as far as asked (the failure is
logged with the catalog's name; the form is still hidden). 7 OPEN and repeated (Status "CI RUNNING", Gates and record-claim head
8a345c630, tip ce70604c8).

TEST GAPS (most important first)
1. No docgen screen test would notice items 1 or 2. The one screen test (customize-forms.test.ts:930-985) posts every select
   explicitly, has one back link and one line table pair per fixture. Add: a source with two line tables into one target
   table, chosen first-listed, through the form; a target with two links back; a submission that leaves a required copy
   untouched, asserting what is selected in the HTML (as the rate plan test does for start/end).
2. The state gate, "Every press creates another" and "No lines" are never submitted through the screen; the `state <i>`
   checkbox path (customize-screen.ts:3380-3384) has no test at all. They are covered only on the draft function.
3. The docgen preview is asserted only by /that links back, copying/; a preview naming the wrong field would pass.
4. Booking Tasks has one fixture: a hand-built v1 role with all three Tasks missing. Not covered: a role missing one Task, a
   full page (the limit check at booking-slot-tasks-draft.ts:97-100), a resource type with no list (apply refuses, catalog
   lists), and nothing asserts what the added Tasks are allowed to do by owner state (item 3).
5. The empty-slot refusal asserts only "not 200, no ZodError"; it would pass on any failure, including a crash page.
6. P1 has a positive and a no-match test, but not the ambiguous case (two labels with "end") nor the FORMS-1 scenario itself
   (Requested, Start, End in that order).
7. `assert.throws(fn, JSON.stringify(input))` in the docgen "wrong" loop checks only that something throws; `ids` and `amount`
   throw a ZodError there, which the screen would turn into the generic sentence. No sentence is asserted for them.
8. Gap 5 above (linked step and line stock through the screen).

WORDING AND SMALL ITEMS
1. bookingSlotTasksSentence ends "A person confirms each." The Hold operation is written with confirmation 'none'
   (booking-slot.ts:981) while Confirm and Cancel are humanRequired. The Task itself has a Review step, so this may be true
   as the owner sees it; I did not trace the Task flow. Check the clause against it.
2. The booking form sentence does not mention that a v1 role also gets the new "See <Owner> bookings" read; the design's
   preview wording (BOOKING-SLOT-UI.md §3.7) has that sentence.
3. The ZodError sentence (customize-screen.ts:899-903) sits in the catch for every action on the screen, not only the forms:
   "choose from the lists" will also be shown for a schema refusal on a path that has no lists. I did not check whether the
   hand-typed JSON path can throw a ZodError into this catch; if it can, its refusal lost its detail and that is worth a look.
4. The docgen form's lead says "It never sets an amount you did not copy": true, but with item 2b an amount can be copied
   without the owner having chosen it. Goes away with the fix.
5. Rate plan: the tax code input appears when any invoice is taxed and names them; entering one for an untaxed invoice is
   refused with a clear sentence. Fine.
6. RENTAL-CUSTOMIZE-GAPS S36 says "bill refused in words": correct for hand-typed JSON; in the drafter it is guidance text
   only, since the draft schema has no way to ask for it. Accurate enough; no change needed.
7. Packet record: "no new runtime behaviour" holds; "Controls: None" is fair for Part A; add the booking-state Owed line
   (item 3) and refresh Status, Gates and head.

## Orchestrator ruling (2026-12-10T09:40Z)

FIX 1-3 applied in fix round 1 (full CI green 48495717520); MERGE after CUSTOMIZE-FORMS-1 (#254).
