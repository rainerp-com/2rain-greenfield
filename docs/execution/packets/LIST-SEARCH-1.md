# LIST-SEARCH-1 — every list searches a stored, normalised key of its text fields; the rest of slice 1 is open

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48445440049
LIGHT mode · Critical paths touched: `module-storage-materializer.ts`, `inventory-posting-service.ts` (one shared constant) · no migration, no rung · integrated after the fourth full dispatch (below).

**Plain words.** A list search reads one stored column per record type instead of folding every column per row. `AB-123`, `ab 123` and `Ab.123` are the same text; an order is found by its number or its customer's name. Nothing that matched before stops matching: what the key does not cover keeps today's search. Two companies' tenants sharing a table each find their own records and never the other's. Round 0's slice gaps stand (list at the end).

## Claims
1. `nsm_search_key_v1` is pinned (created once, refused on a different body); `normalizeSearchText` is its reference; the tokenizer has a literal-expectation test.
2. The key is lowered only at compiler-semantic profile v4 (cut and adopted here, ADR-0047 §4): every root compiled under v0-v3 reproduces byte-identically, and the checked-in lineage is main's three entries plus one v4 entry.
3. Grow-only: a segment never leaves a record type's key (a cut or retired field keeps it; a now-confidential one stays withheld and unread); the planner refuses a keyed candidate that drops one.
4. A rebuild builds the union over every live root and takes ACCESS EXCLUSIVE directly under a 5 s `lock_timeout`; its DROP is rendered to the destructive-statement check as `dropDerivedSearchKeyColumn`, the one drop admitted by name. Prepare pins the expression the live set built before the target joined.
5. Reference fields are excluded by relation metadata (a list column, editor or form reference naming the field, a pinned inventory reference); "Tax ID" is searched. Date-time fields stay out (a search gap today).
6. No regression: money, decimal, date, yes/no, enum, reference, cap-cut and withheld columns, text that can pass the 500-character cut, and searches of one or two characters keep today's per-row fold, ORed with the key.
7. The kernel's written families are one declaration (`POSTING_KERNEL_WRITTEN_FAMILIES`) the posting kernel and the key exclusion both read; its read models and the period lock carry no key.
8. A recorded Customize step reproduces at the profile its release names; a new draft compiles at its parent's profile, so v4 reaches a tenant through a platform upgrade, never through one patch.

## Controls (expected-red, `test/evidence/LIST-SEARCH-1.expected-red.json`; evidence run 48174499028, all three killed)
| # | Claim | Revert → red |
|---|---|---|
| C1 | no confidential field in a profile | drop the classification filter → unit `strictly deep-equal` |
| C7 | an unreadable segment changes nothing | read the whole key → postgres `strictly equal` |
| C2 | company B never reaches company A | drop the list's company scope → `listed 2 oracle 1` |

The linked-name and child-site reverts (drop the label join's, and the searched child's, tenant conjunctions) SURVIVED in that run: row-level security on the party and alias tables already hides a planted foreign-tenant row, so those conjunctions are not the boundary. The entries were removed; the test (`a second tenant's linked record and child row never reach…`) stays as regression evidence. No killable company revert exists at those sites today (their targets are tenant-shared).

## Fix round 1
| Review item | Fix | Evidence |
|---|---|---|
| D1 rebuild builds one tenant's layout | union over live roots; grow-only lowering and planner | `list-search-tenants` (two tenants, Tax ID, later activation, no drift) |
| D2 output changed under old profiles | profile v4 gate and adoption; lineage restored (+1 entry); reproduction at recorded profile | compiler pins re-derived; `document-attachments`, `staff-worker-link` |
| D3 `*_id` name test | relation metadata | unit C1 test (`custom_thing_tax_id` kept) |
| D4 SHARE then upgrade; DROP invisible | ACCESS EXCLUSIVE + `lock_timeout`; DROP rendered and admitted by name | unit D4 test |
| No regression | today's fold covers what the key does not | `list-search-key` no-regression test |
| Pins | relation-install, freeze-b, g2-module-storage, module-storage-transition, advancement | each names the key element |
| Mechanics | prettier + lint on the perf script; 7 searchKey obligation kinds declared; shard 70 header; kernel list derived; C2 site reverts | preflight |

## Gates
- Local: typecheck, eslint, prettier, `test:unit`, `test:compiler` (only the pinned-Node determinism test, local Node 22.23.5), preflight; postgres: list-search-key, list-search-tenants, document-attachments, staff-worker-link, relation-install, advancement, customization-inspection, customization-validation-literal, dispatch-exact-set-serving, date-time-field ceiling, equipment-upgrade.
- **Full CI history (dispatches 1-3):** Dispatch 1 (48163891548) cancelled mid-run; dispatch 2 (48168236006) red: integration workflow pin, unit customization floors, shards 64 and 70; all fixed. Dispatch 3 (line 4, at 5bdc549d7, `conclusion: failure`): 91 of 98 jobs green; failed: `PostgreSQL composed application` (composed-application-verification test 7, 300 s timeout), `PostgreSQL composed application (advancement)` (300 s timeout), `PostgreSQL schema and isolation (shard 64)` (list-search-tenants: data volume full), `Executed-file reachability`, `CI gate` (both consequences).
- After dispatch 3, pushed: the live union loaded once per approved attempt (each key element re-verified every live root, the timeouts' cause), the two-tenant test on the lineage-install volume. Evidence files run 48180295266 at 726c93871: composed-application-verification, composed-application-advancement and list-search-tenants all green. The fourth dispatch (Integration) covers them.
- Re-baseline: none. The lineage is main's plus one v4 entry; the full-replay snapshot is regenerated from it.

## Integration
- Orchestrator ruling (2026-12-09): no further review (company scoping is held by row-level security, C2 green); finish.
- Merged `origin/main` (b65cb60e5, then 37f50ee37 after #224 landed; conflicts: shard lists, test:unit; lineage rebuilt again): shard lists keep main's entries plus shard 70 (reserved set now 65, 67, 71); release lineage rebuilt from main's file, main's three entries plus one v4 entry; shell fixture rebuilt; `test:unit` names `search-key.test.ts`; CLASSIFIED stays 636; no migration, no rung; schema snapshot unchanged.
- Local on Node 22.22.2: typecheck, eslint, prettier, `test:unit` (1305 pass), list-search-key, document-attachments, staff-worker-link, relation-install, freeze-b, g2-module-storage green; preflight: lock-observability (root can write the "unwritable" lease) and one fake-docker hygiene case fail locally only.
- Full CI, fourth dispatch at 1c4937ab3: success, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48233230907
- After the second main merge (732246534): full CI on the PR merge ref 190cb977 (main + head) success, run 48236960376 (line 4); two branch dispatches (48236902987, 48240474952) each lost one composed-application job to the 300 s timeout (advancement; test 7), the known flake.
- Controls (evidence.yml at the same SHA): C1, C2, C7 killed, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48233286835; snapshots mode: no change, run 48233290917.
- Third main merge (after #226, #219; `test:unit` both entries, lineage rebuilt, `test:compiler` 235 pass): full CI at 1d9221182 success, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48258992892 (line 4); on the merge ref, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48258913380 success.
- Fourth main merge (after #223; shards 70 and 71 both kept, `golden-renders.json` regenerated, no migration, no rung, CLASSIFIED stays 655): full CI at 203d898fb success, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48431978451 (line 4). Two sibling dispatches on the same head lost one job each to the known flakes (48431892993: composed advancement test 300 s; 48436211047: customization fields browser runner). Controls and snapshots (evidence.yml) success: 48431912836, 48431917292.
- Fifth main merge (after #227, #229; shard lists keep main's 65 and 74 plus 70; shard 64 went over budget, so `list-search-tenants.test.ts` moved to shard 71; no migration, no rung): full CI at 076e251df success, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48440900742 (line 4). Controls and snapshots (evidence.yml) success: 48440904767, 48440908387.
- Sixth main merge (after #228; shard lists keep main's 75 plus 70; no migration, no rung): full CI at c96a8e3c8 success, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48445440049 (line 4). Controls and snapshots (evidence.yml) success: 48445445447, 48445449741.

## Test it yourself
Orders list: search `so 000001`, `SO-000001`, `so000001` (same rows); a customer's name in capitals or with dashes; `01` still finds every order whose number holds `01`.

## Decisions (one line each)
- Adopting v4 also adopts v3's reversibility declaration (AI-UNDO-1): the head's agent-discovery floor is 5 (the axis is append-only; v4 cannot omit v3).
- Older-reader witness fixtures compile at v2, the profile their archived readers know.
- A table a pre-v4 release created gets its key when a keyed release re-introduces it (rebuild path).
- A grown key rewrites its table under the 10,000-row ceiling; a transition that leaves the key alone still does not.
- Whitespace-word tokens, no ranks, kernel families without a key: kept (review B).
- `test/unit/party-definition.test.ts` keeps round 0's head-only read; main's version passes again on the restored lineage (left for a later diff to spare a dispatch).

## Not built (slice 1 table items, unchanged)
D3 `search` key; rung 97; K shape and layout record; ranks; pending state, window executor, rebuild counter; relation cap and M3 timing; `matchRecords` on the key; Customize "Search" row; drift probe as the runtime role; cut order "Customize fields never first"; 100k-row re-measurement; enum label as key segment; a rebuild that removes retired segments.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LIST-SEARCH-1","base":"77e1b2dcb96880078ef48fdfbc08522812a6b77a","head":"726c93871a82b52bc12d0ae6e926026ac510a259","changedPaths":[".github/workflows/ci.yml","apps/web/release/app.compiled.json","apps/web/release/shell.compiled.json","package.json","packages/canonical-model/src/inventory-document-posting.ts","packages/canonical-model/src/search-key.ts","packages/compiler/src/compiler.ts","packages/compiler/src/index.ts","packages/compiler/src/projections.ts","packages/compiler/src/protocol.ts","packages/compiler/src/search-profile.ts","packages/compiler/src/storage.ts","packages/customization/src/candidate.ts","packages/customization/src/sandbox-step-cache.ts","packages/customization/src/sandbox-worker.ts","packages/customization/src/sandbox.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/postgres-provider/src/search-key-predicate.ts","scripts/dev/fake-docker.sh","scripts/perf/list-search-0.mjs","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/compiler/compiler-semantic-profile.test.ts","test/compiler/disclosure-tier-projection.test.ts","test/compiler/field-kind-projection.test.ts","test/compiler/freeze-b.test.ts","test/compiler/g2-module-storage.test.ts","test/compiler/legal-entity-query-scope.test.ts","test/compiler/relation-target-projection.test.ts","test/compiler/reversibility-census.test.ts","test/evidence/LIST-SEARCH-1.expected-red.json","test/fixtures/g1/compiler/bootstrap.release-root.golden.sha256","test/fixtures/g1/compiler/vertical-v1-v2.diff.golden.sha256","test/fixtures/g1/compiler/vertical-v1.release-root.golden.sha256","test/fixtures/g1/compiler/vertical-v2.release-root.golden.sha256","test/fixtures/g2/language-conformance/decisions/LIST-SEARCH-1.json","test/fixtures/g2/module-conformance/v1-v2.release.structural.golden.json","test/fixtures/g2/module-conformance/v1-v2.transition.structural.golden.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/application-before-stock-count-workflow.ts","test/helpers/booking-release.ts","test/helpers/composed-application-suite.ts","test/helpers/reachability-producers.ts","test/integration/billing-release.test.ts","test/integration/field-kind-round-trip.test.ts","test/integration/workflow-admission.test.ts","test/postgres/composed-application-advancement.test.ts","test/postgres/composed-application-relation-install.test.ts","test/postgres/fresh-tenant-full-replay-schema.snapshot.json","test/postgres/list-search-key.test.ts","test/postgres/list-search-tenants.test.ts","test/postgres/module-storage-transition.test.ts","test/unit/inventory-definition.test.ts","test/unit/party-definition.test.ts","test/unit/search-key.test.ts"],"symbols":[{"path":"packages/compiler/src/protocol.ts","name":"COMPILER_SEMANTIC_PROFILE_V4_VERSION"},{"path":"packages/compiler/src/search-profile.ts","name":"deriveSearchSegments"},{"path":"packages/compiler/src/search-profile.ts","name":"growSearchSegments"},{"path":"packages/compiler/src/storage.ts","name":"searchKeyLayoutDigest"},{"path":"packages/canonical-model/src/inventory-document-posting.ts","name":"POSTING_KERNEL_WRITTEN_FAMILIES"},{"path":"packages/postgres-provider/src/module-storage-materializer.ts","name":"rebuildSearchKey"},{"path":"packages/postgres-provider/src/module-storage-materializer.ts","name":"renderedStorageStatements"},{"path":"packages/postgres-provider/src/search-key-predicate.ts","name":"buildSearchKeyPredicate"},{"path":"packages/postgres-provider/src/search-key-predicate.ts","name":"keyReads"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"searchPredicate"},{"path":"packages/customization/src/candidate.ts","name":"compileCustomizationCandidate"}]}
```
