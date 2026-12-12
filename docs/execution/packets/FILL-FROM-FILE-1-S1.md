# FILL-FROM-FILE-1-S1 — "Fill from file" on record forms and pop-ups: the AI reads a PDF or photo into the unsaved form; a person saves

Status: AMENDED (train-drop fix done; full CI rides a train)
CI tier: pending full

Tier Critical (`db/migrations/**`, `.github/` shard line). Base `origin/main` `aae9fe1a0`; branch `packet/FILL-FROM-FILE-1-S1`. Design:
`docs/design-notes/FILL-FROM-FILE.md` (A1-A24, `packet/FILL-FROM-FILE-1-DESIGN`). One migration, **0153** at TRAIN-10 (was 0138; also
retire_read_stage, confirm item 7). Shard **88** (77 at its pin, 85 at TRAIN-10; 85 is TRAIN-9's). Stops: none. No full CI, no PR (charter).

**For the owner:** where the demo serves the fill (local demo with the virus scanner), every record form drawn by the plain form
renderer (create and edit) and every pop-up with fields you type in has a **Fill from file** button; elsewhere there is none.
Drop PDFs or phone photos (up to 5). The app checks them for viruses, the AI reads them and the fields fill in as they are read:
highlighted, "From file" on each (hover shows the source words), "Check this" on unsure values and on every amount, quantity and
number read from a file, also when you take the file's value over your own. Bank, IBAN and payment-terms fields are never filled.
Nothing is saved until you press Save; "Undo fill" puts the form back. "Send files to the AI provider" is a fixed value equal to the
Recommended preset (on) until `ai_settings` (AI-EMPLOYEE-S1) is on main; it becomes an owner setting in the slice after that merge.

## Claims
1. One core, `packages/runtime/src/file-read.ts` (A19): server-built schema (short keys, closed objects); stream parser; admission
   drops keys outside the set and values the field refuses (C3).
2. `fillableFieldIds` = `formFieldIds` ∩ `operation.inputFields` ∩ `writableFieldIds` ∩ the stored layout's placed fields − assigned,
   derived, resolved, create-only on edit − the never-fill preset (bank, IBAN, payment terms) and the owner's list. Renderer and
   route call the SAME function (C1).
3. Pop-ups: only `userEntry` inputs, only while `availablePopups` offers it, with the page's own composition resolver (A5).
4. Before any file is staged, read or sent: target from the pinned manifest; on edit the record read as the person and the update's
   precondition; the company resolved from the page string the browser sends and proved against the person's workspace entry (as
   safe as the page itself; a company the request names otherwise is ignored, C8); `previewTaskEligibility` (C2, A3, A6).
5. The send-files switch is honoured on both server paths and drawn by the renderer from the route's own settings (C9). AI-read
   money/quantity/number values are `check: readByAi`; an identifier is a NAME GUESS from the field id's words (A10).
6. Nothing saves: the route invokes no operation; it writes `read` stages and append-only `platform.form_fill_log` rows (`sent`
   before the provider call, `usage` after) only (C5).
7. `read` stage: own writer and pool (10 MiB a file, 12 MiB and 5 live a person, 16 MiB a business, outside the form pool); read
   only by `read_read_stage` (own, live, clean, C4) and handed out ONCE; every exit of a start retires its stages; a partial batch
   is discarded; staging frees the person's own stages older than 5 minutes. Sweep: expired bytes are nulled by the next staging
   in the business; no timer.
8. `ModelAdapter.read()` (Anthropic, no tools); `scriptedReader` for tests. Metering: a stopped/failed read counts at least its
   files' floor; prompts over 100K tokens at the 5x tier; a cut-off reply says so. Provider facts (A9) are unproven live until s1b.

## Decisions
- The never-fill preset matches the field name's own words (`payment_terms`, `iban`, `bank`, ...), not the record type's.
- Read-once replaces "retired when the fill ends" as the stage's life; Try harder re-stages. Switch-off: tests only.
- No layout "read-only" concept on main; no first-party form has a stored layout, so the layout intersection has no test case yet.
- Commits `f7b3ff032`..`8e241328b` lack the `Packet:` trailer (pushed; no history rewrite); `3929df801` on carry it.
- Fix round 1 (review): `f7b3ff032`, `558369206`, `1a1f5521b`; tests `32837f113`; controls `0d6b86d3a`..`60887f344`.

## Controls (`test/evidence/FILL-FROM-FILE-1-S1.expected-red.json`, 16; all reproduced red and restored with `expected-red.mjs`)
c2 permission, c5 kind list (validation-function message), c4 unscanned and own-stage (missing-rejection), c9 switch; new: c1 one set
(route offers the whole form: 3 kills), never-fill preset, c3 refused value, c5 route saves a record, r4 refused start retires,
claim-4 edit reads the record, c8 a request-named company, pop-up only while offered, pop-up userEntry only.
Runs at `8e241328b`..`60887f344`. Train-drop fix, at `53fc81c3b`..`86eb1aae7`: the 13 changed FILL controls red as declared
(claim-4 and c8 now also declare the TRAIN-10 real-company subtest they kill); 7 FILES-STAGING and 1 DOCS-1 retargets red on 0153.

## Train-drop fix (TRAIN-10 dropped it at `ba26b35e8`: SURF001)
- Merged `origin/packet/TRAIN-10` `fd9d067cc`, reverted its revert (`a6fa701bc`): 0153 and the four integrator items are back (C3
  control; never-fill pop-up control; real other/archived company and real other-type record; discard retires read stages only).
- Seam (`b48096764`): `form-fill.ts` is the route only (no surface contract, composition interpreter or markup); the fillable sets,
  both buttons and `resolveFormFillTarget` live in `surface-composition.ts`; SurfaceRuntime exports the resolver, the app server
  composes the route with it; the field mark is a server-rendered `<template>` the client clones. No exception; no seam, grammar
  or assertion changed. `form_fill_log` classified (257, `9e45bdb3c`); shard 88 (`53fc81c3b`).
- Gates (Node 22, PostgreSQL 16, fake-docker; tip `86eb1aae7`): typecheck, eslint, prettier clean; regen-shared: nothing; seam +
  UX grammar + binding + form-fill unit 61/61 (SURF001: 0); test:unit 1897/1897; test:architecture 366/372 (6 sandbox reds: fake
  docker has no `ps`, root ignores chmod; same on TRAIN-10's tip); check:schema PASS (153, C collation); PostgreSQL form-fill 15/15.

## Test it yourself
1. `node --import tsx --test test/unit/form-fill.test.ts` (13 tests, seconds).
2. With Docker: `node --import tsx --test test/postgres/form-fill.test.ts` (~3 min): forms, edit, company, pop-up, never-fill,
   refusals, no record written, no stage left behind, pool limits.
3. Live: demo with `NORTH_STAR_AGENT_KEY_FILE`; Contacts → New → **Fill from file** with a PDF invoice: fields fill highlighted,
   amounts say "Check this", payment terms stay empty; **Undo fill** clears; leave the page: nothing was saved.

## Filed
- Owed: eval core + two cases + speed (s1b); PDF page cap; switch as owner setting after AI-EMPLOYEE-S1; a browser spec for the
  replace/"Check this" path; C2 with a real person lacking the role (both demo actors can save; the test stubs the gateway); a
  timer sweep for idle businesses; the converse pool direction (form staging ignores read stages) is shown by 0138's text only.
- For the confirm read: `document_operation_granted` staged under a random company id for a granted person (c8 reproduction);
  the route's page-company proof is the only company guard on staging. Stages hold no record data; reads bind scope again.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILL-FROM-FILE-1-S1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"60887f344e011b614662c4602fac4ab31b88b5af","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/form-fill.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-client.ts","apps/web/src/surface-composition.ts","db/migrations/0153_form_fill_read_stage.sql","db/schema.snapshot.json","package.json","packages/operations-agent/src/anthropic-model.ts","packages/operations-agent/src/index.ts","packages/operations-agent/src/model.ts","packages/operations-agent/src/openai-model.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/file-read-store.ts","packages/runtime/src/file-read.ts","test/architecture/file-read-core.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-reachability.test.ts","test/evidence/FILL-FROM-FILE-1-S1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/form-fill.test.ts","test/unit/form-fill.test.ts"],"symbols":[{"path":"apps/web/src/form-fill.ts","name":"fillableFieldIds"},{"path":"apps/web/src/form-fill.ts","name":"popupFillableFieldIds"},{"path":"apps/web/src/form-fill.ts","name":"createFormFillEndpoint"},{"path":"packages/runtime/src/file-read.ts","name":"admitProposal"},{"path":"packages/runtime/src/file-read.ts","name":"FORM_FILL_RECOMMENDED"},{"path":"packages/postgres-provider/src/file-read-store.ts","name":"PostgresFileReadStore"},{"path":"packages/operations-agent/src/model.ts","name":"scriptedReader"},{"path":"test/postgres/form-fill.test.ts","name":"FORM_FILL_TEST"},{"path":"apps/web/src/form-fill.ts","name":"withFormFillOffer"},{"path":"packages/runtime/src/file-read.ts","name":"isNeverFilled"},{"path":"packages/runtime/src/file-read.ts","name":"fileReadFloorTokens"}]}
```
