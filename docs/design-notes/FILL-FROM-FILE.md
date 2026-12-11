# FILL-FROM-FILE · Drop a file on any form and the AI fills it in; a person saves

Status: AMENDED (design read applied)
Packet `FILL-FROM-FILE-1-DESIGN`, branch from `origin/main` `aae9fe1a`. Every `file:line` is on that tip unless it
names `origin/packet/AI-EMPLOYEE-DESIGN` (cited as `AIE`). Design read:
`docs/execution/reviews/FILL-FROM-FILE-1-DESIGN-design-read.md` (BUILD WITH AMENDMENTS; all 24 applied, table at the
end; orchestrator ruling 2026-12-11 settles the owner questions).

## For the owner, in plain words

Every form and every pop-up that has fields gets a **Fill from file** button, on by default. You drop in one or more
PDFs, spreadsheets or phone photos. The app checks them for viruses, the AI reads them, and the fields fill in **as
they are read**, usually within a few seconds for a one- or two-page PDF. Nothing is saved: the form stays an unsaved
draft. Every filled field is highlighted; hovering shows the words in the file it came from; fields the AI is unsure
of are marked "check this". **Money, quantity and identifier values read from a PDF or a photo are always marked
"check this"**: the AI read them and nothing has checked them yet (owner setting, Recommended on). Line items (an
invoice's lines) fill the line table. A supplier, customer or item named in the file is looked up with the app's
normal search; if the AI cannot find a clear match the field stays blank, is marked, and offers "create new" —
nothing is ever created behind your back. You check, change anything, and press Save as usual.

The AI only ever sees and fills the fields **you** are allowed to edit on **that** form. **"Exact" means
spreadsheets**: numbers in spreadsheets are read by code, not by the AI, so they are copied exactly; numbers in PDFs
and photos are read by the AI and marked for checking. In Customize you can hide the button on a form, give a form a
hint ("our supplier invoices put the PO number top right"), and list fields that are never filled from a file (bank
and payment fields are on that list by default). Whether files are sent to the AI provider at all is an owner
setting (Recommended: on); when it is off the button explains why and reads nothing. "Try harder" re-reads with a
stronger model. A spreadsheet that should become many records is not this feature: the button offers "Open Import?".

The file-reading machinery is built **once** and shared with the AI employee's file reading (§8).

## 1. What exists on main

| # | Fact | Where |
|---|---|---|
| E1 | Upload content check: PNG, JPEG, PDF only, 20 MiB, JPEG at most 16 megapixels; PDF checked in a `prlimit`ed no-network worker (1 GiB, 4 s CPU, 5 s) | `packages/postgres-provider/src/document-content.ts:54-93`, `:242-275`; `packages/canonical-model/src/documents.ts:36` |
| E2 | Staging table allows only those three types; `entity_id text NOT NULL`, `record_id uuid NOT NULL` | `db/migrations/0044_document_attachments.sql:21-22`, `:27` |
| E3 | Staged uploads have kinds `attach`, `formCreate`, `formEdit`; every non-attach stage must have a field (`document_form_stage_shape`); form kinds are the uploader's own, expire in 2 h, 10 MiB per file and per person, 12 MiB form pool per business, under a 20 MiB all-kinds share and a 40 MiB tenant cap | `db/migrations/0136_files_form_staging.sql:9-14`, `:76-90`, `:82-85`, `:208-210` |
| E4 | Every stage is virus-scanned by the staged scanner before use; a stage is read only by its uploader | `document-content.ts:25-37`; `apps/api/src/staged-scanner-worker.ts:12`, `:53`; `0136:218-232`, `:427` |
| E5 | Files field drop zone: drag-drop, several files, two uploads at a time, "Take photo" (`capture=environment`) on touch devices | `apps/web/src/surface-client.ts:1131-1167`; `docs/execution/packets/FILES-DROPZONE-1.md` claims 1-5 |
| E6 | The record form is one operation's input: `surface-record-form` posts `operationId`, `recordId`, `expectedRevision` | `apps/web/src/component-registry.ts:2240`; files block `:2251` |
| E7 | An operation's input contract: `writableFieldIds`, typed fields with bounds, enum options, `allowedTexts`; input fields are only `INTERNAL`/`PUBLIC`; `createOnlyFieldIds`, `assignedFields`, `resolvedValues`, `derivedFields`; `relationInputs` with `targetEntityId` | `packages/runtime/src/semantic-operation-gateway.ts:288-352` |
| E8 | Permission check without a write. Public entry points: `previewEligibility` (`:1273-1279`, refuses `confirmation: 'humanRequired'`) and `previewTaskEligibility` (`:1287-1295`, admits it); both run boundary plus operation permission per company. Forms are offered through `previewTaskEligibility` (`apps/web/src/surface-runtime.ts:1640-1676`, `offeredSurfaceOperations`) | `semantic-operation-gateway.ts:1273-1335`, `:119` |
| E9 | **No field-level edit permission exists**; edit rights are per operation (`narrowPermission` targets an operation) | `packages/customization/src/patch.ts:662-676` |
| E10 | Pop-ups target one operation (`operation`, `update`, `workflowStart`) with at most 12 bound inputs, each with a `source` of `userEntry`, `recordField` or `constant`; a pop-up is available on a record only when its precondition and conditions hold | `packages/canonical-model/src/popup-actions.ts:26-83`; `packages/runtime/src/popup-actions.ts:16-45`; `surface-runtime.ts:2213` |
| E11 | Line documents live in a **server-held draft buffer** (owner, release and scope checks, `draftSession`/`draftVersion`); line cells are ordinary inputs of `draft-editor-form`; a row exists only after a `draftAction=add` round trip, one per request, at most 40 lines; a saved line's link is shown, never offered (the update contract carries no relations) | `apps/web/src/document-editor.ts:318-330`, `:432-433`, `:2851`, `:2995-2996`, `:3519-3531`, `:3635-3637` |
| E12 | Related-record lookup: exact identifiers may select, every name/fuzzy result needs a person to choose; needs a `ResolveByNameContract` per target; ranks one page in memory | `packages/runtime/src/resolve-by-name.ts:6-11`, `:18-58` |
| E13 | List search key is on main (LIST-SEARCH-1); **AI find is designed, not built** | `docs/execution/packets/LIST-SEARCH-1.md:1-20`; `docs/design-notes/LIST-SEARCH.md:42` |
| E14 | The Anthropic SDK may be imported only by the adapter; the conversation is text-only, no structured output; a second adapter (`openai-model.ts`, fetch) and a scripted model sit behind `ModelAdapter`; prices exist for Opus (`ASSISTANT_DEFAULT_PRICES`) and Sonnet (`SONNET_PRICES`), none for Haiku | `packages/operations-agent/src/anthropic-model.ts:1-23`, `:65`; `model.ts:14-63`; `apps/api/src/assistant-endpoint.ts:40-44`; `packages/dev-tooling/src/architecture-boundaries.ts:58-64` |
| E15 | The model may see exactly five ERP tools in the operations agent | `architecture-boundaries.ts:566-586` |
| E16 | The assistant is composed only under `LOCAL_DEMO`; it streams newline-delimited JSON | `apps/api/src/composition-root.ts:231-233`; `assistant-endpoint.ts:511` |
| E17 | Customize placements: `formHeader`, `formSection`, `field`, `lineTableToolbar`, … (UI-CUSTOM-1); **only the list placements are proven** (`lineCell` derives none, `formSection` derives only from stored layout revisions); presentation and pop-up revisions are patch kinds | `docs/execution/packets/UI-CUSTOM-1.md:9-17`; `patch.ts:656`, `:779-780` |
| E18 | CSV parser with limits (1 MiB, 200 rows, 64 columns); no XLSX parser in any package (`postgres-provider` depends on `jpeg-js`, `pdf-lib`, `pdfkit`) | `packages/postgres-provider/src/record-import-csv.ts:12-17`; `packages/postgres-provider/package.json:48-50` |
| E19 | Drafter eval pattern: one core, live real-model run locally, scripted models in CI, scored against hand-written expectations | `test/agent/build-eval.ts:3-15`; `test/agent/eval-harness.ts:1-20` |
| E20 | The form renderer's field source: `renderFormFields` renders `formFieldIds(surface)` filtered by the compiled binding's `operation.inputFields` — not the gateway contract's `writableFieldIds` | `apps/web/src/component-registry.ts:3111-3167`; `apps/web/src/surface-contract.ts:378-385` |

## 2. The block

One generic block, `formFill`, attached to a **fill target**, never to a form by name. A fill target is
`(surface, form kind, operationId)` where form kind is `recordCreate`, `recordEdit`, `popup:<actionId>`,
`lineDocument` (header + lines) or `portal:<surface>` (its own later slice, §12). The compiler derives a target for
every form and pop-up whose operation has at least one fillable field (§3), so a Customize-built record type or pop-up
gets the button with no per-form code. A target's `enabled` default is **on**.

**Flow.** (1) The person drops files on the button or the form (several at once, at most 5; on a phone the picker
offers the camera). **Photos are downsized in the browser before upload** (long edge about 2000 px, re-encoded as
JPEG), so a modern phone photo passes the unchanged 16 MP and size gates (A7). (2) Each file is staged as a `read`
stage and scanned (§5). (3) The browser posts `POST /?formFill=start` with the target and the stage ids; the server
resolves the target (§3.0), computes the fillable set (§3), reads the files (§4), calls the model (§6) and streams
**proposal events** back as **newline-delimited JSON on the assistant's existing transport** (E16), one line per field
or line as it closes — no server-sent events. (4) The browser writes each value into the input, marks it
`data-filled` with its snippet and confidence, and never submits. (5) Save is the existing form post (E6); the server
re-validates everything as today.

**Owner setting "send files to the AI provider"** (Recommended on) is honoured from s1: when off, the button is shown
disabled with the sentence "Your business has turned off sending files to the AI provider." and the route refuses
before any file is read.

**Proposal event** (closed schema, server-built): `{fieldId, value, snippet, source:{stageId, page|sheet+row|image},
confidence:'sure'|'unsure', check?:'readByAi', reason?}`; `{relationId, text, match:'exact'|'choose'|'none',
candidates[≤5]}`; `{line:{n, values{...}}}`; `{notFilled:[fieldId…]}`; `{importOffer:true}` when a table has more rows
than the target's line cap (40, E11) or the target has no line table, and an Import exists for the record type.

**Display.** Filled field: tinted ground and a small "from file" marker; hover/focus shows the snippet and file name
(the marker is a button, so keyboard and touch work). Unsure and `readByAi`: attention tone and "Check this". A person
editing a field clears its mark. "Undo fill" restores the pre-fill values held in the page. Existing values: the fill
**does not overwrite** a non-empty field; it shows the file's value as a suggestion on the marker (no `overwrite`
setting until someone needs one; the read found it over-built).

## 3. Fillable fields — the Critical part (permissions)

The model sees, and the server accepts back, **only** the fields this person may edit on this form now:

0. **Target resolution (A6).** The browser names `(surface, form kind, operationId, recordId?)`; the server resolves
   it against the **pinned release's compiled surface manifest for this view**, refuses an operation not bound to that
   surface (404, same answer as an unknown surface), on edit reads the record **as the person** first (absent or
   unreadable → 404), and proves the company the way the page does (the `assistantCompany` pattern,
   `surface-runtime.ts:5646`): from the working-company selection of the request view, never from the request body.
1. **Operation permission** first: the public `previewTaskEligibility` (E8) for the target's operation in that
   company — the same entry point that decides whether the form is offered at all (`offeredSurfaceOperations`), so a
   person gets the button exactly where they get the form. A form whose operation needs human confirmation is
   fillable: the person's Save is the confirmation, and the fill writes nothing. A refusal answers 403 **before any
   file is read or model called** (C2).
2. **Field set** — `fillableFields(target)`, one function: `formFieldIds(surface)` ∩ the compiled binding's
   `operation.inputFields` (exactly what the renderer draws, E20) ∩ the gateway contract's `writableFieldIds` (E7)
   − `assignedFields`, `derivedFields`, `resolvedValues` targets − on edit, `createOnlyFieldIds` − fields the layout
   renders read-only − the block's `neverFill` list (§9). **The form renderer calls the same function** to decide
   which inputs carry `data-fillable`; a test asserts the request set equals the rendered `data-fillable` set for
   every first-party form (C1; its mutation: the route drops the `inputFields` intersection). There is no
   field-level permission today (E9); when one lands it enters this function, once.
3. **Pop-ups (A5)**: only inputs with `source: 'userEntry'` (E10); `recordField` and `constant` inputs are never
   offered. A pop-up is fillable only when `availablePopups` returns it for this record and this person.
4. **Relations**: `relationInputs` on the same rule; candidates are read through the relation target's list query
   **as this person** (E12), so a record the person cannot read is never suggested (s3).
5. **Server-built schema**: the structured-output schema lists only these field ids (A9: an array of
   `{fieldId (enum), value, snippet, confidence}`, typed and validated on the server). The server **drops** any
   returned key outside the set and any value that fails the field's own validation (flagged "could not use") (C3).
6. **No write of business data**: the route holds no operation gateway write path. It writes **no business record,
   no receipt, no document version** (C5). What it does write is named: the `read` stage rows (§5) and one
   append-only fill log row per fill (§6). Field labels and help text go to the model; **record data does not** (no
   ERP rows are sent in s1-s3; matching happens after the model, on the server).
7. **Files**: only the caller's own live, **clean** `read` stages (E4, `0136:427` rule); another person's stage id or
   an unscanned stage → refused, same answer (C4).
8. **Injection through the file (focus 1f)**: a file can carry text aimed at the model. Defences: the model has no
   tools (D1); values only land in an unsaved draft; fields on the block's `neverFill` list (bank account, payment
   terms; §9) are never offered; and a money, quantity or identifier value read from a PDF or photo is never shown as
   "sure" (A10).

## 4. Reading the files (the shared core, `file-read`)

| Input | s1 | Later |
|---|---|---|
| PDF | bytes to the model as a `document` block (≤ 20 pages per fill; more → "first 20 pages read") | text layer and OCR from S5b's worker, used to verify snippets |
| JPEG/PNG (phone photos) | `image` block, downsized in the browser (A7) | OCR text (S5b) |
| CSV/XLSX | — | s2a (rules below) |
| DOCX/TXT | — | S5b |

**Spreadsheets (s2a, A14).** Parsed **by code** in the no-network `prlimit` worker (E1's pattern) into a `FileTable`
(sheet, header row, typed cells). The model sees the table as text with row/column ids and returns **cell
references**, never numbers; the server copies the cell value (C7). Exactness is defined: a numeric cell's value is
the **stored** IEEE double written in shortest round-trip form, never the display text and never a re-serialised
float; a value with more decimals than the field's scale is **flagged, never rounded**. Formula cells: the cached
value only; no cached value → the cell is empty and says so. Dates: serial numbers under the workbook's own epoch
(1900 with the 1900-02-29 bug, or 1904), emitted as ISO dates. Percent formats: the stored fraction. Merged cells: the
top-left value, others empty. Hidden sheets, rows and columns are skipped and listed as skipped. CSV: UTF-8 (BOM
allowed), separator sniffed from `,;\t`; decimals only with `.` unless the whole column is consistently `1.234,56`
style, otherwise the cell is text. Limits: 2 MiB file, 5 sheets, 500 rows and 64 columns per sheet, 50 MiB
decompressed and 1000 zip entries (refused beyond). Parser: one pinned dependency named in s2a's record. The eval
scores **right cell** as well as **exact value** (C7 proves only "came from a cell").

## 5. Intake (A1, A2)

A new stage kind `read` (s1 migration), **a file that belongs to no record yet**:

- **Shape.** `entity_id` keeps the target's entity (so the company scope and the scanner's policy apply);
  `record_id` becomes nullable; `document_form_stage_shape` is amended: `read` ⇔ `record_id IS NULL AND field_id IS
  NULL AND generated_source IS NULL`; every other kind keeps `record_id NOT NULL` through the same CHECK.
- **Writer.** A separate entry point `platform.stage_read_upload(scope, entity, upload, filename, mime, payload)`;
  `stage_document_upload` keeps refusing any kind outside its three, so `read` can never be claimed by a record write.
- **Scanner.** `document_scan_stage` gets its own third branch for `read`: no record rule; uploader, digest, fence
  and policy epoch only.
- **Reader.** `platform.read_read_stage(upload, policy)`: the caller's own, live (not retired, not expired), `read`,
  **scan-clean for the current scanner policy** — anything else answers the same "not available" (C4).
- **Every `stage_kind <> 'attach'` site in 0136**: `:14` live index — `read` in (index only); `:189` uploader sum and
  `:194` form pool — `read` **out** (rewritten to `IN ('formCreate','formEdit')`); `:196-197` the 20 MiB all-kinds
  share — `read` **out**; `:323` `publish_document_upload` — `read` out (refused as today); `:389-392`
  `apply_form_documents` — `read` out (never equals `formCreate`/`formEdit`); `:422`, `:428` `unstage_document_upload`
  — `read` **in** (the owner retires their own read stage).
- **Pool.** A separate read pool with named constants in `stage_read_upload`: 10 MiB per file, 12 MiB per person,
  16 MiB per business. Reads do not count in the 12 MiB form pool or the 20 MiB share form stages check, so a fill
  never blocks another person's Files-field upload; every stage still sits under the 40 MiB tenant cap. At most 5
  files per fill.
- **Lifetime.** Expires in 1 h; the bytes are retired when the fill stream ends (success or failure), not after an
  hour.
- "Also attach the file" (s4a) is a later claim of the same bytes by re-staging as `formCreate`/`formEdit` for the
  chosen Files field (E3), so the attach path's rules are untouched. A spreadsheet can be **read but not attached**:
  Files fields accept PDF/PNG/JPEG only, and widening them is a separate decision (A15); "also attach" is hidden for
  spreadsheets.

## 6. The model call

- `ModelAdapter` gains `read({system, parts, schema, signal, onPartial})` (E14): content blocks (`document`, `image`,
  `text`) plus a JSON-schema output format, **no tools** (so the five-tool rule E15 is untouched and the model cannot
  query or act). Streaming; the adapter emits each completed `{fieldId, value, snippet, confidence}` object. The
  OpenAI adapter's `read()` **refuses** ("file reading needs the Anthropic provider"); the scripted model gains a
  scripted `read()` for tests (no network in tests).
- **Spike first (A9).** s1 opens by checking the current provider documentation and records the result in its packet
  record: structured output together with `document`/`image` blocks, streaming of structured output, whether
  citations combine with structured output, effort on the fast model, schema size limits. The schema is pinned as an
  **array** of `{fieldId (enum), value (string), snippet (string), confidence ('sure'|'unsure')}` so one object closes
  per field and a large form cannot blow the limit; types are validated on the server, not in the schema.
- The snippet is a schema field the model fills. The server checks the value appears in its snippet (normalised); if
  not → `unsure`. That check is circular (the model wrote both), so **money, quantity and identifier values from PDFs
  and photos are always flagged `check: 'readByAi'`** (owner setting, Recommended on, A10) until S5b's code-extracted
  text layer can verify the snippet against the page.
- Prompt: the form's name, each fillable field's label/help/type, the optional Customize hint, "leave a field out
  when the file does not say; never guess; mark unsure". File content is labelled as data.
- **Models** (owner settings): default `claude-haiku-5-5` ("fast"); **Try harder** re-runs with `claude-opus-5-5`,
  existing values kept as the person left them. A Haiku price table sits beside `SONNET_PRICES` and
  `ASSISTANT_DEFAULT_PRICES` so a fill is metered at the right price (A9).
- **Fill log (A8)**, in s1's single migration: an append-only `platform.form_fill_log` row per fill — person,
  company, target (surface, operation, form kind), file digests, provider, model, token counts, cost, outcome, time.
  It is the audit row for data leaving the app, the store for the per-person daily cap, and the durable half of
  provenance. No UPDATE or DELETE grant; a trigger refuses both.
- **Speed** (first measured in s1b, gated in s5): the clock starts **at the drop**, so upload and virus scan are
  inside the budget: 1-2 page PDF, first field on screen ≤ 3 s, all fields ≤ 6 s (p50).
- Cost is metered per fill and shown in the AI usage line; a per-person daily cap is an owner setting.

## 7. Lines and links

- **Lines** (s2b, A13): rows are created on the server. A new versioned draft action `draftAction=addMany` adds the
  N rows a file needs in one request, owner-bound and version-checked like every other draft action, capped by the
  existing 40-line limit; the cells are then filled like any input. On create they become the initial lines; on a
  saved document they appear as **pending lines** with "Add these N lines" (the person's act is the draft action). A
  saved line's item link cannot be set (E11). More rows than the cap → `importOffer`. Item links stay **blank until
  s3** lands (order s1 → s3 → s2).
- **Links** (s3, A16-A18): the model returns the text it read for a relation ("ACME Ltd", tax id, SKU). Matching goes
  through the **form's own relation picker source** (the same query the person's picker uses), so every relation the
  form can pick can be matched; a target without a picker source gets no link fill and says so. The search uses
  **LIST-SEARCH-1's key** over the whole list the person may read, never one page ranked in memory: exact identifier
  → filled, highlighted; a name match → blank, "Choose" with ≤ 5 candidates; none → blank, flagged, "Create new…".
  "None" and "Create new" are shown only when the search covered the whole readable list. **Create new** is a second
  fill on a second target: its own §3 check on the target's create operation, its own Save by the person, returning
  through the existing paused-draft state (`document-editor.ts:2985-2989`, `:3630-3632`) or LINK-SET-LATER-S1's
  set-later link, whichever the s3 lane finds fits after reading both. Never created silently.

## 8. Shared block with AI-EMPLOYEE (decision, A19-A21)

AIE §12.2 (`AIE:472-482`) needs type widening, an extraction worker, OCR, chunking, chat-scoped files, derived-text
retention and provenance; AIE §14 S5b (`AIE:533`) builds them; §12.3 (`AIE:484-494`) needs host-side provenance.

**Decision: one core, `file-read`, built first by FILL s1; S5b extends it.** The core is defined by its **input —
scanned bytes plus digest plus content type** — so FILL feeds it from a `read` stage and S5b from its own chat-scoped
store (30-day files do not belong in the 1-hour staging waiting room). It is a module with its own contract and tests
(`packages/runtime/src/file-read.ts`), not a FILL internal.

| Core piece | Whose | Built by |
|---|---|---|
| Content sniffing and limits (`validateDocumentContent`) | shared | exists; s2a widens to CSV/XLSX; S5b DOCX/TXT |
| Parser worker, `FileTable` | shared | s2a; S5b's snapshot reads it as a source (`AIE:479`) |
| Provenance record `{stageId or fileRef, digest, locator, snippet}` | shared | s1; S5b's run taint flag and content-sourced plan values read it (`AIE:486-488`) |
| Text layer, OCR, chunking | shared | S5b; FILL then verifies snippets against page text |
| `read` stage kind | FILL's | s1 |
| `read()` model call (structured, tool-free) | FILL's | s1; S5b reaches files through `erp_query` over chunks (`AIE:514`) |
| Retention | — | nothing derived is stored by FILL; derived text dies with the bytes (`AIE:482`) |

**Type widening is FILL s2a's.** **Shared files**, serial where both touch them (`AGENTS.md` §3): the migration number
stream, `stage_document_upload` and `document_scan_stage`, `validateDocumentContent`, `ModelAdapter` and
`architecture-boundaries.ts`. An architecture test fails when a module other than the core parses CSV/XLSX or builds
`document`/`image` content blocks (A20). The matching sentence in AI-EMPLOYEE.md §12.2 and the S5b row of §14
("extends `file-read` from FILL s1; type widening is FILL s2a's") is added on the next AI-EMPLOYEE design touch
(orchestrator ruling). **FILL is not held to the rental-walkthrough gate** (owner 2026-12-11).

## 9. Customize and settings (s4a, s4b; A22, A23)

- **s4a, Customize block.** The block is expressed through the **UI-CUSTOM placement model** (`formHeader` placement
  with a `formFill` member) rather than a new patch kind, so no canonical-language version changes; if the s4a lane
  finds the placement model cannot carry `hint` and `neverFill`, a new patch kind is a STOP (a) question, not a lane
  decision. Members: `enabled`, `hint` (≤ 280 chars), `neverFill` (field ids; Recommended preset: bank account,
  IBAN, payment terms fields), `attachFieldId|null` (Files fields of that form only; hidden for spreadsheets). s4a
  depends on the UI-CUSTOM fix that makes form and line-table placements derive (E17). The drafter may propose it; a
  person publishes.
- **s4b, owner settings, Critical unconditionally** (they decide whether customer files leave the app and what is
  spent). One `ai_settings` shape, the one AI-EMPLOYEE §5 defines (versioned row, company default, owner-only via
  `ai.settings.manage`, each change an audited decision); FILL adds keys and never a second shape. Keys (Recommended
  in brackets): fill on for staff forms [on]; send files to the AI provider [on]; mark AI-read numbers "check this"
  [on]; default model [fast]; Try harder model [strongest]; max files per fill [5]; max PDF pages [20]; daily
  per-person cap [USD 2]. Until `ai_settings` exists s1-s3 read the Recommended values from one constant module
  (`FORM_FILL_RECOMMENDED`), and the "send files" value is honoured from s1 through that module.
- **Portal targets** (`portal:*`, off by default) are their own later **Critical** slice: an outside person has a
  different identity and upload path (contact channel), so §3's staff check does not apply as written.

## 10. Checks (s1b starts the eval; s5 widens it, A24)

- `test/agent/fill-eval-cases.ts`, same shape as E19: synthetic, generated files (no real customer data), each with a
  hand-written expected value per field. **s1b** writes the core and the first two cases (supplier invoice PDF,
  equipment nameplate photo) plus the first speed measurement. **s5** adds: PO spreadsheet XLSX (lines, exact
  quantities/prices, right cell), signed application scan (rental customer), variants (skewed photo, two-file fill, a
  field the person may not edit — absent from the request, an unknown supplier — blank, flagged).
- Score per field: correct / safely blank or flagged / **wrong** (a confident wrong value). **First gate in absolute
  numbers**: zero confident-wrong values on money, quantity and identifier fields across the set; spreadsheets 100 %
  exact and right cell; p50 within §6 with the clock starting at the drop. Later gates: wrong ≤ recorded baseline,
  correct ≥ baseline − 2 points. CI runs the scripted-model path; the live run is local, on demand, written to
  evidence, and owed by any change to the prompt, schema or default model.

## 11. Controls (Critical claims only)

| # | Claim | Mutation → red |
|---|---|---|
| C1 | Request field set = rendered `data-fillable` set for every first-party form | the route drops the `inputFields` intersection (uses `writableFieldIds` alone) → set mismatch |
| C2 | No permission → 403 before any model call or file read | skip `previewTaskEligibility` → scripted model call count 1 |
| C3 | A returned key outside the set is dropped | pass the model's object through → extra field in events |
| C4 | Another person's, or an unscanned, stage cannot be read | drop the principal or the scan-clean term on the stage read → bytes returned |
| C5 | A fill writes no business record, receipt or document version | the route invokes the form's operation → record count +1 |
| C6 | Link candidates are read as the person, company-scoped (s3) | resolve with a service view → other company's supplier offered |
| C7 | Spreadsheet numbers come from the cell, not the model (s2a) | accept a model number → value differs from cell |
| C8 | The company is the view's working company, never the request's (A6) | take the company from the body → other company's eligibility used |
| C9 | "Send files to the AI provider" off → nothing read, no model call | skip the setting check → scripted model call count 1 |

The old C8 (`createOnlyFieldIds` never offered on edit) is removed: the edit form already renders only the update
binding's `inputFields`, so its mutation cannot go red (A4). `fillableFields` still subtracts it.

## 12. Slices (A12, A13, A22, A23)

| # | Slice | Size | Tier | Migration |
|---|---|---|---|---|
| s1a | `file-read` core (`read` stage, `read()`, provenance), `fillableFields`, fill log, fill of a record CREATE form from one PDF with plain highlights; scripted-model controls C1-C5, C8, C9 | L | **Critical** | yes: `read` stage + fill log |
| s1b | Edit forms, photos (browser downsize), several files, snippets on hover, unsure and `readByAi` marks, Undo fill; eval core with two cases; first speed measurement | M | **Critical** (§3) | no |
| s1c | Pop-ups (`userEntry` only, availability) and Try harder | M | **Critical** (A5) | no |
| s3 | Related records: picker-source matching on LIST-SEARCH key, Choose, Create new as a second fill | M | **Critical** (C6) | no |
| s2a | CSV/XLSX into plain forms: type widening, parser worker, `FileTable`, cell references | M | **Critical** (C7; migration) | yes: widen `0044:27` |
| s2b | Line tables: `addMany` draft action, initial and pending lines, Import offer | M | Critical (draft buffer) | no |
| s4a | Customize block through the placement model, hint, `neverFill`, also-attach | M | Light | no |
| s4b | Owner settings in AIE's `ai_settings` shape | S | **Critical** | only if `ai_settings` is absent |
| s5 | Widen the eval: per-business sets, absolute first gate, live runner | M | Light | no |
| s6 | Portal targets | M | **Critical** | no |

Order: s1a → s1b → s1c → s3 → s2a → s2b → s4a/s4b → s5 → s6. A lane chartered for "s1" builds s1a-s1c as one packet
when the charter says so, with s1a's migration as the only migration. Before s1a: check open PRs for a later
FILES-STAGING slice touching `stage_document_upload`, `document_scan_stage` or `unstage_document_upload` (STOP b).

## 13. Decisions and open points

- D1 The model gets no tools and no ERP rows; matching is server-side after the model (keeps E15 and §3 simple).
- D2 Fill never overwrites a non-empty field (no setting until needed).
- D3 Composition: the fill route is composed beside the assistant (`LOCAL_DEMO` today, E16) and widens with it.
- D4 Phone photos: JPEG/PNG only, downsized in the browser; HEIC is not accepted (the picker requests JPEG).
- D5 (ruling 2026-12-11) Sending files to the provider is an owner setting, Recommended on, honoured from s1. Haiku
  is the default "fast" model pending s5's scores.

## Amendments applied

| # | Where | What changed |
|---|---|---|
| A1 | §5 | `read` stage specified against the table: nullable `record_id`, amended shape CHECK, own writer, own scanner branch, every `<> 'attach'` site listed in or out |
| A2 | §5 | Separate read pool (10/12/16 MiB constants), outside the 12 MiB form pool and the 20 MiB share; retired at stream end; under the 40 MiB cap |
| A3 | §1 E8, §3.1 | `previewTaskEligibility` named (the form-offer entry point); human-confirmation forms are fillable; private method removed |
| A4 | §1 E20, §3.2, §11 | `fillableFields` defined on `formFieldIds` ∩ `inputFields` ∩ `writableFieldIds`; C1 mutation rewritten; old C8 removed |
| A5 | §3.3 | Pop-ups: `userEntry` inputs only, only when `availablePopups` returns the pop-up |
| A6 | §3.0, §11 C8 | Target resolved from the pinned manifest; record read as the person; company from the view; new control C8 |
| A7 | §2, §4 | Photos downsized in the browser; 16 MP and size gates unchanged |
| A8 | §3.6, §6, §11 C5 | C5 restated (no business record, receipt or document version); append-only fill log in s1's migration |
| A9 | §6 | Provider-docs spike first, recorded in s1's record; schema pinned as an array; OpenAI `read()` refuses; scripted `read()`; Haiku prices |
| A10 | Owner summary, §6 | AI-read money/quantity/identifier values always "check this" (setting, Recommended on); "exact" means spreadsheets |
| A11 | §2 | Newline-delimited JSON on the assistant's transport, no SSE; "send files" honoured from s1; owner question answered by the ruling |
| A12 | §12 | s1 split into s1a/s1b/s1c at visible boundaries; eval core moved to s1b; FILES-STAGING PR check before s1a |
| A13 | §1 E11, §7 | Lines against the draft buffer: `addMany` draft action, 40-line cap as Import threshold, saved line links not settable; s2 split |
| A14 | §4 | Spreadsheet exactness and limits defined; parser pinned in s2a's record; eval scores right cell |
| A15 | §5 | Spreadsheets can be read, not attached; also-attach hidden for them |
| A16 | §7 | Matching through the form's relation picker source; no source → no link fill, said |
| A17 | §7 | LIST-SEARCH-1 key over the whole readable list; "None"/"Create new" only when covered |
| A18 | §7, §12 | s3 Critical for C6; Create new is a second fill with its own §3 check and Save via the paused-draft state; order s1 → s3 → s2 |
| A19 | §8 | Core defined by input (scanned bytes + digest + type); 30-day `read` kind dropped; table corrected |
| A20 | §8 | Architecture test for one parser / one content-block builder; AIE §12.2 and S5b text owed on the next AIE touch (ruling) |
| A21 | §8 | Real shared files listed, serial where touched; FILL not held to the rental walkthrough |
| A22 | §9, §12 | One `ai_settings` shape (AIE §5); settings slice Critical; s4 split into s4a/s4b |
| A23 | §9, §3.8 | Block through the UI-CUSTOM placement model (new patch kind = STOP a); `neverFill` list with bank/payment preset; depends on the placement fix; portal moved to s6 |
| A24 | §6, §10 | s5 widens s1b's eval; absolute first gate; speed clock starts at the drop |
