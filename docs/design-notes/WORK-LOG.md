# WORK-LOG · A signed, append-only work log on any record

Design only (cloud lane, 2026-12-06). No product code, no migrations. Base `origin/main` `79fdcdac3` (the merge of
FILES-DROPZONE-1). Inputs: `X6-WORKERS.md` and the merged W1/W2/W5 code (`0123`, `0125`), the sibling designs
`TIME-CLOCK.md` (branch `packet/TIME-CLOCK-DESIGN`, amended after its Critical read) and `BOOKING-SLOT-UI.md`
(branch `packet/BOOKING-SLOT-UI-DESIGN`), the document substrate (`0044`, `0048`, `document-attachments.ts`), the
FILES-DROPZONE-1 drop zone, the Customize patch vocabulary (`packages/customization/src/patch.ts`,
`ai-draft-kinds.ts`) and the `bindRatePlan` precedent (`apply/billing-binding.ts`). Neither sibling design is on
`main`; where this note reuses their patterns it says so and does not depend on their code unless a slice says so.

**Owner rulings (binding, 2026-12-06).** Building blocks, not features. One generic Customize block, _a work log on
a record_, usable by any record type: repair orders, fabrication jobs, handyman calls, deliveries. Each business
decides its rules as declared settings: who may write, whether entries need a category such as Found / Did / Next.
Plain sentences. The AI drafter can propose it. The server stamps who and when. Nothing is edited or deleted: a
correction is a new entry that points at the old one. Customers never see the log unless a later, explicit act
shares something.

## 1. The problem in plain words

A rental business repairs its own and its customers' equipment. Its owner built a **Repair order** record type in
Customize (Open → In progress → Waiting for parts → Done → Invoiced). Today the only place for the technician's
story is a long-text "Notes" field (`longText`, `packages/canonical-model/src/logical-field.ts:14`) or a "Notes"
line table. Both are edited in place, through the record's revision, and carry no author and no time. A field
overwritten by the second technician loses the first one's text; a line table row can be retyped by anyone with
edit access, and its "date" column is whatever the client typed.

**Tuesday, repair order RO-1042 (a mini excavator with a hydraulic leak).**

- 09:14. Ana opens RO-1042 on her phone and taps **Add log entry**. She picks **Found**, types "Main boom cylinder
  seal leaking, rod scored about 4 cm.", adds two photos from the camera, and saves. The **Work log** on the page
  shows, newest first: "Found · Ana Ruiz · Tue 8 Dec, 09:14" with her text and two thumbnails.
- 11:02. Ben, on the workshop tablet signed in as himself, adds **Did**: "Removed cylinder, ordered seal kit
  SK-220 and a rod from the dealer." The tablet's dialog said "Adding as Ben Okafor" before he saved.
- 11:05. Ben adds **Next**: "Refit when parts arrive (dealer says Thursday)." The order moves to Waiting for parts.
- 11:30. Ana notices she wrote 4 cm; it was 4 mm. She taps **Correct** on her entry, changes the text, and gives the
  reason "Typo: mm, not cm". The log now shows her corrected text with "Corrected by Ana Ruiz, 11:30 · Typo: mm, not
  cm". **Show original** opens the 09:14 text, unchanged. Both photos still belong to the entry.
- 11:40. Ben's 11:05 entry was meant for RO-1043. He cannot correct it into another order; he taps **Withdraw** with
  the reason "Wrong order". The entry collapses to "Withdrawn by Ben Okafor, 11:40 · Wrong order" (its text stays
  under Show original) and he adds it again on RO-1043.
- 15:20. Carla, the workshop lead, reads the log before she calls the customer. She tells the customer "the seal kit
  arrives Thursday". The customer never sees the log itself.

The facts recorded per entry are: **who** (the person signed in, their name at that moment, and the worker their
sign-in was linked to), **which record**, **when** (server time, whole seconds), **what kind** (the business's
category, if it uses them), **the text**, **which photos**, and, for a correction or withdrawal, **which entry it
replaces and why**.

## 2. What exists and is reused

### 2.1 Is there already an activity, notes or comments facility? No.

A grep of `packages/`, `apps/` and `db/migrations` on `79fdcdac3` for `activity`, `note`, `comment` and `timeline`
finds:

| Hit                                                                                                                                                                                   | What it is                                                                                                       | Covers the work log?                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `packages/canonical-model/src/resource-timeline-schema.ts`, `resource-timeline.ts:18-25`, `packages/runtime/src/timeline-read.ts:42-48`, `semantic-query-gateway.ts:1351-1395`         | The resource **timeline** (dispatch board over booking intervals, X17)                                           | No. A calendar of intervals per resource, not a story per record. The name is taken; this note says "work log" everywhere   |
| `sales_order.notes`, `purchase_order.notes` (`packages/domain/src/sales/definition.ts:134`, `purchasing/definition.ts:194`, `app/immediate-edits.ts:59-60`)                          | A plain text field edited in place                                                                               | No. This is today's gap: no author, no time, overwritten                                                                    |
| `longText` logical field (`logical-field.ts:14, 94`; Customize `addField` guidance "longText is notes", `ai-draft-kinds.ts:205, 211`)                                                 | A multi-line text field                                                                                          | No, same gap. Stays right for a description that is meant to be edited                                                      |
| Trust change documents (`platform.trust_business_change_documents`, written e.g. at `0050_booking_commitments.sql:302`)                                                               | The system audit of every write, by invocation                                                                   | No. Machine audit, not authored narrative; not readable on a record page. Every work-log write **emits** one (§8)           |
| Customer link publications (`docs/design-notes/X14-CUSTOMER-LINKS.md`, "At the rental counter": "The customer sees that update without seeing the technician's notes")              | A dated, published customer update                                                                               | No, and must stay separate: X14 already assumes technician notes are not customer-visible (§7.5)                            |
| Clock-out note (TIME-CLOCK §4.1, `note text` 1-200, not on `main`)                                                                                                                    | A one-line remark on a time entry                                                                                | No. Bound to an interval. A later slice may offer "Add log entry" after Clock out (Q6)                                      |

Nothing on `main` stores an authored, server-stamped, append-only entry per record. The work log is new; it reuses
the substrates below.

### 2.2 Substrates on `main` this design reuses

| Need                     | What exists (file:line on `origin/main` `79fdcdac3`)                                                                                                                                                                                                                                                                       | Reuse                                                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who is signed in         | `platform.staff_accounts` with `display_name` 1-120 and `status` (`0045_staff_signin.sql:21-30`)                                                                                                                                                                                                                           | The author is the session principal; its `display_name` is snapshotted on the entry (door 5)                                                                |
| Their linked worker      | W1 `platform.staff_record_links`, append-only (`0123_staff_record_links.sql:3-26`); the locking resolver `platform.staff_linked_record()` resolves **the session principal only** and checks `staff_record_target` (`0123:97-111`)                                                                                         | The writer calls it once, in its transaction. A work log never needs another person's link: nobody writes as someone else                                   |
| Server time, test clock  | `north_star_internal.booking_now()` (`0050:121`), used with `greatest(...)` floors (`0050:390-392, 477`)                                                                                                                                                                                                                   | `worklog_now()`, same shape, injectable in tests                                                                                                            |
| Capability writer        | `north_star_internal.booking_apply(r, expected_fence, action, key, input, actor)` (`0050:398`); receipts compare actor, operation, input, release (`0050:247-256`, `0050:460-464`); the executor returns change document, domain event, invocation, outbox IDs (`packages/postgres-provider/src/booking-capability-executor.ts:344-349`) | `worklog_apply` copies this skeleton and its four trust rows, as TIME-CLOCK §8 does                                                                        |
| Archived records         | Module tables carry `archived_at`; live reads filter `archived_at IS NULL` (`packages/compiler/src/storage.ts:1014, 1204`; `0117_hosted_card_collection.sql:285`)                                                                                                                                                          | New entries refuse on an archived record (§7.4)                                                                                                             |
| Files on a record        | `platform.document_versions` keyed by `(entity_id, record_id, field_id, link_id)`, with `actor_id` and `record_revision` (`0044_document_attachments.sql:43-74`); publish counts versions per record and field against `maxCount` (`0048_document_attachment_authority.sql:199-204`); no remove route (FILES-DROPZONE-1 "Owed") | Photos are uploaded to a declared files field of the record and **cited** by the entry (§4.3). The upload path is unchanged                                 |
| Files-field limits       | `DocumentFieldDefinitionSchema.maxCount` 1-20; category `contentTypes`, `maxBytes` ≤ 20 MB, `visibility: z.literal('internal')` (`packages/canonical-model/src/schemas.ts:3309-3337`)                                                                                                                                      | Log photos are internal by construction. The 20-per-record cap is stated honestly (Q8)                                                                      |
| Upload authority         | Upload needs `DOCUMENT_PERMISSIONS.view` + `.upload` and `documentAttachPermission(entity)` under the operation boundary (`packages/postgres-provider/src/document-attachments.ts:641-644, 796-806`)                                                                                                                        | Writing an entry with photos needs those too; the preview says so (§5.1)                                                                                    |
| Drop zone                | FILES-DROPZONE-1: `apps/web/src/files-fields.ts` (grid, add tile, camera on touch, per-tile progress and errors, two uploads at a time)                                                                                                                                                                                   | The Add log entry dialog embeds the same block (L2, §6.2)                                                                                                   |
| Record-page Tasks        | `compositionValue` sources `literal`, `record`, `selected`, `input`, `step`, `generated` (`schemas.ts:826-847`); `compositionInput.type` is `text \| quantity \| instant \| reference` (`schemas.ts:928-932`); `multiline` input presentation (`schemas.ts:890`); `defaultFrom` (`schemas.ts:950-959`)                     | Add log entry, Correct and Withdraw are Tasks. Two input types are new (L2 files, L3 choice)                                                                |
| Tier, confirmation       | `confirmation: 'none' \| 'humanRequired'` (`schemas.ts:2839`), `tier: 'o0' \| 'o1'` (`schemas.ts:2849`; `apply/lifecycle.ts:196`)                                                                                                                                                                                          | Work-log operations: tier `o0`, confirmation `none`                                                                                                         |
| Customize writes a block | `bindRatePlan`: company-owned, Customize-built type only (`apply/billing-binding.ts:205-220`); records a composition, refuses duplicate IDs and the action limit, derives IDs from the recorded operation (`billing-binding.ts:507-553`)                                                                                     | `addWorkLog` follows it exactly                                                                                                                             |
| Patch registry, drafter  | `CUSTOMIZATION_PATCH_KINDS` (`patch.ts:645-693`); `DRAFTER_KINDS` and dated `DRAFTER_EXCEPTIONS`, e.g. `bindRatePlan` (`ai-draft-kinds.ts:414-418`)                                                                                                                                                                        | Two new kinds, excepted in slice 1, drafted in slice 4                                                                                                      |
| Contact role             | `north_star_contact` is the customer-facing role (9 mentions in `db/migrations`)                                                                                                                                                                                                                                           | Gets nothing from this design; a boot check asserts it (control W10)                                                                                       |
| No hard delete           | `AGENTS.md` §5 Gates                                                                                                                                                                                                                                                                                                       | Withdraw is an entry; photos are never removed                                                                                                              |

### 2.3 Patterns taken from the sibling designs (not on `main`)

| Pattern                                                                                                      | Source                              | Here                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| Platform capability, one SQL writer, receipts comparing four values, HUMAN actors only                       | TIME-CLOCK §4, §8                   | `worklog.entry/v1`, `worklog_apply` (§4, §8)                                                |
| Closed input key list so a client can never send a time or an author                                        | TIME-CLOCK §4.3, control C1         | Control W1                                                                                  |
| Buttons and results name the server-resolved person                                                          | TIME-CLOCK §6.1 (T7 `myName`)       | "Adding as Ben Okafor"; reuses T7's `myName` key if it has landed, else adds it (§6.1)      |
| Rules are declared settings in the release; no default in code; the compiler and the writer refuse without   | TIME-CLOCK §5.2, control C23        | The rules are part of the block member and of `setWorkLogRules` (§5)                        |
| Minted `custom_` permissions; publishing grants nothing; roles with every permission receive them            | BOOKING-SLOT-UI §3.1; TIME-CLOCK §5.1 | Write and correct permissions (§5.1)                                                       |
| A capability Task with no record `expectedRevision`                                                          | TIME-CLOCK §6.2 (pinning test)      | Work-log Tasks change no record field (§6.2)                                                |
| Refusals in plain sentences that return to the entry step                                                    | BOOKING-SLOT-UI T6                  | Text and photo refusals keep the dialog open with the inputs (§7)                           |
| Company-owned, Customize-built types only in v1                                                              | `bindRatePlan`; TIME-CLOCK Q10      | Same (Q10)                                                                                  |

## 3. Options compared

| Option                                                                                                                                       | For                                                                                                                                                                         | Against                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Customize-only:** a "Log" line table with a `longText`, a category choice, and author/time fields stamped at transition (X6 W3)         | No new storage; members exist today                                                                                                                                         | Lines are edited through the record: two technicians writing at once collide on the record revision; anyone with edit access can retype or delete a row; nothing stops a client-supplied date. Not append-only, so it fails the owner's ruling                    |
| **B. Show the trust audit as the log:** render change documents for the record as a timeline                                                 | Already written for every change                                                                                                                                            | It records what the system did, not what the technician found. No category, no free text, no photos. Reading trust rows on a record page widens a read grant over the audit                                                                                       |
| **C. A platform capability `worklog.entry/v1`: immutable entries written by one SQL writer, declared on any record type by one Customize member** (recommended) | Server time and identity. Immutable rows, corrections by pointer. Rules are declared settings enforced in SQL, so the assistant and API obey them. Generic. Follows the booking and time-clock pattern. Feeds a later customer publication by explicit copy | A new capability, one migration per slice and a reader floor (Critical set). Two new Task input types (L2, L3) and a timeline presentation (L1)                                                                                                                   |
| **D. Extend `time.entry/v1` with longer notes**                                                                                              | One capability fewer                                                                                                                                                         | A log entry is not an interval: a lead writes "customer called" without clocking in. It would make the work log depend on TIME-CLOCK and the calendar. The two blocks stay separate and may share a timeline later (Q5)                                         |

**Recommendation: C.** It is the only option where the author and the time cannot be wrong or rewritten: the
client cannot supply them, the row cannot be updated, and a correction is a visible new fact. Option A stays right
for an editable description field.

**Simpler than TIME-CLOCK by design.** A time entry needs revisions and heads because its interval changes (open,
then closed, then corrected). A log entry never changes after it is written, so there is no revision table and no
head table: each entry is one immutable row, and "current" is derived from one pointer with a unique index (§4.2).

## 4. The stored shape

One capability, `northstar.worklog:capability.entries`, binding version `worklog.entry/v1`. Platform schema, forced
RLS by tenant and environment, `REVOKE ALL FROM PUBLIC`, no direct grants. Only the SECURITY DEFINER writer and the
read functions touch the tables (the `0123` pattern).

### 4.1 Tables

**`platform.work_log_entries`** is append-only. A trigger refuses UPDATE, DELETE and TRUNCATE (as
`booking_history_immutable`, `0050:114-118`).

| Column                                                     | Meaning                                                                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenant_id, environment_id`                                | Scope (RLS)                                                                                                                                                   |
| `entry_id uuid`                                            | Primary key with scope                                                                                                                                        |
| `block_id text NOT NULL`                                   | The declaring `addWorkLog` block; its record type comes from it                                                                                               |
| `company_id uuid NOT NULL`                                 | The record's owning company, read under lock at write, frozen (door 4)                                                                                        |
| `entity_id text, record_id uuid` (NOT NULL)                | The record the entry is about                                                                                                                                 |
| `entry_no int NOT NULL`                                    | 1, 2, 3 … per `(block_id, record_id)`, assigned under the record's log lock (§4.2). Unique. Shown as "#7"; gives a stable order when two entries share a second |
| `kind text NOT NULL`                                       | `entry`, `correction` or `withdrawal`                                                                                                                         |
| `corrects_entry_id uuid NULL`                              | NULL for `entry`; NOT NULL for the other two. FK to an entry of the **same** `(block_id, record_id)` (composite FK, so a correction can never cross records)   |
| `category_id text NULL`                                    | A category the block's rules declare (§5.2); NULL when categories are off or optional and left empty. NULL for `withdrawal`                                     |
| `body text NULL`                                           | 1-4000 characters, plain text, newlines kept. NOT NULL for `entry` and `correction`; NULL for `withdrawal`                                                    |
| `reason text NULL`                                         | 1-200 characters. Required for `correction` and `withdrawal`                                                                                                  |
| `author_principal_id uuid NOT NULL`                        | The execution principal. FK to `platform.staff_accounts`                                                                                                      |
| `author_name text NOT NULL`                                | `staff_accounts.display_name` at write (door 5). A rename later does not rewrite history                                                                      |
| `worker_entity_id text NULL, worker_record_id uuid NULL`   | The worker linked to the author at write (`staff_linked_record()`), both or neither. NULL when unlinked and the block allows it (§7.1)                          |
| `recorded_at timestamptz NOT NULL`                         | Server instant, whole second (§4.4)                                                                                                                           |
| `release_id uuid, request_key uuid, invocation_id uuid`    | Pinned release, idempotency key, the trust invocation (FK, deferred, as the booking receipt)                                                                  |

**`platform.work_log_entry_photos`** is append-only: `(tenant, environment, entry_id, link_id, position)`. A unique
index on `(tenant_id, environment_id, link_id)` means one photo belongs to one entry, for ever (control W9b). A
correction may cite **new** photos only; the photos of the entry it corrects stay that entry's and are shown with
the current version (§6.3).

**`platform.work_log_records`** is one row per `(tenant, environment, block_id, record_id)`, created on first
write: `last_entry_no`, `last_recorded_at`. The writer locks it `FOR UPDATE` before it reads the record's entries.
It serializes one record's log, assigns `entry_no`, and carries the order floor of §4.4 (as
`booking_owner_cursors`, `0050:27-38`, and TIME-CLOCK's `time_clock_people`).

**`platform.work_log_receipts`** keys `(tenant, environment, request_key)` and stores `actor_id`, `operation_id`,
`input`, `release_id`, `entry_id` and `result`. Same four values: return the first result, write nothing. Any of them
different: refuse `workLog.requestKeyConflict` (control W12).

### 4.2 Corrections and withdrawals: one pointer, one rule

- An entry is **current** when no `correction` or `withdrawal` points at it. A partial unique index on
  `(tenant_id, environment_id, corrects_entry_id) WHERE corrects_entry_id IS NOT NULL` means **each entry is
  corrected at most once**, so the history of one story is a straight line, never a fork (control W3).
- A correction may target only a **current** entry of kind `entry` or `correction`. Correcting an entry that was
  already corrected refuses `workLog.alreadyCorrected`: "Ana Ruiz already corrected this entry at 11:30. Correct the
  newer version." A withdrawal ends the line: nothing may correct a withdrawal (`workLog.withdrawn`: "This entry was
  withdrawn by Ben Okafor at 11:40."). To say it again, add a new entry.
- The record's log lock (§4.1) makes the check and the insert one step; the unique index is the second guard.
- The read derives, per line, the **current version** and its **chain** (original, corrections, withdrawal). The
  timeline shows each line once (control W16).

### 4.3 Photos: record files, cited by the entry

- Photos are uploaded through the existing document path to **one files field of the record** that the block's
  rules name (§5.2). The field is a normal Customize files field (`addDocumentField`), images-only by category, so
  FILES-DROPZONE-1 renders it, the scanner screens it, and the quota and `maxCount` checks apply unchanged
  (`0048:192-204`).
- The entry then cites the uploaded `link_id`s. The writer checks, for each one, under the record's log lock:
  - the version is on **this tenant, environment, entity, record and the declared field** (control W9a);
  - its `actor_id` is the **author** (you cite your own uploads only);
  - it is not cited by any entry (the unique index, control W9b);
  - the count is at most the rules' `perEntry` (1-6).
  Any failure refuses `workLog.photoNotUsable`: "One photo can't be used: it was added by someone else, belongs to
  another record, or is already in an entry." and returns to the dialog with the text kept.
- Because uploads happen while the dialog is open, a cancelled dialog leaves uncited photos on the record's field.
  They are visible in the files block as ordinary record files and count toward its limit. The next time the same
  person opens Add log entry on that record, their uncited uploads on the log field are offered first: "You added 2
  photos that are not in an entry yet. Add them to this one?" Nothing is removed (there is no remove route).
- **Cap.** A files field holds at most 20 files per record (`schemas.ts:3315`), counted over every version ever
  published (`0048:201-203`). A long job can reach it. The dialog then says: "This Repair order already has 20 log
  photos, the most one record holds. Add the entry without photos." Raising the cap for log fields is its own item,
  `FILES-LOG-CAP` (Q8), because it changes the document substrate's count rule.

### 4.4 Rules the writer enforces

- **Server identity.** The author is the execution principal; there is no author key in any input. Only `HUMAN`
  execution principals write (`workLog.humanOnly`: "Only a person can add to the work log."), as TIME-CLOCK §7.10
  (the workflow channel is `AUTOMATION`).
- **Server time.** Closed input key lists (§8 step 4); any other key, including `recordedAt`, refuses
  `workLog.inputRefused` (control W1). `recorded_at := greatest(date_trunc('second', worklog_now()),
  last_recorded_at)` from the record's lock row, so entries on one record never appear out of order when the host
  clock steps back (control W14). Order within a second is `entry_no`.
- **Immutable.** No update or delete path exists for entries or photo citations.
- **Plain text.** `body` and `reason` are stored as given after trimming, with control characters other than
  newline refused (`workLog.textInvalid`). They are always rendered as text, never as HTML or markup (control W11).

## 5. Customize patch kinds

Both are change-set members with versioned hash domains; IDs are derived once at draft and recorded in choices, so
replay never re-derives them (the `bindRatePlan` precedent).

**Scope in v1:** a company-owned (`entityOwned`) record type built in Customize, with the same refusal
`bindRatePlan` uses (`billing-binding.ts:205-220`). One work log per record type (door 3). Nothing in the shape, the
Tasks or the sentences is repair-specific.

### 5.1 `addWorkLog`: the block

```ts
export const WorkLogRules = z.strictObject({
  categories: z
    .strictObject({
      required: z.boolean(), // every entry must pick one
      options: z
        .array(z.strictObject({ categoryId: id, label: z.string().min(1).max(24), retired: z.boolean() }))
        .min(1)
        .max(8), // "Found", "Did", "Next"
    })
    .nullable(), // null: no categories
  writers: z.enum(['permitted', 'permittedLinkedWorkers']), // who may add entries
  corrections: z.enum(['ownOnly', 'ownOrPermitted']), // who may correct or withdraw an entry
  photos: z.strictObject({ fieldId: id, perEntry: z.int().min(1).max(6) }).nullable(), // slice 3
});

export const WorkLogPatch = z.strictObject({
  kind: z.literal('addWorkLog'),
  entityId: id, // the record type
  blockId: id, // ns:worklog.<own>; permanent
  revision: id, // ns:revision.wl_<sha256(['worklog.block/v1', blockId, choices])>
  choices: z.strictObject({
    label: z.string().min(1).max(40), // "Work log": the section heading
    operationIds: z.strictObject({ add: id, correct: id.nullable() }), // correct: slice 2
    taskIds: z.strictObject({ add: id, correct: id.nullable(), withdraw: id.nullable() }),
    entries: z.strictObject({ queryId: id, readPermission: id }),
    permissions: z.strictObject({ write: id, correct: id.nullable() }),
    rules: WorkLogRules, // always explicit; there is no default in code
  }),
});
```

Apply mints:

- The capability requirement `northstar.worklog:capability.entries` v1, effect `recordMutation` (the `require(...)`
  call `bindRatePlan` makes at `billing-binding.ts:553`).
- The operations `<own>_log_add` and (slice 2) `<own>_log_correct`: effect `registeredCapabilityEffect`, tier `o0`,
  confirmation `none`, binding `{bindingVersion: 'worklog.entry/v1', operation: 'add' | 'correct', blockId}`.
  Withdraw is the correct operation with `withdraw: true` (§8).
- The read `<own>_work_log(recordId)` and its permission, and the write and correct permissions. Minted `custom_`
  permissions only: publishing grants nothing; roles that hold every permission receive them (BOOKING-SLOT rule).
  If TIME-CLOCK slice 1 has not already pinned it, **slice 1 starts with a test that a minted `custom_` permission
  can be granted to a non-owner role** (STOP (c) if it cannot).
- The **Add log entry** Task, the row Tasks **Correct** and **Withdraw** (slice 2), and the **Work log** section on
  `<own>_detail` (§6).
- The block's rules compile into the pinned release's capability configuration for this capability: one payload
  `worklog.rules/v1` per block. `worklog_apply` reads it through a projection of the pinned release (the
  `booking_projection` precedent, `0050:202, 427`). The compiler refuses a block without rules, and the writer
  refuses `workLog.rulesUndeclared` if a release reaches it without them (control W15).

Refusals:

- "A work log needs a company-owned record type you built."
- "Repair order already has a work log."
- "The Repair order page already shows 24 actions; a work log needs 1 more." (slice 2: "3 more")
- "Choose an images-only files field on Repair order for log photos." (a `photos.fieldId` that is not a files field
  of this type whose categories are all JPG/PNG)

Preview sentences (each states only what its slice does):

- "Adds to the Repair order page: Add log entry and a Work log, newest first."
- "Each entry is signed with the name of the person who adds it and the time it was saved. Entries are never edited
  or deleted."
- "New permissions: Add to Repair order work logs; See Repair order work logs. Roles with every permission receive
  them; no other role does."
- Categories: "Every entry is one of: Found, Did, Next." (required) or "An entry may be marked Found, Did or Next."
  (optional). None: "Entries have no category."
- `permittedLinkedWorkers`: "Only people whose sign-in is linked to a worker can add entries. Link sign-ins on the
  Staff page." `permitted`: "Anyone with the permission can add entries; the worker is shown when their sign-in is
  linked."
- Corrections (slice 2): "People can correct or withdraw their own entries." or "…their own entries; people with
  Correct Repair order work logs can also correct anyone's."
- Photos (slice 3): "Entries can carry up to 4 photos, stored in the Photos field. Adding photos also needs
  permission to attach files to Repair orders."
- Always: "Customers never see the work log."

### 5.2 `setWorkLogRules`: change a block's rules

```ts
export const WorkLogRulesPatch = z.strictObject({
  kind: z.literal('setWorkLogRules'),
  blockId: id,
  revision: id, // ns:revision.wlr_<sha256(['worklog.rules/v1', blockId, rules])>
  rules: WorkLogRules,
});
```

- Supersedes the block's rules in the next release; replayed in order. Only one active rules payload per block.
- **Categories are permanent IDs.** A label may change. An option is never removed: it is marked `retired`, stops
  being offered, and old entries keep showing its label. The compiler refuses a rules member that drops an existing
  `categoryId`: "Found is used by existing entries. Retire it instead." (door 7).
- Turning `required` on applies to new entries only; old entries without a category stay valid.
- Changing `photos.fieldId` applies to new entries; old citations keep pointing at their versions.
- Rules are **per block** (per record type), not tenant-wide: unlike TIME-CLOCK's overlap rule, nothing about one
  record's log constrains another's.

### 5.3 How the owner adds it

The record type's Customize screen gets one entry under "Add to this record type": **Work log**. The form asks four
plain questions, each with one sentence per answer:

1. "What is the section called?" (Work log)
2. "Do entries need a kind?" No · Optional · Required, with the options prefilled **Found, Did, Next** (editable, up
   to 8).
3. "Who can add entries?" Anyone given permission · Only people linked to a worker.
4. (slice 2) "Who can correct an entry?" Only its author · Its author or someone given permission.
5. (slice 3) "Allow photos?" No · Yes, up to N per entry, in field … (offers images-only files fields, or "Add a
   Photos field", which drafts `addDocumentField` + `addUploadCategory` in the same change set).

Saving drafts `addWorkLog` through the draft path `bindRatePlan` uses. A later change of answers drafts
`setWorkLogRules`. This is how slices 1-3 offer the block while the drafter is excepted.

### 5.4 Drafter

Slice 1 adds `addWorkLog` and `setWorkLogRules` to `DRAFTER_EXCEPTIONS`, dated, owned by slice 4, as `bindRatePlan`
is (`ai-draft-kinds.ts:414-418`). Slice 4 adds choice drafts (the model picks only offered IDs; every ID is derived):

- `addWorkLog: {entityId, label?, categories?: {required, labels[]}, writers?, corrections?, photos?: {fieldLabel,
  perEntry}}`. Guidance: "Let people keep a signed work log on a record type you built: each entry records who wrote
  it and when, can have a kind (such as Found, Did, Next) and photos, and is never edited or deleted. Use for repair
  orders, jobs, service calls, deliveries. One per record type. Customers never see it."
- `setWorkLogRules: {blockId, …same choices}`. Guidance: "Change who may add or correct work log entries, the kinds
  of entry, or photos. Kinds can be renamed or retired, never removed."

Eval cases: WL01 "Techs should write what they found, what they did and what's next on repair orders." →
`addWorkLog{categories:{required:true, labels:[Found, Did, Next]}}`. WL02 "Add a notes timeline to deliveries; anyone
can post." → `addWorkLog{categories:null, writers:'permitted'}`. WL03 "Only the lead can fix someone else's log
entry." → `setWorkLogRules{corrections:'ownOrPermitted'}` plus the sentence that the permission is granted to the
lead's role in Roles, not here. WL04 "Let customers see the repair log." → no member; answer: "The work log is never
shown to customers. Share an update with a customer link instead." WL05 "Let techs delete wrong log entries." → no
delete; answer: "Entries are never deleted. The author can withdraw one, with a reason."

## 6. Record page: Tasks and the timeline

### 6.1 Naming the author before saving

The Add log entry dialog states "Adding as {name}". `{name}` is the server-resolved display name of the session
principal, the value TIME-CLOCK's T7 introduces as `myName`. If TIME-CLOCK slice 1 is on `main`, the work log
reuses that key; otherwise slice 1 here adds a generic viewer value `{source:'viewer', field:'displayName'}` with
the same rule (resolved on the server, unavailable → no Task offered) and TIME-CLOCK reuses it. Whichever lands
first owns it; the second rebases (serialization, §11). The result sentence names the author from the writer's
result: "Ana Ruiz added an entry to RO-1042 at 09:14."

### 6.2 The Tasks

| Task                                  | Inputs                                                                                                 | Step bindings                                                                                                       | Offered when                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Add log entry**                     | Kind (L3 choice, required per rules; hidden when categories are off); Text (text, `multiline`, 1-4000, required); Photos (L2 files, slice 3) | `recordId` ← record; `arguments.categoryId`, `body`, `photoLinkIds` ← inputs                                        | the viewer holds the write permission; record not archived    |
| **Correct** (row Task, slice 2)       | Kind (prefilled from the row); Text (prefilled from the row); Reason (required); Photos (new only)    | `recordId` ← record; `arguments.entryId` ← selected row; inputs                                                     | the row's `canCorrect` column is `true`                       |
| **Withdraw** (row Task, slice 2)      | Reason (required)                                                                                      | `recordId` ← record; `arguments.entryId` ← selected row; `arguments.withdraw` ← literal `true`                      | the row's `canCorrect` column is `true`                       |

- **No record `expectedRevision`.** Adding to the log changes no record field, so two technicians writing at once
  never collide. The same gateway question TIME-CLOCK pins first (a capability step with no `expectedRevision`
  admitted end to end, `semantic-operation-gateway.ts:3177-3179`) is pinned first here unless TIME-CLOCK slice 1
  already has.
- **No stale check is needed on Correct**: the target is an immutable row, and "already corrected" is refused by the
  writer (§4.2) with a sentence and a refresh.
- **`canCorrect`** is computed by the read for the viewer: the row is current and not a withdrawal, and either the
  viewer is its author or `corrections = ownOrPermitted` and the viewer holds the correct permission in the row's
  company. The writer re-checks (control W5).
- **Prefill.** Correct's Text and Kind prefill from the selected row. `defaultFrom` today serves reference inputs
  only (`schemas.ts:945-959`); extending it to text and choice inputs with `{source:'selected', field}` is named
  composition work in slice 2 (TIME-CLOCK names the same extension for date-time inputs; one change serves both).
- **One tap less on a phone.** Add log entry has no review step: the dialog already shows the author and the text.

**New composition pieces (each generic, each an optional v6 key under a raised composition floor, ADR-0047 §7):**

| ID     | Piece                         | Shape                                                                                                                                                                                                                                                                         | Slice |
| ------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **L1** | Timeline presentation         | `compositionDataset.presentation?: {kind:'timeline', who, when, tag?, body, media?, marks?}`, each a column of the dataset's read. Renders one card per row (§6.3). Any record type, any read that returns those columns                                                     | 1     |
| **L2** | Files input                   | `compositionInput.type: 'files'` with `field: fieldReference` (a files field of the page's record). Renders the FILES-DROPZONE-1 block inside the Task dialog against the page's record; its value is the list of `link_id`s uploaded in this dialog plus offered uncited ones | 3     |
| **L3** | Choice input                  | `compositionInput.type: 'choice'` with `options: [{value, label}]` 1-8, rendered as a segmented control (≤ 4) or a select. Generic: any Task that asks one of a few fixed answers                                                                                          | 1     |

### 6.3 The timeline

The **Work log** section is a child dataset of `<own>_detail` over `<own>_work_log(recordId)`, presented with L1,
**newest first**, 20 entries per page with "Show older". Each card:

- **Header:** category chip (if any) · **author name** · "· worker name" when the linked worker's name differs ·
  time in the company's zone ("Tue 8 Dec, 09:14"; "Today, 11:02" on the same day) · "#7".
- **Body:** the current version's text, as text, newlines kept. Long text folds after 8 lines ("Show all").
- **Photos:** thumbnails of the photos cited by every version of the line, loaded through the existing
  `mode=preview` route; tap opens the image.
- **Marks:** "Corrected by Ana Ruiz, 11:30 · Typo: mm, not cm" with **Show original** (the chain, oldest first, each
  with author, time and reason); "Withdrawn by Ben Okafor, 11:40 · Wrong order" with the card collapsed and the text
  under Show original; "not linked to a worker" when the author had no linked worker.
- **Empty state:** "No entries yet. Add the first one: what you found, what you did, what's next." (the categories'
  labels, when declared).

The read returns those columns already formatted as text, so L1 needs no client clock and no client formatting
rules. Reads run under the record's company and read grant plus the minted read permission; a viewer without it
sees no section and no Tasks.

## 7. Edge cases

1. **Unlinked person.** Governed by `writers`.
   - `permitted` (recommended, Q2): the entry is written with `worker_*` NULL and shows "Carla Diaz · not linked to a
     worker". An office person can log "Customer called, approves the extra seal kit".
   - `permittedLinkedWorkers`: refuses `worker.notLinked`, "Carla Diaz's sign-in is not linked to a worker. Ask an
     owner to link it on the Staff page." No row is written (control W8).
   - A later unlink or relink never changes an existing entry: the worker is frozen at write (control W7). A
     deactivated account's entries keep its snapshotted name.
2. **Correction of someone else's entry.** Governed by `corrections`.
   - `ownOnly`: only the author may correct or withdraw. Anyone else gets `workLog.notYourEntry`: "Only Ana Ruiz can
     correct this entry."
   - `ownOrPermitted` (recommended, Q3): a holder of the correct permission in the entry's company may also correct
     it. The card then shows both people: "Corrected by Carla Diaz, 15:40 · Wrong part number", and Show original
     keeps Ana's text and name. The correction never takes on the original author's name.
   - Nobody can make an entry appear to be written by someone else, and nobody can remove the original.
3. **Archived record.** No hard delete (`AGENTS.md` §5). Add log entry refuses `workLog.recordArchived`: "This
   Repair order is archived. Its work log can be read and corrected, not added to." Correct and Withdraw still work
   (fixing the record of what happened is not new work), and the log stays readable (Q4). The record row is read
   `FOR SHARE` at write.
4. **Two companies.** `company_id` is the record's, frozen at write (door 4). The write, read and correct
   permissions are checked in the record's company. Company A's lead never sees company B's log (control W6). A
   person who works for both writes on each record under that record's company. Photos must be on the same record
   (control W9a), so a company B photo can never appear in a company A entry.
5. **Customer visibility: never by default.** The read functions are granted to `north_star_runtime` only;
   `north_star_contact` gets nothing, and a boot check asserts it (control W10). Log photos sit in an `internal`
   category (`schemas.ts:3335`). No customer link purpose (X14 View, Submit files, Decide, Sign) reads the log. If a
   business wants to tell the customer something, a person writes it into an X14 published update; the log is never
   the publication (door 6, Q7).
6. **Replay and double tap.** The same request key with the same actor, operation, input and release returns the
   stored entry; nothing is written twice (control W12). A different value with the same key refuses.
7. **Two people correcting the same entry at once.** The record's log lock serializes them; the second gets
   `workLog.alreadyCorrected` naming the first. The unique index is the backstop (control W3).
8. **Retired category.** Not offered in Add log entry; still shown on old entries; a Correct prefilled with a retired
   category must choose a live one when categories are required ("Found is no longer used. Choose a kind.").
9. **Very long text, pasted HTML.** 4000 characters at most (`workLog.textTooLong`: "Keep an entry under 4,000
   characters, or add a second entry."). Pasted `<script>` shows as those characters (control W11).
10. **Assistant, API and workflows.** Same operations, same SQL checks. A workflow cannot write (`humanOnly`). The
    assistant writes only as the signed-in person, through the same Task, after the person confirms the text. "Log
    for Ben" by someone else is not an operation (door 5).
11. **Record type retired, block removed.** Removal of a block is out of v1. A later member would stop offering Add
    log entry and keep the log readable. Entries keep `block_id` and `release_id`.
12. **The record changes state.** The log has no state rule in v1: entries can be added in every state (a note after
    Done is normal: "Customer reports the leak is back"). A per-state limit is possible later with the
    `limitTimeClockStates` pattern (Q9).

Refusal codes registered in `message-catalog.ts`, each with one sentence naming the person or the record:
`workLog.humanOnly`, `workLog.inputRefused`, `workLog.requestKeyConflict`, `workLog.rulesUndeclared`,
`workLog.recordArchived`, `workLog.categoryRequired`, `workLog.categoryUnknown`, `workLog.textInvalid`,
`workLog.textTooLong`, `workLog.reasonRequired`, `worker.notLinked` (shared with TIME-CLOCK), `workLog.notYourEntry`,
`workLog.alreadyCorrected`, `workLog.withdrawn`, `workLog.notThisRecord`, `workLog.photoNotUsable`,
`workLog.tooManyPhotos`. Text, category and photo refusals are marked to return to the entry step (BOOKING-SLOT-UI
T6) once T6 is on `main`.

## 8. The writer, `worklog_apply`

`north_star_internal.worklog_apply(r, expected_fence, action, key, input, actor)`: SECURITY DEFINER, READ
COMMITTED, `SET timezone='UTC'`, behind a platform wrapper granted to `north_star_runtime` only, as `booking_apply`
(`0050:398`). Order:

1. Check the principal against the actor and request. Refuse a non-`HUMAN` execution principal.
2. Hold the release pointer `FOR SHARE` at the fence.
3. Read the operation from the pinned catalog; it must carry `worklog.entry/v1`. Read the block's rules payload; none
   refuses `rulesUndeclared`.
4. Check the input against the closed key list: add `{recordId, categoryId?, body, photoLinkIds?}`; correct
   `{recordId, entryId, categoryId?, body, reason, photoLinkIds?}`; withdraw `{recordId, entryId, withdraw: true,
   reason}`. Anything else refuses `inputRefused`.
5. Look up the receipt (same four values: return it; different: `requestKeyConflict`).
6. Read the record row `FOR SHARE`: it exists, is of the block's entity, and is in the operation's company; read the
   company. **Add only:** refuse an archived record.
7. Resolve the author: principal and `display_name` from `staff_accounts` (`FOR SHARE`, status `active`); worker from
   `staff_linked_record()`. Under `permittedLinkedWorkers`, no worker refuses `worker.notLinked`.
8. Validate category (declared, not retired; required per rules), body and reason.
9. Lock `work_log_records` `FOR UPDATE` (insert-then-lock on first use).
10. **Correct / withdraw:** the target exists with the same `block_id` and `record_id` (else `notThisRecord`,
    control W4), is current (else `alreadyCorrected` / `withdrawn`), and the correction rule allows the actor (else
    `notYourEntry`, control W5).
11. **Photos:** each `link_id` per §4.3, under the same lock.
12. `recorded_at := greatest(date_trunc('second', worklog_now()), last_recorded_at)`; `entry_no := last_entry_no + 1`.
13. Insert the entry and its photo citations, update the lock row, emit the four trust rows (change document, domain
    event, invocation, outbox), write the receipt.

The gateway checks the operation's minted permission as for every operation; the writer re-checks only what the
gateway cannot see (the correction rule, the record's company, photo ownership).

## 9. Migrations (provisional; the orchestrator assigns at integration)

`main` ends at `0127`. BOOKING-SLOT-UI holds provisional `0133`/`0134`, TIME-CLOCK `0135`-`0140`. These are
placeholders, renumbered by `scripts/renumber-migrations.mjs`. Each slice that changes `worklog_apply` replaces its
whole body (house pattern `0126_booking_exact_sets.sql:2`), so the slices run in order.

| Provisional                    | Slice | Content                                                                                                                                                                                                                                                                                       |
| ------------------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0141_work_log.sql`            | 1     | `work_log_entries`, `work_log_records`, `work_log_receipts`; RLS; append-only trigger; `entry_no` unique; `worklog_now()`; `worklog_apply` for `add`; read `work_log_for_record`. Execute to `north_star_runtime` only. Boot check: serving, workflow and contact roles hold no privilege on the tables or reads |
| `0142_work_log_corrections.sql`| 2     | `correct` and `withdraw`; the composite FK and the partial unique index on `corrects_entry_id`; `canCorrect` read column                                                                                                                                                                      |
| `0143_work_log_photos.sql`     | 3     | `work_log_entry_photos` with the unique `link_id` index; photo checks; the uncited-uploads read                                                                                                                                                                                              |

Reader floors: a **capability floor** for `worklog.entry/v1` (an older executor refuses a declaring release,
ADR-0074) and the **composition floor** for L1-L3. Each key is optional and additive. Pre-tenant (ADR-0066), a
refused storage change re-baselines.

## 10. One-way doors (owner accepts recommendations)

1. **Author and time are the server's.** No input carries an author or a time; there is no backdating. Text may say
   "found at 08:00". Recommend yes.
2. **Entries are immutable.** A correction or withdrawal is a new entry pointing at the old one; each entry is
   corrected at most once; nothing is deleted, photos included. Recommend yes.
3. **Capability ID `northstar.worklog:capability.entries`, binding `worklog.entry/v1`, one block per record type,
   and its `blockId`, are permanent.** Recommend accepting.
4. **The entry's company is the record's company, frozen at write.** Recommend yes.
5. **The author is the execution principal, with their display name and linked worker snapshotted at write.** No
   one writes as someone else. Recommend yes.
6. **The work log is staff-only. Customers never see it**; sharing is a person copying words into an X14 published
   update, never a switch on the log. Recommend yes.
7. **Category IDs are permanent; options are retired, never removed.** Recommend yes.
8. **Entry text is plain text, at most 4000 characters, always shown as text.** Recommend yes.
9. **Photos are record files on a declared images-only files field, cited by exactly one entry, uploaded by its
   author.** Recommend yes.
10. **Rules are always declared in the release (in the block member); there is no default in code.** The Customize
    form and the drafter propose values, shown in the preview. Recommend yes.

## 11. Owner questions (each has a recommendation; nothing waits)

- **Q1** Categories offered by default in the Customize form: Found · Did · Next, **optional**. Recommend.
- **Q2** Default `writers`: `permitted` (office staff can log too; the worker is shown when linked). Recommend.
- **Q3** Default `corrections`: `ownOrPermitted` (a lead can fix a wrong part number; both names stay visible).
  Recommend.
- **Q4** Archived record: no new entries; corrections and withdrawals allowed. Recommend.
- **Q5** Show TIME-CLOCK events ("Ana clocked in, 08:02") in the same timeline? Recommend not in v1; a later L1
  extension can merge two reads by time.
- **Q6** Offer "Add log entry" right after Clock out? Recommend later, once both blocks are on `main`.
- **Q7** A "share this entry with the customer" button? Recommend no; use an X14 published update (door 6).
- **Q8** Photo cap of 20 per record per field (`schemas.ts:3315`, counted over all versions)? Recommend accepting it
  in v1 with the plain sentence of §4.3, and filing `FILES-LOG-CAP` to count per entry for log fields.
- **Q9** Limit writing to some states? Recommend no in v1 (a note after Done is normal); possible later as a
  `limitWorkLogStates` member on the `limitBookingStates` pattern.
- **Q10** First-party record types (for example a first-party delivery)? Recommend not in v1, as `bindRatePlan` and
  TIME-CLOCK Q10.
- **Q11** An edit window ("fix a typo within 5 minutes, in place")? Recommend no: Correct is one tap and keeps the
  original, which is the point.

## 12. Test plan

**Silent-harm controls** (`test/evidence/WORK-LOG-S<n>.expected-red.json`). Each names a mutation and the assertion
that turns red for the right reason. Concurrency controls use two database connections held at a known point.

| #   | Claim                                                         | Mutation → red                                                                                                                                                          | Slice |
| --- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W1  | Author and time are the server's                              | Remove the closed key list → an add with `recordedAt: '2026-12-01T08:00Z'` or `authorPrincipalId: <Ana>` is accepted (assert `inputRefused`); second assertion: the stored instant equals the injected clock and the author equals the session principal | 1     |
| W2  | Entries are append-only                                       | Drop the trigger → as the table owner, UPDATE of `body` succeeds                                                                                                         | 1     |
| W6  | Company boundary on reads                                     | Remove the company filter in `work_log_for_record` → company A's lead reads company B's entries                                                                          | 1     |
| W7  | The worker is the author's own link, frozen                   | Resolve the worker on read → after Ben is relinked, his old entry shows the new worker                                                                                   | 1     |
| W8  | Linked-only blocks write nothing for an unlinked person       | Skip the `writers` check → an entry with NULL worker is written under `permittedLinkedWorkers`                                                                          | 1     |
| W10 | Customers never reach the log                                 | Grant EXECUTE on the read to `north_star_contact` → the boot check passes (assert it fails); a contact session's read returns rows                                       | 1     |
| W11 | Text is shown as text                                         | Render `body` as HTML → an entry `<img src=x onerror=…>` produces an element (assert the card's text content equals the input and no element is created)                 | 1     |
| W12 | Replay returns the first entry; a reused key never crosses    | Remove the receipt lookup → a replay writes a second entry; compare only the key → Ben's replay of Ana's key returns Ana's result                                       | 1     |
| W13 | Archived record refuses new entries                           | Drop the archived predicate → an entry is added to an archived order                                                                                                     | 1     |
| W14 | Order never inverts                                           | Remove `greatest` with a test clock stepping back 2 s → entry #8 shows an earlier time than #7                                                                           | 1     |
| W15 | No rules, no log                                              | Fall back to coded defaults → a release without a rules payload writes an entry                                                                                          | 1     |
| W17 | Only a person writes                                          | Drop the HUMAN check → a workflow (`AUTOMATION`) adds an entry                                                                                                           | 1     |
| W3  | One correction per entry, even concurrently                   | Drop the lock row and the unique index → two connections paused after the "is current" read both commit; the line forks into two current versions                       | 2     |
| W4  | A correction stays on its record and block                    | Drop the composite FK and the `record_id`/`block_id` check → a correction on RO-1042 replaces an entry of RO-1043 (another company's)                                    | 2     |
| W5  | Others' entries need the correct permission (or `ownOnly`)    | Skip the correction rule → Ben corrects Ana's entry under `ownOnly`, and without the permission under `ownOrPermitted`                                                  | 2     |
| W16 | Each line shows once, at its current version                  | Read all rows as current → a corrected entry appears twice (assert the card count and the shown text)                                                                     | 2     |
| W9a | A cited photo is on this record and field, by the author      | Drop the record/field/actor check → Ben cites a photo from a company B record (or Ana's upload) and it renders in company A's timeline                                  | 3     |
| W9b | One photo belongs to one entry                                | Drop the unique `link_id` index and the check → two entries cite the same photo                                                                                         | 3     |

**Ordinary tests:** the pinning tests first in slice 1 unless TIME-CLOCK has pinned them (minted `custom_`
permission grantable to a non-owner role; a capability step with no record `expectedRevision` admitted end to end);
parse, apply and compile round trips for both members, with golden output and replay byte-equality; every preview
and refusal sentence; the compiler refusing a block without rules and a rules member that drops a category; L1 card
rendering at 390 px and 1280 px (newest first, fold, Show original, withdrawn collapse, empty state); L3 choice
offered only with categories; L2 offers the author's uncited uploads and states the cap; drafter coverage and
WL01-WL05; `rental-customize-discovery.test.ts` gains "Repair order keeps a signed work log", flipping to accepted
in slice 1.

## 13. Slices (in order; each replaces `worklog_apply`)

| Slice                         | Deliverable                                                                                                                                                                                                                | Depends on                                                                                                     | Test it yourself (≤ 10 min)                                                                                                                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 **Add and see** (Critical)  | Pinning tests; `0141`; `worklog_apply` add; `addWorkLog` (categories, writers; `correct` and `photos` null) with the Customize form; L1 timeline, L3 choice, the "Adding as" viewer name; refusal sentences; drafter exceptions; W1, W2, W6-W8, W10-W15, W17 | BOOKING-SLOT-UI slice 1 on `main` (composition floor). Not in parallel with a TIME-CLOCK slice that edits the composition schema (STOP (b)) | In Customize add a Work log to Repair order with Found/Did/Next required; publish. As Ana add "Found: seal leaking"; the card shows her name, the time and Found. As Ben on another device add "Did". Try saving with no kind: the sentence. Sign in as a contact: no log anywhere |
| 2 **Correct and withdraw**    | `0142`; correct and withdraw operations and row Tasks; `corrections` rule and the correct permission; Show original; `canCorrect`; `defaultFrom` for text and choice; `setWorkLogRules`; W3-W5, W16                         | 1                                                                                                              | Ana corrects 4 cm → 4 mm with a reason: one card, "Corrected", Show original has the old text. Ben withdraws his entry: collapsed with the reason. Ben tries to correct Ana's entry under `ownOnly`: refused, naming Ana. Carla (permission) corrects it under `ownOrPermitted`: both names show |
| 3 **Photos**                  | `0143`; L2 files input (FILES-DROPZONE-1 block in the dialog); citation checks; uncited-uploads offer; cap sentence; the Customize photos question (and "Add a Photos field"); W9a, W9b                                       | 2; FILES-DROPZONE-1 (on `main`)                                                                               | Turn photos on (4 per entry). Add "Found" with two camera photos: thumbnails on the card and in the Photos block. Cancel a dialog after one upload, reopen: it is offered. Correct the entry: its photos stay                                       |
| 4 **The drafter proposes it** | Choice drafts for both members, guidance, WL01-WL05 evals; exceptions removed                                                                                                                                             | 3                                                                                                              | Ask the assistant "techs should log what they found, did and what's next on repair orders": the draft shows the preview sentences; "let customers see it" gets the plain refusal                                                                  |

Slices 1-3 serialize because each replaces `worklog_apply`. Slice 1 and TIME-CLOCK slice 1 both raise the
composition floor and both may add the viewer-name value (§6.1); whichever starts second rebases on the first.
Separate item, not in this chain: `FILES-LOG-CAP` (Q8).

## 14. Not verified (cloud lane)

- That a minted `custom_` permission is grantable to a non-owner role, and that a capability step with no record
  `expectedRevision` is admitted end to end (both pinned first, shared with TIME-CLOCK).
- That a child dataset can call a platform read function with no relation to the record (TIME-CLOCK §15 has the
  same item).
- That the FILES-DROPZONE-1 client can run inside a Task dialog unchanged (L2 assumes it; `files-fields.ts` is 148
  lines and self-contained).
- Every role granted anything on module data (only `db/migrations` was grepped for `north_star_contact`).
- No screen walkthrough.
