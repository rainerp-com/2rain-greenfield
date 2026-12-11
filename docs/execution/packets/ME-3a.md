# ME-3a — ledger lines carry department, class and location tags beside X21's cost object
Critical tier (money kernel, `db/migrations/**`). Base `origin/packet/TRAIN-3` `5ea65f0fd`; branch `packet/ME-3a`.
Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Migration 0141 (renumbered at integration). Rungs: operation 109, query 20 (renumbered by `renumber-rungs`). Shard postgres-64
(270 + 90 s, budget 480). Stops: none. Design: MULTI-ENTITY note §3.3, design read amendments 1, 8, 9, 10 and the ruling.

## Claims
1. A release declares up to three kinds in v6 `ledgerDimensions: [{dimensionId, entityId}]` (optional member, dispatch on
   presence, no language bump); the cost object stays X21's `costObjects` catalog (one kind, no second validator).
2. A set holds 1-4 members, one per kind, strictly sorted by dimension ID (`ledger_dimension_set_valid`, CHECK
   `ledger_dimension_sets_members`); the SQL checks shape and order, never kind names.
3. Untagged and cost-object-only postings are unchanged: same legs, same `inputs_digest`, same set row, proven side by side
   against 0103's writer installed in the test; the v2 manual journal keeps its review rows (X21 suite green).
4. A void copies the stored set IDs and re-signs every member (`ledger_dimension_split`, not `members->0`); a three-kind
   line's void returns all four buckets (class, cost object, two departments) to zero.
5. A company-owned kind's target is read in the entry company; a tenant-shared kind (amendment 10, ruling change recorded in
   ADR-0093) needs shared storage, a shared declaration and its own get permission; foreign, unknown, denied and held-by-denied
   answer one refusal (`ledger.dimensionUnavailable`). Malformed lists: `ledger.dimensionKind`; wrong role: `ledger.dimensionRole`.
6. Targets lock FOR SHARE NOWAIT in (dimensionId, entityId, recordId) order; sets intern in member-text order; opposite line
   orders interning the same new sets commit without deadlock (raced).
7. A `documentPosting/v3` manual journal binds one to four kinds per line or header (X21 rules per kind); the review shows one
   column per kind and the posting digest covers every member.
8. X21's cost-object P&L reads the `costObject` member wherever it sorts (it read `members->0`, which a `class` tag precedes).

## Decisions
- Kernel functions touched (all `CREATE OR REPLACE` in 0141): `north_star_internal.ledger_write_entry`, `ledger_manual_plan`,
  `ledger_document_binding` (admits v3), `platform.ledger_read_cost_object_pl`. New: `ledger_dimension_member_valid`,
  `_set_valid`, `_list_valid`, `_join`, `_split`, `_target_sql`. Not touched: `open_item_post(_plan)`, `ledger_cost_target_sql`.
- Line wire shape: `costObject` (as X21) plus `dimensions` (the other kinds, sorted); the leg carries `dimensions` only when tagged.
- Customize/AI "add a reporting dimension" and P&L by dimension are ME-4; open-item bindings are ME-3b.
- Branched from TRAIN-3 as the charter says (amendment 1 says main; the ruling launched wave 1 from TRAIN-3).
- Writer chain: ACCT-DOC-CORE also takes 0141 and REVERSE-1 edits the writer; whichever lands second re-bases its writer text.

## Controls (`test/evidence/ME-3a.expected-red.json`, 5/5 MUTATION_RED locally)
`me3a-owned-company` (MR-7 adapted) -> claim 5; `me3a-target-read` -> 5; `me3a-void-members` (multi-tag cancellation) -> 4;
`me3a-cost-member` -> 8; `me3a-x21-bytes` (single-company unchanged) -> 3. Bound `$3` stays referenced in every mutation.
Inherited: 28 controls (ACCOUNTING-1 s1a-i/ii, DOCUMENT-POSTING-s1, G12-s1, X21, X22) retargeted to 0141; 28/28 red locally.

## Gates
- typecheck, eslint, prettier clean; `test:unit` 1461/1461 after unshallowing (21 reds were shallow-clone `git show` misses).
- PostgreSQL (sandbox recipe): ledger-dimensions 8/8 (42 s local), ledger-cost-objects 5/5 (43 s).
- Schema snapshot regenerated (fresh-tenant replay identical); `regen-shared` run; check-records green.
- rental-customize-discovery green under the unchanged 90 s limit (97.8 s file total). Live-target gate green.
- Not run here: repository-hygiene "matrix lock" test (needs real `docker ps`). Full CI pending (rides a train).

## Test it yourself
1. `node --import tsx --test test/unit/ledger-dimensions.test.ts` (3 tests, ~10 s).
2. With Docker: `node --import tsx --test test/postgres/ledger-dimensions.test.ts` (~1 min): 300.00 split Retail/Unit 17/Sales
   and Ops posts with four review columns; void zeroes every bucket; foreign and denied tags refuse alike.

## Filed
- ME-4: department/class P&L inquiry; Customize declaration of a kind; location preset binding the first-party family.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-3a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"fb400e23471d7016f027cae04a74792e5ceb9843","changedPaths":["db/migrations/0141_ledger_dimensions.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/decisions/ADR-0093-ledger-and-posting-rules.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/document-posting-schema.ts","packages/canonical-model/src/document-posting.ts","packages/canonical-model/src/ledger-cost-object.ts","packages/canonical-model/src/ledger-dimension.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/document-posting-admission.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/DOCUMENT-POSTING-s1.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/ME-3a.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/ledger-cost-object-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/ledger-dimensions.test.ts","test/unit/ledger-dimensions.test.ts"],"symbols":[{"path":"packages/canonical-model/src/ledger-dimension.ts","name":"ledgerDimensionCatalog"},{"path":"packages/compiler/src/document-posting-admission.ts","name":"ledgerDimensionCatalogOf"}]}
```
