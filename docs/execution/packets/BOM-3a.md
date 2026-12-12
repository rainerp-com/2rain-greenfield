# BOM-3a — a line of a parts list may name another parts list, opened to any depth, and a list never contains itself
Packet: structure only (design `docs/design-notes/BOM-PLANNING.md` §4 on `packet/BOM-PLANNING-DESIGN`, read amendments 8-10, ruling GO)
Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391

Base `origin/packet/TRAIN-3` `5ea65f0fd`. No migration, no SQL change (no schema snapshot). Operation reader rung 110
`STRUCTURE_OPERATION_READER` (109 is BOM-2's; renumbered at merge). No Critical path. Stops: none. Roll-up is BOM-3b.

## Claims
1. `declareStructure` (strict v6, the design's whole §4.1 shape; `lines` optional = the child link's lines table) puts a
   `structure/v1` binding on the lines' create operation; nothing is minted. Refusals in plain words
   (`CUSTOMIZE_STRUCTURE_INVALID`, repairable); `rollUp` refused until BOM-3b; preview sentence; upgrade replay case.
2. Compile, activation and load refuse a malformed, moved or re-pointed binding (`structureDeclarationProblem`,
   catalog terms equal); the gateway refuses one off its lines' create; a declaring release asks for rung 110.
3. A list never contains itself (I4), on the single line-write path (`structure-guard.ts`, one call in
   `prepareMutationOnClient`): a self line, two lists naming each other, a longer loop, on every channel (UI, AGENT,
   IMPORT, API), a line fill into the list type, a restored line, a restored list, and two items whose lists name each
   other (H1), "Makes item" set later; lines already looping when a structure is declared or changed refuse its
   activation (`CUSTOMIZE_STRUCTURE_CYCLE_STORED`). Refused by name: "Sub-frame cannot contain Frame: … (Frame → Sub-frame)."
4. Edge writes of one structure type in one company take one advisory key; the check reads committed state after it
   (READ COMMITTED asserted). A new line racing a restored line that would close a loop: exactly one commits.
5. `structure-read.ts` exports `explodeStructure` (every level) and `structureComponents` (one level), and
   `structurePath`. Quantity ÷ batch is carried exact down the path and rounded once to the field's places + 4 (I2);
   each row carries its line path. 40 random graphs (PostgreSQL), 200 (TypeScript) equal O1; 30 edge writes equal O2.
6. Every hop is pinned to tenant, environment and the list's stored company (I3).
7. A read refuses by name, never loops, skips, truncates or answers "no lines" (I5, I6): the opened list archived, in another
   company or missing; a stored loop; an archived sub-list; > 8 levels; > 5 000 rows; "makes" ≤ 0; a line without a quantity.
8. Customize: drafter kind (schema; `lines`, `rollUp` hidden) and a form "Lines can contain another list" offered for a
   record type whose lines link back to it, with "This list makes (item)", "Build inside" and "Default list"; a declared type
   is offered with its structure and a new draft replaces it on the same create.

## Decisions
- D21 (plan l.1185-1210 drift, amendment 8; orchestrator updates the plan line): a parts list is a many-parent graph, so
  ancestry paths do not fit. The plan's contract: cycle rejection on every edge write under one advisory key per (company,
  type); no re-parenting (edges are lines, a move is one line write); depth 8, 5 000 rows, refused by name; concurrent
  moves serialize on the key; an archived list refuses the read (D5) and its restore is re-checked; existing rows: lines
  entered before the member is active are scanned at Customize activation, a loop refuses it by name (rollback: filed).
- The binding rides the lines' create (as `lineStock` rides a Take); no query rung: the reads are provider entry points.
- The Sub-list link must exist (owner adds it with "Add a link"): no `ids`, nothing minted, nothing to record.
- The guard counts every list that makes an item (not only the default one): a loop through an alternate list is a loop.
- An archived list blocks traversal on write; its restore checks "reaches itself" with it counted live.
- The explosion descends through "Build inside: no" lines and carries `explode` per row; leaves are BOM-4's.
- Writers tested: line create (4 channels), line fill, line restore, list restore, "Makes item" set later. Argued, not tested:
  docgen lines, record template, form fill (all the lines' create); line update/set branches are unreachable (A9).
- Two creates already queue on an earlier row lock (it shadowed the lock control): the race pairs a new and a restored line.

## Controls (`test/evidence/BOM-3a.expected-red.json`, 16; each kill names its assertion's own message)
`bom3a-lock-removed` (4), `-line-restore-unchecked`, `-list-restore-unchecked`, `-item-loop-unchecked`,
`-non-person-writer-unguarded`, `-makes-set-later-unchecked`, `-stored-cycle-unchecked` (3), `-hop-company` (6),
`-hop-archived`, `-root-unchecked`, `-too-large-unchecked`, `-batch-unchecked`, `-quantity-unchecked` (7), `-rung-not-raised`
(2), `-form-makes-dropped`, `-redeclare-refused` (8). All 16 killed for the declared message and restored: 10 on
`bfceb6720`, 6 on `95ea08761` (same code; two patterns lost their `$`: node appends the diff after a custom message).

## Gates (fix round)
- typecheck, eslint, prettier green; `regen-shared` nothing to regenerate; manifest `validate` OK (16 entries).
- `test:unit` 1551/1551 (full history; on the shallow clone 21 reds, all `git show` of old commits, 88/88 once unshallowed).
- `rental-customize-discovery` 52/52 under the unchanged 90 s per-compile sandbox limit (97 s file wall).
- PostgreSQL (apt 16, fake-docker): `structure` 11/11 (119 s local; postgres-68, estimate 180 s, shard 480/480),
  `structure-read` 11/11 (125 s; postgres-69, 180 s, 480/480), `structure-writers` 6/6 (46 s; postgres-76, 150 s, 450/480).
  Shards checked against main + TRAIN-3 + BOM-1/2/5/6a tags; 77, 80 keep 180 s free. Estimates ≈ local × 1.5 until a full
  run measures them. No migration or storage change: schema snapshots unchanged.
- Train-drop fix (TRAIN-6 drop: 7 `$.operations[].structure*` kinds lacked a coverage decision, reproduced on this tip): added `test/fixtures/g2/language-conformance/decisions/BOM-3a.json` (`unobserved`, the 7 kinds). typecheck, eslint, prettier, `regen-shared --check` green; `test:unit` 1551/1551; `check:language-coverage` PASS (4921 obligations); `preflight`+`build-mode` 17/17. No code change; PostgreSQL not re-run.
## Test it yourself
1. `corepack pnpm dev:reset && corepack pnpm dev`. Customize: record type "Parts list" (Name, Makes number) with lines
   (Description, Qty decimal); "Add a link" on its lines "Sub list" → Parts list. Approve, activate.
2. Customize → "Lines can contain another list" → Parts list → Sub list, Qty, Makes, This list makes → Draft, approve, activate.
3. Make Frame and Sub-frame. Add a Frame line naming Sub-frame (Qty 2). Add a Sub-frame line naming Frame:
   refused, "Sub-frame cannot contain Frame: Frame already contains Sub-frame (Frame → Sub-frame)."
4. Add a Frame line naming Frame: refused, "Frame cannot contain itself."
5. Automated: `test/unit/structure.test.ts`; PostgreSQL (sandbox recipe) `test/postgres/structure{,-read,-writers}.test.ts`.

## Filed
- Serve the explosion as a Semantic Query (`query.<S>_explode`, query rung, the gateway's total read rule) and in the
  agent catalog: owed with BOM-3b (also a get-time read). Web message for `STRUCTURE_CYCLE` shows the generic refusal
  with the code until a message-catalog entry lands. Drafter eval task: BOM-7b (dated exception). Review F8 (key on
  every line write, `id::text` joins) and the rollback path's stored-loop re-check: `current-plan-archive.md`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOM-3a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"95ea087617c96b0119d47f879f0b1a8a8c638ef9","changedPaths":["apps/web/src/customize-screen.ts","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/BOM-3a.md","docs/execution/reviews/BOM-3a-review.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/structure.ts","packages/compiler/src/document-posting-admission.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/shared.ts","packages/customization/src/apply/structure.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/structure.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/structure-guard.ts","packages/postgres-provider/src/structure-read.ts","packages/runtime/src/semantic-operation-gateway.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BOM-3a.expected-red.json","test/helpers/bom-oracle.ts","test/helpers/reachability-producers.ts","test/helpers/structure-fixture.ts","test/helpers/structure-world.ts","test/postgres/structure-read.test.ts","test/postgres/structure-writers.test.ts","test/postgres/structure.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/structure.test.ts"],"symbols":[{"path":"packages/customization/src/structure.ts","name":"DeclareStructureSchema"},{"path":"packages/customization/src/structure.ts","name":"structureTargets"},{"path":"packages/customization/src/apply/structure.ts","name":"declareStructure"},{"path":"packages/canonical-model/src/structure.ts","name":"StructureBinding"},{"path":"packages/canonical-model/src/structure.ts","name":"structureDeclarationProblem"},{"path":"packages/canonical-model/src/structure.ts","name":"structureCatalogTerms"},{"path":"packages/canonical-model/src/structure.ts","name":"STRUCTURE_OPERATION_READER"},{"path":"packages/postgres-provider/src/structure-guard.ts","name":"requireAcyclicStructure"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"explodeStructure"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"structureComponents"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"structurePath"},{"path":"packages/postgres-provider/src/structure-read.ts","name":"storedStructureCycle"}]}
```
