VERDICT: BUILD WITH AMENDMENTS (24 numbered amendments, section 4; A1-A12 must be applied before s1 starts)

PLAIN-LANGUAGE SUMMARY (for the owner)
The idea is right and it is a true building block: one button on every form, the AI proposes, a person saves.
It cannot be built as written yet: today's upload storage refuses a file that belongs to no record, and the
"one shared file reader" is written only in this design, not in the AI-employee design.
Spreadsheet numbers will be exact; numbers from PDFs and photos are read by the AI and must be marked "check this".

Read on 2026-12-10. origin/main = aae9fe1a0 = the packet's merge base, so every citation was checked on the tip
the note names. Read in full: docs/design-notes/FILL-FROM-FILE.md and docs/execution/packets/FILL-FROM-FILE-1-DESIGN.md
(origin/packet/FILL-FROM-FILE-1-DESIGN), AGENTS.md (origin/main), AI-EMPLOYEE.md sections 5, 12, 13, 14
(origin/packet/AI-EMPLOYEE-DESIGN). No subagents were used. Nothing was edited in the repository.

=====================================================================================================
1. CITATION SPOT-CHECK (27 checked against origin/main; 3 wrong or misleading, 6 right but incomplete)
=====================================================================================================

WRONG OR MISLEADING
 W2  E18  packages/postgres-provider/package.json:48 "(only jpeg-js)". Line 48 is jpeg-js, but :49-50 are
          pdf-lib 1.17.1 and pdfkit 0.17.2. The conclusion (no XLSX parser) holds; "only" is false.
 W3  E8   semantic-operation-gateway.ts:1297-1335 is `#previewEligibility`, a PRIVATE method. A route cannot call it.
          The public callers are `previewEligibility` (:1273-1279, passes taskWillConfirm=false, so any operation
          with `confirmation: 'humanRequired'` answers `ineligible`, see :1329) and `previewTaskEligibility`
          (:1287-1295, true). The note never says which one; the choice decides which forms get a button.
 W4  C1/§3.2  The note describes the renderer as working from `writableFieldIds`. It does not. `renderFormFields`
          (apps/web/src/component-registry.ts:3111) renders `formFieldIds(surface)` filtered by the compiled
          binding's `operation.inputFields` (:3120-3121, :3164-3167). The gateway contract's `writableFieldIds`
          (semantic-operation-gateway.ts:352) is a different object. C1's mutation ("renderer uses
          writableFieldIds alone") mutates code that does not exist.

RIGHT BUT INCOMPLETE (the missing half matters to the build)
 W1  E11  apps/web/src/document-editor.ts:432-433, :3637. Correct as far as it goes: line cells are ordinary inputs
          of `draft-editor-form` (rendered by `control(...)`, :3519-3531) and "Add line" is its own request.
          Omitted: the document lives in a SERVER-HELD draft buffer (`buffers` map :318-320, owner, release and
          scope checks :322-330, `draftSession`/`draftVersion` :3635, version check :2851). A new row exists only
          after a `draftAction=add` round trip, one row per request, capped at 40 lines (:2995-2996). A saved
          line's link is shown and never offered, because the update contract carries no relations (:3519-3523).
          So the browser can fill cells of rows that exist, but cannot create the rows a file needs.
 I1  E3   0136:9-14, :76-90 correct. Omitted: the 20 MiB all-kinds share and the 40 MiB tenant cap (0136:82-83), and
          `document_form_stage_shape` (0136:11-12: every non-attach stage MUST have a field).
 I2  E2   0044:27 correct. Omitted: the same table has `entity_id text NOT NULL` and `record_id uuid NOT NULL`
          (0044:21-22). Section 5's "no record and no field" stage cannot be inserted today.
 I3  E10  canonical popup-actions.ts:41-83 correct (the 12-input cap is at :81). Omitted: each input has a
          `source` of `userEntry`, `recordField` or `constant` (:26-39). Only `userEntry` inputs are the
          person's to fill.
 I4  E14  anthropic-model.ts:1-23, :65, :16 correct. Omitted: a second adapter exists
          (packages/operations-agent/src/openai-model.ts, fetch-based) plus the scripted model, all behind
          `ModelAdapter` (model.ts:47-63). No Haiku id or Haiku price table was found in the adapter or the
          assistant endpoint (Opus prices: ASSISTANT_DEFAULT_PRICES, assistant-endpoint.ts:40-44; Sonnet:
          SONNET_PRICES, anthropic-model.ts:18-23). Other files were not searched.
 I5  E17  UI-CUSTOM-1.md:9-15 lists the placements, but the same file's correction two lines later says only the
          LIST placements are proven: `lineCell` derives zero placements and `formSection` derives only from stored
          layout revisions, of which the app has none. `formHeader` and `lineTableToolbar` are unproven.

CORRECT AS CITED
 E1 document-content.ts:55-93 (sniffing, 415 refusal), :242-275 (prlimit --as=1073741824 --cpu=4, 5000 ms);
    canonical-model documents.ts:36 (20 MiB).   E4 document-content.ts:25-37; staged-scanner-worker.ts:12, :53.
 E5 surface-client.ts:1131-1167 (choose, drop, coarse-pointer camera).
 E6 component-registry.ts:2240 (form, operationId, recordId, expectedRevision), files block :2251.
 E7 semantic-operation-gateway.ts:288-352.   E8 :119 (boundary permission id).
 E9 customization patch.ts:662-676 (narrowPermission targets an operation only).
 E10 runtime popup-actions.ts:16-40.   E12 resolve-by-name.ts:18-50.   E13 LIST-SEARCH.md:42.
 E15 architecture-boundaries.ts:566-586; :58-64.   E16 composition-root.ts:231-233.
 E19 test/agent/build-eval.ts:3-15.   patch.ts:656 (presentation and pop-up revisions as patch kinds).
 AIE:472-482, :484-494, :514, :533 all say what the note says they say.
 Also confirmed: a new patch kind needs no migration (0042 constrains `patch_kind` by pattern, not by list).

=====================================================================================================
2. IS EACH SLICE BUILDABLE AS WRITTEN?
=====================================================================================================

s1 (core + PDF/image fill, L, Critical, one migration) -- NOT buildable as written; buildable after A1-A12.
 - The `read` stage does not fit the staging table or its functions. Besides I1 and I2: `stage_document_upload`
   refuses any kind outside the three (0136:87); `document_scan_stage` has exactly two record rules, "create-form
   stage names a record that does not exist" and "every other stage names a live record in its own company"
   (0136:232 onward), so "the scanner treats it like a form stage" is false: a `read` stage has no record and
   would never scan clean. Every `stage_kind <> 'attach'` branch would also silently sweep `read` in: the live
   index (:14), the uploader and pool sums (:189, :194), and `unstage_document_upload` (:422, :428).
 - Counting reads in the form pool does not work for the feature's own headline case. The pool is 12 MiB for the
   whole business and 10 MiB per person (0136:84-85). Five phone photos exceed it, and one person's fill would
   block every other person's Files-field upload for up to an hour. JPEGs over 16 megapixels are refused outright
   (document-content.ts:54, :72, :77); many current phones shoot more than that.
 - Size. One slice carries a Critical migration with four rewritten SQL functions, a new adapter method with
   streaming partial-JSON parsing, a streaming route, `fillableFields` plus a renderer change, the client UI
   (marks, snippets, Undo, Try harder), pop-ups, metering and a daily cap. That is more than one L (A12).
 - Tier Critical is right. Dependencies: nothing on main blocks it, but it rewrites functions FILES-STAGING owns
   (0136 is "FILES-STAGING slice 1"); check open PRs for a later FILES-STAGING slice before starting (STOP b).
 - Unverified provider claims carry the design: structured output together with `document`/`image` blocks,
   streaming partial JSON, "citations cannot be combined with structured output", effort on Haiku, and schema
   size limits for a form with dozens of fields and long enum lists. None is checkable from the repo. First step
   of s1 is a short spike against the current provider docs (A9).

s2 (CSV/XLSX + line tables, M, Critical, one migration) -- NOT buildable as written; it is L (see W1).
 - The browser can write into the cells of rows that exist, but rows are created on the server, one per
   request, up to 40. Filling N lines from a file needs a new versioned draft action that adds N rows at once
   (or N round trips). "Initial lines on create" and "pending lines on a saved document" must be specified
   against the buffer, including the 40-line cap as the `importOffer` threshold, and the fact that a saved
   line's item link cannot be changed. The line half is under-designed, not undesigned.
 - "Exact" is under-defined for XLSX (A14). Widening 0044:27 lets spreadsheets into staging but a Files field still
   accepts only PDF/PNG/JPEG, so "also attach" (s4) cannot attach the spreadsheet (A15).
 - Line item links need s3. Order must be s1 -> s3 -> s2, or s2 must state that item links stay blank until s3.
 - Tier Critical is right. One migration is right.

s3 (related records, M, Light) -- buildable after A16-A18; tier is wrong.
 - `resolveByName` needs a `ResolveByNameContract` per target entity (resolve-by-name.ts:6-11: two registered
   query ids and declared name fields). The note does not say where that contract comes from for an arbitrary
   relation target, including a Customize-built type. Without a derivation rule this is not "every form".
 - It ranks in memory over one page of the list query (:42-58, `maximumResultCount`). On a supplier list longer
   than that page a real match is missed, the answer is "none", and the person is offered "Create new": that is
   how duplicate suppliers get made. LIST-SEARCH-1's search key is on main (E13) and is the right source.
 - C6 (candidates read as the person, company-scoped) is a crossed-company-boundary claim, which AGENTS.md section 4
   names as silent harm. That makes s3 Critical for C6, not Light.

s4 (Customize + settings, M, Light / Critical if it creates ai_settings) -- over-built and mis-tiered; split it.
 - Portal targets are not grounded. The note cites no portal code at all. Main has a separate contact channel
   (apps/api/src/contact-identity.ts, contact-upload-http.ts, migration 0128_customer_link_uploads; seen by
   file name only, not read), so an outside person very likely has a different identity and upload path from
   staff, and section 3's staff permission check would not apply as written. Its own later slice, Critical.
 - `lineTableToolbar` and `formHeader` placements are unproven (I5).
 - `ai_settings` in AI-EMPLOYEE section 5 is "a versioned row per AI employee with a company default", owner-only via
   `ai.settings.manage`, every change an audited decision, shipped by the Critical slice S1. The note's "keyed,
   versioned" table created by "whichever lands first" is a different table. Two lanes will build two shapes.
 - Any slice that carries the owner settings is Critical regardless of who creates the table: these settings
   decide whether customer files leave the app and how much is spent.

s5 (evals, M, Light) -- buildable, but too late in the order.
 - C1-C8 need the scripted model from s1, and section 6 says speed is "measured in s1". The eval core and the first
   two cases belong early (A12); s5 widens them. "Wrong <= the recorded baseline" has no first baseline.

PARALLEL-SAFE CLAIMS
 - "FILL and S5b share the migration number stream only" is false. They also share `stage_document_upload`,
   `document_scan_stage`, `validateDocumentContent`, `ModelAdapter` and architecture-boundaries.ts. They are
   serial where they touch those, exactly as AGENTS.md section 3 says for a shared mount.
 - "s5's case files can be written beside s2": true (test files only).
 - AI-EMPLOYEE says all its slices come after the rental walkthrough. The note does not say whether FILL is held
   to the same gate. If it is not, FILL s1 lands the core long before S5b reads it, which raises the cost of A19.

=====================================================================================================
3. WHAT IS MISSING, WRONG OR OVER-BUILT, BY OWNER RULE AND FOCUS
=====================================================================================================

FOCUS 1 -- the AI only sees and fills fields this person may edit (Critical). Sound in shape; six holes.
 a. Which eligibility method (W3). b. The set is defined on the wrong object (W4).
 c. Pop-ups: "its bound inputs" includes `recordField` and `constant` inputs (I3). Only `userEntry` may be
    offered. A pop-up is also available per record only when its precondition and conditions hold
    (runtime popup-actions.ts:36-45); a pop-up not available on this record must not be fillable.
 d. The target is named by the browser. The server must resolve (surface, form kind, operationId) from the pinned
    release's compiled manifest for this view, refuse an operation not bound to that surface, and on edit read
    the record as the person first. The company must be proved the way the page proves it (the
    `assistantCompany` pattern, surface-runtime.ts:5646), never taken from the request.
 e. C8 is probably vacuous: the edit form already renders only the update binding's `inputFields`, so dropping
    the create-only subtraction may change nothing. A control that cannot go red is not a control.
 f. Injection through the file. A forged supplier invoice can carry text aimed at the model, and the fields it
    would fill (bank account, payment terms) are money. "The person reviews" is the only defence in the note.
    It needs a per-field "never fill from file" list on the block and a rule that such values are never "sure".

FOCUS 2 -- Excel numbers exact. Right mechanism (cell references, server copies); the definition is missing.
 - XLSX stores a double and a display format. "Exact decimal string" must be defined as the stored value in
   shortest round-trip form, never the rounded display text, never a re-serialised float.
 - Undefined: formula cells (cached value only? refuse?), dates (1900 and 1904 epochs), percentages, merged
   cells, hidden sheets and rows, a value with more decimals than the field's scale (must be flagged, never
   rounded silently), CSV locale ("1.234,56"), thousands separators, zip-bomb limits, and the row, column and
   sheet limits (CSV import today: 1 MiB, 200 rows, 64 columns, record-import-csv.ts:12-17).
 - C7 proves "the number came from a cell". It does not prove "from the right cell". The eval must score both.
 - Not covered at all: numbers in PDFs and photos are transcribed by the model. The only check is "the value
   appears in its snippet", and the model writes the snippet too, so the check is circular until S5b's text
   layer exists. The owner summary says "copied exactly" about spreadsheets only; the UI must not imply more.

FOCUS 3 -- never saves or creates records silently. Holds for business records; three things to pin down.
 - C5 ("a fill writes nothing") is not literally true: stage rows are written, and metering with a per-person
   daily cap needs stored rows (today's `SpendMeter` is per conversation, in memory, assistant-endpoint.ts:236).
   State the claim as "no business record, no receipt, no document version" and name what IS written.
 - "Create new... pre-filled from the same file, in a pop-up" is a second fill on a second target. It needs its
   own section-3 check on the target's create operation, its own Save by the person, and a defined return to the
   paused form. The document editor already has a "paused while you create a record" state
   (document-editor.ts:2985-2989, :3630-3632), and LINK-SET-LATER-S1 merged at the tip (PR #230; its code was
   not read, only its title). The note cites neither and should build on whichever fits.
 - Adding line rows changes the server draft buffer. That is still an unsaved draft, but it is server state the
   note does not mention. It must be an explicit, versioned draft action taken by the person.
 - Missing: an audit row for "this person sent this file (digest) to this provider and model at this time".
   AGENTS.md section 4 lists a missing audit row as silent harm, and this is data leaving the app.

FOCUS 4 -- one file-reading core with AI-EMPLOYEE S5b, not two. Declared on one side only; not yet true.
 - AI-EMPLOYEE section 12.2 still routes uploads through "the documents block", and section 14's S5b row still
   lists type widening, extraction worker and provenance as its own work. Nothing there mentions `file-read` or
   a `read` stage. An S5b lane reading its own note builds a second core.
 - The intake cannot be shared as designed. S5b's chat files live 30 days; the staging table is a short-lived
   waiting room with a 12 MiB business pool and a 40 MiB tenant cap. "Chat-handed files keep the `read` kind,
   expiry 30 days" does not fit. The shared core must take scanned bytes plus digest from either source.
 - `read()` is not shared: S5b reaches files through `erp_query` over extracted chunks (AIE:514). What is truly
   shared is sniffing, the parser worker, `FileTable`, and the provenance record. The table in section 8 should
   say so, and nothing enforces "one parser" today.
 - Type widening is listed as work in both FILL s2 and S5b. The note says s2 owns it; AI-EMPLOYEE does not.

OWNER RULES
 - Building blocks: met in shape (one `formFill` block on compiled targets, no per-form code). Open: a new patch
   kind `setFormFill` where the UI-CUSTOM placement model already exists and says "slice 2 buttons reuse the
   model". Reuse it or say in one line why it cannot carry this. If a new member kind changes the canonical
   language version, that is STOP-list (a), a one-way door, and the note does not mention it.
 - AI maximally capable, prohibitions as owner settings with a Recommended preset: the list in section 9 is good,
   but s1-s3 read constants the owner cannot change. Until settings exist the rule is not met. The "send files
   to the provider" switch must be honoured from s1, and the owner question on it answered before s1, not after.
 - The AI proposes, a person saves: met.
 - Critical tier: s3 (C6) and the settings slice are under-tiered. Money appears through bank and payment
   fields (focus 1f).
 - One migration per slice: met for s1 and s2 as written; s1 needs its audit and usage rows folded into the same
   migration (A8), not a second one.
 - Never weaken a gate: the 16 MP and 20 MiB content limits, the scan-before-use rule and the five-tool rule must
   stay as they are. A7 solves phone photos in the browser instead of raising the limit.

OVER-BUILT FOR NOW: portal targets; "also attach" by re-uploading the same bytes; the `overwrite` setting before
anyone has used the no-overwrite default; `importOffer` before lines exist.

=====================================================================================================
4. AMENDMENTS A LANE MUST APPLY BEFORE BUILDING
=====================================================================================================

Before s1
 A1  Section 5: specify the `read` stage against the real table. Either nullable `entity_id`/`record_id` with a
     shape CHECK per kind, or bind the stage to the target's entity with a fresh id. Amend
     `document_form_stage_shape`. Give `document_scan_stage` its own third branch for `read` (no record rule;
     uploader, digest, fence and policy epoch only). List every `stage_kind <> 'attach'` site (0136:14, :189,
     :194, :323, :389-392, :422, :428) and state for each whether `read` is in or out. `read` must never be
     claimable by a record write.
 A2  Section 5: a separate read pool with its own named constants (per person and per business); reads do not
     count in the 12 MiB form pool. Retire the bytes when the fill stream ends, not after an hour. State the
     20 MiB and 40 MiB caps the stage still sits under.
 A3  Section 3.1: name the public method (`previewEligibility` or `previewTaskEligibility`) and say what happens
     on a form whose operation needs human confirmation. Remove the reference to the private method.
 A4  Section 3.2: define `fillableFields` on what the renderer uses, `formFieldIds(surface)` intersected with the
     binding's `inputFields` (component-registry.ts:3120-3167), then intersected with the gateway contract.
     Rewrite C1's mutation against that code. Replace or delete C8 unless a mutation can be shown to go red.
 A5  Section 3.2: pop-ups offer `userEntry` inputs only, and only when `availablePopups` returns the pop-up for
     this record and person.
 A6  Section 3: the server resolves the target from the pinned release's manifest, refuses an operation not bound
     to that surface, reads the record as the person on edit, and proves the company as the page does. Add a
     control with a mutation for "company taken from the request".
 A7  Section 2: the browser downsizes photos before upload (long edge about 2000 px, JPEG). The 16 MP and size
     gates are not raised.
 A8  Section 6 and C5: restate C5 as "no business record, receipt or document version". Add to s1's single
     migration an append-only fill log: person, company, target, file digest, model, token counts, time. It is
     the audit row for data leaving the app, the store for the daily cap, and the durable half of provenance.
 A9  Section 6: s1 opens with a spike against the current provider documentation and records the result in the
     packet: structured output with document and image blocks, streaming, the citations claim, effort on the
     fast model, schema limits. Pin the schema as an array of `{fieldId (enum), value, snippet, confidence}`
     typed and validated on the server, so one object closes per field and a large form cannot blow the limit.
     State what `read()` does on the OpenAI adapter (refuse) and add the scripted `read()` model. Add a Haiku
     price table beside SONNET_PRICES and ASSISTANT_DEFAULT_PRICES so a fill is metered at the right price.
 A10 Section 6: an owner setting, Recommended ON: values for money, quantity and identifier fields read from a
     PDF or photo are shown as "read by the AI, check this" until a code-extracted text layer can verify the
     snippet. The owner may switch it off. Say in the owner summary that "exact" means spreadsheets.
 A11 Section 2: use the assistant's existing streaming transport (newline-delimited JSON,
     assistant-endpoint.ts:511) instead of adding server-sent events; honour the "send files to the provider"
     value from s1; get the owner's answer to question 1 before s1 starts.
 A12 Section 12: split s1 at boundaries a person can see. s1a = the `read` stage, `read()`, `fillableFields`, the
     fill log, and a fill of a record CREATE form from one PDF, with plain highlights and the scripted-model
     controls C1-C5 (L, Critical, the migration). s1b = edit forms, photos, several files, snippets on hover,
     unsure marks, Undo fill, and the eval core with the invoice-PDF and nameplate-photo cases plus the first
     speed measurement (M, Critical for section 3). s1c = pop-ups and Try harder (M, Critical for A5). s1a stays
     large even so; that is the honest size of a Critical core, and it should not be given more. Before s1a,
     check open PRs for a later FILES-STAGING slice touching the same SQL functions.

Before s2
 A13 Section 7: specify lines against the draft buffer (W1). Adding the rows a file needs is a new versioned
     draft action on the server, owner-bound like every other; the cells are then filled like any input. State
     the 40-line cap as the Import-offer threshold and that a saved line's item link cannot be set. Complete
     E11. Size s2 as L, or split it: s2a spreadsheets into plain forms, s2b line tables.
 A14 Section 4: define exactness (stored value, shortest round trip, never display text), and the rule for
     formulas, dates and both epochs, percentages, merged cells, hidden sheets, over-scale values (flag, never
     round), CSV locale and separators. State size, row, column, sheet and decompression limits. Name the XLSX
     parser dependency and pin it. Eval scores "right cell" as well as "exact value". Fix E18.
 A15 Sections 5 and 9: say that a spreadsheet can be read but not attached to a Files field, or widen Files
     fields as a separate decision. Do not leave "also attach" silently failing for XLSX.

Before s3
 A16 Section 7: state how a `ResolveByNameContract` is derived for any relation target, or match through the
     form's own relation picker source. A target without one gets no link fill and says so.
 A17 Section 7: search with LIST-SEARCH-1's key, not one page ranked in memory. "None" and "Create new" are shown
     only when the search covered the whole list the person may read.
 A18 Sections 11 and 12: s3 is Critical for C6. Specify "Create new" as a second fill with its own section-3
     check and Save, returning through the existing paused-draft state (and LINK-SET-LATER-S1 if it fits; the
     lane must read it first). Order is s1 -> s3 -> s2, or s2 states that line item links stay blank until s3.

Shared core (before s1a merges)
 A19 Section 8: redefine the shared core by its input, scanned bytes plus digest plus content type, so FILL
     feeds it from a `read` stage and S5b from its own chat-scoped store. Drop "chat-handed files keep the
     `read` kind, 30 days". Correct the table: `read()` is FILL's; shared are sniffing, the parser worker,
     `FileTable` and the provenance record.
 A20 Add the matching text to AI-EMPLOYEE.md section 12.2 and the S5b row of section 14 ("extends `file-read`
     from FILL s1a; type widening is FILL s2's"), in whichever branch merges second. Add an architecture test
     that fails when a second module parses CSV/XLSX or builds `document`/`image` content blocks.
 A21 Section 8: replace "share the migration number stream only" with the real shared files and state that FILL
     and S5b are serial where they touch them. Say whether FILL waits for the rental walkthrough.

Before s4
 A22 Section 9: one `ai_settings` shape, agreed with AI-EMPLOYEE section 5 (versioned, company default,
     owner-only, each change an audited decision). FILL does not invent a second shape. The slice that carries
     settings is Critical unconditionally. Split s4: s4a Customize block, s4b settings.
 A23 Section 9: express the block through the UI-CUSTOM placement model, or justify a new patch kind in one line
     and state whether it changes the canonical language version (STOP-list a). Add a per-field "never fill
     from file" list to the block, with payment and bank fields in the Recommended preset. Depend explicitly on
     the UI-CUSTOM fix that makes form and line-table placements derive. Move portal targets to their own later
     Critical slice.

Before s5
 A24 Section 10: s5 widens the eval that s1b started. Give the first gate absolute numbers (zero confident-wrong
     values on money, quantity and identifier fields in the set; spreadsheets 100 % exact and right cell).
     Define the speed clock as starting at the drop, so upload and virus scan are inside the 3 s and 6 s.

=====================================================================================================
5. NOT VERIFIED
=====================================================================================================
 - Provider behaviour (A9): nothing in the repository can confirm it.
 - surface-runtime.ts:2213 was confirmed to be the pop-up lookup; its surroundings were not read.
 - Whether a FILES-STAGING follow-up or an AI-EMPLOYEE build PR is open was not checked (no `gh` call made).
 - Whether a stage expiry sweeper exists for retired or expired stages was not checked.
 - The contact channel files and LINK-SET-LATER-S1 were identified by name and commit title only; not read.
 - Haiku model id and prices: only anthropic-model.ts and assistant-endpoint.ts were searched.
 - C8 "probably vacuous" is inferred from the renderer filtering on the update binding's `inputFields`; the
   compiler was not read to confirm that create-only fields are absent from that binding.

## Orchestrator ruling (2026-12-11)

BUILD WITH AMENDMENTS: apply all 24 to the note; A1-A12 before s1. Owner questions answered by the owner's standing
rules (AI capability first; prohibitions become owner settings with a Recommended preset):
- "Send files to the AI provider" is an owner setting, Recommended = on; honoured from s1 (when off, the button
  explains why and offers nothing). Numbers read from PDFs and photos are marked "check this"; spreadsheet numbers
  are parsed by code and exact.
- FILL is NOT held to the rental-walkthrough gate (owner 2026-12-11: everything that can run in parallel runs).
  Its shared file-reading core is built in FILL s1 and extended by AI-EMPLOYEE S5b; record that in AI-EMPLOYEE.md
  section 12 on the next AI-EMPLOYEE design touch (A19).
- Order s1 -> s3 -> s2 (or s2 states item links stay blank until s3). The settings slice and s3 are Critical.
