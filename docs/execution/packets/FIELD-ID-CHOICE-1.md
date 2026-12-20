# FIELD-ID-CHOICE-1 — an owner may use the same label again with another type

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full

Branch `packet/FIELD-ID-CHOICE-1` from `origin/packet/BATCH-249` `12dfe062d`, fast-forwarded to BATCH-250C's merge of STORAGE-RETIRE-2 (`52a18c5ea`), which this needs (a lapsed or withdrawn review stops being a live root). Tier: Critical (compiler-facing authoring rule, storage). No migration, no permission or grant, no new Customize kind, no AI exception.

## Today, missing, slice (≤20 lines)
- **Identities today** (base `52a18c5ea`), all from `slug(label)` (`canonical-model/src/record-field.ts:13`): field `apply/field.ts:183-186` (`<entity>_<slug>`, list column `:334`); record type `apply/shared.ts:88-89`, `apply/record-type.ts:33` (fields `:70`); line table `apply/shared.ts:97`, its fields `apply/line-table.ts:159`; choice option `record-field.ts:122`, `apply/choice.ts:67` (`<field>_<slug>`); link `apply/link.ts:220`, `:347`. Physical names are digests of those IDs (`compiler/src/storage.ts:3477`), and physical tables are shared by every company.
- **Missing.** A label abandoned with one type takes its column for ever: the same label with another type is refused (`INERT_STORAGE_CONFLICT`), also when another company abandoned it.
- **Slice.** `addField` and `addRecordType` carry an optional `key` (`record-members.ts`: only `<slug>_<2..99>`). The apply uses it in place of the label's slug; every generated name follows. The one shared draft function (`#draft`: form, API, AI, staff preview) compiles the change as sent, reads the managed schema's catalog (`label-key-choice.ts`, runtime login), and `chooseLabelKeys` (`label-key.ts`) keys a member whose label's column/table exists with another PostgreSQL type and is not held by the live release; the next number whose column/table does not exist at all. The change is then compiled again and stored with the key; nothing decides again later.
- **Follow-ups (listed, not built).** 1. Lines and links (their identity is still the label's; a type change there stays refused). 2. Record types inside generated document sets and sharing (`record-type-reuse.ts`, `linked-document-draft.ts` rebuild by label): a keyed record type there is refused loudly. 3. The staff review admits one `addField` (or generated sets) only, so the record type and a decimal go live on the storage harness, not through the staff screens.

## Claims
1. Without a key every change means byte for byte what it did: the parse adds nothing, the apply derives today's IDs, `apply-split-digests` and `test:compiler` pins unchanged.
2. The rule keys only a label whose physical column (field) or table (record type, any column of another type) exists with another type and that the drafted-on release does not hold; an abandoned item of the same shape keeps its identity (choice "Dock state" with one more option goes live and holds the old option).
3. A live item with the same label on the same record is refused with today's sentence, with or without a key.
4. A number is chosen only where no physical column/table exists and no declared ID is taken, so nothing that ever held a record is reused for another type, dropped or renamed; 2..99 exhausted asks for another name.
5. One company's abandoned label on a shared record type does not refuse another's (the catalog holds every company's leftovers; names are digests, nothing of the other company is shown).
6. Deterministic: the key is in the stored bytes; a replayed draft returns the same patch (`reused`), the worker's reproduction goes live under it, an upgrade over another base derives the same ID.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- typecheck (tsc, 5120 MB) exit 0 after merging BATCH-249 `0a7f0c325` (its own tsc fix). eslint and prettier clean on touched files; `git diff --check origin/main HEAD` clean.
- PostgreSQL, each file run whole: `staff-same-label-other-type` 1/1 (312 s); `field-id-choice-shared` 2/2; `staff-revise-after-lapse` 1/1 and `module-storage-revise-after-refusal` 8/8 (they meet the draft path or the old refusal; `git grep` of `INERT_STORAGE_CONFLICT`/`another label` finds only materializer-level files, unchanged). No sentence, code or count changed; one sentence added (2..99 exhausted). No migration, so no schema snapshot.
- `test:unit` 3281/3281 (5 + 2797 + 479). `test:compiler` 235 pass, 1 skipped (Node 22.22.2; on 22.23.5 the pin test reds). `test:integration` 465 pass, 2 skipped. `test:architecture` 393/399: the 6 reds are the docker/lease matrix tests, the same 6 red on the base `52a18c5ea` (sandbox).
- `regen-shared --check` current; `pack-postgres-shards --check` packed (it moved three STORAGE-RETIRE-2 tags the base left unpacked; the base's own `--check` fails the same way); `expected-red validate` OK (4690 entries, 417 manifests).

## Controls (expected-red, `test/evidence/FIELD-ID-CHOICE-1.expected-red.json`)
All 8 reproduced red and restored (`expected-red run`, 8/8): `same-shape-keeps-identity`, `never-choose-existing-column`, `never-choose-existing-table`, `live-column-never-rekeyed`, `field-key-is-the-identity` (a stored key ignored on replay), `record-type-key-is-the-identity`, `live-label-still-refused`, `catalog-read-decides-across-companies` (PostgreSQL: both cases red).

## Decisions (one line each)
- Merged BATCH-250C's SR2 merge commit instead of re-merging STORAGE-RETIRE-2 (same resolution, no duplicate conflicts).
- Shape is the column's PostgreSQL type (varchar(240), numeric, ...): the materializer refuses exactly a retype; other differences it already converges.
- The catalog read is on the runtime login (PostgreSQL's catalog is readable to every login); no grant added.
- Keys are only `<label slug>_<n>` (readable, and a key never hides another label's identity).

## Not verified
Full CI. A decimal and a new record type through the staff screens (not reviewable there, follow-up 3). A second staff author drafting the same change (shown by `reused` and the storage-harness rule run twice). Upgrade replay on PostgreSQL (unit only).

## Test it yourself
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-same-label-other-type.test.ts` (about 4 min): "Amount" as text on Item lapses; "Amount" as a number is saved as `amount_2`, goes live; "Count" withdrawn then a number goes live and holds 1250; a choice keeps its identity. `test/postgres/field-id-choice-shared.test.ts` (about 30 s): two companies, and a record type.

`scripts/check-records.sh` cannot run in this sandbox (shallow clone: a recorded base's parent is missing). Record-claim base: BATCH-250C's SR2 merge `52a18c5ea`; head: the last commit before merging BATCH-249 again.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FIELD-ID-CHOICE-1","base":"52a18c5ea4e0ac8d99de183962d1e5c56314f658","head":"b1077cd5e256c1126165a51e15f630f727969a40","changedPaths":[".github/workflows/ci.yml","docs/execution/packets/FIELD-ID-CHOICE-1.md","package.json","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/field.ts","packages/customization/src/apply/link.ts","packages/customization/src/apply/record-type.ts","packages/customization/src/apply/shared.ts","packages/customization/src/index.ts","packages/customization/src/label-key.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/label-key-choice.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/evidence/FIELD-ID-CHOICE-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/field-id-choice-shared.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/staff-review-lapse-race.test.ts","test/postgres/staff-revise-after-lapse.test.ts","test/postgres/staff-same-label-other-type.test.ts","test/unit/label-key.test.ts"],"symbols":["chooseLabelKeys","labelKeyTables","addedFieldId","chooseLabelKeysFromCatalog","labelKeyProblem","labelKeyFor"]}
```
