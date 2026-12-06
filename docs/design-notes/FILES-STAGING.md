# Files in the create form: staging design note

Date: 2026-12-06. Design only; no product code. Packet `FILES-STAGING-DESIGN`, route C of
[FORMS-UX slice 8](FORMS-UX.md). Line numbers are hints from `origin/main` on this date;
re-check them on the build branch.

Read for this note: `apps/web/src/document-http.ts`,
`packages/postgres-provider/src/document-attachments.ts` (`acceptUpload` :610-794,
`withRecord` :837), `document-scan-stage.ts`, `document-publication.ts`,
`packages/canonical-model/src/documents.ts`, migrations `0044`, `0048`, `0060`
(the live `stage_document_upload`, `document_scan_stage`, `publish_document_upload`),
`0070` (`record_creations`), the create form (`component-registry.ts` :2063, pre-generated
`recordId`), the interpreter's create path (`module-runtime-interpreter.ts`
`executeMutationOnClient` :5214, `insertRecord` :5603), and ADR-0078 (§Storage and content
policy, §Record links, §Customize).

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
| Reload / back button | Stage survives; tiles re-render from the stage ids | Draft survives | Queue lost (or IndexedDB, fragile) |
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
  becomes at most one attachment, ever. That unique key is the double-claim guard.
- The create form already generates the new record's id before Save (hidden `recordId`).

What is missing: a stage for a record that does not exist yet, a way for the record write
to publish stages inside its own transaction, a per-uploader allowance, and removal.

## 4. The recommended design

### 4.1 Route and mode

- `POST /documents?mode=stage&surface=<create or edit surface>&field=<fieldId>&category=<id?>&record=<form recordId>&company=<id?>&fileName=…&retryKey=<uuid>`,
  body is the raw bytes, as `mode=upload` today. Same same-origin rule, same two-writes
  slot, same 30 s deadline, same byte bound while reading.
- It runs the upload pipeline up to and including the scan, then **stops before
  publication** and returns `201 {stageId, fileName, contentType, byteLength, fieldId}`.
  `stageId` is the scoped `upload_id`; it is not a secret (the uploader binding protects
  it) but it is opaque.
- `POST /documents?mode=unstage&stage=<stageId>` retires the uploader's own unclaimed stage
  at once (the tile's "x"), freeing allowance. Idempotent; unknown or foreign ids answer
  the same 404.
- There is **no byte read for a stage**. The tile previews from the browser's own copy
  (`FileReader` data URL; CSP note in FORMS-UX). After a server re-render (a refused Save
  without JavaScript, or a reload), a staged tile shows the file name, size and an image
  icon instead of a thumbnail. Fewer read paths, less to isolate.
- The record form carries one hidden input per staged file: `files:<fieldId>=<stageId>`.
  On an edit form it can also carry `files-remove:<fieldId>=<linkId>` (§4.9).

Stage kinds (one new column, `stage_kind`):

| Kind | Record at stage time | Published by |
|---|---|---|
| `attach` (today) | must exist | the same upload request (`publish_document_upload`) |
| `formCreate` | must **not** exist | the create write, at Save |
| `formEdit` | must exist | the update write, at Save |

### 4.2 Who may stage

Exactly who may attach to that record type today, checked at stage time from trusted
context and again at claim time:

- `northstar.documents:permission.view` and `…permission.upload`,
  the record type's `permission.document_attach_<type>`, and the semantic-operation
  boundary (all already folded into `platform.document_fields(scope, entity, 'upload')`).
- For `formCreate`, additionally the create operation of that surface must be admitted for
  this person (the server renders the tile only when the form admits create, and the stage
  call re-resolves the surface's create operation the same way `withRecord` resolves the
  record surface). Someone who cannot create the record type cannot fill staging for it.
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

In `executeMutationOnClient`, after `insertRecord` (create) or `updateRecord` (update), in
the same client and transaction that already holds the write fence:

```
SELECT platform.claim_form_uploads(scope, entity, record_id, claims jsonb,
                                   active_release, scan_policy_version)
```

`claim_form_uploads` (SECURITY DEFINER) for each claim, in `stageId` order:

1. Locks the stage row `FOR UPDATE` by *(tenant, environment, **principal from
   `document_identity()`**, upload_id)*. Not found, retired, expired, or another person's:
   refuse (one refusal for all four, so ids do not leak).
2. Requires `stage_kind` = `formCreate` for a create, `formEdit` for an update;
   `entity_id`, `field_id` equal to the claim; `record_id` equal to the record just
   written; `owner_scope` equal to the **stored** row's company (read by
   `document_record_revision` with `lock_row`, never from the request).
3. Calls the shared publication core (below) with the stored revision after the write.

The **shared publication core** is the body of today's `publish_document_upload` moved into
an internal function `platform.document_publish_stage(s, hash, policy, active_release,
stored_revision)`. `publish_document_upload` becomes a thin wrapper that locks its stage
and calls the core; `claim_form_uploads` does the same. One writer of
`document_versions`, `document_blobs` and `document_attachment_audit`; no parallel path.
The core keeps every existing check: field and category policy, fence and policy epoch,
clean verdict for the current scanner policy, stored-byte quota, field `maxCount` and
category counts (now counting only links that are not removed, §4.9), and the
`upload_id` uniqueness that makes a stage publishable once.

Any refusal raises, which aborts the whole operation: no record row, no attachment, and
the stages stay exactly as they were (the good ones are still claimable on the next
Save). This is the atomicity claim (control C4).

Audit: each published link writes its `document_attachment_audit` row with
`operation_id = <ns>:operation.document_attach_<type>`, as today; the create or update
operation writes its own trust audit. The attach operation is not invoked separately
through `PostgresDocumentPublication`, because a second operation would be a second
transaction; its authority is enforced in SQL by `document_fields(…, 'upload')`, which
already includes the boundary grant and the attach permission.

Why a `formCreate` stage cannot be claimed onto someone else's record: the claim requires
the exact pre-generated record id fixed at stage time (when no such record existed), the
uploader's own principal, and attach authority on the record now stored under that id in
the uploader's company. A different person's record cannot match all three.

Precondition the build must verify: a refused create re-renders the form with the
**submitted** `recordId`, not a fresh `randomUUID()` (`component-registry.ts` :2063 takes
`record?.recordId ?? randomUUID()`), together with the submitted `files:*` inputs.
Otherwise a retry after a validation error would point at a different id.

### 4.4 Scanner interplay

- The scan runs during the stage request, exactly as for `attach` (`scanStaged` or
  `scanStage` against the scanner pool), so the tile's check mark means "scanned clean".
  A rejected file is refused at the tile, never at Save.
- `document_scan_stage` today requires the record to exist. For `formCreate` it requires
  the record to be **absent** (or already claimed by this stage, for a replay); the
  uploader, fence and policy epoch binding stay as they are.
- At Save the claim requires a clean verdict for the **current** scanner policy version.
  If the scanner policy changed between upload and Save, the web layer re-scans the
  affected stages **before** opening the write transaction (same `scanStage` call; scanning
  is slow and external and must never run inside the write). Then the claim checks again
  inside the transaction.
- No scanner configured: the stage request answers 503 as uploads do today; the tile is
  shown disabled with the sentence in §4.7, and Save without files still works.

### 4.5 Expiry and allowance of unclaimed stages

- Expiry: `formCreate` and `formEdit` stages expire **2 hours** after staging (owner
  question Q2). `attach` stays at 24 hours. Expired stages are retired lazily by
  `retire_document_upload_staging(NULL)`, which every stage call already runs before its
  quota check; a retired stage keeps its metadata row and drops its bytes (no hard delete).
  No background job is needed for correctness; a sweep can be added if staged bytes linger
  in a quiet tenant.
- Allowance: the ADR-0078 cap of **40 MiB per tenant and environment** stays the outer
  bound. Add a per-uploader cap of **20 MiB** of live staged bytes (owner question Q3), so
  one person's abandoned form cannot block colleagues. Both are checked under the existing
  tenant documents advisory lock. A partial index on *(tenant, environment, principal_id)
  WHERE retired_at IS NULL* keeps the per-uploader sum cheap.
- A form never needs more than `maxCount` stages for one field: the stage call refuses
  once the uploader already holds `maxCount` live stages for that *(field, record id)*.

### 4.6 Retry and idempotency

- Stage: the tile reuses its own `retryKey` for retries; the stage id is derived from it, so
  a retried stage returns the same receipt and never stages the bytes twice. Different
  bytes under the same key are refused (`D0409`, existing rule). On 429 the tile waits for
  `retry-after` and retries; the grid stages at most two files at a time.
- Save: the create/update already carries an `idempotencyKey`. A replayed Save returns the
  first result and never re-claims. A claim that meets a stage already published **to the
  same record** returns that receipt (the core's existing "receipt exists for this
  upload id" branch). A stage already published to a **different** record is refused by
  the `upload_id` unique key (control C5).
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
| `FILES_STAGING_FULL` | 413 | Too many files are waiting to be saved across your business. Try again in a few minutes. |
| `FILES_SCAN_REJECTED` | 422 | This file did not pass the safety check and was not added. |
| `FILES_BUSY` | 429 | File transfers are busy. Trying again… (existing, retried automatically) |
| `FILES_STAGE_GONE` | 409 | One of your files is no longer waiting to be saved. Add it again, then save. (Expired, removed, unknown or not yours: one sentence.) |
| `FILES_STAGE_STALE` | 409 | The app or your access changed while you were filling in the form. Add the files again, then save. |
| `FILES_WRONG_COMPANY` | 409 | These files were added for a different company. Remove them and add them again. |
| `FILES_ALREADY_SAVED` | 409 | This file was already saved on another record. Add it again to attach it here too. |
| `FILES_STORE_FULL` | 413 | Your business's file storage is full. Remove files or ask your administrator. |
| `FILES_REMOVE_ISSUED` | 409 | An issued PDF can't be removed. Generate a new one if it is wrong. |
| `FILES_REMOVE_GONE` | 404 | This file is no longer attached. |

A refused Save keeps the typed values, puts the sentence under the failing tile, and adds
one line at the top: "Nothing was saved. Fix the file marked below, then save again."

### 4.8 Tenant and company isolation

- Tenant and environment: RLS on `document_upload_staging` (0044) plus every function
  keying on `document_identity()`; no change.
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
  RLS like its siblings, with the same immutability trigger. Versions, blobs and audit are
  untouched; bytes stay under ADR-0078 retention (purge stays the separate, approved
  retention flow). A retired link is never un-retired; "undo" is attaching the file again,
  which is a new link.
- `platform.retire_document_link(scope, entity, record_key, link, active_release)`
  (SECURITY DEFINER): locks the stored record, requires `document_fields(…, 'upload')`
  (the same authority as attaching, owner question Q4), refuses a link whose version has a
  `generated_source` (an issued PDF) or signature evidence, writes the retirement row and
  an audit row with `operation_id = <ns>:operation.document_detach_<type>`. Idempotent: a
  second call on the same link by anyone authorized returns the same receipt.
- Readers: `list_document_versions` and `read_document_version` skip retired links;
  the publication core's field and category counts exclude them, so removing frees the
  slot (replace = remove + add). The contact/customer-link readers that list publications
  exclude them too.
- Routes: on the **detail page**, `POST /documents?mode=detach&surface&record&company&link`
  retires at once (the tile's "x", with a confirm: "Remove Excavator.jpg from this
  record?"). In an **edit form**, the "x" on a saved file only marks it
  (`files-remove:<fieldId>=<linkId>`); the update write calls the same
  `retire_document_link` in its transaction, after the claims and before the counts are
  final, so "Cancel" really cancels.
- Compiler: the Documents binding gains `detachOperationId`, derived like
  `attachOperationId` (`documentDetachOperation(entityId)` beside
  `documentAttachOperation` in `canonical-model/src/documents.ts`). This is a canonical-id
  addition and touches the mount chain (one-way door D1).

## 5. Migration outline (number provisional; the orchestrator assigns)

`01xx_files_form_staging.sql`, Critical (`db/migrations/**`):

1. `ALTER TABLE platform.document_upload_staging ADD COLUMN stage_kind text NOT NULL
   DEFAULT 'attach' CHECK (stage_kind IN ('attach','formCreate','formEdit'))`; partial
   index on *(tenant_id, environment_id, principal_id) WHERE retired_at IS NULL*.
2. `DROP` + `CREATE platform.stage_document_upload(…, source jsonb DEFAULT NULL, kind text
   DEFAULT 'attach')`: record must exist for `attach`/`formEdit` and be absent for
   `formCreate`; `formCreate` also requires the create grant for the entity; `expires_at`
   2 h for form kinds; per-uploader cap; per-field live-stage cap. Re-grant as today.
3. `CREATE OR REPLACE platform.document_scan_stage`: the record-presence rule by kind.
4. New internal `platform.document_publish_stage(…)` (no grant); `publish_document_upload`
   rewritten as its wrapper (refuses non-`attach` stages); new
   `platform.claim_form_uploads(scope, entity, record_key, claims jsonb, active_release,
   policy)` granted to the role the record writer's transaction runs as
   (`north_star_runtime`; verify against `withModuleRuntimeRole`).
5. New `platform.unstage_document_upload(upload uuid)`: retires the caller's own live
   form stage.
6. `platform.document_link_retirements` + immutability trigger + RLS;
   `platform.retire_document_link(…)`; `CREATE OR REPLACE` of `list_document_versions`,
   `read_document_version`, the contact publication readers, and the count in the core,
   all excluding retired links.
7. Grants: revoke from PUBLIC, grant the serving entry points to `north_star_runtime`
   only, as 0048 does. RLS/grant SQL is Critical.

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
- **D5.** ADR-0078 amendment lines: form stages expire after 2 hours; a 20 MiB
  per-uploader staging cap inside the unchanged 40 MiB tenant cap. (Numbers, but they sit
  in an accepted ADR, so they are written there in the build PR.)

## 7. Test plan

Silent-harm claims each get one discriminating red control (`test/postgres/`); the rest are
ordinary tests.

| # | Claim | Test | Red control (mutation that must turn it red) |
|---|---|---|---|
| C1 | Another person in the same tenant and company cannot claim my stage. | User B creates a record naming A's stage id → refused, no record, A's stage intact. | Drop the `principal_id` predicate from the claim's stage lookup. |
| C2 | A stage for company X never attaches to a record in company Y. | Stage in X, create in Y with the stage id → `FILES_WRONG_COMPANY`, no row. | Compare `owner_scope` with the request's company instead of the stored row's. |
| C3 | Tenant isolation. | Tenant T2 session sees no T1 stage via any function; claim refused. | Disable RLS on staging in the test DB (policy dropped) → T2 lookup succeeds. |
| C4 | Save is atomic. | Create with one clean stage and one expired stage → no record row, no version, no audit, clean stage still live and claimable on retry. | Claim each file in its own transaction after the insert. |
| C5 | One stage becomes at most one attachment. | Two creates naming the same stage → exactly one version; the second refused `FILES_ALREADY_SAVED`. | Drop the `upload_id` unique key (or skip the existing-receipt branch's record check). |
| C6 | Only clean bytes attach. | Stage with a rejecting scanner, or with no verdict, then claim → refused, no version. | Skip the verdict check in the core. |
| C7 | No attach authority, no attachment. | Person with create but without `document_attach_<type>` sends a stage id → whole Save refused. | Remove the `document_fields(…, 'upload')` call from the claim. |
| C8 | Stale authority refuses. | Activate a release or bump the policy epoch between stage and Save → `FILES_STAGE_STALE`. | Drop the fence/epoch comparison in the core. |
| C9 | Removed files are gone from every read and free their slot. | Retire a link: list, read, preview and count exclude it; a new upload fits a full field; versions and bytes unchanged; audit row present. | Leave `read_document_version` unfiltered → retired link still downloads. |
| C10 | Issued PDFs cannot be removed. | Retire a generated link → `FILES_REMOVE_ISSUED`. | Drop the `generated_source` check. |

Ordinary tests: replayed Save with the same `idempotencyKey` (one record, one version per
file); retried stage with the same `retryKey` (one stage); per-uploader and tenant caps;
expiry after 2 h with an injected clock (no wall-clock sleeps; monotonic rule); unstage
frees allowance; `formCreate` stage refused when the record id already exists; edit-form
claim plus removal in one update; refused create re-renders the same `recordId` and
staged tiles; scanner-policy change triggers the pre-claim re-scan; the
`staff-browser-journey` gains "create Equipment type with two photos" and the abandon case;
`customization-validation-literal.test.ts` markup pins stay green.

## 8. Slices

1. **Kernel** (Critical): the migration of §5 items 1-5 and the core split; controls
   C1-C8 at the SQL level. *Test it yourself:* `node --import tsx --test test/postgres/document-form-staging.test.ts` (new file) against a local PostgreSQL.
2. **Write path**: `mode=stage` and `mode=unstage`; `documentClaims` on create and update
   through the gateway into `executeMutationOnClient`; the pre-claim re-scan; refusal
   mapping; same-`recordId` re-render. *Test it yourself:* create an Equipment type with
   two photos via curl (`mode=stage` twice, then the form POST with `files:` inputs) and
   see two files on the detail page.
3. **Form tile**: FILES-DROPZONE-1's square tile enabled on create (no more "Save first"),
   staged state, per-tile refusals, two-at-a-time with 429 back-off; without JavaScript the
   create form shows "Add files after saving" and the detail page keeps the plain upload.
   *Test it yourself:* the §1 scenario on desktop and phone width; then the abandon case.
4. **Remove**: §5 item 6; `mode=detach`; detail-page "x" with confirm; edit-form deferred
   removal; controls C9-C10. *Test it yourself:* remove a photo from the detail page, see
   it disappear and the "add" tile come back; try removing an issued PDF and read the
   refusal.

Slices 1 and 4 touch Critical paths (`db/migrations/**`, RLS/grants); slice 4 also touches
the mount chain (D1). Slices 2-3 can start against slice 1's branch only after it merges
(one trunk).

## 9. Owner questions (each with the recommended answer)

- **Q1. Edit forms: attach on drop, or attach at Save?** → At Save (stage and claim), so
  Cancel means cancel and create and edit behave the same. The detail page keeps
  attach-on-drop.
- **Q2. How long may a file wait in an unsaved form?** → 2 hours, then it expires and the
  person adds it again. (ADR-0078 says 24 hours for uploads; that stays for detail-page
  uploads.)
- **Q3. Staging allowance?** → 20 MiB per person inside the existing 40 MiB per business.
  Phone photos are 2-5 MB, so about five photos waiting per person; slice 9 of FORMS-UX
  (downscale before upload) raises that in practice. Raise the business cap only if real
  use hits it.
- **Q4. Who may remove an attached file?** → Whoever may attach to that record type.
  Every removal is audited with who and when, and the bytes are kept under retention.
- **Q5. Should a required files field block Save on create?** → No, not in this packet.
  ADR-0078 says requiredness is checked when a declared document task completes and that
  records may exist before attachments. The form shows "Required" as a hint only.
- **Q6. Can an issued PDF (invoice, quote) or a signed file be removed?** → No. Generate a
  new one instead; the old one stays as issued evidence.
- **Q7. Where do removed files go?** → Out of sight in v1: not listed, not downloadable,
  kept for retention and audit. A separately authorized "Removed files" view is later work
  (ADR-0078's archive view).
