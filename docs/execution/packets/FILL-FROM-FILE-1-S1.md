# FILL-FROM-FILE-1-S1 — "Fill from file" on record forms and pop-ups: the AI reads a PDF or photo into the unsaved form; a person saves

Status: AMENDED (built; full CI rides an integration train; Critical review owed)
CI tier: full (pending)

Tier Critical (`db/migrations/**`; §3 of the note: the AI sees only fields this person may edit). Base `origin/main` `aae9fe1a0`;
branch `packet/FILL-FROM-FILE-1-S1`. Design: `docs/design-notes/FILL-FROM-FILE.md` as amended (A1-A24) on
`packet/FILL-FROM-FILE-1-DESIGN`. One migration, **0138** provisional (`0138_form_fill_read_stage.sql`; open PRs also hold 0138:
renumbered at integration). Shard 76. Stops: none. No full CI dispatched, no PR (charter).

**For the owner:** every record form (create and edit) and every pop-up with fields you type in has a **Fill from file** button.
Drop PDFs or phone photos (up to 5; photos are shrunk in the browser first). The app checks them for viruses, the AI reads them and
the fields fill in as they are read: highlighted, "From file" on each (hover or tap shows the words it came from), "Check this" on
unsure values and on every amount, quantity and number the AI read from a PDF or photo. Nothing is saved until you press Save;
"Undo fill" puts the form back; "Try harder" re-reads with the stronger model. Existing values are never overwritten (the file's
value is offered on the field instead). If the owner turned off "send files to the AI provider", the button says so and reads nothing.

## Claims
1. One shared core, `packages/runtime/src/file-read.ts` (A19): input = scanned bytes + digest + type; server-built schema (short
   keys, array of closed objects, A9); stream parser; admission that drops keys outside the set and values the field refuses (C3).
2. `fillableFieldIds` = `formFieldIds(surface)` ∩ binding `operation.inputFields` ∩ contract `writableFieldIds` − assigned, derived,
   resolved − create-only on edit (A4). The renderer marks `data-fillable` and the route builds the schema from the SAME function (C1).
3. Pop-ups: only `userEntry` inputs, only when `availablePopups` offers the pop-up on this record (A5).
4. The route resolves the target from the pinned manifest, reads the record as the person on edit, takes the company from the
   page's workspace entry (never the body) and checks `previewTaskEligibility` (the form-offer entry point, A3) before any file is
   staged, read or sent (C2, A6).
5. Owner setting "send files to the AI provider" (Recommended on, `FORM_FILL_RECOMMENDED`) honoured from s1: off, nothing is
   staged, read or sent and the button says why (C9). AI-read money/quantity/identifier values are always `check: readByAi` (A10).
6. Nothing saves: the route has no write path; a fill writes no business record, receipt or document version (C5). It writes `read`
   stages and `platform.form_fill_log` rows only: `sent` (person, company, form, digests, provider, model) BEFORE the provider call,
   `usage` (tokens, cost, outcome) after; append-only; the per-person daily cap reads it (A8).
7. `read` stage (A1, A2): no record, no field; own writer `stage_read_upload` (operation-granted floor), own pool (10/12/16 MiB, 5
   live per person), outside the form pool and the 20 MiB share; scanned by the existing scanner (own `read` branch); read only by
   `read_read_stage`: own, live, clean for the current policy (C4); retired when the fill ends; refused by `stage_document_upload`.
8. `ModelAdapter.read()`: Anthropic structured output, document/image blocks, streaming, no tools; OpenAI refuses; `scriptedReader`
   for tests (no network); Haiku prices for metering (A9). Architecture test: one builder of file parts and provider blocks (A20).

## Decisions
- A9 spike (Claude API reference, 2026-12-11): `output_config.format` json_schema works with `document`/`image` blocks and with
  streaming; citations + structured output = 400 (snippet is a schema field); no `minLength`/`maximum` in schemas (server checks);
  Haiku 5.5 `claude-haiku-5-5` $0.10/$0.50 per MTok (≤100K prompt), effort low-max, default medium (we send `low`).
- The charter's "s1" is s1a+s1b(less the eval core)+s1c of the amended note in one packet; eval core and speed measurement owed (s1b).
- Settings are the Recommended constants until `ai_settings` (AIE §5) lands; the renderer shows the Recommended switch.
- PDF page cap (20) not enforced in s1: bounded by the 10 MiB file limit; owed with S5b's text layer.
- Date-time fields with zone bindings and address fields are not offered (their controls are composite).
- No layout "read-only" concept exists on main, so §3.2's "fields the layout renders read-only" subtracts nothing today.
- C1's control is structural (renderer and route call one function); its test compares the rendered set with the offered set.
- Composed beside the assistant under `LOCAL_DEMO` only (D3); the route is same-origin + `x-northstar-fill` header.

## Controls (`test/evidence/FILL-FROM-FILE-1-S1.expected-red.json`, 5; all reproduced red and restored locally)
`fill-c2-field-permission` (skip eligibility → a person who cannot save stages and fills), `fill-c5-no-record-write-claim`
(record writers' staging admits `read`), `fill-c4-unscanned-refused` (drop the clean-verdict term), `fill-c4-own-stage-only`
(drop the principal term), `fill-c9-provider-off` (skip the owner switch → model called). Removed refusals die on node's
"Missing expected rejection"; C5's on node's validation-function message.

## Gates (local, Node 22, PostgreSQL 16 via the fake-docker recipe)
- `pnpm typecheck`, `pnpm lint`, `pnpm format`: clean. `test/postgres/form-fill.test.ts`: 8/8 subtests (~73 s).
- `pnpm test:unit`: 1424/1424 (after unshallowing the clone; 19 history-reading fixtures need it). rental-customize-discovery: the isolated compile 39.6 s, under the unchanged 90 s limit.
- `db/schema.snapshot.json` regenerated; the fresh-tenant replay snapshot (module schema) is unchanged.
- Full CI: not dispatched (charter: rides an integration train).

## Test it yourself
1. `node --import tsx --test test/unit/form-fill.test.ts` (9 tests, seconds).
2. With Docker: `node --import tsx --test test/postgres/form-fill.test.ts` (~2 min): stage a photo, fill the Contact form from it
   with a scripted model, see only the form's fields offered, a refused person/owner switch, no record written, stage retired.
3. Live: start the demo with `NORTH_STAR_AGENT_KEY_FILE` set; open Contacts → New; press **Fill from file**, pick a PDF invoice
   or a phone photo: fields fill highlighted, hover "From file" for the source words, amounts say "Check this"; **Undo fill** clears;
   leave the page: nothing was saved.

## Filed
- Owed: eval core + two cases + first speed measurement (s1b); PDF page cap; renderer reads settings from `ai_settings` (s4b);
  AIE §12.2/S5b sentence (A20, next AIE touch); stages refused before the read (owner switch) expire in 1 h instead of at once.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILL-FROM-FILE-1-S1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"f3ccff372847ed7e7a32dc2f02055963395546d5","changedPaths":["apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/form-fill.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-client.ts","apps/web/src/surface-composition.ts","db/migrations/0138_form_fill_read_stage.sql","db/schema.snapshot.json","package.json","packages/operations-agent/src/anthropic-model.ts","packages/operations-agent/src/index.ts","packages/operations-agent/src/model.ts","packages/operations-agent/src/openai-model.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/file-read-store.ts","packages/runtime/src/file-read.ts","test/architecture/file-read-core.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/FILL-FROM-FILE-1-S1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/form-fill.test.ts","test/unit/form-fill.test.ts"],"symbols":[{"path":"apps/web/src/form-fill.ts","name":"fillableFieldIds"},{"path":"apps/web/src/form-fill.ts","name":"popupFillableFieldIds"},{"path":"apps/web/src/form-fill.ts","name":"createFormFillEndpoint"},{"path":"packages/runtime/src/file-read.ts","name":"admitProposal"},{"path":"packages/runtime/src/file-read.ts","name":"FORM_FILL_RECOMMENDED"},{"path":"packages/postgres-provider/src/file-read-store.ts","name":"PostgresFileReadStore"},{"path":"packages/operations-agent/src/model.ts","name":"scriptedReader"},{"path":"test/postgres/form-fill.test.ts","name":"FORM_FILL_TEST"}]}
```
