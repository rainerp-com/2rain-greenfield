# FILL-FROM-FILE · Drop a file on any form and the AI fills it in; a person saves

Status: DRAFT (design; needs a design read). Docs only, no product code, no migration written.
Packet `FILL-FROM-FILE-1-DESIGN`, branch from `origin/main` `aae9fe1a`. Every `file:line` is on that tip unless it
names `origin/packet/AI-EMPLOYEE-DESIGN` (cited as `AIE`).

## For the owner, in plain words

Every form and every pop-up that has fields gets a **Fill from file** button, on by default. You drop in one or more
PDFs, spreadsheets or phone photos. The app checks them for viruses, the AI reads them, and the fields fill in **as
they are read**, usually within a few seconds for a one- or two-page PDF. Nothing is saved: the form stays an unsaved
draft. Every filled field is highlighted; hovering shows the words in the file it came from; fields the AI is unsure
of are marked "check this". Line items (an invoice's lines) fill the line table. A supplier, customer or item named in
the file is looked up with the app's normal search; if the AI cannot find a clear match the field stays blank, is
marked, and offers "create new" — nothing is ever created behind your back. You check, change anything, and press
Save as usual.

The AI only ever sees and fills the fields **you** are allowed to edit on **that** form. Numbers in spreadsheets are
read by code, not by the AI, so they are copied exactly. In Customize you can hide the button on a form, add it where
it is missing (a portal form, a line table), give a form a hint ("our supplier invoices put the PO number top
right"), and have the file also attached to the record when the form has a Files field. The AI's limits are owner
settings with a **Recommended** preset. "Try harder" re-reads with a stronger model. A spreadsheet that should become
many records is not this feature: the button offers "Open Import?".

The file-reading machinery is built **once** and shared with the AI employee's file reading (§8).

## 1. What exists on main

| # | Fact | Where |
|---|---|---|
| E1 | Upload content check: PNG, JPEG, PDF only, 20 MiB; PDF checked in a `prlimit`ed no-network worker (1 GiB, 4 s CPU, 5 s) | `packages/postgres-provider/src/document-content.ts:55-93`, `:242-275`; `packages/canonical-model/src/documents.ts:36` |
| E2 | Staging table allows only those three types | `db/migrations/0044_document_attachments.sql:27` |
| E3 | Staged uploads have kinds `attach`, `formCreate`, `formEdit`; form kinds are the uploader's own, expire in 2 h, 10 MiB per file and per person, 12 MiB per business; a field is mandatory for form kinds | `db/migrations/0136_files_form_staging.sql:9-14`, `:76-90`, `:208-210` |
| E4 | Every stage is virus-scanned by the staged scanner before use; a stage is read only by its uploader | `document-content.ts:25-37`; `apps/api/src/staged-scanner-worker.ts:12`, `:53`; `0136:218-232`, `:427` |
| E5 | Files field drop zone: drag-drop, several files, two uploads at a time, "Take photo" (`capture=environment`) on touch devices | `apps/web/src/surface-client.ts:1131-1167`; `docs/execution/packets/FILES-DROPZONE-1.md` claims 1-5 |
| E6 | The record form is one operation's input: `surface-record-form` posts `operationId`, `recordId`, `expectedRevision` | `apps/web/src/component-registry.ts:2240`; files block `:2251` |
| E7 | An operation's input contract: `writableFieldIds`, typed fields with bounds, enum options, `allowedTexts`; input fields are only `INTERNAL`/`PUBLIC`; `createOnlyFieldIds`, `assignedFields`, `resolvedValues`, `derivedFields`; `relationInputs` with `targetEntityId` | `packages/runtime/src/semantic-operation-gateway.ts:288-352` |
| E8 | Permission check without a write: boundary permission plus the operation's own permission, per company | `semantic-operation-gateway.ts:1297-1335` (`#previewEligibility`), `:119` |
| E9 | **No field-level edit permission exists**; edit rights are per operation (`narrowPermission` targets an operation) | `packages/customization/src/patch.ts:664-676` |
| E10 | Pop-ups target one operation (`operation`, `update`, `workflowStart`) with at most 12 bound inputs | `packages/canonical-model/src/popup-actions.ts:41-83`; `packages/runtime/src/popup-actions.ts:16-40`; `surface-runtime.ts:2213` |
| E11 | Line documents: header and initial lines are created together; "Add line" posts per line | `apps/web/src/document-editor.ts:432-433`, `:3637` |
| E12 | Related-record lookup: exact identifiers may select, every name/fuzzy result needs a person to choose | `packages/runtime/src/resolve-by-name.ts:18-50` |
| E13 | List search key is on main (LIST-SEARCH-1); **AI find is designed, not built** | `docs/execution/packets/LIST-SEARCH-1.md:1-20`; `docs/design-notes/LIST-SEARCH.md:42` |
| E14 | The Anthropic SDK may be imported only by the adapter; the adapter's conversation is text-only and has no structured output | `packages/operations-agent/src/anthropic-model.ts:1-23`, `:65`; `model.ts:14-63`; `packages/dev-tooling/src/architecture-boundaries.ts:58-64` |
| E15 | The model may see exactly five ERP tools in the operations agent | `architecture-boundaries.ts:566-586` |
| E16 | The assistant is composed only under `LOCAL_DEMO` | `apps/api/src/composition-root.ts:231-233` |
| E17 | Customize placements: `formHeader`, `formSection`, `field`, `lineTableToolbar`, … (UI-CUSTOM-1); presentation and pop-up revisions are patch kinds | `docs/execution/packets/UI-CUSTOM-1.md:9-15`; `patch.ts:656`, `:779-780` |
| E18 | CSV parser with limits (1 MiB, 200 rows, 64 columns); no XLSX parser in any package | `packages/postgres-provider/src/record-import-csv.ts:12-17`; `packages/postgres-provider/package.json:48` (only `jpeg-js`) |
| E19 | Drafter eval pattern: one core, live real-model run locally, scripted models in CI, scored against hand-written expectations | `test/agent/build-eval.ts:3-15`; `test/agent/eval-harness.ts:1-20` |

## 2. The block

One generic block, `formFill`, attached to a **fill target**, never to a form by name. A fill target is
`(surface, form kind, operationId)` where form kind is `recordCreate`, `recordEdit`, `popup:<actionId>`,
`lineDocument` (header + lines) or `portal:<surface>`. The compiler derives a target for every form and pop-up whose
operation has at least one fillable field (§3), so a Customize-built record type or pop-up gets the button with no
per-form code. A target's `enabled` default is **on**, except `portal:*` (off; an outside person is filling).

**Flow.** (1) The person drops files on the button or the form (several at once; on a phone the picker offers the
camera). (2) Each file is staged as a `read` stage and scanned (§5). (3) The browser opens
`POST /?formFill=start` with the target and the stage ids; the server computes the fillable set (§3), reads the files
(§4), calls the model (§6) and streams **proposal events** back (server-sent events, one per field or line as it
closes). (4) The browser writes each value into the input, marks it `data-filled` with its snippet and confidence,
and never submits. (5) Save is the existing form post (E6); the server re-validates everything as today.

**Proposal event** (closed schema, server-built): `{fieldId, value, snippet, source:{stageId, page|sheet+row|image},
confidence:'sure'|'unsure', reason?}`; `{relationId, text, match:'exact'|'choose'|'none', candidates[≤5]}`;
`{line:{n, values{...}}}`; `{notFilled:[fieldId…]}`; `{importOffer:true}` when a table has more rows than the target
has lines (or the target has no line table) and an Import exists for the record type.

**Display.** Filled field: tinted ground and a small "from file" marker; hover/focus shows the snippet and file name
(the marker is a button, so keyboard and touch work). Unsure: attention tone and "Check this". A person editing a
field clears its mark. "Undo fill" restores the pre-fill values held in the page. Existing values: by default the
fill **does not overwrite** a non-empty field; it shows the file's value as a suggestion on the marker (owner setting
`overwrite`, Recommended: off).

## 3. Fillable fields — the Critical part (permissions)

The model sees, and the server accepts back, **only** the fields this person may edit on this form now:

1. **Operation permission** first: `#previewEligibility` (E8) for the target's operation in the form's company. A
   refusal answers 403 **before any file is read or model called**.
2. **Field set** = the inputs the form renders for this person (the compiled surface manifest's input fields for the
   form; for a pop-up, its bound `inputs`, E10) ∩ `writableFieldIds` (E7) − `assignedFields`, `derivedFields`,
   `resolvedValues` targets − on edit, `createOnlyFieldIds` − fields the layout renders read-only. One function,
   `fillableFields(view, target)`, computes it, and **the form renderer calls the same function** to decide which
   inputs carry `data-fillable`; a test asserts the rendered set equals the function's set for every first-party
   form (control C1). There is no field-level permission today (E9); when one lands it enters this function, once.
3. **Relations**: `relationInputs` on the same rule; candidates are read through the relation target's list query
   **as this person** (E12), so a record the person cannot read is never suggested.
4. **Server-built schema**: the structured-output schema lists only these field ids (enum keys, types from E7: text
   max length, decimal precision/scale, enum option ids, `allowedTexts`, date formats). The server also **drops**
   any returned key outside the set and any value that fails the field's own validation (flagged "could not use").
5. **No write**: the route holds no operation gateway write path; it reads and returns. Nothing is staged as a
   record, no receipt is written (control C5). Field labels and help text go to the model; **record data does not**
   (no ERP rows are sent in s1-s3; matching happens after the model, on the server).
6. **Files**: only the caller's own live, clean `read` stages (E4, `0136:427` rule); another person's stage id → 404.

## 4. Reading the files (the shared core, `file-read`)

| Input | s1 | Later |
|---|---|---|
| PDF | bytes to the model as a `document` block (≤ 20 pages per fill, setting; more → "first 20 pages read") | text layer and OCR from S5b's worker, used to verify snippets |
| JPEG/PNG (phone photos) | `image` block; the client asks for `image/jpeg,image/png`, so phones hand over JPEG | OCR text (S5b) |
| CSV/XLSX | — | s2: parsed **by code** in the no-network `prlimit` worker (E1's pattern) into a `FileTable` (sheet, header row, typed cells: exact decimal strings, ISO dates, the cell's display text); the model sees the table as text with row/column ids and returns **cell references**, never numbers; the server copies the cell value |
| DOCX/TXT | — | S5b |

`FileTable` cell values are copied by reference, so a number can never be mis-typed by the model (control C7).

## 5. Intake

A new stage kind `read` (s1 migration): uploader-only, no record and no field, expires in 1 h, counts in the form
pool (12 MiB business, 10 MiB per person, E3), at most 5 files per fill. The scanner (`document_scan_stage`,
`0136:218`) treats it like a form stage. "Also attach the file" (s4) is a later claim of the same bytes: the browser
re-stages them as `formCreate`/`formEdit` for the chosen Files field (E3), so the attach path's rules are untouched.

## 6. The model call

- `ModelAdapter` gains `read({system, parts, schema, signal, onPartial})` (E14): content blocks (`document`, `image`,
  `text`) plus `output_config.format` JSON schema, **no tools** (so the five-tool rule E15 is untouched and the model
  cannot query or act). Streaming; the adapter parses partial JSON and emits each completed field object.
- Citations cannot be combined with structured output, so the snippet is a schema field the model fills. The server
  checks the value appears in its snippet (normalised); if not → `unsure`. Once S5b's text layer exists, the server
  also checks the snippet against the page text.
- Prompt: the form's name, each fillable field's label/help/type, the optional Customize hint, "leave a field out
  when the file does not say; never guess; mark unsure". File content is labelled as data (second layer only).
- **Models** (owner settings): default `claude-haiku-5-5` at low effort ("fast"); **Try harder** re-runs with
  `claude-opus-5-5`, existing values kept as the person left them. s5's evals decide whether the default holds; if
  Haiku misses the bar on a business, the Recommended default becomes `claude-sonnet-5-5` (`anthropic-model.ts:16`).
- **Speed** (measured in s1, gated in s5): 1-2 page PDF, first field on screen ≤ 3 s, all fields ≤ 6 s (p50).
- Cost is metered per fill and shown in the AI usage line; a per-person daily cap is an owner setting.

## 7. Lines and links

- **Lines** (s2): a target with a line table (E11) receives `line` events in file order; on create they become the
  initial lines; on a saved document they appear as **pending lines** with "Add these N lines" (the person's act). A
  line's item link is matched like any link. Over the line limit → `importOffer`.
- **Links** (s3): the model returns the text it read for a relation ("ACME Ltd", tax id, SKU). The server runs
  `resolveByName` (E12) as the person on the target entity: exact identifier → filled, highlighted; a name match →
  blank, "Choose" with ≤ 5 candidates; none → blank, flagged, "Create new…" opens the target's create form
  (pre-filled from the same file, in a pop-up). Never created silently. AI find (E13) is used when it lands.

## 8. Shared block with AI-EMPLOYEE (decision)

AIE §12.2 (`AIE:472-482`) needs type widening, an extraction worker, OCR, chunking, chat-scoped files, derived-text
retention and provenance; AIE §14 S5b (`AIE:533`) builds them, L, Critical, after the rental walkthrough; §12.3
(`AIE:484-494`) needs host-side provenance. FILL needs a subset first.

**Decision: one core, `file-read`, built first by FILL s1 (no separate FILE-READ-1 slice); S5b extends it.** A
separate slice would add a hand-off for no gain: s1 is already Critical with a migration, and it is the smallest
consumer. The core is a module with its own contract and tests (`packages/runtime/src/file-read.ts` for types and
validation, the adapter's `read()` in `operations-agent`, the `read` stage kind in SQL), not a FILL internal.

| Core piece | FILL builds | S5b adds |
|---|---|---|
| Intake: `read` stage kind, scan, owner-only, expiry | s1 | a run scope: chat-handed files keep the `read` kind, scoped to the run, expiry 30 days (setting) |
| Types | s1 PNG/JPEG/PDF; s2 CSV/XLSX (one migration widening `0044:27`, sniffing, parser worker) | DOCX, TXT |
| `FileTable` | s2 | enters the ADR-0091 snapshot as a source (`AIE:479`) |
| Text layer, OCR, chunking | — | yes; FILL then verifies snippets and reads long PDFs by chunk |
| `read()` model call | s1 | the agent's `erp_query` over extracted chunks (`AIE:514`) |
| Provenance record `{stageId, digest, locator, snippet}` | s1 (on every proposed value) | the run taint flag and content-sourced plan values (`AIE:486-488`) read the same record |
| Retention | nothing derived is stored; proposals live in the page | derived text dies with the bytes (`AIE:482`) |

FILL and S5b then share the migration number stream only (`AGENTS.md` §3); if S5b starts while FILL s2 is open, the
type widening is FILL s2's and S5b rebases on it.

## 9. Customize and settings (s4)

- New patch kind `setFormFill {target, enabled, hint (≤ 280 chars), attachFieldId|null}`; compiled into the surface
  manifest; absence = the default of §2. The Customize form screen gets "Fill from file: on/off, hint, also attach
  to …" (only Files fields of that form are offered). The drafter may propose it; a person publishes (today's rule).
- **Add where missing**: `portal:*` targets (off by default), a `lineTableToolbar` placement (E17) for "fill lines
  from file" on a saved document, and custom pop-ups (already on by default).
- **Owner settings** (Recommended in brackets): fill on for staff forms [on]; portal forms [off]; send files to the
  AI provider [on]; default model [fast]; Try harder model [strongest]; max files per fill [5]; max PDF pages [20];
  overwrite non-empty fields [off]; daily per-person cap [USD 2]. They live in `ai_settings` (AIE §5.1); until that
  table exists s1-s3 read the Recommended values from one constant module, and whichever of FILL s4 or AIE S1 lands
  first creates `ai_settings` (keyed, versioned, owner-only write); the other adds keys.

## 10. Checks (s5)

- `test/agent/fill-eval-cases.ts`, same shape as E19: synthetic, generated files (no real customer data), each with
  a hand-written expected value per field. Per target business: **supplier invoice PDF** (purchasing: supplier link,
  invoice no., date, lines, totals), **PO spreadsheet XLSX** (lines, exact quantities/prices), **equipment nameplate
  photo** (rental asset: make, model, serial, year), **signed application scan** (rental customer: name, address,
  phone, licence no., signature present). Variants: skewed photo, two-file fill, a field the person may not edit
  (must be absent from the request), an unknown supplier (must stay blank, flagged).
- Score per field: correct / safely blank or flagged / **wrong** (a confident wrong value). The gate: wrong ≤ the
  recorded baseline, correct ≥ baseline − 2 points, spreadsheet numbers 100 % exact, p50 time within §6. CI runs the
  scripted-model path (plumbing, permission controls); the live run is local, on demand, written to evidence, and
  owed by any change to the prompt, schema or default model.

## 11. Controls (Critical claims only)

| # | Claim | Mutation → red |
|---|---|---|
| C1 | Request field set = rendered fillable set for every first-party form | renderer uses `writableFieldIds` alone → set mismatch |
| C2 | No permission → 403 before any model call | skip `#previewEligibility` → scripted model call count 1 |
| C3 | A returned key outside the set is dropped | pass the model's object through → extra field in events |
| C4 | Another person's stage cannot be read | drop the principal term on the stage read → 200 |
| C5 | A fill writes nothing | — (receipt and record counts unchanged; regression test) |
| C6 | Candidates are read as the person, company-scoped | resolve with a service view → other company's supplier offered |
| C7 | Spreadsheet numbers come from the cell, not the model | accept a model number → value differs from cell |
| C8 | `createOnlyFieldIds` never offered on edit | drop the subtraction → field present |

## 12. Slices

| # | Slice | Size | Tier | Migration |
|---|---|---|---|---|
| s1 | `file-read` core (`read` stage, `read()` call, provenance) + PDF/image fill of a plain record form and pop-ups; highlights, snippets, unsure, Undo fill, Try harder; `fillableFields` | L | **Critical** (§3; `db/migrations`) | yes: `read` stage kind |
| s2 | CSV/XLSX: type widening, parser worker, `FileTable`, cell references; line tables (initial and pending lines); Import offer | M | **Critical** (migration; C7) | yes: widen `0044:27` content types |
| s3 | Related records: `resolveByName` matching, Choose, Create new in a pop-up | M | Light (C6 is a test) | no |
| s4 | Customize `setFormFill`, hint, also-attach, portal and line-toolbar targets, owner settings | M | Light; settings table Critical if it creates `ai_settings` | only if `ai_settings` is absent |
| s5 | Eval sets per business, scoring, live runner, CI scripted gate, speed measurement | M | Light | no |

Order: s1 → s2 → s3 → s4 → s5; s5's case files can be written beside s2. Review: one design read of this note, then
one review per slice, except s1 and s2 whose §3 claims get the Critical read.

## 13. Decisions and open points

- D1 The model gets no tools and no ERP rows; matching is server-side after the model (keeps E15 and §3 simple).
- D2 Fill never overwrites a non-empty field by default (setting).
- D3 Composition: the fill route is composed beside the assistant (`LOCAL_DEMO` today, E16) and widens with it.
- D4 Phone photos: JPEG/PNG only; HEIC is not accepted (the picker requests JPEG).
- **Owner (STOP-list d, product-visible):** sending uploaded files to the model provider is on by default
  (Recommended) — confirm, since it is data leaving the app; and confirm Haiku as the default "fast" model pending s5.
