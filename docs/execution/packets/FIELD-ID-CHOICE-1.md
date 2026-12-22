# FIELD-ID-CHOICE-1 — an owner may use the same label again with another type

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50924081973

Branch `packet/FIELD-ID-CHOICE-1` from `origin/packet/BATCH-249` `12dfe062d`, fast-forwarded to BATCH-250C's SR2 merge `52a18c5ea`, BATCH-249 `0a7f0c325` merged; review fixes on the reviewed head `dc3e3f79c` (no newer batch merged, no rebase). Tier: Critical. No migration, no permission or grant, no new Customize kind, no AI exception.

## Today, missing, slice (≤20 lines)
- **Identities today**, all from `slug(label)` (`canonical-model/src/record-field.ts:13`): field `apply/field.ts:183-186`; record type `apply/shared.ts:88-89`, `apply/record-type.ts:33`; line table `apply/shared.ts:97`; choice option `apply/choice.ts:67`; link `apply/link.ts:220`. Physical names are digests of those IDs (`compiler/src/storage.ts:3477`); tables are shared by every company.
- **Missing.** A label abandoned with one type took its column for ever (`INERT_STORAGE_CONFLICT`), also when another company abandoned it.
- **Slice.** `addField`/`addRecordType` carry an optional `key` (`<slug>_<2..99>`). The one shared draft function (`#draft`) reads the managed catalog (`label-key-choice.ts`) and `chooseLabelKeys` (`label-key.ts`) keys a member whose label's storage exists with another type and is not held live; the key is stored, never decided again.
- **Follow-ups.** 1. Lines, links, choice options keep the label's identity (a type change there stays refused). 2. Builders that name a record type by label (form, document sets, sharing) are not taught keys; a keyed member with other members is refused plainly (F4). 3. A new record type and a decimal still go live on the storage harness, not the staff review.

## Review items -> what changed
- **F1** (text always "another type"): `catalogType` in the materializer is exported and is the one normaliser; `catalogEntities` (`label-key-choice.ts`) puts every compiled type in the catalog's spelling before the rule compares. Tests: same-shape text field after a lapse on the staff path (no key, same patch, one column); same-shape record type on the real catalog (unkeyed); second company adding "Notes" text (unkeyed); a table test holding every compiled column type (field type table with bounds, every date-time component via new export `DATE_TIME_COMPONENT_POSTGRESQL_TYPES`, every fixture column) against `format_type` through `catalogEntities`. Controls: `catalog-type-normalised`, `record-type-same-shape-unkeyed` (line 162).
- **F2** (numbers used up): fields take an existing numbered column of the same type; record types take the first number whose table does not exist or has no column of another type than the record type compiled under that number (`compile` outcome; `#draft` compiles once per such number and reuses that compile for the stored change, so the ordinary case is one compile as before). Tests: lapse of `amount_2` then send again -> `amount_2`, replay after prepare -> same patch `reused` (staff path); second company shares `amount_2` and holds 12.50; abandoned `vehicle_2` taken again with one compile. Controls: `numbered-same-type-shared`, `numbered-table-same-shape-taken`, `numbered-table-compared-before-taken`, `never-choose-existing-column`/`-table` restated for "another type".
- **F3**: ruling recorded below (Decisions).
- **F4**: `chooseLabelKeys` returns `twoSteps` when a member needs a key and the change has other members; `#draft` refuses with `CUSTOMIZE_LABEL_KEY_TWO_STEPS` and one sentence (`labelKeyTwoStepsSentence`) before any member's own; the Builder save shows it on the page (`staff-field-preview.ts`, `surface-runtime.ts`: minimal edit). `apply/priced-record.ts` uses `patch.key`. Tests (staff path, Vehicle's table taken by hand): line table, link, a field on the record type (shared record type), and the purchase document set from the Builder form all get the sentence; Vehicle alone gets `vehicle_2`; unit test for a keyed priced record. Controls: `two-steps-record-type`, `two-steps-field`, `priced-record-uses-key`.
- **Staff ruling**: the ordinary purchase (Source requests, supply, Supplier) and sale (Dispatch orders, priced, invoice) sets sent for review, lapsed and drafted again are stored with no `key` and byte for byte as first drafted.
- **F5/record**: limits below. **F6**: record-type keying through `#draft`, stored bytes and the staff path is now tested (Vehicle alone -> stored `vehicle_2`); race and upgrade on PostgreSQL still not (Not verified).
- Existing tests changed only where a ruling changed the claim: the unit "numbered column also taken" case now uses a column of another type (same-type is the new test); the record-type unit test's set case became the two-step test.

## Decisions (one line each)
- F3 (coordinator ruling): the automatic number stays; it replaces item 6 of STORAGE-RETIRE-2-fix.md ("no automatic <slug>_2"), written before this packet.
- F4 refuses any keyed member (field or record type) in a change with other members, not only those that name it: plain and fails closed.
- The two-step refusal is a service code, not an AI-repairable patch code (that would need authoring-rule entries); the owner or AI re-sends under another name.
- Shape is the column's PostgreSQL type in the catalog's spelling; the materializer refuses exactly a retype.
- The catalog read is on the runtime login; no grant added. Keys are only `<label slug>_<n>`.

## Limits (stated, not built)
- Compiles per draft, worst case: 1 + k, where k is the number of existing numbered tables of another shape for that label, up to 98; the ordinary case is one.
- Partitioned tables are not read (`relkind = 'r'`): a label there falls back to today's refusal.
- The catalog read is unlocked: if another company prepares the same number with another type before this change is prepared, prepare refuses (`STORAGE_REFUSED`) and drafting again takes the next number. Untested.
- What the number tells an author: that some company staged that label with another type; no label, value, company or count. Bounded read: 1 + 98 tables per added record type.

## Gates (sandbox PostgreSQL 16; Node 22.22.2 where digests are pinned)
- typecheck (tsc, 5120 MB) exit 0; eslint and prettier clean on touched files; `git diff --check origin/main HEAD` clean.
- PostgreSQL, each file run whole at the final head: `staff-label-key-review` 1/1 (280 s), `field-id-choice-shared` 3/3, `label-key-catalog-type` 1/1, `staff-same-label-other-type` 1/1, `staff-revise-after-lapse` 1/1, `module-storage-revise-after-refusal` 8/8. No existing sentence, code or count changed (one code and one sentence added; old-sentence grep finds nothing to re-run). No migration.
- `test:unit` 3284/3284 (5 + 2800 + 479; clone deepened first: 13 files read old commits a shallow clone lacks). `test:compiler` 235 pass, 1 skipped and `test:integration` 465 pass, 2 skipped on Node 22.22.2 (on 22.23.5 the pin test and three byte-for-byte reviews red; green on 22.22.2). `apps/web/test/surface-runtime-contract` 85/85.
- `test:architecture` (per-test timeout 180 s): 369 pass; red are the docker/lease tests the earlier round saw red on the base too (leak after kill -9/SIGINT/SIGTERM/exception, matrix lock wait, ADR-0011 enumeration, two lease refusals; `docker run failed`) and two files cut by the timeout (`record-claim-fidelity` alone: 11/11).
- `regen-shared --check` current; `pack-postgres-shards --check` packed (173 shards); `expected-red validate` OK (4698 entries, 417 manifests).

## Controls (`test/evidence/FIELD-ID-CHOICE-1.expected-red.json`, 17)
All 17 reproduced red and restored with `expected-red run` (over four runs as the manifest's kills were completed; every entry's last run red as declared): the 8 of the first round (four restated for the rulings) and `numbered-same-type-shared`, `numbered-table-same-shape-taken`, `numbered-table-compared-before-taken`, `record-type-same-shape-unkeyed`, `catalog-type-normalised` (it also reds the purchase set drafted again after a lapse on the staff path), `two-steps-record-type`, `two-steps-field`, `priced-record-uses-key`.

## Not verified
Full CI (no PR, no workflow, by ruling). The catalog-read race and two companies choosing a number at once. Upgrade and undo of a keyed change on PostgreSQL (unit only). A keyed record type going live through the staff review (not reviewable there; storage harness only).

## Test it yourself
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-label-key-review.test.ts` (about 5 min): purchase and sale sets lapse and are drafted again unchanged; "Notes" text keeps its identity; "Amount" keeps `amount_2` across a lapse; Vehicle with a line table, a link, a field or as a Builder set shows the two-step sentence. `test/postgres/field-id-choice-shared.test.ts` (30 s): two companies share `amount_2`; Vehicle's numbered table reused.

Record-claim: base is the reviewed head `dc3e3f79c`; head is the last code commit; the only later commit is this record.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FIELD-ID-CHOICE-1","base":"dc3e3f79c9e6befab0821e9ed4462e2c2db680d9","head":"3ab8ea9899cbcbfd404fb2b35b460cc5a8988cae","changedPaths":[".github/workflows/ci.yml","apps/web/src/surface-runtime.ts","package.json","packages/compiler/src/index.ts","packages/compiler/src/storage.ts","packages/customization/src/apply/priced-record.ts","packages/customization/src/label-key.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/label-key-choice.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/evidence/FIELD-ID-CHOICE-1.expected-red.json","test/postgres/field-id-choice-shared.test.ts","test/postgres/label-key-catalog-type.test.ts","test/postgres/staff-label-key-review.test.ts","test/postgres/staff-same-label-other-type.test.ts","test/unit/label-key.test.ts"],"symbols":[{"path":"packages/customization/src/label-key.ts","name":"chooseLabelKeys"},{"path":"packages/postgres-provider/src/label-key-choice.ts","name":"chooseLabelKeysFromCatalog"},{"path":"packages/postgres-provider/src/label-key-choice.ts","name":"catalogEntities"},{"path":"packages/postgres-provider/src/module-storage-materializer.ts","name":"catalogType"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"labelKeyTwoStepsSentence"},{"path":"packages/compiler/src/storage.ts","name":"DATE_TIME_COMPONENT_POSTGRESQL_TYPES"}]}
```
