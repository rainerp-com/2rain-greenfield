# ME-3a — ledger lines carry department, class and location tags beside X21's cost object
Critical tier (money kernel, `db/migrations/**`). Base `origin/packet/TRAIN-3` `5ea65f0fd`; branch `packet/ME-3a`.
Status: AMENDED (fix round done; full CI rides a train)
CI tier: full (pending)
Migration 0141 (renumbered at integration). Rungs: operation 111 (109 renumbered in TRAIN-7), query 20. Shard postgres-64
(270 + 90 s, budget 480). Stops: none. Design: MULTI-ENTITY note §3.3, design read amendments 1, 8, 9, 10 and the ruling.

## Claims
1. A release declares up to three kinds in v6 `ledgerDimensions: [{dimensionId, entityId}]` (optional member, dispatch on
   presence, no language bump); the cost object stays X21's `costObjects` catalog (one kind, no second validator).
2. A set holds 1-4 members, one per kind, strictly sorted by dimension ID (`ledger_dimension_set_valid`, CHECK
   `ledger_dimension_sets_members`); the SQL checks shape and order, never kind names. A release never declares two kinds
   sharing one dimension ID (schema refine); the writer keys a kind's target read on (dimension ID, entity) regardless.
3. Untagged and cost-object-only postings are unchanged: same legs, same `inputs_digest`, same set row, proven side by side
   against 0103's writer installed in the test; the v2 manual journal keeps its review rows (X21 suite green).
4. A void copies the stored set IDs and re-signs every member (`ledger_dimension_split`, not `members->0`): the mirror's
   `inputs_digest` equals one computed in the test from the posted members; all four buckets return to zero.
5. A company-owned kind's target is read in the entry company; a tenant-shared kind (amendment 10, ruling change recorded in
   ADR-0093) needs shared storage, a shared declaration and its own get permission; both need a live, unarchived row. A
   foreign, unknown-record, archived, denied or held-by-denied target answers `ledger.dimensionUnavailable`. An unknown
   kind, a member on the wrong type, or a malformed list answers `ledger.dimensionKind`; wrong role: `ledger.dimensionRole`.
6. Targets lock FOR SHARE NOWAIT in (dimensionId, entityId, recordId) order; sets intern in member-text order; opposite line
   orders interning the same new sets commit without deadlock (forced race: the first writer is held inside the intern loop
   by a test trigger until the second is seen blocked on the same set).
7. A `documentPosting/v3` manual journal binds one to four kinds per line or header (X21 rules per kind); the review shows one
   column per kind and the posting digest covers every member (a department changed after review answers previewChanged).
   A v3 binding in a release without `ledgerDimensions` is a compile refusal, not a runtime refusal on every review.
8. X21's cost-object P&L reads the `costObject` member wherever it sorts (it read `members->0`, which a `class` tag precedes).

## Decisions
- Kernel functions touched (all `CREATE OR REPLACE` in 0141): `north_star_internal.ledger_write_entry`, `ledger_manual_plan`,
  `ledger_document_binding` (admits v3), `platform.ledger_read_cost_object_pl`. New: `ledger_dimension_member_valid`,
  `_set_valid`, `_list_valid`, `_join`, `_split`, `_target_sql`. Not touched: `open_item_post(_plan)`, `ledger_cost_target_sql`.
- Line wire shape: `costObject` (as X21) plus `dimensions` (the other kinds, sorted); the leg carries `dimensions` only when tagged.
- Customize/AI "add a reporting dimension" and P&L by dimension are ME-4; open-item bindings are ME-3b.
- Branched from TRAIN-3 as the charter says (amendment 1 says main; the ruling launched wave 1 from TRAIN-3).
- Fix round (ME-3a-review, 5 findings): `ledger_dimension_target_sql` gains an `entity` argument (new in 0141, no transition).
- Kernel-note row updated in a separate commit after the guarantee commit (review 5d; no history rewrite).
- Writer chain: ACCT-DOC-CORE also takes 0141 and REVERSE-1 edits the writer; whichever lands second re-bases its writer text.

## Controls (`test/evidence/ME-3a.expected-red.json`, 16/16 MUTATION_RED locally at the fix-round head)
Claim 2: `me3a-set-order`, `me3a-dimension-role`, `me3a-namesake-schema`, `me3a-namesake-kernel`. Claim 3: `me3a-x21-bytes`.
Claim 4: `me3a-void-digest` (drops the split's dimensions half; reds on the digest), `me3a-void-members` (members->0 read as
the cost object; reds as costObjectUnavailable). Claim 5: `me3a-owned-company` (MR-7), `me3a-target-read`, `me3a-kind-entity`,
`me3a-archived-owned`, `me3a-archived-shared`. Claim 6: `me3a-intern-order` (line order deadlocks). Claim 7: `me3a-preview-digest`,
`me3a-v3-catalog`. Claim 8: `me3a-cost-member`. Bound `$3`/`$4` stay referenced; no mutation touches a CHECK expression.
Inherited: 28 controls retargeted to 0141 (BUILT round, 28/28 red); not re-run in the fix round; all 1928 entries validate.

## Gates
- typecheck, eslint, prettier clean; `test:unit` 1545 tests, 1544 pass; the one red (record-import-task "import controls each identify one
  live production target") was EXPECTED_RED_TREE_NOT_FROZEN from my uncommitted docs edit mid-run; that file 5/5 on a clean tree.
- PostgreSQL (sandbox recipe): ledger-dimensions 11/11 (45 s local), ledger-cost-objects 5/5.
- Schema snapshot regenerated (target_sql signature; fresh-tenant replay identical); `regen-shared` run (CLASSIFIED 707).
- rental-customize-discovery, file alone, unchanged 90 s limit, steps 48/49/50: before (base `5ea65f0fd`) 21.5 / 22.4 /
  43.0 s, file 94.5 s; after (fix-round head) 19.2 / 20.2 / 41.9 s, file 88.3 s. Same machine, back to back.
- Not run here: repository-hygiene "matrix lock" test (needs real `docker ps`). Full CI pending (rides a train).

## Test it yourself
1. `node --import tsx --test test/unit/ledger-dimensions.test.ts` (3 tests, ~10 s).
2. With Docker: `node --import tsx --test test/postgres/ledger-dimensions.test.ts` (~1 min): 300.00 split Retail/Unit 17/Sales
   and Ops posts with four review columns; void zeroes every bucket; foreign, archived and denied tags refuse alike.

## Filed
- TRAIN-7: the live writer is 0146 (INV-BOOKS-RECEIVE), re-cut from 0145; writer-line controls target 0146; items 7-9 claims state the second refusal.
- ME-4: department/class P&L inquiry; Customize declaration of a kind; location preset binding the first-party family.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-3a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"db7528eedbb23f98e349de417a6d1f59d273fbad","changedPaths":["db/migrations/0145_ledger_dimensions.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/decisions/ADR-0093-ledger-and-posting-rules.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/document-posting-schema.ts","packages/canonical-model/src/document-posting.ts","packages/canonical-model/src/ledger-cost-object.ts","packages/canonical-model/src/ledger-dimension.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/document-posting-admission.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/DOCUMENT-POSTING-s1.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/ME-3a.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/ledger-cost-object-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/ledger-dimensions.test.ts","test/unit/ledger-dimensions.test.ts"],"symbols":[{"path":"packages/canonical-model/src/ledger-dimension.ts","name":"ledgerDimensionCatalog"},{"path":"packages/compiler/src/document-posting-admission.ts","name":"ledgerDimensionCatalogOf"}]}
```
