# BOM-3a — a line of a parts list may name another parts list, opened to any depth, and a list never contains itself
Packet: structure only (design `docs/design-notes/BOM-PLANNING.md` §4 on `packet/BOM-PLANNING-DESIGN`, read amendments 8-10, ruling GO)
Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)

Base `origin/packet/TRAIN-3` `5ea65f0fd`. No migration, no SQL change (no schema snapshot). Operation reader rung 109
`STRUCTURE_OPERATION_READER` (renumbered at merge). No Critical path. Stops: none. Roll-up is BOM-3b.

## Claims
1. `declareStructure` (strict v6, the design's whole §4.1 shape; `lines` optional = the child link's lines table) puts a
   `structure/v1` binding on the lines' create operation; nothing is minted. Refusals in plain words
   (`CUSTOMIZE_STRUCTURE_INVALID`, repairable); `rollUp` refused until BOM-3b; preview sentence; upgrade replay case.
2. Compile, activation and load refuse a malformed, moved or re-pointed binding (`structureDeclarationProblem`,
   catalog terms equal); the gateway refuses one off its lines' create; a declaring release asks for rung 109.
3. A list never contains itself (I4), on the single line-write path (`structure-guard.ts`, one call in
   `prepareMutationOnClient`): a self line, two lists naming each other, a longer loop, on every channel (UI, AGENT,
   IMPORT, API), a line fill into the list type, a restored line, a restored list, and two items whose lists name each
   other (item line → lists that make the item, H1). Refused by name: "Sub-frame cannot contain Frame: Frame already
   contains Sub-frame (Frame → Sub-frame)."
4. Edge writes of one structure type in one company take one advisory key; the check reads committed state after it
   (READ COMMITTED asserted). A new line racing a restored line that would close a loop: exactly one commits.
5. `structure-read.ts` exports `explodeStructure` (every level) and `structureComponents` (one level), and
   `structurePath`. Quantity ÷ batch is carried exact down the path and rounded once to the field's places + 4 (I2);
   each row carries its line path. 40 random graphs on PostgreSQL and 200 in TypeScript equal the O1 oracle; 30 random
   edge writes equal O2.
6. Every hop is pinned to tenant, environment and the list's stored company (I3).
7. A read refuses by name, never loops, skips or truncates (I5, I6): a stored loop, an archived or unavailable sub-list,
   more than 8 levels, more than 5 000 rows, "makes" ≤ 0, a line without a quantity.
8. Customize: drafter kind (schema; `lines`, `rollUp` hidden) and a form "Lines can contain another list" offered for a
   record type whose lines link back to it.

## Decisions
- D21 (plan l.1185-1210 drift, amendment 8; orchestrator updates the plan line): a parts list is a many-parent graph
  (one sub-list under many lists), so ancestry paths (one parent per node) do not fit. The contract the plan asks for:
  cycle rejection on every edge write under one advisory key per (company, type); no re-parenting or subtree rewrite
  (edges are lines, nothing is materialized, so a move costs one line write); maximum depth 8, 5 000 rows, refused by
  name; concurrent moves serialize on the key; an archived interior list refuses the read by name (D5) and its restore
  is re-checked; existing rows: none (new member, pre-tenant). Reads are bounded recursion, provably finite.
- The binding rides the lines' create (as `lineStock` rides a Take); no query rung: the reads are provider entry points
  the next packets call. Serving the explosion as `query.<S>_explode` through the query gateway is filed (below).
- The Sub-list link must exist (owner adds it with "Add a link"): no `ids`, nothing minted, nothing to record.
- The guard counts every list that makes an item (not only the default one): a loop through an alternate list is a loop.
- An archived list blocks traversal on write; its restore checks "reaches itself" with it counted live.
- The explosion descends through "Build inside: no" lines and carries `explode` per row; leaves are BOM-4's.
- LINK-SET-LATER cannot set a line's link (compile `COMPILER_SET_RELATION_UNSUPPORTED`, A9); the guard covers it anyway.
- Two creates in one company already queue on an earlier row lock of the create path (it shadowed the lock control):
  the race test pairs a new line with a restored one, in a fixed order, so the key alone orders them.

## Controls (`test/evidence/BOM-3a.expected-red.json`, 8)
`bom3a-lock-removed` (claim 4), `-line-restore-unchecked`, `-list-restore-unchecked`, `-item-loop-unchecked` (3),
`-non-person-writer-unguarded` (3, line fill; amendment 9), `-hop-company` (6), `-hop-archived` (7),
`-rung-not-raised` (2). All 8 killed and restored locally (`expected-red.mjs run`): the first four on `9931c99b1`,
the rest on `912ddd05d` (same code; only the company-hop replacement changed). Missing-leaf-cost is BOM-3b's.

## Gates
- typecheck, eslint, prettier green; `regen-shared` registered `test/unit/structure.test.ts`.
- `test:unit` 1548/1550; the 2 reds (drafter tool key `lines`, fixed; an expected-red check run on a dirty tree) are
  green on the committed tree. 23 earlier reds were the shallow clone (`git show` of old commits), not code.
- `rental-customize-discovery` 52/52 in 88 s, limit 90 s unchanged. Customize compile cost of the member: about 2 s
  (sandbox, list + structure).
- PostgreSQL (apt 16, fake-docker): `structure` 16/16 (119 s local; tag postgres-64, estimate 200 s, shard 470/480),
  `structure-writers` 4/4 (45 s; postgres-57, estimate 90 s, shard 390/480).

## Test it yourself
1. `corepack pnpm dev:reset && corepack pnpm dev`. Customize: record type "Parts list" (Name, Makes number) with lines
   (Description, Qty decimal); "Add a link" on its lines "Sub list" → Parts list. Approve, activate.
2. Customize → "Lines can contain another list" → Parts list → Sub list, Qty, Makes → Draft, approve, activate.
3. Make Frame and Sub-frame. Add a Frame line naming Sub-frame (Qty 2). Add a Sub-frame line naming Frame:
   refused, "Sub-frame cannot contain Frame: Frame already contains Sub-frame (Frame → Sub-frame)."
4. Add a Frame line naming Frame: refused, "Frame cannot contain itself."
5. Automated: `test/unit/structure.test.ts`; PostgreSQL (sandbox recipe) `test/postgres/structure{,-writers}.test.ts`.

## Filed
- Serve the explosion as a Semantic Query (`query.<S>_explode`, query rung, the gateway's total read rule) and in the
  agent catalog: owed with BOM-3b (also a get-time read). Web message for `STRUCTURE_CYCLE` shows the generic refusal
  with the code until a message-catalog entry lands. Drafter eval task: BOM-7b (dated exception).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-3a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"912ddd05dfb4ee8606d73d82402841ce7a218b51","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/structure.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/shared.ts","packages/customization/src/apply/structure.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/structure.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/structure-guard.ts","packages/postgres-provider/src/structure-read.ts","packages/runtime/src/semantic-operation-gateway.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-3a.expected-red.json","test/helpers/bom-oracle.ts","test/helpers/reachability-producers.ts","test/helpers/structure-fixture.ts","test/helpers/structure-world.ts","test/postgres/structure-writers.test.ts","test/postgres/structure.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/structure.test.ts"],"symbols":[{"path":"packages/customization/src/structure.ts","name":"DeclareStructureSchema"},{"path":"packages/customization/src/structure.ts","name":"structureTargets"},{"path":"packages/customization/src/apply/structure.ts","name":"declareStructure"},{"path":"packages/canonical-model/src/structure.ts","name":"StructureBinding"},{"path":"packages/canonical-model/src/structure.ts","name":"structureDeclarationProblem"},{"path":"packages/canonical-model/src/structure.ts","name":"structureCatalogTerms"},{"path":"packages/canonical-model/src/structure.ts","name":"STRUCTURE_OPERATION_READER"},{"path":"packages/postgres-provider/src/structure-guard.ts","name":"requireAcyclicStructure"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"explodeStructure"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"structureComponents"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"structurePath"}]}
```
