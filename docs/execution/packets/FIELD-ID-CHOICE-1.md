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
- typecheck (tsc, 5120 MB): one error, `test/postgres/posting-rule-customize-form.test.ts:222`, also on the base (not touched here). eslint and prettier clean on touched files; `git diff --check` clean.
- PostgreSQL, each file run whole: `staff-same-label-other-type` STAFF_COUNT; `field-id-choice-shared` 2/2; RERUNS.
- Unit: `label-key` 12/12; UNIT_SUITE. `test:compiler` 235/236 pass, 1 skipped. ARCH_INTEG.
- `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate`: SHARED_CHECKS.

## Controls (expected-red, `test/evidence/FIELD-ID-CHOICE-1.expected-red.json`)
CONTROLS

## Decisions (one line each)
- Merged BATCH-250C's SR2 merge commit instead of re-merging STORAGE-RETIRE-2 (same resolution, no duplicate conflicts).
- Shape is the column's PostgreSQL type (varchar(240), numeric, ...): the materializer refuses exactly a retype; other differences it already converges.
- The catalog read is on the runtime login (PostgreSQL's catalog is readable to every login); no grant added.
- Keys are only `<label slug>_<n>` (readable, and a key never hides another label's identity).

## Not verified
Full CI. A decimal and a new record type through the staff screens (not reviewable there, follow-up 3). A second staff author drafting the same change (shown by `reused` and the storage-harness rule run twice). Upgrade replay on PostgreSQL (unit only).

## Test it yourself
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-same-label-other-type.test.ts` (about 4 min): "Amount" as text on Item lapses; "Amount" as a number is saved as `amount_2`, goes live; "Count" withdrawn then a number goes live and holds 1250; a choice keeps its identity. `test/postgres/field-id-choice-shared.test.ts` (about 30 s): two companies, and a record type.
