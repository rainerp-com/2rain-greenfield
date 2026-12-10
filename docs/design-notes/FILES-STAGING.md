# Files in the create form: staging design note

Date: 2026-12-06, amended the same day from the Critical design read
([FILES-STAGING-design-read.md](../execution/reviews/FILES-STAGING-design-read.md),
BUILD WITH AMENDMENTS) and again from the confirming read
([FILES-STAGING-design-confirm.md](../execution/reviews/FILES-STAGING-design-confirm.md),
AMEND AGAIN); §10 maps each finding and each confirming item to its change. Design only; no product code.
Packet `FILES-STAGING-DESIGN`, route C of [FORMS-UX slice 8](FORMS-UX.md). Line numbers are
hints from `origin/main` on this date; re-check them on the build branch.

Read for this note: `apps/web/src/document-http.ts`,
`packages/postgres-provider/src/document-attachments.ts` (`acceptUpload` :610-794,
`withRecord` :837), `document-scan-stage.ts`, `document-publication.ts`,
`packages/canonical-model/src/documents.ts`, migrations `0044`, `0048`, `0060`
(the live `stage_document_upload`, `document_scan_stage`, `publish_document_upload`),
`0070`/`0075` (record occurrences), `0087` (transition guard evidence), `0119` (move
approvals), the create form (`component-registry.ts` :2063, pre-generated `recordId`), the
interpreter's create path (`module-runtime-interpreter.ts` `executeMutationOnClient` :5214,
`insertRecord` :5603, the accepted-mutation callback :1850-2310), the gateway's input digest
(`semantic-operation-gateway.ts` :1429), and ADR-0078 (§Storage and content policy,
§Record links, §Customize).

---

## 1. The problem in plain words

Today a file can only be attached to a record that already exists. The upload request names
the record, and the database refuses it when the record is not stored yet
(`stage_document_upload` calls `document_record_revision`, which returns NULL, and raises
`D0404`; the scanner's `document_scan_stage` makes the same check). The create form does
not exist as a record until Save, so it cannot show the owner's square image tile.

**Scenario: create an Equipment type with two photos.**
Dana opens *New equipment type*, types "Excavator 20t", and taps the square **Add image**
tile twice: one photo from the camera, one from the library. Each tile shows the photo at
once, then a progress ring, then a small check. Dana presses **Save**. The record is
created and both photos are attached to it in the same database transaction. The detail
page opens with the two photos in the Image field. If either photo could not be attached,
nothing is saved: the form stays on screen with what Dana typed, the bad tile turns red
with one plain sentence, and Dana can retry or remove it.

**Scenario: abandon.** Dana adds a photo, then closes the tab without saving. No record
exists. The photo sits in Dana's private staging area, invisible to everyone else (even
other users in the same company), counts against Dana's staging allowance, and expires
(§4.5). Nothing needs cleaning by hand; nothing was published, scanned clean or not.

## 2. Options compared

| | A. Record-free staging, claimed at save (route C) | B. Create a draft record first | C. Client queue, upload after save (route B) |
|---|---|---|---|
| How | Upload goes to a private stage bound to *(uploader, record type, field, company, the form's pre-generated record id)*. Save sends the stage ids; the create/edit write publishes them in its own transaction. | Opening the form (or the first upload) inserts a hidden "draft" row; uploads attach to it; Save turns draft into real. | Browser keeps the chosen files, saves the record, then uploads to the new id. |
| Atomic with Save | Yes | Yes for files, but the record exists before Save | No: "Saved" can precede "images failed" |
| Abandon | Stage expires; no business row | A draft business row per abandoned form; needs a draft state on every record type, filters on every list, report and `recordCreated` trigger | Nothing stored (files lost) |
| Works for Customize types | Yes, the files field is generic | Only if every type gets a lifecycle state it did not declare | Yes |
| Reload / back button | Files lost: a reload renders a fresh record id, the stages are orphaned and expire (§4.1) | Draft survives | Queue lost (or IndexedDB, fragile) |
| Kernel reuse | Same stage, scan and publish functions, one new mode | Same functions, but a new record lifecycle | Unchanged server |
| Cost | One migration, one claim call in the record writer | A draft lifecycle on every record type: too wide | Small, but rejected by the orchestrator (FORMS-UX header) |

**Recommendation: A.** It is the only option that keeps "Save" honest (record and photos
together or neither) without inventing a draft state for every record type, and it reuses
the existing stage → scan → publish kernel. B would create business rows nobody asked for
and would fire `recordCreated` workflows on open forms (`record_creations`, 0070). C is the
already-rejected route B.

## 3. What already exists that A builds on

- `platform.document_upload_staging` already holds bytes privately per uploader, with an
  idempotent `upload_id` derived server-side from *(tenant, environment, principal,
  retryKey)* (`scopedUploadId`), a 24-hour `expires_at`, a 40 MiB per tenant staging cap
  (ADR-0078), and a verdict bound to the digest and the scanner policy.
- The stage pins `authority_fence` and `authority_policy_version`; publication refuses a
  stage whose release or policy changed since it was staged.
- `publish_document_upload` already does everything a claim needs: rechecks field and
  category policy, the clean verdict, the stored-file quota, field and category counts,
  writes `document_blobs`, `document_versions` and `document_attachment_audit`, and retires
  the stage. `document_versions` has `UNIQUE (tenant, environment, upload_id)`: one upload
  becomes at most one attachment, ever.
- The create form already generates the new record's id before Save (hidden `recordId`).
- The accepted-mutation callback already runs trusted platform calls **after** the module
  role is reset and inside the same transaction: `finish_record_template_create` and the
  address enqueue (`module-runtime-interpreter.ts` :2278-2305, gated on the UI channel and
  not the verification sentinel). The claim joins them there (§4.3).

What is missing: a stage for a record that does not exist yet, a way for the record write
to publish stages inside its own transaction, a separate pool for form stages, and removal.

## 4. The recommended design

### 4.1 Route and mode

- `POST /documents?mode=stage&surface=<create or edit surface>&field=<fieldId>&category=<id?>&record=<form recordId>&company=<id?>&fileName=…&retryKey=<uuid>`,
  body is the raw bytes, as `mode=upload` today. Same same-origin rule, same two-writes
  slot, same 30 s deadline, same byte bound while reading.
- The surface is resolved by a **new resolver for create and edit surfaces**:
  `withRecord` accepts only `surfaceRole === 'record'` (`document-attachments.ts` :857-862)
  and is not widened. The new resolver admits the surface's create operation (for
  `formCreate`) or its update operation on the stored record (for `formEdit`) from the
  pinned view, and answers the same 404 as `withRecord` otherwise.
- It runs the upload pipeline up to and including the scan, then **stops before
  publication** and returns `201 {stageId, fileName, contentType, byteLength, fieldId}`.
  `stageId` is the scoped `upload_id`; it is not a secret (the uploader binding protects
  it) but it is opaque.
- `POST /documents?mode=unstage&stage=<stageId>` retires the uploader's own unclaimed stage
  at once (the tile's "x"), freeing allowance. Idempotent; unknown or foreign ids answer
  the same 404.
- There is **no byte read and no metadata read for a stage in v1**. The tile previews from
  the browser's own copy (`FileReader` data URL; CSP note in FORMS-UX). A stage does **not**
  survive a reload: the form renders a fresh `recordId` on every new render
  (`component-registry.ts` :2063), so the stages of the old id are orphaned, cannot be
  claimed or unstaged from the page, and expire (§4.5) inside the form pool.
- **A refused Save keeps its stages.** The re-render after a refused create reuses the
  **submitted** `recordId` (`record?.recordId ?? randomUUID()` must be fed the submitted
  id) and re-emits the submitted `files:*` and `files-remove:*` inputs unchanged. Without
  JavaScript, each kept stage shows as "File waiting to be saved" with an "x"; no name, size
  or thumbnail is read back from the server. With JavaScript the page is not re-rendered
  and the browser's copies stay.
- The record form carries one hidden input per staged file: `files:<fieldId>=<stageId>`.
  On an edit form it can also carry `files-remove:<fieldId>=<linkId>` (§4.9).

Stage kinds (one new column, `stage_kind`):

| Kind | Record at stage time | Published by |
|---|---|---|
| `attach` (today) | must exist | the same upload request (`publish_document_upload`) |
| `formCreate` | must **not** exist in the tenant, in any company, archived or not (§4.4) | the create write, at Save |
| `formEdit` | must exist | the update write, at Save |

`stage_kind` joins the same-input tuple of the existing upload-id replay check
(`stage_document_upload`, 0060:412-413), so a `retryKey` reused across kinds is refused
`D0409`, never replayed as the other kind.

### 4.2 Who may stage

Exactly who may attach to that record type today, checked at stage time from trusted
context and again at claim time:

- `northstar.documents:permission.view` and `…permission.upload`,
  the record type's `permission.document_attach_<type>`, and the semantic-operation
  boundary (all already folded into `platform.document_fields(scope, entity, 'upload')`).
- For `formCreate`, additionally the create operation of that surface must be admitted for
  this person (the new resolver of §4.1). Someone who cannot create the record type cannot
  fill staging for it.
- The company comes from the request's company context and must be one the person can
  write in (`authorize` with `legalEntityId`). The stage stores it as `owner_scope`.
- The tile is not rendered at all when these do not hold; the field shows "You can't add
  files here."

### 4.3 The claim: atomic, inside the record write

The create and update operations gain an optional platform-level member
`documentClaims: [{fieldId, stageId}]` and, for update only,
`documentRemovals: [{fieldId, linkId}]`. They are not operation arguments, so no compiled
operation contract changes; the web layer fills them from the hidden inputs, and the
gateway validates each `fieldId` against the Documents projection's fields and binding for
the operation's entity before the transaction opens.

**They are part of the idempotency digest.** When either member is present the gateway
digests `{input, documentClaims, documentRemovals}` (sorted) instead of `input` alone, as it
already folds `recordCompanyId` into the digest (`semantic-operation-gateway.ts`
:1429-1433); an operation without them keeps today's digest byte for byte. The trust service
then refuses a reused key with one more claim as
`SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT` (`postgres-trust-service.ts` :236-240) instead of
replaying "Saved". The form's "changed" test (`surface-runtime.ts` :2829-2831) counts the
`files:*` and `files-remove:*` inputs, so a changed file set gets a fresh key.

**Channel.** The gateway refuses (never drops) `documentClaims` or `documentRemovals` on any
channel other than `UI`, under the verification sentinel, and from import and workflow
callers (interpreter :1770). Reason `FILES_SAVE_SEPARATELY` (§4.7). Approval-gated updates
need no special case, and nothing is dropped silently: *staging* a change for approval never
passes these members (`surface-composition.ts` :3141-3152 builds `{...recordInput, patch}` ->
`serving-gateways.ts` :387-397 -> `move-approval-service.ts` :690-701, which refuses any key
but `recordId`, `expectedRevision` and `patch`), and an edit Save on a gated record is refused
whole (interpreter :4222-4227). The *apply* of a decided change runs on the UI channel
(`serving-gateways.ts` :431-451 invokes it with `issueInvocation(view, 'UI')`), and it is safe
because its input is rebuilt from exactly `recordId`, `expectedRevision` and `patch`
(`move-approval-service.ts` :1158-1163) and staging refuses any other key (:690-701), so
claims cannot ride it. Control C20's third case proves the staging refusal.

**Where it runs.** In the accepted-mutation callback, **after** `withModuleRuntimeRole`
returns (RESET ROLE, verified back to `north_star_runtime`) and before the callback returns,
beside `finish_record_template_create` (interpreter :2278-2281), in the same client and
transaction, so the insert's or update's row lock is still held and any refusal rolls the
whole operation back. No grant to `north_star_module_runtime` is added. The code shows this
is possible: that callback already makes trusted platform calls at exactly that point.

```
SELECT platform.apply_form_documents(scope, entity, record_id, operation_kind,
                                     removals jsonb, claims jsonb,
                                     active_release, scan_policy_version)
```

`apply_form_documents` (SECURITY DEFINER, granted to `north_star_runtime`) runs in this
order, the same lock order as `publish_document_upload` (0060:520-534):

1. Pointer `FOR SHARE`, policy epoch (`lock_current_policy_epoch`), then the stored record
   row via `document_record_revision(…, lock_row => true)` (that function takes the row
   `FOR SHARE`, 0060:58, which still conflicts with the move's `FOR UPDATE`,
   `move-approval.ts` :97, so a Save and a move serialize), then the tenant documents
   advisory lock. Only then any stage row. (A stage call runs `retire(NULL)` under the
   advisory lock, 0060:433, so taking a stage row before it could deadlock.)
2. **Removals first** (§4.9 `retire_document_link` core, same transaction), so a full field
   has room before the claims count it: replacing the only image of a `maxCount 1` field
   works (slice 4). **Until slice 4 ships `retire_document_link`, a non-empty removals list
   is refused, never ignored** (`FILES_REMOVE_NOT_YET`, §4.7), at the gateway in slice 2 and
   again inside `apply_form_documents`; slice 4 deletes the refusal.
3. **Claims**, in `stageId` order. For each: look up the stage by *(tenant, environment,
   **principal from `document_identity()`**, upload_id)* `FOR UPDATE`.
   - Not found or another person's: refuse `FILES_STAGE_GONE` (one refusal for both, so ids
     do not leak).
   - **Receipt first** (the kernel's order, 0060:537-543): if a version already exists for
     this `upload_id` on this record, return that receipt (replay of the same Save).
   - Then: retired or expired → `FILES_STAGE_GONE`; `stage_kind` must be `formCreate` for a
     create or `formEdit` for an update (an `attach` or generated stage offered as a claim
     is refused `FILES_STAGE_GONE`); `entity_id` and `field_id` equal to the claim;
     `record_id` equal to the record just written; `owner_scope` equal to the **stored**
     row's company (read with the lock, never from the request) else `FILES_WRONG_COMPANY`.
   - Then the shared publication core (below) with the stored revision after the write.

The **shared publication core** is the body of today's `publish_document_upload` moved into
an internal function `platform.document_publish_stage(s, hash, policy, active_release,
stored_revision)` (no grant). `publish_document_upload` becomes a thin wrapper that takes its
locks and calls the core; `apply_form_documents` does the same. One writer of
`document_versions`, `document_blobs` and `document_attachment_audit`; no parallel path.
The core keeps every existing check: field and category policy through
`document_fields(…, 'upload')` (0060:535), fence and policy epoch, clean verdict for the
current scanner policy, stored-byte quota, field `maxCount` and category counts (now
counting only links that are not retired, §4.9), and the `upload_id` uniqueness that makes
a stage publishable once.

Any refusal raises, which aborts the whole operation: no record row, no attachment, no
retirement, and the stages stay exactly as they were (the good ones are still claimable on
the next Save). This is the atomicity claim (control C4).

Audit: each published link writes its `document_attachment_audit` row with
`operation_id = <ns>:operation.document_attach_<type>`, as today; the create or update
operation writes its own trust audit. The attach operation is not invoked separately
through `PostgresDocumentPublication`, because a second operation would be a second
transaction; its authority is enforced in SQL by `document_fields(…, 'upload')`, which
already includes the boundary grant and the attach permission.

Why a `formCreate` stage cannot be claimed onto someone else's record: the claim requires
the exact pre-generated record id fixed at stage time (when no such record existed
anywhere in the tenant, §4.4), the uploader's own principal, and attach authority on the
record now stored under that id in the uploader's company. A different person's record
cannot match all three.

### 4.4 Scanner interplay and the absent-record check

- The scan runs during the stage request, exactly as for `attach` (`scanStaged` or
  `scanStage` against the scanner pool), so the tile's check mark means "scanned clean".
  A rejected file is refused at the tile, never at Save.
- **Absent record.** `document_record_revision` returns NULL for absent, archived, other
  company, unknown entity and missing table alike (0060:43-61), so "returns NULL" cannot
  mean "absent". A new internal probe `platform.document_record_exists(t, e, storage,
  entity, record_key)` reads by *(tenant, environment, identity)* only, ignoring company
  and archive, and **raises** for an entity that is not an active dedicated-table entity or
  whose table or columns are missing. `stage_document_upload` and `document_scan_stage`
  refuse `formCreate` when it returns true (or raises); for a replay of a stage already
  claimed onto that id, the receipt branch answers first. The uploader, fence and policy
  epoch binding stay as they are.
- **No re-scan.** At Save the claim requires the stage's verdict to be for the **current**
  scanner policy version; a stage scanned under an older policy is refused
  `FILES_STAGE_STALE` ("add the file again"). There is no pre-claim re-scan: at Save the
  web layer holds no bytes (`scanStage` scans the request's bytes,
  `document-scan-stage.ts` :31-66) and there is no stage byte read.
- **Where the policy version comes from.** The web layer reads it from the configured
  scanner object it already uses for uploads (`scanner.policyVersion`,
  `document-attachments.ts` :774) and passes it to the record writer on the trusted
  invocation, beside the claims; it is never read from the stage row and never from the
  form. No scanner configured and claims present: the Save is refused `FILES_SCANNER_OFF`.
- No scanner configured at stage time: the stage request answers 503 as uploads do today;
  the tile is shown disabled with the sentence in §4.7, and Save without files still works.

### 4.5 Expiry and allowance of unclaimed stages

- Expiry: `formCreate` and `formEdit` stages expire **2 hours** after staging (owner
  question Q2). `attach` stays at 24 hours. Expired stages are retired lazily by
  `retire_document_upload_staging(NULL)`, which every stage call already runs before its
  quota check; a retired stage keeps its metadata row and drops its bytes (no hard delete;
  `byte_length` is generated from the bytes and becomes 0). Retirement never touches a
  published version. No background job is needed for correctness; a sweep can be added if
  staged bytes linger in a quiet tenant.
- **Pools.** The ADR-0078 cap of **40 MiB per tenant and environment** stays the outer
  bound over every stage, as today (0060:434-435). Inside it, form stages (`formCreate` and
  `formEdit`) stop at **12 MiB of their own** and at **20 MiB counted with every other stage**
  (orchestrator ruling 2026-12-06, FILES-STAGING-1 review item 1). The 20 MiB share also
  counts staff attach stages, including dead ones for 24 h; no minimum is promised to
  customer (contact) uploads.
- **Per uploader, form kinds only.** One person's live form stages are capped at **10 MiB**
  (owner question Q3), so one abandoned form cannot fill the form pool. The per-uploader
  cap does not apply to `attach` or generated stages: detail-page uploads behave as today.
- All three sums are taken under the existing tenant documents advisory lock. A partial
  index on *(tenant_id, environment_id, principal_id) WHERE retired_at IS NULL AND
  stage_kind <> 'attach'* keeps the per-uploader and pool sums cheap.
- **A file larger than the per-person cap** never reaches the cap arithmetic: the stage call
  refuses it first with its own reason, `FILES_STAGE_TOO_BIG` ("Too large to add before
  saving. Save first, then add it on the record."). The category's own limit is checked
  first (`documents.ts` :14, 20 MiB; field `maxBytes`, 0060:342), so a 12 MB PDF the field
  allows gets this sentence, not the "too many files waiting" one, and the detail page
  still takes it.
- **A reload frees its own old stages.** Stages of an abandoned `recordId` cannot be reached
  from the page (§4.1). When a person stages for a **new** `formCreate` record id on the
  same surface (same entity), the stage call retires that person's older **unclaimed**
  `formCreate` stages for that entity and a different record id, under the same advisory
  lock, before the cap arithmetic. Only the person's own stages are retired. Cost, stated:
  a second create tab open on the same surface loses its waiting files and answers
  `FILES_STAGE_GONE` at Save, which is loud.
- A form never needs more than `maxCount` stages for one field: the stage call refuses
  once the uploader already holds `maxCount` live stages for that *(field, record id)*.

### 4.6 Retry and idempotency

- Stage: the tile reuses its own `retryKey` for retries; the stage id is derived from it, so
  a retried stage returns the same receipt and never stages the bytes twice. Different
  bytes or a different kind under the same key are refused (`D0409`, existing rule plus
  `stage_kind`). On 429 the tile waits for `retry-after` and retries; the grid stages at
  most two files at a time.
- Save: the create/update already carries an `idempotencyKey`, and the claims and removals
  are in its digest (§4.3). A replayed Save with the same claims returns the first result
  and never re-claims; the same key with a different file set is refused, not replayed.
  Inside one transaction, a claim that meets its own stage already published to the same
  record returns that receipt (receipt first). A stage bound to one record id cannot reach
  another record: the claim's `record_id` check refuses it (`FILES_STAGE_GONE`).
- Unstage after Save: refused as not found; the file is attached, and removal is §4.9.

### 4.7 Refusals, in plain sentences

New reasons ride on the existing `D0xxx` SQLSTATE convention (`documentDatabaseError`), with
a stable reason key so the form can put the sentence under the right tile.

| Reason key | HTTP | Sentence shown |
|---|---|---|
| `FILES_SCANNER_OFF` | 503 | File uploads are off until a malware scanner is set up. You can save without files. |
| `FILES_FIELD_UNAVAILABLE` | 404 | You can't add files to this field. |
| `FILES_TYPE` | 415 | This field accepts JPG or PNG images only. (Sentence built from the category's types.) |
| `FILES_TOO_LARGE` | 413 | This file is too large. The limit is 20 MB. (From the category's `maxBytes`.) |
| `FILES_FIELD_FULL` | 409 | This field holds at most 4 files. Remove one, then add this one. |
| `FILES_MY_STAGING_FULL` | 413 | You have too many files waiting to be saved. Save or remove some, then try again. |
| `FILES_STAGE_TOO_BIG` | 413 | Too large to add before saving. Save first, then add it on the record. |
| `FILES_REMOVE_NOT_YET` | 409 | Removing files isn't available yet. Save without removing, then try again. (Slices 1-3 only.) |
| `FILES_STAGING_FULL` | 413 | Too many files are waiting to be saved across your business. Save or remove yours, or try again later. |
| `FILES_SCAN_REJECTED` | 422 | This file did not pass the safety check and was not added. |
| `FILES_BUSY` | 429 | File transfers are busy. Trying again… (existing, retried automatically) |
| `FILES_STAGE_GONE` | 409 | One of your files is no longer waiting to be saved. Add it again, then save. (Expired, removed, unknown, not yours or not for this record: one sentence.) |
| `FILES_STAGE_STALE` | 409 | The app, your access or the safety check changed while you were filling in the form. Add the files again, then save. |
| `FILES_WRONG_COMPANY` | 409 | These files were added for a different company. Remove them and add them again. |
| `FILES_SAVE_SEPARATELY` | 409 | Files can't be added in this kind of change. Save it first, then add the files on the record. |
| `FILES_STORE_FULL` | 413 | Your business's file storage is full. Ask your administrator. |
| `FILES_REMOVE_ISSUED` | 409 | An issued PDF can't be removed. Generate a new one if it is wrong. |
| `FILES_REMOVE_EVIDENCE` | 409 | This file can't be removed: a status change or an approval on this record relied on it. |
| `FILES_REMOVE_GONE` | 404 | This file is no longer attached. |

(`FILES_ALREADY_SAVED` is dropped: a stage is bound to one record id, so the case it named
is `FILES_STAGE_GONE`. `FILES_STORE_FULL` no longer says "remove files": removed files keep
their bytes under retention and still count against storage, 0060:556-561.)

A refused Save keeps the typed values, puts the sentence under the failing tile, and adds
one line at the top: "Nothing was saved. Fix the file marked below, then save again."

### 4.8 Tenant and company isolation

- Tenant and environment: RLS on `document_upload_staging` (0044) plus every function
  keying on `document_identity()`; no change. The serving login has no table rights
  (0048:6-7), so the function predicates are what isolate; control C3 mutates one.
- Uploader: stage, scan, unstage and claim all key on the principal from trusted context.
  A staged file is visible to nobody, including its uploader, as bytes; it can be claimed
  only by the uploader's own Save.
- Company: the stage's `owner_scope` is fixed at stage time and must equal the company of
  the stored row at claim time. Blobs are already deduplicated per ownership scope, so a
  claimed file never crosses companies.
- No digest lookup or timing shortcut is added (ADR-0078).

### 4.9 Remove an attached file: confirmed missing, designed here

**Confirmed: no remove path exists.** `document-http.ts` serves upload, generate, list,
download/preview, template-preview and statement modes only. `document_versions` and
`document_attachment_audit` carry a statement-level trigger that refuses every UPDATE,
DELETE and TRUNCATE (0048). `document_upload_staging` has `retire_document_upload_staging`,
which retires stages only, never attachments. ADR-0078 already promises "Archive records
and links through lifecycle operations", so removal is a link retirement, not a delete.

Design:

- New append-only table `platform.document_link_retirements` *(tenant_id, environment_id,
  link_id PK → document_versions, retired_by, retired_at, record_revision, operation_id)*,
  RLS like its siblings, with the same immutability trigger. **The retirement row is the
  audit record of the removal** (who, when, which operation, which record revision):
  `document_attachment_audit` is keyed by `link_id` (0044:76-84) and immutable (0048), so a
  second audit row for the link cannot exist and is not attempted. Versions, blobs and audit
  are untouched; bytes stay under ADR-0078 retention (purge stays the separate, approved
  retention flow). A retired link is never un-retired; "undo" is attaching the file again,
  which is a new link.
- `platform.retire_document_link(scope, entity, record_key, link, active_release)`
  (SECURITY DEFINER), locks in the publication order (pointer, epoch, record row
  `FOR SHARE` via `document_record_revision(lock_row)`, advisory lock), requires `document_fields(…, 'upload')` (the same authority
  as attaching, owner question Q4), and refuses:
  - a link whose version has a `generated_source` (an issued PDF): `FILES_REMOVE_ISSUED`;
  - **evidence a completed move relied on**: a link with a row in
    `platform.document_link_reliances` (below): `FILES_REMOVE_EVIDENCE`;
  - A link of the right record, field and company only: the link must belong to *this*
    record, *this* field and the record's stored company (never the request's); any other
    link answers `FILES_REMOVE_GONE`, writes no retirement row. On detach the field is the
    link's own and must be among `document_fields(…, 'upload')`; the edit form compares the
    `files-remove` fieldId with the link's field.
  A **live** (pending or approved, not yet consumed) move approval is **not** a refusal.
  An approved request cannot be declined (0119:262-267; the trigger allows only APPROVED ->
  APPROVED or CONSUMED, 0119:111-112) and no later migration adds a cancel or expiry, so a
  refusal would lock the record's files for ever if the move is never run. It is not needed:
  once the 0119 reader skips retired links, a removal changes the approval image, so a later
  decision answers `stale` (0119:276) and the consume finds no approval with the current
  image (0119:380-382); the interpreter then refuses the move out loud. A live approval goes
  stale loudly; only an approval already **consumed** pins its files (the `approval`
  marker, below).
  It writes the retirement row with `operation_id = <ns>:operation.document_detach_<type>`.
  Idempotent: a second call on the same link by anyone authorized returns the same receipt.
  (Signature evidence is not checked: no signature table exists in `db/migrations`; the
  refusal is added with signatures.)
- **Reliance markers.** New append-only table `platform.document_link_reliances`
  *(tenant_id, environment_id, link_id → document_versions, reliance `guard` or `approval`,
  source id (operation id or approval id), relied_at)*, PK on all but `relied_at`, RLS and
  the immutability trigger. The generic transition writer writes them in the move's own
  transaction, so they exist exactly for **committed** moves:
  - when the move read guard evidence (interpreter :4500-4520), one `guard` row per
    uploaded, non-retired link of each evidence field read;
  - when the move consumed an APPROVED move approval (`consumeMoveApproval`,
    `move-approval.ts` :279), one `approval` row per non-retired link of the record (the
    image the decision was bound to, re-checked at consume under the header lock).
  The writer is `platform.mark_document_reliance(entity, scope, record, fields text[],
  reliance, source)` granted to `north_star_runtime`, called after RESET ROLE in the same
  transaction, beside the claim. If the build finds the move's evidence read or consume not
  reachable from that point, the markers are written instead inside
  `transition_guard_evidence` and `move_approval_consume` (`CREATE OR REPLACE`, both already
  definers); either way no grant to the module role changes. Lock safety: the move holds
  the header row `FOR UPDATE` while it reads evidence and consumes; `retire_document_link`
  takes the same row `FOR SHARE` (0060:58; it conflicts with the
  move's `FOR UPDATE`, `move-approval.ts` :97) before it reads markers, so a removal and a move
  serialize.
- Readers: `list_document_versions` and `read_document_version` skip retired links; the
  publication core's field and category counts exclude them, so removing frees the slot
  (replace = remove + add). Two more readers exclude retired links, each safe because a
  relied-on link cannot be retired:
  - `north_star_internal.transition_guard_evidence` (0087): a retired photo no longer
    satisfies a future guard (fails closed: the move asks for the photo again). A guard that
    already passed keeps its photo, because removal of a marked link is refused.
  - `north_star_internal.move_approval_attachments` (0119): a removal changes the image of a
    live move approval, which then goes stale out loud (above); a new request images only
    the files still attached. A pending *change* approval whose record loses a file goes
    stale at apply (the digest differs), which announces itself.
  The contact/customer-link readers read generated PDFs only (0116:142-151), which cannot be
  removed; they need no change.
- Routes: on the **detail page**, `POST /documents?mode=detach&surface&record&company&link`
  invokes the **detach operation through the semantic-operation gateway**, exactly as
  attach does (`PostgresDocumentPublication`, `document-publication.ts` :44-72): trust
  audit, policy-version check, the operation's permission (`document_attach_<type>`), then
  `retire_document_link` inside the executor. `mode=detach` is UI-channel only, as attach is
  (`document-publication.ts` :63). The tile's "x" asks first: "Remove
  Excavator.jpg from this record?". In an **edit form**, the "x" on a saved file only marks
  it (`files-remove:<fieldId>=<linkId>`); the update write runs the removals in
  `apply_form_documents` **before** the claims (§4.3), so "Cancel" really cancels and a
  replace fits. **Edit-form removals do not pass the detach operation or its gateway
  check**: the update operation is what the gateway admits. The authority to remove is
  therefore enforced in SQL by `retire_document_link`'s own `document_fields(…, 'upload')`
  check and its record/field/company predicate, and a person who may update but may not
  attach, and sends `files-remove`, has the whole Save refused (control C21).
- Compiler: the Documents binding gains `detachOperationId`, derived like
  `attachOperationId` (`documentDetachOperation(entityId)` beside
  `documentAttachOperation` in `canonical-model/src/documents.ts`). This is a canonical-id
  addition and touches the mount chain (one-way door D1).

## 5. Migration outline (provisional `0132`; the orchestrator assigns at integration)

`0132_files_form_staging.sql`, Critical (`db/migrations/**`):

1. `ALTER TABLE platform.document_upload_staging ADD COLUMN stage_kind text NOT NULL
   DEFAULT 'attach' CHECK (stage_kind IN ('attach','formCreate','formEdit'))`; partial
   index on *(tenant_id, environment_id, principal_id) WHERE retired_at IS NULL AND
   stage_kind <> 'attach'*.
2. New internal `platform.document_record_exists(…)` (no grant; raises on unknown entity).
3. `DROP` + `CREATE platform.stage_document_upload(…, source jsonb DEFAULT NULL, kind text
   DEFAULT 'attach')`: record must exist for `attach`/`formEdit` and be absent (probe) for
   `formCreate`; `formCreate` also requires the create grant for the entity; `stage_kind`
   in the same-input tuple; `expires_at` 2 h for form kinds; the 20 MiB form pool and the
   10 MiB per-uploader cap for form kinds only; per-field live-stage cap. Re-grant as today.
4. `CREATE OR REPLACE platform.document_scan_stage`: the record-presence rule by kind.
5. New internal `platform.document_publish_stage(…)` (no grant); `publish_document_upload`
   rewritten as its wrapper (refuses non-`attach` stages); new
   `platform.apply_form_documents(…)` granted to `north_star_runtime` only (it runs after
   RESET ROLE, §4.3).
6. New `platform.unstage_document_upload(upload uuid)`: retires the caller's own live
   form stage.
7. `platform.document_link_retirements` and `platform.document_link_reliances` + the
   immutability trigger + RLS; `platform.retire_document_link(…)`;
   `platform.mark_document_reliance(…)`; `CREATE OR REPLACE` of `list_document_versions`,
   `read_document_version`, `north_star_internal.transition_guard_evidence` (0087),
   `north_star_internal.move_approval_attachments` (0119), and the count in the core, all
   excluding retired links.
8. Grants: revoke from PUBLIC, grant the serving entry points to `north_star_runtime`
   only, as 0048 does; no grant to `north_star_module_runtime` changes. RLS/grant SQL is
   Critical.

Items 1-6 ship in slice 1; item 7 in slice 4.

Pre-tenant (ADR-0066): if the planner refuses anything here, re-baseline; no transition.

## 6. One-way doors (owner approves before the build)

- **D1.** A new derived canonical operation id per bound record type,
  `<ns>:operation.document_detach_<type>`, and the binding key `detachOperationId` in the
  Documents projection. Canonical vocabulary outlives a lineage reset.
- **D2.** Removal is a retirement, never a delete; a retired link never comes back.
- **D3.** Staged files are private to their uploader: no hand-over of staged files to a
  colleague, no shared drafts.
- **D4.** All-or-nothing Save: one bad file refuses the whole Save. (The alternative,
  save the record and drop bad files, is not offered.)
- **D5.** ADR-0078 amendment lines: form stages expire after 2 hours; form stages have a
  12 MiB pool, a 20 MiB share with every other stage and a 10 MiB per-uploader cap inside
  the unchanged 40 MiB tenant cap (staff uploads and PDFs keep 20 MiB). (Numbers,
  but they sit in an accepted ADR, so they are written there in the build PR.)
- **D6.** The request shape `documentClaims` / `documentRemovals` and the hidden-input names
  `files:<fieldId>` / `files-remove:<fieldId>`, and their place in the idempotency digest.
- **D7.** The `stage_kind` vocabulary `attach` / `formCreate` / `formEdit` (stored rows).
- **D8.** The `FILES_*` reason keys of §4.7 (the form and any client key on them).
- **D9.** The immutable `document_link_retirements` and `document_link_reliances` tables:
  the 0048-style trigger means they cannot be reshaped later without a re-baseline.
- **D10.** A file a committed move relied on (guard evidence or a consumed approval) can
  never be removed from that record. Width, accepted knowingly: a `guard` marker pins every
  uploaded file of the field the guard read, and a consumed approval pins every file on the
  record (§4.9).
- **D11.** The per-person 10 MiB cap, the 12 MiB form pool and 20 MiB share, the 2-hour expiry and "who may
  attach may remove" are platform constants (D5, Q2-Q4), not per-business settings.
- (No new grant to `north_star_module_runtime`: the claim and the markers run after RESET
  ROLE, §4.3, §4.9.)

## 7. Test plan

Silent-harm claims each get one discriminating red control (`test/postgres/`); the rest are
ordinary tests.

| # | Claim | Test | Red control (mutation that must turn it red) |
|---|---|---|---|
| C1 | Another person in the same tenant and company cannot claim my stage. | User B creates a record naming A's stage id → refused, no record, A's stage intact. | Drop the `principal_id` predicate from the claim's stage lookup. |
| C2 | A stage for company X never attaches to a record in company Y. | Stage in X, create in Y with the stage id → `FILES_WRONG_COMPANY`, no row. | Compare `owner_scope` with the request's company instead of the stored row's. |
| C3 | Tenant isolation. | Tenant T2 session sees no T1 stage via any function; claim refused. | Replace the tenant term of the claim's stage lookup with a constant TRUE (RLS alone does not isolate: the login has no table rights). |
| C4 | Save is atomic. | Create with one clean stage and one expired stage → no record row, no version, no audit, no retirement, clean stage still live and claimable on retry. | Run each claim in its own transaction after the insert. |
| C5 | One stage becomes at most one attachment. | The same stage named twice in one Save, and a replayed Save, on the same record → exactly one version. | Skip the receipt-first branch (publish again instead of returning the receipt). |
| C6 | Only clean bytes under the current policy attach. | Stage with a rejecting scanner, with no verdict, or with a verdict under an older scanner policy, then claim → refused (`FILES_STAGE_STALE` for the old policy), no version. | Compare the stage's verdict policy with the stage row's own `scan_policy` instead of the writer-supplied current version. |
| C7 | No attach authority, no attachment. | Person with create but without `document_attach_<type>` sends a stage id → whole Save refused. | Remove the `document_fields(…, 'upload')` check in the publication core (0060:535). |
| C8 | Stale authority refuses. | Activate a release or bump the policy epoch between stage and Save → `FILES_STAGE_STALE`. | Drop the fence/epoch comparison in the core. |
| C9 | Removed files are gone from every read and free their slot. | Retire a link: list, read, preview and count exclude it; a new upload fits a full field; versions and bytes unchanged; retirement row present. | Leave `read_document_version` unfiltered → retired link still downloads. |
| C10 | Issued PDFs cannot be removed. | Retire a generated link → `FILES_REMOVE_ISSUED`. | Drop the `generated_source` check. |
| C11 | Claims are in the idempotency digest. | Save succeeds; same key, same values, one extra claim → refused as an idempotency conflict, photo not silently dropped. | Digest `input` alone. |
| C12 | `formCreate` never stages onto an existing record. | Stage `formCreate` against an id that exists in another company, or is archived → refused. | Use `document_record_revision IS NULL` as the absence test. |
| C13 | Guard evidence a completed move relied on stays. | Guarded move passes on a photo; remove the photo → `FILES_REMOVE_EVIDENCE`, link live. | Skip the `guard` marker write. |
| C14 | A removal makes a live move approval stale out loud; a consumed one pins its files. | Request and approve a move on a record with a photo; remove the photo → removal succeeds; the move then refuses as changed (stale), never moves. Second record: consume an approval, then remove its photo → `FILES_REMOVE_EVIDENCE`. | Skip the `approval` marker write at consume (second mutation: leave `move_approval_attachments` unfiltered, so the removal does not change the image and the live approval does not go stale). |
| C15 | A retired photo never satisfies a guard. | Retire a photo before any move; the guarded move refuses for missing evidence. | Leave `transition_guard_evidence` unfiltered. |
| C16 | Detach needs attach authority. | `mode=detach` by a person without `document_attach_<type>` → refused, no retirement row. | Two mutations, each must turn it red: remove the permission check from the detach operation's executor path; remove the `document_fields(…, 'upload')` check in `retire_document_link`. |
| C17 | Wrong field or wrong kind never attaches. | Same uploader, right record: claim naming another field; claim of an `attach` or generated stage → refused, no version. | Drop the `stage_kind` / `field_id` comparison in the claim. |
| C18 | Unstage touches only my own live stage. | B unstages A's stage id → 404, A's stage live. | Drop the `principal_id` predicate from `unstage_document_upload`. |
| C19 | Form stages stop at 12 MiB of their own and at a 20 MiB share counting every kind of stage (staff attach stages included, dead ones for 24 h); no customer minimum is promised. | (A) Fill the 12 MiB form pool: a further form stage is refused and a 20 MiB staff upload succeeds. (B) Customer stages plus form stages reach 20 MiB: a further form stage is refused and a 2 MiB staff upload succeeds. | Raise the form pool to the tenant cap; raise the 20 MiB share to the tenant cap. |
| C20 | Claims never arrive off the UI channel or through a change approval. | A workflow and an import each carrying `documentClaims` → refused, no version (mutation: drop the channel refusal in the gateway). A proposed change whose staged input carries `documentClaims` → refused at staging (`MODULE_CHANGE_APPROVAL_INPUT_INVALID`), no approval row. | Drop the channel refusal in the gateway; drop the extra-key check at `move-approval-service.ts` :690-701. |
| C21 | Edit-form removal needs attach authority. | Person who may update but not attach sends `files-remove` in an edit Save → whole Save refused, no retirement row, no other change saved. | Remove the `document_fields(…, 'upload')` check in `retire_document_link` (the edit path has no gateway check). |
| C22 | A removal names a link of this record, field and company only. | `files-remove` naming a link of another record, another field, or another company's record → refused (`FILES_REMOVE_GONE`), no retirement row. | Drop the record/field/company predicate from `retire_document_link`. |

Ordinary tests: retried stage with the same `retryKey` (one stage); a reused `retryKey`
with another `stage_kind` refused; per-uploader cap and tenant cap; expiry after 2 h with
an injected clock (no wall-clock sleeps; monotonic rule); expiry never touches a published
version; unstage frees allowance; edit-form claim plus removal in one update (slice 4; **replace the
only image in an edit form** (`maxCount 1`) is slice 4 too); a file over the per-person cap
gets `FILES_STAGE_TOO_BIG` and not the "too many files" sentence; staging for a new record id
retires the same person's older unclaimed stages on that surface (two 5 MB photos, reload, a
third file stages), and never another person's; until slice 4 a non-empty removals list is
refused; refused create re-renders the same `recordId`
and the submitted `files:*` inputs; the `staff-browser-journey` gains "create Equipment
type with two photos" and the abandon case; `customization-validation-literal.test.ts`
markup pins stay green.

## 8. Slices

1. **Kernel** (Critical): §5 items 1-6 and the core split; controls C1-C3, C5-C8, C12,
   C17-C19 at the SQL level; a non-empty removals list is refused (`FILES_REMOVE_NOT_YET`). *Test it yourself:* `node --import tsx --test test/postgres/document-form-staging.test.ts` (new file) against a local PostgreSQL.
2. **Write path**: the create/edit surface resolver; `mode=stage` and `mode=unstage`;
   `documentClaims` (and a refused, non-empty `documentRemovals`) through the gateway (digest, channel refusal, scanner
   policy on the invocation) into the accepted-mutation callback after RESET ROLE; refusal
   mapping; same-`recordId` re-render. Controls **C4, C11, C20** (they need the record
   writer). *Test it yourself:* create an Equipment type with two photos via curl
   (`mode=stage` twice, then the form POST with `files:` inputs) and see two files on the
   detail page; repeat the POST with one more `files:` input and the same key and read the
   refusal.
3. **Form tile**: FILES-DROPZONE-1's square tile enabled on create, staged state, per-tile
   refusals, two-at-a-time with 429 back-off; without JavaScript the create form shows "Add
   files after saving" and the detail page keeps the plain upload. (The "Save first" text
   was not found in `apps/web/src` on main by the read; the build checks whether
   FILES-DROPZONE-1 has landed and starts from what is there.) No silent-harm claim of its
   own: the controls live in slices 1-2; ordinary browser-journey tests. *Test it
   yourself:* the §1 scenario on desktop and phone width; then the abandon case.
4. **Remove** (Critical): §5 item 7, including the 0087 and 0119 reader rewrites and the
   reliance markers in the transition writer; `mode=detach` through the gateway;
   detail-page "x" with confirm; edit-form deferred removal; controls C9-C10, C13-C16, C21-C22; replace the only image;
   the `FILES_REMOVE_NOT_YET` refusal is deleted.
   *Test it yourself:* remove a photo from the detail page, see it disappear and the "add"
   tile come back; try removing an issued PDF, and a photo a guarded move used, and read
   the refusals.

Slices 1 and 4 touch Critical paths (`db/migrations/**`, RLS/grants); slice 4 also touches
the mount chain (D1) and the transition writer. Slices 2-3 can start against slice 1's
branch only after it merges (one trunk).

## 9. Owner questions (each with the recommended answer and the read's verdict)

- **Q1. Edit forms: attach on drop, or attach at Save?** → At Save (stage and claim), so
  Cancel means cancel and create and edit behave the same. The detail page keeps
  attach-on-drop. *Read: safe with Findings 2 and 7* — the claims are in the idempotency
  digest (§4.3) and removals run before claims (§4.3 step 2).
- **Q2. How long may a file wait in an unsaved form?** → 2 hours, then it expires and the
  person adds it again. (ADR-0078 says 24 hours for uploads; that stays for detail-page
  uploads.) *Read: safe.*
- **Q3. Staging allowance?** → Form stages get their own 20 MiB pool inside the unchanged
  40 MiB per business, and 10 MiB per person (form kinds only). Phone photos are 2-5 MB, so
  two to five photos waiting per person; slice 9 of FORMS-UX (downscale before upload)
  raises that in practice. Raise the pool only if real use hits it. *Read: unsafe as first
  written (two idle forms could block every upload and invoice PDF); safe with Finding 10*
  (§4.5). The per-person figure moved from 20 to 10 MiB so one person cannot fill the
  form pool alone; a file over it has its own sentence and a reload of a create form frees
  the person's old stages (§4.5).
- **Q4. Who may remove an attached file?** → Whoever may attach to that record type, through
  the detach operation in the gateway; never a file a committed move relied on (guard evidence or a consumed approval). A
  removal under a live move approval makes that approval stale, out loud. Every removal is recorded with who, when, which operation and which revision
  (the retirement row), and the bytes are kept under retention. *Read: unsafe as first
  written; safe with Findings 1 and 3* (§4.9), then corrected: the live-approval refusal
  could lock files for ever and was dropped (§10, confirming item 1).
- **Q5. Should a required files field block Save on create?** → No, not in this packet.
  ADR-0078 says requiredness is checked when a declared document task completes and that
  records may exist before attachments. The form shows "Required" as a hint only.
  *Read: safe; matches ADR-0078 lines 122-123.*
- **Q6. Can an issued PDF (invoice, quote) or evidence be removed?** → No. An issued PDF:
  generate a new one instead; the old one stays as issued evidence. A file a guarded move or
  a consumed move approval relied on stays on the record. "Signed" files are not checkable yet (no
  signature table); that refusal arrives with signatures. *Read: safe for issued PDFs;
  extended to guard and approval evidence (Finding 1); "signed" deferred (Finding 14).*
- **Q7. Where do removed files go?** → Out of sight in v1: not listed, not downloadable, not
  counted as guard evidence or in a new approval image, kept for retention and audit. A
  separately authorized "Removed files" view is later work (ADR-0078's archive view).
  *Read: safe once the 0087 and 0119 readers are covered (Finding 1)* — they are (§4.9);
  customer links read generated PDFs only (0116:142-151), which cannot be removed.

## 10. Design read amendments

Each finding of the read was checked against `origin/main` before it was applied; all
fourteen hold. File:line evidence is in the read; the confirming lines are cited in the
section changed.

| Finding | Verified at | Change |
|---|---|---|
| 1 Removal hides or undoes guard/approval evidence | 0087:6-24, interpreter :4500-4520; 0119:26-60, :157-167, `move-approval.ts` :174-178; occurrences exist for company records only (`record-creation-occurrences.ts` :67), hence markers, not occurrences | §4.9: refuse removal of a link with a reliance marker (guard read or consumed approval, written in the move's own transaction) or on a record with a live move approval (`FILES_REMOVE_EVIDENCE`); 0087 and 0119 readers exclude retired links, with why each is safe; C13-C15; D10 |
| 2 Claims outside the idempotency digest | `postgres-trust-service.ts` :236-240; gateway :1429-1433; `surface-runtime.ts` :2829-2831 | §4.3: claims and removals digested when present; "changed" test counts file inputs; C11; D6 |
| 3 Detach has no audit home or gateway path | 0044:76-84, 0048 trigger; `document-publication.ts` :44-72 | §4.9: retirement row is the audit record; `mode=detach` invokes the detach operation through the gateway; C16 |
| 4 Pre-claim re-scan cannot run | `document-scan-stage.ts` :31-66; `document-attachments.ts` :774 | §4.4: no re-scan; old-policy verdict → `FILES_STAGE_STALE`; policy version from the configured scanner on the trusted invocation, never the stage row; C6 extended |
| 5 "Record must not exist" fails open | 0060:43-61 | §4.4: `document_record_exists` probe (tenant + entity + id, ignores company and archive, raises on unknown entity); C12 |
| 6 "Stage survives reload" is false | `component-registry.ts` :2063 | Owner ruling: reload claim dropped (§2, §4.1); refused re-render keeps the submitted `recordId` and file inputs; no stage metadata read in v1 |
| 7 Replace on a full field refuses | 0060:563-568 | §4.3: removals first, then claims, one transaction; ordinary test "replace the only image" (slice 4, second amendment item 4) |
| 8 Wrong role for the claim grant | interpreter :1850, :2278-2305 (trusted calls after RESET ROLE in the same transaction), :12125-12160 | Owner ruling applied: claim (and markers) run after RESET ROLE, granted to `north_star_runtime`; no module-role grant; claims refused off the UI channel, under the sentinel and from import/workflow; an approval-staged change refuses any input key but `recordId`, `expectedRevision` and `patch` (`move-approval-service.ts` :690-701), and its apply (UI channel) rebuilds its input from those keys (:1158-1163); C20 |
| 9 Lock order differs from the kernel | 0060:520-534, :408, :433 | §4.3 step 1, §4.9: pointer, epoch, record row, advisory lock, then stages |
| 10 Idle form stages block uploads and PDFs | 0060:434-435 | Owner ruling: form pool 20 MiB of the 40; per-uploader cap (10 MiB) on form kinds only; `FILES_STAGING_FULL` sentence fixed; C19; D5 |
| 11 Controls that would not turn red; missing ones | 0048:6-7; 0060:535, :537-543, :581, :412-413 | C3, C5, C7 re-aimed; receipt-first order fixed (§4.3); `FILES_ALREADY_SAVED` dropped; C17-C18 added; `stage_kind` in the same-input tuple (§4.1); expiry-vs-published ordinary test |
| 12 Slices | `document-attachments.ts` :857-862 | §8: C4 moves to slice 2 with C11, C20; new create/edit surface resolver (§4.1); slice 3 states it has no silent-harm claim; slice 4 lists the 0087/0119 SQL and markers |
| 13 One-way doors not named | — | §6: D6-D10 added; module-role grant door not needed (Finding 8) |
| 14 Signature evidence; "remove files" sentence | no signature table in `db/migrations`; 0060:556-561 | §4.9 and Q6: signature refusal deferred; `FILES_STORE_FULL` sentence fixed |

Not verified (carried from the read): who owns the definer functions and whether that owner
bypasses RLS; `insertRecord` on a client-chosen `recordId` that already exists (the
`formCreate` probe makes the stage side safe either way); whether the transition writer's
evidence read and consume are reachable after RESET ROLE (§4.9 names the fallback). Slice 1
and slice 4 confirm each with a test.

### Second amendment (confirming read, AMEND AGAIN)

Each item was checked against the code before it was applied; none was rejected. Items 1 and
2 carry orchestrator rulings.

| Item | Verified at | Change |
|---|---|---|
| 1 Live-approval refusal can lock files for ever | 0119:262-267 (an APPROVED request is not declinable), :111-112 (trigger), :276 (`stale`), :380-382 (consume needs the current image); no later migration cancels or expires | Ruling: refusal dropped (§4.9). Consumed-approval and guard markers and D10 unchanged; a removal changes the image so a live approval goes stale out loud. C14 re-aimed to prove it, with two mutations |
| 2 Per-person cap | `documents.ts:14` (20 MiB blob max); 0060:342; reload orphans stages (§4.1, `component-registry.ts` :2063) | Ruling: (a) own sentence `FILES_STAGE_TOO_BIG` (§4.5, §4.7); (b) staging for a new record id retires that person's older unclaimed stages on the surface (§4.5); ordinary tests for both (§7); D11 states the constants |
| 3 Removal controls | note §4.9 (retire checks `document_fields(…, 'upload')`); edit form passes no detach gateway | C16 names both mutations; C21 (edit-form removal without attach authority refuses the whole Save); C22 (link of another record, field or company refused, no retirement row); retire's predicate stated (§4.9) |
| 4 Removals straddle slices | note §5 item 7 (slice 4) vs `apply_form_documents` (slice 1) | §4.3 step 2, §4.7, §8: until slice 4 a non-empty removals list is refused (`FILES_REMOVE_NOT_YET`), never ignored; "replace the only image" moved to slice 4 (§7, §8) |
| 5 Staging path citation | `surface-composition.ts` :3141-3152, `serving-gateways.ts` :387-397, `move-approval-service.ts` :690-701, interpreter :4222-4227, apply invocation `move-approval-service.ts` :1165 | §4.3 Channel rewritten; C20's third case aims at the apply invocation |
| 6 Lock mode; detach channel | 0060:58 (`FOR SHARE`); `move-approval.ts` :97 (`FOR UPDATE`); `document-publication.ts` :63 | §4.3 step 1 and §4.9 name `FOR SHARE` and why it still serializes; `mode=detach` stated UI-channel only |

Confirming items 7-15 were confirmed addressed by the read; item 7's width and item 15's
constants are now written down as D10 and D11 for the owner.

## 11. Orchestrator rulings for the build (2026-12-06)

Binding; the owner accepts the recommended answers.

- One-way doors **D2, D3, D4, D5, D7, D8, D11** take the answers written in §6. **D1, D6, D9,
  D10** belong to slices 2 and 4 and are not minted in slice 1 beyond what §5 items 1-6 need
  (slice 1 stores only `stage_kind` and raises only the `FILES_*` reasons its SQL owns).
- Owner questions **Q1-Q7** take the recommended answers written in §9.
- Check 3 ([FILES-STAGING-design-check3.md](../execution/reviews/FILES-STAGING-design-check3.md),
  BUILD) wording applied: (A) Q3 says a reload *of a create form* frees the person's old
  stages; (B) §4.3 Channel says the apply runs on the UI channel and is safe because its input
  is rebuilt from three keys, C20's third case is re-aimed at staging, §10 Finding 8 matches;
  (C) §4.9 names the field a removal is checked against; the blank line that cut C21-C22 out
  of the §7 table is gone.
- **Owed for slice 3** (check 3, A): an edit form keeps its record id across a reload, so its
  orphaned stages hold the person's allowance until they expire (2 h), and "Remove one, then
  add this one" (`FILES_FIELD_FULL`) is untrue for them. The slice 3 tile must re-show the
  person's own live stages for that record and field.
