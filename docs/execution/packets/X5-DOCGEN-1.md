# X5-DOCGEN-1 — one record raises another (Raise: inspection → repair order, with its lines), no money moves

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47752576519

Cloud lane, 2026-12-06, on `packet/X5-DOCGEN-1` (design `docs/design-notes/X5-DOCGEN.md`, confirm read BUILD WITH AMENDMENTS). Code tip `f85ab4c67` (main `5cae85a40` merged in, with CUSTOMIZE-LINK-LATER #205). Critical path touched: `test/architecture/engines.manifest.json` (merge logs `unread`). No migration. Surface reader rung 101. Stops taken: none. No PR.

## Claims

1. `declareDocumentGeneration` (strict v6 member, `packages/customization/src/document-generation.ts`; apply `apply/document-generation.ts`) with target `create` writes the `documentGenerations` entry, a dedicated grant copied from the target's create grant, the generate action (capability `northstar.docgen:capability.generate`, read-back = source get, confirmation = the target create's) and a record Task; `bill` is refused by name (S36b).
2. One binder, `documentGenerationProblem` (`canonical-model/src/document-generation.ts`), gives apply's sentences and the compiler's diagnostic, so apply-accepted implies compiled (D11).
3. N1: the per-line insert (lock parent, derive, prepare, overflow, insert, selection check) and the header totals check are one function in `module-runtime-interpreter.ts` that the record-template path and Raise both call; Raise passes lines out of band (`executeRaisedCreate`), never in the operation input; cap 100.
4. D1: a press creates one target linked back, header and lines copied, line Amount DERIVED on a target with no template binding; a second press (`repeat: once`) refuses while a live target links back (session advisory key held across the create).
5. D2: the target's company is the source's STORED company.
6. D3: the gateway checks the generation grant and the source read grant; without the read grant nothing is raised.
7. A stale revision refuses and writes nothing. Recorded IDs replay verbatim (D12). Preview in plain words (§7).

## Decisions

- Raise runs the target's own create through the interpreter (`executeRaisedCreate`, bound in `serving-gateways.ts` as `raisedCreate` on the capability context); release verification has no binding, so the probe gets the declared refusal `DOCGEN_TARGET_INVALID`.
- Generation key (fix round 1): `pg_advisory_xact_lock` inside the target create's own transaction (`RaisedCreateLines.serialize`, run as `lockAfterFence` on a receipt miss), with the revision and "already raised" reads under it; the target ID derives from the press's request key, so a retry replays its receipt.
- Copies refuse choices, date-times and addresses between types (plain sentence); text may not narrow, decimals may not lose scale, a quantity keeps its unit, an amount keeps its currency (a stored currency field must be copied with it).
- "Pressing again" names the made record in the refusal (design said "opens"); the sentence carries no record number.
- Drafter: dated `DRAFTER_EXCEPTIONS.declareDocumentGeneration` (2026-12-06, owner X5 slice 4).
- docgen is an `engines-only` engine row (3 files). PostgreSQL file alone in shard postgres-61 (360 s; 60 reserved).
- `line-totals-s1-template-entered-derive` retired: N1 made the two template insert sites one; `line-totals-s1-template-member-derive` (re-run green) covers it.
- The record Task is reached through a pop-up button the owner adds (as Generate charges); Customize offers it.
- The Customize changes list names a Raise change by its button label.

## Fix round 1 (review `docs/execution/reviews/X5-DOCGEN-1-review.md`, FIX)

Pins `a04091b38`, code `3f0251ac7` and `8ff1a449c` (revision compared once, under the key), estimate `65cdce5ca`. Full CI green on `8ff1a449c` (88 jobs, link line 4). Local: tsc, eslint, prettier, expected-red validate (1603); PostgreSQL `docgen-raise` 12/12; unit 1138/1138; architecture green but for two lease tests that chmod a directory and cannot fail as root.
- P1, P4: key is a transaction lock in the create's transaction; "already raised" read under it. Test "P1: more presses than the runtime pool holds…" (8 on one inspection + 8 on others, pool 6): all finish, one repair order each. Control `docgen1-lock-dropped`.
- P2: line links carried in `RaisedCreateLines.rows[].relations` into each line create (the line create's relation checks apply). Test C3; controls `docgen1-line-link-dropped`, `docgen1-header-link-dropped`.
- P3: a quantity maps only into the same `baseUnit` (D11 row; control `docgen1-quantity-unit`); C3 copies Qty 1.5 h → 1.50.
- P5: a retry with the same request key replays (test P5; control `docgen1-retry-not-replayed`).
- P6: Customize money is checked through `reportSource.amounts`: fixed codes equal, money never to or from a plain decimal, a stored currency copied with it. D11 rows; controls `docgen1-currency-fixed`, `-plain`, `-unpaired`; C3 copies Budget 500 USD.
- C1 see P1; C2 101 source lines refused by name (control `docgen1-line-cap-cut`); C3 eachPress raises twice (control `docgen1-each-press-as-once`); C4 runtime grant (control `docgen1-grant-runtime`). `docgen1-once-dropped`, `docgen1-stale-revision`, `docgen1-company-from-scope` re-pointed. All 14 controls killed with the declared outcomes: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47719965041.
- Nits done: n3 (a refused press answers as the button), n4 (no placeholder line table), n7 (preview names copied line fields and the button's own permission; screenshots predate it). Owed: n1 (time precision; Customize has no time field), n2, n5, n6, n8; "first template insert site" claim wording.

## Controls

`test/evidence/X5-DOCGEN-1.expected-red.json` (9), run on CI https://github.com/rainerp-com/2rain-greenfield/actions/runs/47709123843 (all killed with the declared reason, restored, with `line-totals-s1-template-member-derive`): `docgen1-raw-line-insert` → D1/D2 derived amounts on a no-template target; `docgen1-once-dropped` → D1 second press; `docgen1-company-from-scope` → D2 (the create's relation fence refuses: no wrong-company row); `docgen1-source-read-skipped` → D3; `docgen1-stale-revision` → stale refusal; `docgen1-grant-reuses-create` → dedicated grant; `docgen1-calculated-target`, `docgen1-required-unmapped`, `docgen1-bill-accepted` → refusals.

## Gates

- Full CI on `f85ab4c67`: green, 85 jobs (link above). Evidence controls: green (above).
- Local: tsc, eslint, prettier clean; `check-expected-red.sh` validate OK (1592 entries); unit `docgen-customize` 8/8, `rental-customize-discovery` 42/42 (S36 accepted, S36b refused, sandbox compile), `customization-upgrade` + drafter + reader-rung + customize-screen 172/172; PostgreSQL `docgen-raise` 7/7 (Docker); four unit controls reproduced locally.
- Schema snapshots: no migration; full CI's snapshot checks green.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, then `corepack pnpm dev`.
2. `corepack pnpm customize draft apps/api/scripts/examples/inspection-repair.json`; approve and activate it in Customize. You now have Inspection (with Findings: Part, Hours, Rate) and Repair order (with Lines: Part, Hours, Rate, Amount = Hours × Rate, and a link back to Inspection).
3. `corepack pnpm customize draft apps/api/scripts/examples/raise-repair-order.json`. In Customize, press Approve on "Button that creates one record from another “Raise repair order”". It reads: “Raise repair order” on “Inspection”: creates one “Repair order” linked back to it, copying “Name”, and up to 100 “Findings” lines into “Lines” (copying “Part”, “Hours” and “Rate”), each calculated and checked as if a person added it. Activate it.
4. In Customize, under "Add a record button", choose the Inspection page's "Raise repair order" and press Choose fields; label it "Raise repair order", Draft, Approve, Activate.
5. Make an Inspection "INS-9 excavator EX-7" with findings Hose 1.5 h at 90 and Clamp 1 h at 10.25.
6. On the inspection, open More → Custom actions → Raise repair order, then Confirm Raise repair order. It says "Raise repair order: done".
7. Open Repair orders: "INS-9 excavator EX-7", Inspection = INS-9, Lines 1 Hose 1.5 × 90 = 135, 2 Clamp 1 × 10.25 = 10.25. Press the button again: it refuses, saying this record already raised one.
8. Screenshots: `docs/execution/screenshots/X5-DOCGEN-1/` (1280 and 390).

## Integration with main (after #207)

Cloud lane, 2026-12-07. `origin/main` (`e33ba4ef1`, which adds BOOKING-SLOT-UI-1) was merged into the packet with `--no-ff` as `89c707bbd`; no behaviour change. Eight files conflicted and were resolved as the union of both sides:

- Shard 60 (main, booking-slot-ui-tasks) and shard 61 (this packet, docgen-raise) are both kept in the `ci.yml` matrix and steps, the `package.json` `test` and `test:postgres` chains, `scripts/run-matrix.sh`, and the hygiene and test-lock-observability lists. `RESERVED_POSTGRES_SHARDS` is just `postgres-55`; the gap rule passes without adding anything.
- `packages/compiler/src/projections.ts` keeps both import blocks (booking-binding-schema readers, document-generation reader) and both features' logic.
- `booking-slot-ui.test.ts` precedes `docgen-customize.test.ts` in `test:unit` and in the reachability producer `unit` list; the two orders are identical.

Gates on the merge commit: `pnpm typecheck`, eslint, prettier, `test:unit` 1169/1169 locally; full CI on `89c707bbd` is green (run 47752576519). The record-claim block is re-based on `origin/main`.

## Owed

- Slice 2 (bill, N2-N7) and slice 3 (gather, N8), per the amended note; slice 4 drafter entry.
- Raise onto a target type that has an active record template binding refuses (the create requires a reviewed template selection); copying choices, date-times and addresses.
- The refusal "already raised one" should name the record; "pressing again opens it" is not built.
- A release-repository integrity check that `documentGenerations` in the definition equal the surface manifest's (the executor trusts the compiled projection).
- A read is owed after merge (Critical: engines manifest; grants, company, interpreter create path).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-1","base":"e33ba4ef185e4e21be3bd0dfbac79219d15a7590","head":"89c707bbd7a8d8099e478ce889fe3cf894a6fbe1","changedPaths":[".github/workflows/ci.yml","apps/api/scripts/examples/inspection-repair.json","apps/api/scripts/examples/raise-repair-order.json","apps/api/src/erp-capabilities.ts","apps/web/src/customize-screen.ts","docs/design-notes/X5-DOCGEN.md","docs/execution/packets/X5-DOCGEN-DESIGN.md","docs/execution/reviews/X5-DOCGEN-1-confirm.md","docs/execution/reviews/X5-DOCGEN-1-review.md","docs/execution/reviews/X5-DOCGEN-design-confirm.md","docs/execution/reviews/X5-DOCGEN-design-read.md","docs/execution/screenshots/X5-DOCGEN-1/1-customize-changes-1280.png","docs/execution/screenshots/X5-DOCGEN-1/1-customize-changes-390.png","docs/execution/screenshots/X5-DOCGEN-1/1-customize-preview-approved-1280.png","docs/execution/screenshots/X5-DOCGEN-1/1b-customize-button-preview-1280.png","docs/execution/screenshots/X5-DOCGEN-1/1b-customize-button-preview-390.png","docs/execution/screenshots/X5-DOCGEN-1/2-inspection-with-button-1280.png","docs/execution/screenshots/X5-DOCGEN-1/2-inspection-with-button-390.png","docs/execution/screenshots/X5-DOCGEN-1/3-button-in-menu-1280.png","docs/execution/screenshots/X5-DOCGEN-1/3-press-task-1280.png","docs/execution/screenshots/X5-DOCGEN-1/4-after-press-1280.png","docs/execution/screenshots/X5-DOCGEN-1/5-repair-order-with-lines-1280.png","docs/execution/screenshots/X5-DOCGEN-1/5-repair-order-with-lines-390.png","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/document-generation.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/capability-operation-executor-factory.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/engines.manifest.json","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/LINE-TOTALS-s1.expected-red.json","test/evidence/X5-DOCGEN-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-1.json","test/helpers/docgen-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-raise.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/docgen-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/document-generation.ts","name":"DeclareDocumentGenerationSchema"},{"path":"packages/customization/src/document-generation.ts","name":"recordGenerationIds"},{"path":"packages/customization/src/apply/document-generation.ts","name":"declareDocumentGeneration"},{"path":"packages/canonical-model/src/document-generation.ts","name":"documentGenerationProblem"},{"path":"packages/postgres-provider/src/docgen-capability-executor.ts","name":"DOCGEN_FACTORY"}]}
```
