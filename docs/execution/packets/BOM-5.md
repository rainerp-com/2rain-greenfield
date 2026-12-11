# BOM-5 — lines of records built in Customize count as Committed and On order on the stock Lists

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Base `origin/packet/TRAIN-3` `5ea65f0fd`. Design: `docs/design-notes/BOM-PLANNING.md` §5 on `packet/BOM-PLANNING-DESIGN`, read
`docs/execution/reviews/BOM-PLANNING-DESIGN-design-read.md` (GO, amendments 13, 14, 20, 24; orchestrator ruling 2026-12-11).
No migration, no SQL, no Critical path. Surface reader rung 107 (`ITEM_FLOW_SURFACE_READER`, renumbered at merge). Stops: none.

## Claims
1. Without a flow, Stock by item and the Buying worklist are byte for byte as REPLENISHMENT declared them: the domain
   declarations (pinned digest), the release, and any unrelated Customize change (amendment 13).
2. `declareItemFlow` counts each line's open remainder (quantity, less its own settled number, never below zero per line)
   for its item, in its record's company, while the record is in a declared state: demand into Committed, supply into
   On order; Projected = usable + On order − Committed on both Lists, so Suggested and the bands judge it.
3. A record's first state (a draft) and any state it never leaves are refused at apply and never counted: an old,
   forgotten draft never hides a real shortage.
4. One lines table counts once per direction, at most four flows (amendment 14): no line is counted twice.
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

## Slices
1. Grammar, statement and rung (`schemas.ts`, `surface-list.ts`, `figures.ts`, gateway, interpreter, `projections.ts`).
2. The member (`customization/src/item-flow.ts`, `apply/item-flow.ts`, registries, change summary, Customize screen).
3. Tests and controls.

## Controls (`test/evidence/BOM-5.expected-red.json`, run locally: 4 of 4 killed)
- `bom5-c1-no-flow-bytes-differ` → claim 1 (`list-declarations.ts` relabels Incoming).
- `bom5-c2-settled-not-floored` → claim 2 (a line used past its quantity lowers Committed).
- `bom5-c3-draft-counted` → claim 3 (the first state joins the counted states).
- `bom5-c4-one-lines-table-counted-twice` → claim 4 (the same-direction check removed).
- Claim 5 has a plain test: skipping the authorization fails closed in the executor (it announces itself).

## Gates
typecheck, eslint, prettier: pass. `test:unit`: 1549/1549 (on a full clone; a shallow clone fails 21 tests that `git show` a historic SHA). `test/postgres/item-flow.test.ts` (sandbox recipe): 5/5,
161 s local, tagged postgres-64 (estimate 200 s; 270 + 200 = 470 ≤ 480, re-measure from the first full run).
`rental-customize-discovery`: 89.3 s here vs 88.1 s on the base, same machine (file unchanged; limit unchanged). `regen-shared`: new files registered.
`check:app-release`, `check:demo-release`: exit 0 (lineage unchanged). Language coverage: `decisions/BOM-5.json`.
Schema snapshots: no SQL change. `repository-hygiene` "matrix lock … bounded deadline" fails here on the base too (environment).
Full CI: pending (train).

## Test it yourself
1. `node --import tsx --test test/unit/item-flow-customize.test.ts` (6 pass).
2. PostgreSQL: the sandbox recipe, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/item-flow.test.ts` (5 pass).
3. In the app: Customize a Work order (Item, Quantity; lines Item link, Qty; lifecycle Draft → Released → Done) and declare
   *Lines count toward stock planning* (demand, Released). Release one with 5 of an item: Stock by item shows Committed
   +5 and Projected −5. A Draft work order changes nothing. Without a flow the Lists look exactly as before.

## Filed
- A per-line "short" figure (MFG-GAPS F01) needs a linked read of on hand (G16); not this packet.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-5","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"57fa2b0d533abc02c732a9a654cd282fd5401aa1","changedPaths":["apps/web/src/customize-screen.ts","apps/web/src/list-declaration.ts","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/item-flow.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/item-flow.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/item-flow.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/runtime/src/list-behavior/figures.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-5.expected-red.json","test/fixtures/g2/language-conformance/decisions/BOM-5.json","test/helpers/item-flow-fixture.ts","test/helpers/line-stock-world.ts","test/helpers/reachability-producers.ts","test/postgres/item-flow.test.ts","test/unit/canonical-model/surface-list.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/item-flow-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/item-flow.ts","name":"itemFlowsOf"},{"path":"packages/canonical-model/src/item-flow.ts","name":"ITEM_FLOW_SURFACE_READER"},{"path":"packages/canonical-model/src/item-flow.ts","name":"itemFlowFigureIds"},{"path":"packages/customization/src/item-flow.ts","name":"DeclareItemFlowSchema"},{"path":"packages/customization/src/apply/item-flow.ts","name":"declareItemFlow"},{"path":"packages/customization/src/apply/item-flow.ts","name":"ITEM_FLOW_SENTENCES"}]}
```
