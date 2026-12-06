# BILLING-BINDINGS-1A — an owner binds a rate plan to a record type they built, and Generate charges drafts onto their invoice

Status: STOPPED (not integrated): the merged tip's full CI is red only on the RENTAL-INVOICE-JOURNEY-1 test (PostgreSQL shard 57), which also fails on `main` itself now. STOP list (c): a CI red this lane cannot make green honestly inside the slice.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47632241368 (red: shard 57 only; first full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47629612860 red: shard 57 plus one browser catalog-fixture exit)
Merge round (c26c3b809): evidence files run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47629556320 (interval, button, billing-drafts, billing-supply-seam green; rental-invoice-journey red); evidence controls run https://github.com/rainerp-com/2rain-greenfield/actions/runs/47629558405 (all nine bb1a controls green). Earlier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47622448008 on 71981e611.

Merge with main (66af08f96): the one conflict in `test/helpers/billing-drafts-fixture.ts` kept both sides (booking call + the posting-map split); no product change. Journey failure: `a late return ...` and `a booking change the record never saw ...` get `SEMANTIC_OPERATION_INPUT_INVALID openItemPost.unearnedSuppliedLine` on Issue (journey test :292, :409). The same test fails on `main` 3ce189bc5 in evidence runs 47628041476 and 47628044554 (08:28Z today) though main CI passed at ~07:00Z, which points at a clock-dependent defect in the journey or the supplier's earned-through rule, not at this packet (A1/A3 and the other billing files pass). Owner decision needed on the journey fix; then re-dispatch full on this branch.

Tier Critical by content (money documents, grants, person confirmation); no §4 Critical path touched. Design `docs/design-notes/BILLING-BINDINGS.md`. No migration, no reader rung. Stops taken: none. Review: `docs/execution/reviews/BILLING-BINDINGS-1A-review.md` (FIX, orchestrator ruling binding).

## Claims

1. `bindRatePlan` (strict v6 member, `packages/customization/src/billing-binding.ts`, apply `apply/billing-binding.ts`) writes, byte for byte, what the edited fixtures write: the header binding (A1) and the three drafts shapes (A3), exactly Name and Line number relaxed, the four actions labelled, and with drafts the Generate charges record Task.
2. Dedicated grants: the quote reads under its own copy of the type's read grant, Generate creates under its own copy of the invoice's create grant; reusing either never compiles (controls).
3. Company: the quote reads exactly one company (unit compile, control); Generate prices a South record from South's table and drafts it in South (A6, PostgreSQL, no control).
4. A person confirms publish, override, assign and Generate (`humanRequired`, o1); an assistant Generate without a grant is refused (A14, PostgreSQL).
5. Apply-accepted implies compiled (A8). Refusals in plain words, one case per reachable row (R1-R5, R8-R10, R12-R17); R16 at save through `CustomizationService.draft` (PostgreSQL), R18 at the parser; R6/R7 are 1b; R11 stays `supply-seam-no-default`.
6. Recorded IDs replay verbatim; retired billed type RETIRED_TARGET, taken ID ID_COLLISION (A9).
7. The preview names what is billed, the four actions, when each timed charge bills, the two relaxed fields and who can use them (A7).
8. An owner puts "Generate charges" on the record page's command bar with the existing `addPopupActionRevision` block; pressing it, a person confirms and the invoice is drafted (PostgreSQL).

## Fix round 1 (review FIX; code `750cc66ab`, record `71981e611`, merge of main `07c16c7c7`)

- D1, D2: Test it yourself step 4 now shows a complete `ids` object; the A6 control line names the unit compile case only (claim 3).
- D3: `test/postgres/billing-binding-button.test.ts` drafts the example (`service-billing.json`: arrearsSource agreedInterval, drafts, no timing) through the service and reads the member-built quote: a closed two-day order is due at 90.00, an open one (no end) is not due and quotes nothing. The quote is the same query with or without drafts.
- D4: `render.ts` adds one clause per timed component ("“time” bills in advance; an early end keeps the paid period." / "bills in arrears."), asserted in A7.
- D5: same PostgreSQL file, case "R16: the service refuses ..."; control `bb1a-r16-service-unwired` removes the wiring.
- Button: `bindRatePlan` labels the actions and, with drafts, adds a single-step Task on the billed type's record page (recordId and expectedRevision from the record; IDs follow the recorded Generate operation ID, so replay never re-derives them). Unit: `popupOptions` lists it and the owner's button compiles (control `bb1a-generate-task-dropped`). PostgreSQL: Customize offers it, the button activates, pressing it opens the Task, nothing is drafted before Confirm, then one line at 90.00.
- Labels and Tasks: all four actions get the preview's names, so the confirmation step names them. Only Generate gets a Task: publish needs a proposal typed into the terms field first and override and assign need a price selector; a no-input button would invite pressing them blind. Their buttons wait for slice 2's price picker.
- Fixtures: `role-binding-fixture.bindPlan` writes the three labels; `billing-drafts-fixture` writes the Generate label and Task (same commit; A1/A3 equality unchanged).
- A13: `rental-customize-discovery` S18 (quote) and S22 (drafts) flip to `bindRatePlan`. S22 onto the invoice made in an earlier change (S19) is refused by the planner (`COMPILER_STORAGE_RETYPE_UNSUPPORTED` on its Name), pinned there and in the gap report; S17 (possession) waits for 1b.

## Decisions

- Binding onto a live invoice type is refused by the storage planner (Name presence is part of a column's shape); per ADR-0066 a re-baseline. Owners bind in the change that creates the invoice type.
- R14 runs before R3 so a timing change on a bound version hears the timing sentence.
- The member always writes `arrearsSource {kind: agreedInterval}`; `bindPlan` takes it optionally for the A1 oracle.
- A record page already at 24 actions refuses the binding in plain words (the Task cannot be added).
- Drafter: dated exception `DRAFTER_EXCEPTIONS.bindRatePlan` (2026-12-06, slice 2).
- PostgreSQL: `billing-binding-interval` in postgres-52; `billing-binding-button` in postgres-53 (220 s estimate, local 221 s; shard 475 of 480).

## Controls

`test/evidence/BILLING-BINDINGS-1A.expected-red.json` (9): `bb1a-quote-grant-reuses-read` -> A1 compile; `bb1a-generate-grant-reuses-create` -> A3 equality and compile; `bb1a-quote-any-company` -> A6 unit compile; `bb1a-text-customer-with-drafts` -> A8; `bb1a-preview-roles` -> A7; `bb1a-replay-rederives` -> A9; `bb1a-generate-confirmation-none` -> A14 PostgreSQL; `bb1a-r16-service-unwired` -> R16 PostgreSQL; `bb1a-generate-task-dropped` -> popupOptions unit. Changed: `supply-seam-no-default` (re-pointed). CLASSIFIED unchanged at 575 (no entry targets `db/migrations`).

## Gates

- Full CI on `71981e611`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47622448008 (green, 81 jobs). The tip adds this record-only commit.
- Expected-red controls on CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47621391194 (evidence.yml, head `750cc66ab`): all ten (`bb1a-*` and `supply-seam-no-default`) killed with the declared reason and restored.
- CI files mode on `750cc66ab`: [billing-binding-button, billing-binding-interval, billing-drafts, engine-role-binding](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47621387398) and [billing-supply-posting, billing-supply-tax, open-item-taxed-posting](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47621389251): all green.
- Local (`750cc66ab`): tsc, eslint, prettier, `check-expected-red.sh` validate; unit 1083/1083; architecture 366/368 and integration 436/439, the misses environment only (two lease tests fail as root; three billing byte-for-byte reviews fail on clean `origin/main` here too, sandbox zone data); PostgreSQL `billing-binding-button` and `billing-binding-interval` (Docker); unit `billing-binding-customize` (34), `rental-customize-discovery` (41), `customization-upgrade`, `customization-ai-draft-gates`, integration `engine-role-binding`, compiler `billing-supply-seam` (137 together).

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, then `corepack pnpm dev` (a fresh dev tenant).
2. `corepack pnpm customize draft apps/api/scripts/examples/service-billing.json`. The diff reads: Bills “Service order” under rate plan “service-day” version 1, from the agreed “Starts at” to “Ends at” (America/Edmonton). Adds actions “Publish prices”, “Override price”, “Assign price” and “Generate charges” (drafts “Invoice”). Makes “Name” on Invoice and “Line number” on its lines optional ... A person confirms each of these actions ...
3. Customize: Approve, then Activate the change (or `customize approve <id>` and `customize activate <id>`).
4. Save the file's last member (`bindRatePlan`) alone as `bind.json`; `customize draft bind.json` is refused: “Service order already bills under rate plan service-day. Changing a binding is not available yet.” Add a complete `"ids"` object (`stem` `"service_order"` and the seven IDs `quoteQueryId`, `quotePermissionId`, `termsPermissionId`, `publishOperationId`, `overrideOperationId`, `assignmentOperationId`, `termsFieldId`, each a canonical ID such as `northstar.app:query.custom_service_order_billing_quote`): refused with “Billing IDs are assigned when the change is saved.” (A bare `{}` fails the parser first: “the change is not well formed”.)
5. Add the button: open Customize; under “Add a record button” choose the Service order page's “Generate charges” and press Choose fields; enter Button label “Generate charges”, Draft, then Approve and Activate.
6. Publish prices: on a Service order, put a rate table in “Billing proposal” (`northstar.billing-rate-table/v1`, `values {"daily":"45"}`) and press Publish prices, confirming. Then make a Service order for a client from three days ago to yesterday, same time of day, press “Generate charges” on its command bar, then Confirm: an invoice for that client is drafted with one line of 90.00.
7. Automated: `node --import tsx --test test/unit/billing-binding-customize.test.ts`, and with Docker `test/postgres/billing-binding-button.test.ts` and `test/postgres/billing-binding-interval.test.ts`.

## Owed

- S22: binding onto an invoice type made in an earlier change is accepted at apply but refused at compile (COMPILER_STORAGE_RETYPE_UNSUPPORTED); owed before the first tenant.
- Slice 2 (drafter, `targets.ts` catalog, price picker) removes the drafter exception and adds publish/override/assign buttons; then 1b (possession), 2b (who-can picker), the rebind design.
- Binding onto a live invoice type: a plain message, and before the first tenant a field `relaxNotNull` transition (§15 one-way doors).
- A read is recommended after merge (wider grant, wrong amount, crossed company).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-BINDINGS-1A","base":"54d9b5eb5cc69ebad1a9023da54cfc09957eccfe","head":"71981e611c32b51ae5625a84c0bf012f47a9fcd3","changedPaths":["apps/api/scripts/examples/service-billing.json","apps/web/src/customize-screen.ts","docs/design-notes/BILLING-BINDINGS.md","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","docs/execution/packets/BILLING-BINDINGS-1A.md","docs/execution/packets/BILLING-BINDINGS-DESIGN.md","docs/execution/reviews/BILLING-BINDINGS-1A-review.md","docs/execution/reviews/BILLING-BINDINGS-design-confirm.md","docs/execution/reviews/BILLING-BINDINGS-design-read.md","package.json","packages/canonical-model/src/open-item.ts","packages/compiler/src/billing.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/billing-binding.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILLING-BINDINGS-1A.expected-red.json","test/evidence/BILLING-SUPPLY-SEAM.expected-red.json","test/helpers/billing-drafts-fixture.ts","test/helpers/billing-drafts-world.ts","test/helpers/reachability-producers.ts","test/helpers/role-binding-fixture.ts","test/postgres/billing-binding-button.test.ts","test/postgres/billing-binding-interval.test.ts","test/unit/billing-binding-customize.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/billing-binding.ts","name":"BindRatePlanSchema"},{"path":"packages/customization/src/billing-binding.ts","name":"deriveBindingIds"},{"path":"packages/customization/src/billing-binding.ts","name":"recordBindingIds"},{"path":"packages/customization/src/billing-binding.ts","name":"authoredBindingIdsProblem"},{"path":"packages/customization/src/apply/billing-binding.ts","name":"bindRatePlan"},{"path":"packages/canonical-model/src/open-item.ts","name":"draftLinesProblem"}]}
```
