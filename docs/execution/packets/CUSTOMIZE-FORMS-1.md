# CUSTOMIZE-FORMS-1 — the owner wires a linked step, lines that take stock and a rate plan binding by screen form or by asking the AI drafter

Status: AMENDED (on TRAIN-3; full CI rides an integration train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48909055567

LIGHT mode (one code review after). Not Critical by pathspec: no migration, no grant SQL, no new runtime behaviour, no new rung. Closes item 4 of `RENTAL-CUSTOMIZE-GAPS.md` ("What still blocks the walkthrough", packet/WALKTHROUGH-REAUDIT-1) for the three members on the walkthrough's path. Stops taken: none.

## Claims

1. One shared catalog per member in `targets.ts` (`linkedSteps`, `lineStock`, `ratePlanBindings`), each omitted when it offers nothing so other targets keep their bytes; read from the live release with apply's (and, for linked steps, the compiler's definition-level and two storage) rules.
2. `addLinkedStep` (`linked-step.ts`): record types you built with a lifecycle, their moves a person confirms (no approval, no review fields, no step yet), their single stored links to a company-owned type, and that type's linkable operations read through `linkableBooking` — never a hard-coded Hand over, so LINKED-STEP S2's Return is offered without a form change. Mutual steps and shared ownership trees are not offered.
3. `declareLineStock` (`line-stock-draft.ts`): one target per lines table with an Item link, a number field and a Location link (lines or record); each choice filtered by L1-L5, L8, L15, and the target kept only if apply accepts its first choice (L11, L13, page room). The draft writes slice 1's button take, quantity only.
4. `bindRatePlan` (`billing-binding-draft.ts`): unbound plan versions, record types no plan bills yet with their customer, currency, date-time, quantity, text fields and tracked roles, and receivable invoice types with lines, their posting roles and tax. The draft refuses an unlisted ID, a field in two roles, a zone not in the catalog, a text customer with Generate charges, an unknown component, an unlisted posting role, and `ids`.
5. Screen: one form per target (a plain form cannot narrow one select by another), each turned into the member by the same draft function the drafter uses (`customize-screen.ts`).
6. Drafter: three `DRAFTER_KINDS` choice entries, prompt sections, conversion in `ai-draft.ts`; the three dated `DRAFTER_EXCEPTIONS` lines removed.

## Decisions

- The line-stock draft names the lines table `lineTable`, not `lines`: the tool schema refuses a key that is text in one kind and an object in another (`declareOpenItem.lines`).
- A link's label lives on the pages that show it, not on the relation; `relation-labels.ts` reads it from the surfaces (falls back to the target type's label).
- The rate plan form sets one timing for every component of the chosen plan and one posting role and tax code for every drafted line; the drafter can set them per component.
- A billing refusal at apply stays final for the drafter (not added to the repair allowlist): no new drafter behaviour.
- Eval: dated `EVAL_CASE_EXCEPTIONS` for the three kinds (scored offline by a scripted model; a capped live run is owed).

## Controls

None: no silent-harm claim (the catalog only narrows what apply and the compiler already refuse).

## Gates

- Full CI on `f43e9c53e` (after merging origin/main at WALKTHROUGH-REAUDIT-1): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48479483515 (conclusion verified success). Earlier dispatches 48459997341 and 48469161499 failed on the suite file inventories (reachability producers, hygiene list) and the SQL-phrase guard (`select … from` in a form label); fixed.
- Local: typecheck, `tsc -p tsconfig.build.json`, eslint, prettier, test:unit, `test-reachability`.
- `test/unit/customize-forms.test.ts` (10): per member, the screen form drafts the fixture member's exact bytes (linked-step, line-stock and billing-drafts fixtures, with possession and posting variants); the drafter scripted with the same choice proposes them; every listed combination applies (and the linked step passes admission); an unlisted ID is refused before apply; a declared member drops its target.
- `rental-customize-discovery`: S18, S22 (rate plan), S37 (parts off stock) and S41 (delivery hands over) are drafted from the catalog, byte-equal to the typed members; S17, S18, S22, S37, S41 drafter true; S42 (Return) stays refused at compile and is not offered. Counters unchanged (no migration, no rung, no expected-red entry).

## Test it yourself

1. `corepack pnpm dev`, open `/?customize`. Build a Visit with a tracked booking role "Rental unit", a Delivery linked to its Visit, Delivery lifecycle Open → Completed ("Complete").
2. Rules and permissions → "A move on Delivery also does a step on a linked record": Complete → "Hand over Rental unit on the Visit". Review shows the sentence; Approve, Activate. Complete a Delivery: the unit is out.
3. Build a Repair order (one company) with a "Take from" Location link and Lines with Item link and Qty. Record types and fields → "Repair order Lines take stock": Item, Qty, Take from (record). Approve, Activate; Take on a repair order makes a slip a person confirms.
4. Add a rate plan version, a Rental order with a required customer link, currency and start/end, and a receivable invoice. Documents and reports → "Bill Rental order by a rate plan": choose the plan, fields, zone `America/Edmonton`, invoice. Approve, Activate; the order quotes and shows Generate charges.
5. Repeat 2-4 by asking the assistant ("when a delivery is completed hand over the unit", "take repair parts from stock", "bill rental orders by the weekly plan onto the invoice"); each proposes the same change.

## Owed

- `declareDocumentGeneration` and `addBookingSlotTasks` keep their dated exceptions (item 4's other two, not chartered here).
- A capped live eval run for the three kinds; no browser walkthrough or screenshots in this packet.
- Removing a linked step (`remove: true`) has no form or drafter entry.

## Integration onto TRAIN-3

- `origin/packet/TRAIN-3` `c3910fd26` merged (two parents); the train's drop `c1b5c1d1c` reverted back. Before TRAIN-3:
  full CI 48622158474 green on `9fdc4dfa`.
- Re-recorded fab-project-discovery B15, B15b (`declareLineStock`) and B26 (`bindRatePlan`): drafter coverage false ->
  true. Cause: CUSTOMIZE-FORMS-1 (its own drafter entries). `FAB-PROJECT-GAPS.md` drafter column follows.
- `customize-forms` linked-step pin admits `_return` beside `_start`. Cause: LINKED-STEP-S2 (TRAIN-2) makes Return a
  linkable operation; the catalog reads it through `linkableBooking`, as claim 2 says.
- DIST S08, I04 (drafter coverage, same cause): `dist-discovery` is not on this base (DIST-AUDIT-1 was dropped from
  TRAIN-3), so they are owed by the train that carries both packets.
- Gates on TRAIN-3 (local): typecheck, eslint, prettier, regen-shared --check; test:unit 1552/1552; fab-project 49/49;
  customize-forms 10/10; rental-customize-discovery 52/52, slowest step 43.6 s (limit 90 s). No PostgreSQL file owned.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CUSTOMIZE-FORMS-1","base":"931bf915821b857dbbb973df0be6e1b4deb64cfd","head":"f43e9c53e7dac8297b18331e4ee3471c47a3818b","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/billing-binding-draft.ts","packages/customization/src/index.ts","packages/customization/src/line-stock-draft.ts","packages/customization/src/linked-step.ts","packages/customization/src/relation-labels.ts","packages/customization/src/targets.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/helpers/reachability-producers.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customize-forms.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/linked-step.ts","name":"linkedStepTargets"},{"path":"packages/customization/src/linked-step.ts","name":"draftLinkedStep"},{"path":"packages/customization/src/line-stock-draft.ts","name":"lineStockTargets"},{"path":"packages/customization/src/line-stock-draft.ts","name":"draftLineStock"},{"path":"packages/customization/src/billing-binding-draft.ts","name":"ratePlanBindingTargets"},{"path":"packages/customization/src/billing-binding-draft.ts","name":"draftRatePlanBinding"},{"path":"packages/customization/src/relation-labels.ts","name":"relationLabels"}]}
```
