# CUSTOMIZE-FORMS-2 — FORMS-1 review fixes on the rate plan path; a button that creates one record from another and a booking role's missing Tasks by screen form or by asking the AI drafter

Status: AMENDED (on TRAIN-3; full CI rides an integration train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48909055567

LIGHT mode (one code review after). Not Critical by pathspec: no migration, no grant SQL, no new runtime behaviour, no new rung. Branched from `packet/CUSTOMIZE-FORMS-1` (not merged yet); FORMS-1, with `main` (WALKTHROUGH-REAUDIT-1) merged in, is merged here. Part A answers the FORMS-1 review (2026-12-10, verdict MERGE); Part B closes the two members FORMS-1 left owed (item 4 of `RENTAL-CUSTOMIZE-GAPS.md`). Stops taken: none.

## Claims

1. P1: the rate plan form pre-selects Starts and Ends by what a field's label says (start/begin, then from/out; end/until, then to/due/return), never by field order; with no single match it shows an empty "Choose…" the submission refuses in a sentence.
2. P2: the review sentence names the fields billing reads: "Reads the customer from “Customer”, the currency from “Currency” and the quantity from “Units”." (a link by its page label).
3. P3: `draftRatePlanBinding` enforces what its guidance promises, as `draftLinesProblem` does at apply: every plan component names a posting role when the invoice lists roles, a tax code when it is taxed, none when it is not; one line per component.
4. The posting role is offered only with the invoice that allows it ("Fee note, each charge posted as Revenue", one choice per invoice and role); a role or tax code with "No invoice" is refused, not dropped. A ZodError reaches the owner as a sentence, never raw JSON. A record type whose only required text is its currency is not offered. `formOffers` logs a catalog it cannot read; the catalogs are tested directly.
5. `declareDocumentGeneration` (create): catalog `documentGenerationTargets` lists pairs of company-owned types you built with a link back, the source's states, and per field or link of the new record (and per line table pair) the fields or links it can be copied from on its own, using the binder's own per-pair check (`documentGenerationCopyProblem`, split out of `mappingProblem`). An amount in a stored currency lists the currency copy it needs and the draft requires it. A pair is kept only when apply accepts its first choice. `bill` is not offered (apply refuses it in this version).
6. `addBookingSlotTasks`: catalog `bookingSlotTasksTargets` lists roles whose owner page lacks Hold, Confirm or Cancel, read from the role's own operations; the draft writes the same bytes as `draftBookingSlotTasks` from the chain.
7. Screen forms (Pages, buttons and calculations) and drafter entries for both, through the same draft functions; their dated `DRAFTER_EXCEPTIONS` removed.

## Decisions

- Drafter keys for the button are flat (`raiseFrom`, `creates`, `copy`, `copyLines`, `whenStates`): the tool schema refuses `source`/`target` as text in one kind and an object in another.
- The form lists copies in the new record's field order; the drafted member's copy order follows the choice (bytes otherwise equal to the fixture).
- Eval: dated `EVAL_CASE_EXCEPTIONS` for the two kinds (scored offline by a scripted model; a capped live run is owed).
- Rental audit: S36 (create) drafted from the catalog, byte-equal to the typed member; S36b (bill) stays refused in words, kind registered.

- Carried from FORMS-1 and fixed here: `customize-forms.test.ts` added to the unit inventory and reachability producers; the line stock form split so the web SQL guard does not read `<select …>…Take from` as SQL (first full run 48467528656 red on exactly these).

## Controls

None: no silent-harm claim. P3 narrows what apply already refuses (`draftLinesProblem`); the catalogs only narrow what apply and the binder refuse.

## Gates

- Full CI on `90b1ac9d1` (after merging FORMS-1, now with `main`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48489932534 (conclusion pending). Before the merge: run 48475376011 green on `8a345c630`.
- Local: typecheck, `tsc -p tsconfig.build.json`, eslint, prettier, test:unit.
- `test/unit/customize-forms.test.ts` (21): every screen test applies `drafted[0]`; billing cases `{ posting, lines: revenue }` and taxed `TAXED_LINES` submitted through the form (bytes and apply); every listed customer, start/end, quantity, tracked slot and invoice-role pair applies; a plan version and its binding in one drafted change set; empty and tampered submissions refused in sentences; docgen form and drafter bytes for inspection → repair order and survey → job (links, quantity, stored-currency amount), every listed back link, copy, line copy and state applies; booking Tasks over a `booking.slot/v1` role.
- `billing-binding-customize`: the two preview sentences now name the customer and currency fields.

## Test it yourself

1. `corepack pnpm dev`, open `/?customize`. Build a Rental order with a required customer link, currency, "Pickup" and "Drop-off" date-times, a weekly rate plan and a posted receivable invoice.
2. Documents and reports → "Bill Rental order by a rate plan": Starts and Ends show "Choose…"; Review refuses until both are chosen. Pick "Fee note, each charge posted as Revenue"; the review reads "Reads the customer from … and the currency from …".
3. Build a Project phase and a Work order with a link "Project phase" and lines on both. Pages, buttons and calculations → "A button on Project phase creates a Work order": name it, copy Name (required) and the lines. Approve, Activate; the button on a phase creates a work order that links back.
4. Repeat 2-3 by asking the assistant ("bill rental orders weekly onto the fee note as revenue", "add a button on a project phase that raises a work order with its lines"); each proposes the same change.

## Fix round 1

Review verdict FIX (2026-12-10); `packet/CUSTOMIZE-FORMS-1` merged in at `f43e9c53e` (merged by another lane in `90b1ac9d1`; this round builds on it) (both sides changed the lines take-stock form in `customize-screen.ts`: kept FORMS-1's "Stock location" label and the FORMS-2 docgen forms). Rulings, all taken:

1. **Docgen line-copy names.** Each line-copy select is `line <from> <to> <field>` and is read back with both tables, so two source line tables into one target no longer overwrite each other (the server keeps the last repeated name). Screen test with two source tables (Tasks, Materials) into one (Lines): each is drafted from the chosen table's own copies.
2. **No first-choice pre-selection (P1 again).** The back-link select and each required copy start at "Choose..." unless there is exactly one choice or one whose label matches (the source type's label for the back link; the field's own label for a copy). An empty back link or required copy reaches the draft's own sentence ("Choose the link on ... that points back", "Copy a value into ...: required on ..."), not the generic one. The form preview names the back link ("links back through <label>") and the Approve text names it when more than one link on the new record points at the source type; copied links are named by their own label there. Tests, including two links to the same type.
3. **Booking Tasks text.** The form sentence and the drafter guidance say the Tasks are offered in every state of the record until a state limit is set (`limitBookingStates`, built in BOOKING-SLOT-UI-3), that Hold takes effect when pressed while a person confirms each Confirm and Cancel (the old "A person confirms each" was wrong for Hold, confirmation `none`), and that the page also gets the "See <Owner> bookings" read. The packet Owed carries the BOOKING-SLOT-UI-1 sentence.
4. The ZodError sentence is shown only for form (`draft`) actions. An empty back link, an empty booking slot and a chosen line table with nothing copied now reach their own sentences instead of the generic one.
5. Tests added (`test/unit/customize-forms.test.ts`): two source line tables by name and through the screen; no pre-selection and the refused empty choice; label-match and single-choice pre-selection; state gate, "Every press creates another" and "No lines" through the screen; preview asserted by exact field names; Approve text with two back links; a booking role missing one Task; the empty-slot refusal asserts its sentence; ambiguous "end" labels not pre-selected; `assert.throws` on the docgen refusals now carries the expected message (the old third argument was only a failure label).

Not found in the repository: the review's wording items 4-7 and test gaps not named above. Only the items stated in the task were done.

## Integration onto TRAIN-3

- `packet/CUSTOMIZE-FORMS-1` at `6875f5e45` merged (two parents): FORMS-1 carries `origin/packet/TRAIN-3` `c3910fd26`
  and its own re-records. One conflict, `ai-draft-kinds.ts` `DRAFTER_EXCEPTIONS`: both sides deleted entries (this
  packet: `addBookingSlotTasks`, `declareDocumentGeneration`; DRAFTER-COVERAGE-S1: the two template kinds); all four go.
- Review fixes 1-3 (`CUSTOMIZE-FORMS-2-review.md`): already applied in Fix round 1 above (`d4c045727`); verified present
  on this base (line-copy names `line <from> <to> <field>`, no first-choice pre-selection, booking Tasks state sentence).
- Re-recorded fab-project-discovery B21, B24, B25: drafter coverage of `declareDocumentGeneration` false -> true. Cause:
  CUSTOMIZE-FORMS-2 (its own drafter entry). B28 went red only as their cascade and is unchanged. Inherited from
  FORMS-1: B15, B15b, B26 and the `_return` pin in `customize-forms` (causes in FORMS-1's record).
- Gates on TRAIN-3 (local): typecheck, eslint, prettier, regen-shared --check; test:unit 1574 with 5 red, all the
  fab-project steps above, then fab-project-discovery 49/49 after the re-record; customize-forms + billing-binding
  74/74; rental-customize-discovery 52/52, slowest step 43.8 s (limit 90 s). No PostgreSQL file owned.

## Owed

- Booking Tasks added here are offered in every state of the record until a state limit is set (BOOKING-SLOT-UI-1: "Until slice 3, booking is offered in every state of the owner"); `limitBookingStates` is built in BOOKING-SLOT-UI-3.
- A capped live eval run for the two kinds; no browser walkthrough or screenshots.
- `bill` (X5 slice 2) has no form or drafter entry until apply accepts it.
- A stored-currency amount copied into an amount of another currency field is not offered (the binder needs one currency copy per amount).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CUSTOMIZE-FORMS-2","base":"f43e9c53e7dac8297b18331e4ee3471c47a3818b","head":"d4c045727257cbeb834fd659aea339b94cad36d5","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","packages/canonical-model/src/document-generation.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/billing-binding-draft.ts","packages/customization/src/booking-slot-tasks-draft.ts","packages/customization/src/booking-slot.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/index.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","test/agent/build-eval-cases.ts","test/helpers/billing-drafts-fixture.ts","test/unit/billing-binding-customize.test.ts","test/unit/customize-forms.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/document-generation-draft.ts","name":"documentGenerationTargets"},{"path":"packages/customization/src/document-generation-draft.ts","name":"draftDocumentGeneration"},{"path":"packages/customization/src/booking-slot-tasks-draft.ts","name":"bookingSlotTasksTargets"},{"path":"packages/customization/src/booking-slot-tasks-draft.ts","name":"draftBookingSlotTasksChoice"},{"path":"packages/canonical-model/src/document-generation.ts","name":"documentGenerationCopyProblem"},{"path":"packages/customization/src/billing-binding-draft.ts","name":"draftRatePlanBinding"}]}
```
