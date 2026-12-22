# AI-NEW-RECORD-1 — The assistant fills in "New record with lines"; the person previews and saves

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/AI-NEW-RECORD-1` from `origin/packet/OWNER-REPAIR-1`, whose tip `59b663994` is merged in. No migration, permission, grant, dependency or new AI exception. No §4 Critical path edited.

## Start (what exists, what was missing, the slice)
- Exists: the form (`draftLinkedDocument`, `staff-field-preview.ts`), the drafter's typed selections (`CHANGE_SET_SELECTIONS`), the parity matrix (`test/unit/ai-builder-parity.test.ts`).
- The gap was real: the matrix counted 12 `staff document` rows as gaps, and the signed-in Builder had no assistant entry at all (`staffFieldPreview` took no model).
- Not on this base: "New record with a booked period" (no such form here). Not built.
- Slice: one selection, `linkedDocument`, holding every choice of the form; one box on the Builder, "Describe a new record with lines"; the answer opens in the existing form.

## Claims
1. The assistant can propose every choice of the form: names, customer and item links, three more line fields, clocked time, all ten stock actions, slip limit, any unit, progress record, approval to open, cost on the record, invoice and payment.
2. It is offered only record types the person may read now, plus the one the form was opened on. A model that names another is refused after at most three model calls. The prompt holds no other record type name and no record.
3. The answer is choices only: no change, token or draft. The page runs the ordinary preview on them in a new read snapshot, so a right or release that ended while the model answered gives "stale" (409).
4. The page showing a proposal has no Save. Save appears after the person's own Preview, and all existing checks run unchanged. A question posted together with a save or review token is refused (400) before any read.
5. The same choices give the same bytes: the signed preview token of the proposal equals the one of the typed form, and saving the typed one reuses the saved proposal.
6. The drafter that saves (`draftPatchFromRequest`) neither offers nor accepts this selection, even with a planted list.
7. Off by default: `STAFF_ERP_ASSISTANT=on` and a model key are needed (`docs/operations/staff-signin.md`). Provider errors show one plain sentence, never their text.

## Counted gaps
Matrix gaps 16 to 4; measured 15 to 30. Left: `staff charge`, `staff chargeWithReceipt`, `staff chain`, `staff receipt`. The six frozen `DRAFTER_EXCEPTIONS` are unchanged: clocked time is proposed only as this form's box, not for an existing record type.

## Controls (`test/evidence/AI-NEW-RECORD-1.expected-red.json`, each run red and restored here)
- `assistant-proposal-unreadable-link` (claim 2, unit)
- `assistant-proposal-saved-without-preview` (claim 4, signed-in Chromium journey)
- `assistant-proposal-bytes-differ` (claim 5, same journey)

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2; scripted model, no real call)
- PostgreSQL, on the merged tree: `staff-assistant-record` 1/1 (about 100 s; database 81 MB, default volume), `staff-field-preview` 5/5, `staff-supplier-shared-review` 2/2, `staff-guided-refund-review` 2/2.
- Unit core (all three parts) 2907 tests: 2906 green in one run; the other is the list of every page button (`learn-tour`), which now names "Fill in the form" and is green with its file.
- Web: `surface-runtime-contract` and `surface-data-binding` 259/259. `tsc` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (4807 entries).
- Architecture files touched or near (8 files, 96 tests): 92 green. The 4 red (three `matrix pre-lock guard` and `matrix lock and legacy-process waits`) stop at `docker ps failed`: they need real docker, absent here.

## Review round 1 (ACCEPT with notes; `claude/review-AI-NEW-RECORD-1`)
- Note 1, fixed: beside the box the page says "What you type here is sent to the AI provider this company uses, with the names of the record types you can link to, never your records."
- Note 3, fixed: staff-signin.md says that with `STAFF_ERP_DRAFTING=off` the assistant is left out and no key is asked for. Note 9: the pending tests had been filled in by the building lane.
- Listed as a gap, note 2: nothing records that the assistant helped with a saved change (it reads `visualBuilder`). Also listed: a closed page does not stop its model calls (4); a "receive against lines" proposal can be refused at preview without the model getting a second try (5); the guidance does not say that receive actions need the form opened on a stock location (6); the model's own reason for "unsupported" is not shown (7); no test covers the queue in `staff-assistant.ts` or the setting in `staff-main.ts` (8).
- Run again: `staff-assistant-record` 1/1 (145 s), `surface-runtime-contract` 89/89 (now also checks that sentence), typecheck, eslint, prettier, `regen-shared --check`, expected-red validate (4807 entries). No control was added or changed, and none was run again.

## Not verified
- Full CI; the browser spec suites; the deployed `staff-main.ts` process with the setting on (type-checked only; the journey composes the same `createPilotApplication` with a scripted model); what a real model answers to real sentences.
- No design was sent for review or made live here: from Save on, the path is the typed form's, with the same stored bytes.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/staff-assistant-record.test.ts` (about 100 seconds): `ok 1`.
2. With a model key and `STAFF_ERP_ASSISTANT=on`, as the owner: a location, Customize, *Describe a new record with lines*. Write "Visits to customers with parts, time and an invoice", press *Fill in the form*. The form is filled in and there is no Save. Change a name, press *Preview record*, then *Save draft*.
3. `node --import tsx --test test/unit/ai-builder-parity.test.ts`: the first line prints `gap 4`.

## Decisions
- The proposal opens as the previewed form without Save, not as raw prefill: the form shows its stock and invoice controls only after a preview.
- The change is stored as `visualBuilder`: the person saved it from the form. That the assistant helped is not recorded.
- Off by default because it sends the person's words and record type names to a model provider.
- One model call at a time per process, 60 seconds each before the client library's retries.
- Edits outside the topic: one argument in `pilot-composition-root.ts`, one setting in `staff-main.ts`, a fixture option. `staff-field-preview.ts`, `surface-runtime.ts` and `component-registry.ts` are shared with other lanes: expect small joins.

## Follow-ups (listed, not built)
1. The four gaps left; "New record with a booked period" when that form is on the base.
2. A spending cap for the signed-in assistant (the assistant panel has one).
3. The Builder's own form controls run past the side panel's edge at 1280 pixels (seen on the filled-in form; styles not touched here).
4. The form accepts a new type with a built-in type's name ("Item"); so does the assistant.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "AI-NEW-RECORD-1", "base": "59b66399421aa4faa200f6c1ca9ed615d6957541", "head": "31576f42a19cb771086797eccdc564cd61d80a31", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-assistant.ts", "apps/api/src/staff-main.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/surface-runtime-contract.test.ts", "docs/execution/packets/AI-NEW-RECORD-1.md", "docs/operations/staff-signin.md", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/staff-field-preview.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/AI-NEW-RECORD-1.expected-red.json", "test/helpers/new-record-proposal.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-deployed-processes.ts", "test/postgres/staff-assistant-record.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/learn-tour.test.ts", "test/unit/new-record-proposal.test.ts"], "symbols": [{"path": "packages/customization/src/ai-draft.ts", "name": "proposeLinkedDocument"}, {"path": "packages/customization/src/ai-draft-kinds.ts", "name": "linkedDocumentProposal"}, {"path": "apps/api/src/staff-assistant.ts", "name": "staffAssistantModel"}]}
```
