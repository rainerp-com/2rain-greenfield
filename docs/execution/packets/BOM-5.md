# BOM-5 — lines of records built in Customize count as Committed and On order on the stock Lists

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Base `origin/packet/TRAIN-3` `5ea65f0fd`. Design: `docs/design-notes/BOM-PLANNING.md` §5 on `packet/BOM-PLANNING-DESIGN`, read
`docs/execution/reviews/BOM-PLANNING-DESIGN-design-read.md` (GO, amendments 13, 14, 20, 24; orchestrator ruling 2026-12-11).
No migration, no SQL, no Critical path. Surface reader rung 107 (`ITEM_FLOW_SURFACE_READER`, renumbered at merge). Stops: none.

## Claims
1. Without a flow, Stock by item and the Buying worklist are byte for byte as REPLENISHMENT declared them: the domain
   declarations (pinned digest), the release, and any unrelated Customize change (amendment 13).
2. `declareItemFlow` counts each line's open remainder (quantity and settled each read never below zero; remainder never below zero)
   for its item, in its record's company, while the record is in a declared state: demand into Committed, supply into
   On order; Projected = usable + On order − Committed on both Lists, so Suggested and the bands judge it.
3. A record's first state (a draft) and any state it never leaves are refused at apply and never counted: an old,
   forgotten draft never hides a real shortage.
4. One lines table counts once per direction, at most four flows (amendment 14): declared again, the flow changes in place
   (same figure id); a state a later `extendLifecycle` adds joins its record's flows when records can leave it.
5. Every flow's lines query is authorized per request; without its read the List is refused by that query's name.
6. A release with a flow is refused below surface reader rung 107; one without keeps its floor.
7. `itemFlowsOf` (canonical-model `item-flow.ts`) is the one reader of flows (amendment 20).

## Decisions
- Preflight (amendment 13): a member can extend a built-in List's figures (apply writes the authored surface, as
  `addMetricCard` does). So `list-declarations.ts` is not edited, the release lineage is unchanged (no entry added) and
  BOM-5 takes no mount-chain slot; `check:app-release` and `check:demo-release` pass unchanged.
- Grammar: a figure sum may match its rows through their link to the listed record (`rows.relation`) and subtract a
  number of the row's own (`settled`); sums cap 8 → 12, totals 6 → 8 (design §5.2). Supply sums are unchanged.
- Labels change only once a flow exists: Incoming → Purchase orders, Open demand → Sales orders, plus On order and
  Committed (design §5.2); no flow, no change.
- First state refused for both directions (design §5.3); a demand in a draft waits for the planner's own draft column.
- Slice scope: flows sit on lines. Header flows, `date`, `draftStates` and `make` are added by BOM-6b / BOM-7b, which read
  them. `settled: lineStock` is refused in a sentence: taken without returns would under-count demand.
- Quantities: whole or exact decimal line numbers, read in the item's base unit as Lines take stock reads them (X39 follows).
- Amendment 24: INV-VALUATION P9 owns the production pairing; it reads and refuses through `itemFlowsOf`. Amendment 11 is
  BOM-3b's (nothing here reads cost). Amendment 2: `mfg-discovery.test.ts` is not on the base; the orchestrator flips F02.
- Drafter: a dated exception (owner BOM-6b PLAN-READ), as `declareLineStock` had.
- Bridges: `prepareLineStockWorld` takes `lineStock: false`; the canonical bound test now takes a thirteenth sum.
- Fix round (review 2026-12-11, findings 1-10): a hidden Incoming/Open demand is refused by name; a person's own name for
  them stays. A non-Latin flow name takes an FNV-1a hash suffix. Only states an extension adds join; an action added later
  from an old terminal state does not (declare the flow again). The Customize screen has no form: step 3 says so.

## Slices
1. Grammar, statement and rung (`schemas.ts`, `surface-list.ts`, `figures.ts`, gateway, interpreter, `projections.ts`).
2. The member (`customization/src/item-flow.ts`, `apply/item-flow.ts`, registries, change summary, Customize screen).
3. Tests and controls.

## Controls (`test/evidence/BOM-5.expected-red.json`, run locally on `9aba7aa2f`: 14 of 14 killed, exact kill sets)
- `bom5-c1-no-flow-bytes-differ` → claim 1 (`list-declarations.ts` relabels Incoming).
- `bom5-c2-settled-not-floored` → claim 2 (a line used past its quantity lowers Committed).
- `bom5-c3-draft-counted` → claim 3 (the first state joins the counted states).
- `bom5-c4-one-lines-table-counted-twice` → claim 4 (declared again adds a second sum).
- `c5`/`c6` → claim 2 (a negative line, settled none, or a negative settled number, not floored; PostgreSQL C3/C5, C2/C3).
- `c7` → claim 2 company (read-scope conjunction made always true, bound `$n` kept referenced; PostgreSQL C7).
- `c8`/`c9` → claim 5 (settled field / Item link dropped from the lines' policy input; PostgreSQL C6).
- `c10`/`c11` hidden column / relabel overwritten; `c12` new state not joined; `c13` terminal state counted (claim 3);
  `c14` non-Latin ids collide (unit). SQL here is built per request, never stored, so pg_get_expr does not apply.

## Gates
Fix round on `9aba7aa2f`: typecheck, eslint, prettier pass; `test:unit` 1552/1552 (full clone); `test/postgres/item-flow.test.ts`
(sandbox recipe) 7/7, ~170 s, tag postgres-64 unchanged. `rental-customize-discovery` 52/52, 97.0 s vs 103.0 s on the pre-fix
tip, same machine (90 s sandbox per-compile limit unchanged). `regen-shared`: nothing to regenerate. Schema snapshots
regenerated locally: fresh-tenant identical; `db/schema.snapshot.json` differs only by local collation order of two
`attest_booking_approval` overloads (not committed). Gitleaks 8.30.1 (repo config), branch commits and the digest pin: no leaks.
`check:app-release`, `check:demo-release`: exit 0 (lineage unchanged). Language coverage: `decisions/BOM-5.json`.
Schema snapshots: no SQL change. `repository-hygiene` "matrix lock … bounded deadline" fails here on the base too (environment).
Full CI: pending (train).

## Test it yourself
1. `node --import tsx --test test/unit/item-flow-customize.test.ts` (9 pass).
2. PostgreSQL: the sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/item-flow.test.ts` (7 pass).
3. The Customize screen has no form for the flow yet (BOM-6b): apply the typed `declareItemFlow` change through the Customize
   service as the PostgreSQL test does, then open Stock by item: Committed and On order appear; without a flow nothing changes.

## Filed
- MFG-GAPS F01 (a per-line "short" figure) needs a linked read of on hand (G16). C5's 2 s budget is measured on ~20 lines; whether the text-cast link match uses an index is unmeasured (review finding 7).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-5","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"8a0c9018d438f3869cf14bed77b2dfae594c729d","changedPaths":[".gitleaksignore","apps/web/src/customize-screen.ts","apps/web/src/list-declaration.ts","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/BOM-5.md","docs/execution/packets/TRAIN-2.md","docs/execution/packets/TRAIN-3.md","docs/execution/reviews/BOM-5-review.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/item-flow.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/item-flow.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/item-flow.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/runtime/src/list-behavior/figures.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-5.expected-red.json","test/fixtures/g2/language-conformance/decisions/BOM-5.json","test/helpers/item-flow-fixture.ts","test/helpers/line-stock-world.ts","test/helpers/reachability-producers.ts","test/postgres/item-flow.test.ts","test/unit/canonical-model/surface-list.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/item-flow-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/item-flow.ts","name":"itemFlowsOf"},{"path":"packages/canonical-model/src/item-flow.ts","name":"ITEM_FLOW_SURFACE_READER"},{"path":"packages/canonical-model/src/item-flow.ts","name":"itemFlowFigureIds"},{"path":"packages/customization/src/item-flow.ts","name":"DeclareItemFlowSchema"},{"path":"packages/customization/src/apply/item-flow.ts","name":"declareItemFlow"},{"path":"packages/customization/src/apply/item-flow.ts","name":"ITEM_FLOW_SENTENCES"},{"path":"packages/customization/src/apply/item-flow.ts","name":"joinItemFlowStates"},{"path":"packages/customization/src/apply/item-flow.ts","name":"itemFlowSlug"}]}
```
