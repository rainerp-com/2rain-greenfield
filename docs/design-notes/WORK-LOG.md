# WORK-LOG · A work log on any record: who wrote it, and when

Design only (cloud lane, 2026-12-06). No product code, no migrations. Base `origin/main` `79fdcdac3` (the merge of
FILES-DROPZONE-1). **Amended 2026-12-06** after the design read `docs/execution/reviews/WORK-LOG-design-read.md`
(BUILD WITH AMENDMENTS, items 1-26): every item is folded in below and answered by number in the packet record
`docs/execution/packets/WORK-LOG-DESIGN.md`. Inputs: `X6-WORKERS.md` and the merged W1/W2/W5 code (`0123`, `0125`),
the sibling designs `TIME-CLOCK.md` (branch `packet/TIME-CLOCK-DESIGN`, confirm read `c780ce4c3`) and
`BOOKING-SLOT-UI.md` (built on `packet/BOOKING-SLOT-UI-1`, under review; migration `0128`, reader rungs 89 and 90),
the document substrate (`0044`, `0048`, `document-attachments.ts`), FILES-DROPZONE-1 and the file-staging design
(`packet/FILES-STAGING-DESIGN`, built on `packet/FILES-STAGING-1`), the staff discussion (`0063`, `0066`, ADR-0088),
the Customize patch vocabulary (`packages/customization/src/patch.ts`, `ai-draft-kinds.ts`) and the `bindRatePlan`
precedent (`apply/billing-binding.ts`). Neither sibling design is on `main`; where this note reuses their patterns it
says so and does not depend on their code unless a slice says so.

**Owner rulings (binding, 2026-12-06).** Building blocks, not features. One generic Customize block, _a work log on
a record_, usable by any record type: repair orders, fabrication jobs, handyman calls, deliveries. Technicians record
what they found and what they did. Each business decides its rules as declared settings: who may write, whether
entries need a category such as Found / Did / Next. Plain sentences. The AI drafter can propose it. The server stamps
who and when. **Nothing is edited in place or deleted**: a correction is a new entry that points at the old one, and
the old one stays. **Customers never see the log** unless the business chooses, by an explicit later act that shares
something. **The assistant never writes under a person's name without that person confirming.** The word "signed"
is not used: nobody performs a signing act here (amendment 19); an entry records who wrote it and when.

**Orchestrator rulings (owner accepts recommendations).** Where the design read offered options, this note takes its
recommended or safest option and marks it _orchestrator ruling (owner accepts recommendations)_. Section 10 lists
every one-way door with a plain-words recommendation.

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
  reason "Typo: mm, not cm". The card now reads "Found · Ana Ruiz · Tue 8 Dec, 11:30" over her corrected text, with
  the mark "Corrects Ana Ruiz's entry of 09:14 · Typo: mm, not cm". **Show original** opens the 09:14 text,
  unchanged. Both photos still belong to the line.
- 11:40. Ben's 11:05 entry was meant for RO-1043. He cannot correct it into another order; he taps **Withdraw** with
  the reason "Wrong order". The entry collapses to "Withdrawn by Ben Okafor, 11:40 · Wrong order" (its text stays
  under Show original) and he adds it again on RO-1043.
- 15:20. Carla, the workshop lead, reads the log before she calls the customer. She tells the customer "the seal kit
  arrives Thursday". The customer never sees the log itself.
- 15:40. Carla fixes a wrong part number in Ben's 11:02 entry. The card now reads "Did · **Carla Diaz** · Tue 8
  Dec, 15:40" over her words, with the mark "Corrects Ben Okafor's entry of 11:02 · Wrong part number". Ben's name
  never sits over Carla's sentence, and Carla's name never sits over Ben's (amendment 2).

The facts recorded per entry are: **who** (the person signed in, their name at that moment, and the worker their
sign-in was linked to), **which record**, **when** (the server's time, whole seconds, with the company's time zone
at that moment), **what kind** (the business's category and its label as written at that moment, if it uses them),
**how it was entered** (by the person, or through the assistant after the person confirmed), **the text**, **which
photos**, and, for a correction or withdrawal, **which entry it replaces and why**.

## 2. What exists and is reused

### 2.1 Is there already an activity, notes, comments or discussion facility?

Notes and timelines: **no**. A staff discussion on a record: **yes, in part** — the first draft of this note missed
it because its search words (`activity`, `note`, `comment`, `timeline`) cannot match `discussion` (amendment 9). A
grep of `packages/`, `apps/` and `db/migrations` on `79fdcdac3` for `activity`, `note`, `comment`, `timeline`,
`discussion`, `thread`, `message` and `inbox` finds:

| Hit | What it is | Covers the work log? |
| --- | --- | --- |
| `packages/canonical-model/src/resource-timeline-schema.ts`, `resource-timeline.ts:18-25`, `packages/runtime/src/timeline-read.ts:42-48`, `semantic-query-gateway.ts:1351-1395` | The resource **timeline** (dispatch board over booking intervals, X17) | No. A calendar of intervals per resource, not a story per record. The name is taken; this note says "work log" everywhere |
| `sales_order.notes`, `purchase_order.notes` (`packages/domain/src/sales/definition.ts:134`, `purchasing/definition.ts:194`, `app/immediate-edits.ts:59-60`) | A plain text field edited in place | No. This is today's gap: no author, no time, overwritten |
| `longText` logical field (`logical-field.ts:14, 94`; Customize `addField` guidance "longText is notes", `ai-draft-kinds.ts:205, 211`) | A multi-line text field | No, same gap. Stays right for a description that is meant to be edited |
| Trust change documents (`platform.trust_business_change_documents`, written e.g. at `0050_booking_commitments.sql:302`) | The system audit of every write, by invocation | No. Machine audit, not authored narrative; not readable on a record page. Every work-log write **emits** one (§8) |
| Customer link publications (`docs/design-notes/X14-CUSTOMER-LINKS.md`, "At the rental counter": "The customer sees that update without seeing the technician's notes") | A dated, published customer update | No, and must stay separate: X14 already assumes technician notes are not customer-visible (§7.5) |
| Clock-out note (TIME-CLOCK §4.1, `note text` 1-200, not on `main`) | A one-line remark on a time entry | No. Bound to an interval. A later slice may offer "Add log entry" after Clock out (Q6) |
| **Staff discussion**: `platform.communication_threads` with `audience='record'`, a primary record and linked records, and per-record `communication_discussion_anchors` (`0063_communication_threads.sql:7-29`); channel `staffDiscussion/v1` with a `discussion_post_<type>` permission (`0063:47, 277-279`); a personal inbox of mentions and replies (`0066_personal_inbox.sql:3-25`, `packages/runtime/src/discussion-inbox.ts:1-33`); governed by ADR-0088 | Staff talking about a record, with replies and mentions | **No, see 2.1.1.** It is the right place to _ask a colleague something_; it is not a record of what was found and done |

#### 2.1.1 Decision: the work log does not sit on the staff discussion, and why (amendment 9)

_Orchestrator ruling (owner accepts recommendations): build a separate block that reuses what the discussion
established, not its store._ Decided from the code on `main`:

1. **There is no message store to write into.** `0063` creates anchors, threads, participants and channels.
   `0066` creates the notice queue and the inbox, and both guard on a function
   `north_star_internal.discussion_can_read_message_v1` that "a later migration installs alongside its message
   store" (`0066:43, 69, 129`). A grep of `db/migrations` finds that function only inside `0066`; there is no message
   table. The message writer is COMMS-1 work (`docs/execution/packets/COMMS-1.md`). A work log built on it would wait
   for a store that does not exist and take its rules from a lane that is not this one.
2. **Its messages are meant to change.** `discussion-inbox.ts:16, 28` say "Original author and reply parent
   survive an edit" and "Current non-tombstoned revision". The ruling is that entries are never edited and nothing
   is deleted. A log on messages would need a second rule set on the same table to forbid what the table is built
   for.
3. **It lacks what the log is for:** a category and its label as written, photo citations, the author's name and
   worker frozen at write, a per-record order number, a correction rule per business, and the "who said what"
   guarantee after a lead's correction. Its permission, `discussion_post_<type>`, means "may talk about this record",
   not "may record what was found".
4. **Staff-discussion participants are people in a thread**; the log is read by permission on the record.

**What the log reuses from it:** the anchor key (tenant, environment, company, record type, record: the log's key is
the same); the minted per-record-type permission shape; the company check by the record's own company; and the rule
that a notice carries a locator, never text (`discussion-inbox.ts:1-2`). **Reuse later, not in v1:** a log entry that
mentions a colleague. The inbox row is limited to channel `staffDiscussion/v1` (`0066:25`), so mentions from a log
need COMMS-1's store first and a second channel value (Q12, recommended later).

**So the two are not confused on one page.** Where a record type has both, the Work log heading carries one line:
"What was found and done. Entries are never changed. To ask a colleague something, use Discussion." The Customize
preview says the same (§5.1). Whether record discussions are offered on Customize-built types today was not checked
(§14); the sentence is shown only when the page has a discussion. Door h (§10) records that a second place where
staff type about a record now exists.

### 2.2 Substrates on `main` this design reuses

| Need | What exists (file:line on `origin/main` `79fdcdac3`) | Reuse |
| --- | --- | --- |
| Who is signed in | `platform.staff_accounts` with `display_name` 1-120 and `status` (`0045_staff_signin.sql:21-30`) | The author is the session principal; its `display_name` is snapshotted on the entry (door 5) |
| Their linked worker | W1 `platform.staff_record_links`, append-only (`0123_staff_record_links.sql:3-26`); the locking resolver `platform.staff_linked_record()` resolves **the session principal only** and checks `staff_record_target` (`0123:97-111`) | The writer calls it once, in its transaction. A work log never needs another person's link: nobody writes as someone else |
| Server time, test clock | `north_star_internal.booking_now()` (`0050:121`) | `worklog_now()`, same shape, injectable in tests. The stored time is the **raw** server instant (amendment 17); no floor |
| Capability writer | `north_star_internal.booking_apply(r, expected_fence, action, key, input, actor)` (`0050:398`): request-key advisory lock first (`0050:444`), receipt after it (`0050:460`), policy-epoch lock and actor policy version compare and operation and read permissions in SQL in the record's company (`0050:454-458`, helper `0050:235-245`); receipts compare actor, operation, input, release (`0050:247-256`); the executor returns change document, domain event, invocation, outbox IDs (`packages/postgres-provider/src/booking-capability-executor.ts:344-349`) | `worklog_apply` **follows this skeleton and adds the steps §8 lists**, including the permission and company steps the first draft left out (amendments 3, 12) |
| Archived records | Module tables carry `archived_at`; live reads filter `archived_at IS NULL` (`packages/compiler/src/storage.ts:1014, 1204`; `0117_hosted_card_collection.sql:285`) | New entries refuse on an archived record (§7.3) |
| Business calendar | `business_calendar_at` returns no row when none is declared; the house rule is "no UTC default" (`0073_business_calendar.sql:125-143, 159-165`) | The zone shown and stored with each entry; no calendar, no work log (amendment 8, §7.13) |
| Files on a record | `platform.document_versions` keyed by `(entity_id, record_id, field_id, link_id)`, with `actor_id` and `record_revision` (`0044_document_attachments.sql:43-74`); publish counts versions per record and field against `maxCount` (`0048_document_attachment_authority.sql:199-204`). The file-staging design (FILES-STAGING, built on `packet/FILES-STAGING-1`) adds staged uploads claimed by the record write and a Remove that retires a link and frees its slot (FILES-STAGING §5, controls C9, C10, C13, C14) | Photos are uploaded to a declared files field and **cited** by the entry (§4.3). Slice 3 depends on FILES-STAGING and FILES-LOG-CAP (amendment 5) |
| Files-field limits | `DocumentFieldDefinitionSchema.maxCount` 1-20; category `contentTypes`, `maxBytes` ≤ 20 MB, `visibility: z.literal('internal')` (`packages/canonical-model/src/schemas.ts:3309-3337`) | Log photos are internal by construction |
| Upload and byte-read authority | Upload needs `DOCUMENT_PERMISSIONS.view` + `.upload` and `documentAttachPermission(entity)` (`packages/postgres-provider/src/document-attachments.ts:641-644, 796-806`); a byte read needs the document view and download permissions (`document-attachments.ts:270`; route `apps/web/src/document-http.ts:60, 311`, whole file inline, up to 20 MB) | Writing an entry with photos needs the upload permissions; **seeing a thumbnail needs the view and download permissions, which the minted read permission does not give** (§6.3) |
| Drop zone | FILES-DROPZONE-1: `apps/web/src/files-fields.ts` (grid, add tile, camera on touch, per-tile progress and errors, two uploads at a time) | The Add log entry dialog embeds the same block (L2, §6.2) |
| Record-page Tasks | `compositionValue` sources `literal`, `record`, `selected`, `input`, `step`, `generated` (`schemas.ts:826-847`); `compositionInput.type` is `text \| quantity \| instant \| reference` (`schemas.ts:928-932`); a **text input already has `presentation: {kind:'choice', options[1-20] {value,label}, defaultValue, defaultFrom}`** beside `multiline` (`schemas.ts:890-906`); `defaultFrom` for reference inputs (`schemas.ts:950-959`) | Add log entry, Correct and Withdraw are Tasks. The category choice **reuses that presentation**: no new choice input type (amendment 10). One input type is new (L2 files) |
| Dataset presentation | `presentation` is a strict object with a required `selection` and keys `description`, `selectedActions`, `compact`, `progress`, `rail` (`schemas.ts:1082-1110`); the page holds at most 12 lists (`schemas.ts:1279`) | L1 adds an optional `timeline` key to it (amendment 11) |
| Tier, confirmation, risk | `confirmation: 'none' \| 'humanRequired'` (`schemas.ts:2839`), `tier: 'o0' \| 'o1'` (`schemas.ts:2849`; `apply/lifecycle.ts:196`); the assistant sends writes on channel AGENT with the person's view (`packages/operations-agent/src/session.ts:10-18, 2408-2410`), asks unless the plan's risk class is `reversible` and the host sets `autoApproveReversible` (`session.ts:1860-1867`); confirmation `none` issues no grant (`session.ts:2398-2406`) | Work-log operations are tier `o0`, confirmation `none`, and **never classed `reversible`** (§7.10, amendment 7) |
| Gateway order | The operation's permission, the read-back query's permission and the company read scope are checked before any executor runs (`packages/runtime/src/semantic-operation-gateway.ts:1576-1606`); `readBack` is mandatory (`schemas.ts:2847`); an absent `expectedRevision` is parsed as null (`semantic-operation-gateway.ts:3177-3179`) | Every control that says "the writer refuses" must also run through the serving gateway (amendment 15) |
| Customize writes a block | `bindRatePlan`: company-owned, Customize-built type only (`apply/billing-binding.ts:205-220`); records a composition, refuses duplicate IDs and the action limit, derives IDs from the recorded operation (`billing-binding.ts:507-553`) | `addWorkLog` follows it exactly |
| Patch registry, drafter | `CUSTOMIZATION_PATCH_KINDS` (`patch.ts:645-693`); `DRAFTER_KINDS` and dated `DRAFTER_EXCEPTIONS`, e.g. `bindRatePlan` (`ai-draft-kinds.ts:414-418`) | Two new kinds, excepted in slice 1, drafted in slice 4 |
| Contact role | `north_star_contact` is the customer-facing role (9 mentions in `db/migrations`: `0116` 8, `0127` 1), and it also holds function grants (`0116:248, 478, 488`; `0127:341`). Customer views are served by functions such as `platform.contact_read` (`0116:248`) and `contact_version_allowed`, which allow generated documents whose templates, queries and fields carry `customer_disclose_` grants (`0116:142-158`) | **No new grant**. A boot check asserts it, and the work-log query is kept out of templates, reports and workflows (§7.5, control W10) |
| No hard delete | `AGENTS.md` §5 Gates | Withdraw is an entry; photos are never removed by the log |

### 2.3 Patterns taken from the sibling designs (not on `main`)

| Pattern | Source | Here |
| --- | --- | --- |
| Platform capability, one SQL writer, receipts comparing four values, HUMAN actors only | TIME-CLOCK §4, §8 | `worklog.entry/v1`, `worklog_apply` (§4, §8) |
| Closed input key list so a client can never send a time or an author | TIME-CLOCK §4.3, control C1 | Control W1 |
| Buttons and results name the server-resolved person | TIME-CLOCK §6.1 (T7 `myName`) | "Adding as Ben Okafor", from the generic viewer value `{source:'viewer', field:'displayName'}`; TIME-CLOCK's `myName` becomes an alias of it (§6.1, amendment 14) |
| Rules are declared settings in the release; no default in code; the compiler and the writer refuse without | TIME-CLOCK §5.2, control C23 | The rules sit on the operation binding of the block (§5.1) |
| Minted `custom_` permissions; publishing grants nothing; roles with every permission receive them | BOOKING-SLOT-UI §3.1; TIME-CLOCK §5.1 | Write and correct permissions (§5.1) |
| A capability Task with no record `expectedRevision` | TIME-CLOCK §6.2 (pinning test; confirm read A1) | Work-log Tasks change no record field (§6.2) |
| Refusals in plain sentences that return to the entry step | BOOKING-SLOT-UI T6 (`returnsToEntry`, `apps/web/src/booking-task.ts:564-614`, read at `surface-composition.ts:3395`; a table of booking codes today) | Slice 1 makes that table generic (§13, amendment 15) |
| Company-owned, Customize-built types only in v1 | `bindRatePlan`; TIME-CLOCK Q10 | Same, argued in §10 door a (amendment 16) |

## 3. Options compared

| Option | For | Against |
| --- | --- | --- |
| **A. Customize-only:** a "Log" line table with a `longText`, a category choice, and author/time fields stamped at transition (X6 W3) | No new storage; members exist today | Lines are edited through the record: two technicians writing at once collide on the record revision; anyone with edit access can retype or delete a row; nothing stops a client-supplied date. Not append-only, so it fails the owner's ruling |
| **B. Show the trust audit as the log:** render change documents for the record as a timeline | Already written for every change | It records what the system did, not what the technician found. No category, no free text, no photos. Reading trust rows on a record page widens a read grant over the audit |
| **C. A platform capability `worklog.entry/v1`: immutable entries written by one SQL writer, declared on any record type by one Customize member** (recommended) | Server time and identity. Immutable rows, corrections by pointer. Rules are declared settings enforced in SQL, so the assistant and API obey them. Generic. Follows the booking and time-clock pattern. Feeds a later customer publication by explicit copy | A new capability, one migration per slice and a reader floor (Critical set). One new Task input type (L2) and a timeline presentation key (L1) |
| **D. Extend `time.entry/v1` with longer notes** | One capability fewer | A log entry is not an interval: a lead writes "customer called" without clocking in. It would make the work log depend on TIME-CLOCK and the calendar. The two blocks stay separate and may share a timeline later (Q5) |
| **E. Carry the log on the staff discussion** (amendment 9) | Reuses the record anchor, the permission shape, mentions and the inbox | No message store on `main`; messages are edited and tombstoned by design; no category, photo citation, frozen author or correction rule. Rejected in 2.1.1; mentions from a log are Q12 |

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

| Column | Meaning |
| --- | --- |
| `tenant_id, environment_id` | Scope (RLS) |
| `entry_id uuid` | Primary key with scope |
| `block_id text NOT NULL` | The declaring `addWorkLog` block; its record type comes from it |
| `company_id uuid NOT NULL` | The record's owning company, **read from the record row** under lock at write, frozen (door 4; a control compares it with the record's, W20) |
| `entity_id text, record_id uuid` (NOT NULL) | The record the entry is about |
| `entry_no int NOT NULL` | 1, 2, 3 … per `(block_id, record_id)`, assigned under the record's log lock (§4.2). Unique. Shown as "#7" (a line shows the number of its first entry). **The order of the log is `entry_no`**, never the time |
| `kind text NOT NULL` | `entry`, `correction` or `withdrawal` |
| `corrects_entry_id uuid NULL` | NULL for `entry`; NOT NULL for the other two. FK to an entry of the **same** `(block_id, record_id)` (composite FK, so a correction can never cross records) |
| `category_id text NULL` | A category the block's rules declare (§5.2); NULL when categories are off or optional and left empty. NULL for `withdrawal` |
| `category_label text NULL` | The category's label **as written at that moment** (amendment 6). Set whenever `category_id` is. A rename never rewrites it |
| `body text NULL` | 1-4000 characters, plain text, newlines kept. NOT NULL for `entry` and `correction`; NULL for `withdrawal` |
| `reason text NULL` | 1-200 characters. Required for `correction` and `withdrawal` |
| `author_principal_id uuid NOT NULL` | The execution principal. FK to `platform.staff_accounts` |
| `author_name text NOT NULL` | `staff_accounts.display_name` at write (door 5). A rename later does not rewrite history |
| `worker_entity_id text NULL, worker_record_id uuid NULL` | The worker linked to the author at write (`staff_linked_record()`), both or neither. NULL when unlinked and the block allows it (§7.1) |
| `channel text NOT NULL` | `person` or `assistant`: how it was entered (amendment 7). The card shows "via assistant" |
| `recorded_at timestamptz NOT NULL` | The server's instant, whole second, **raw** (§4.4). Not floored |
| `recorded_zone text NOT NULL` | The IANA zone of the company's business calendar at write (amendment 8). The card formats `recorded_at` in it, for ever |
| `release_id uuid, request_key uuid, invocation_id uuid` | Pinned release, idempotency key, the trust invocation (FK, deferred, as the booking receipt) |

**`platform.work_log_entry_photos`** is append-only: `(tenant, environment, entry_id, link_id, position)`. A unique
index on `(tenant_id, environment_id, link_id)` means one photo belongs to one entry, for ever (control W9b). A
correction may cite **new** photos only; the photos of the entry it corrects stay that entry's and are shown with
the current version (§6.3).

**`platform.work_log_records`** is one row per `(tenant, environment, block_id, record_id)`, created on first
write: `last_entry_no` only. The writer locks it `FOR UPDATE` before it reads the record's entries. It serializes one
record's log and assigns `entry_no` (as `booking_owner_cursors`, `0050:27-38`, and TIME-CLOCK's `time_clock_people`).
There is no time floor (§4.4).

**`platform.work_log_receipts`** keys `(tenant, environment, request_key)` and stores `actor_id`, `operation_id`,
`input`, `release_id`, `entry_id` and `result`. Same four values: return the first result and entry ID, write
nothing. Any of them different: refuse `workLog.requestKeyConflict` (control W12).

### 4.2 Corrections and withdrawals: one pointer, one rule

- A **line** is the chain of one story: the first `entry`, then its correction, then the correction's correction, and
  at most one closing withdrawal. An entry is **current** when no `correction` or `withdrawal` points at it. A
  partial unique index on `(tenant_id, environment_id, corrects_entry_id) WHERE corrects_entry_id IS NOT NULL` means
  **each entry is corrected at most once**, so the history of one line is a straight line, never a fork (control W3).
- A correction may target only a **current** entry of kind `entry` or `correction`. Correcting an entry that was
  already corrected refuses `workLog.alreadyCorrected`: "Ana Ruiz already corrected this entry at 11:30. Correct the
  newer version." A withdrawal ends the line: nothing may correct or withdraw a withdrawal or anything in a
  withdrawn line (`workLog.withdrawn`: "This entry was withdrawn by Ben Okafor at 11:40."). To say it again, add a
  new entry (control W26).
- **Whose line is it ("own")** _(orchestrator ruling, owner accepts recommendations)_: the **author of the line's
  first entry** or the **author of its current version**. Under `ownOnly` nobody else can correct, so a line has
  one author. Under `ownOrPermitted`, after Carla corrects Ana's entry, Ana may correct again (it is her line, and
  the card shows both names), and so may Carla (she wrote the current version). Anyone else needs the correct
  permission.
- **One rule for names and times on a card (amendment 2):** the name and time shown beside a text are those of the
  **version that text belongs to**. The mark names the earlier author: "Corrects Ana Ruiz's entry of 09:14". Show
  original lists every version with its own name, time and reason, oldest first.
- The record's log lock (§4.1) makes the check and the insert one step; the unique index is the second guard.
- The read derives, per line, the **current version** and its **chain**. The timeline shows each line once
  (control W16).

### 4.3 Photos: record files, cited by the entry

_Orchestrator ruling (owner accepts recommendations): photos are an off-by-default rule, null until both
dependencies are on `main`._ Slice 3 depends on **FILES-STAGING** (a staged upload is claimed by the write that
saves, so a cancelled dialog leaves nothing behind; Remove frees a slot) and on **FILES-LOG-CAP** (a per-entry count
for log fields). Without them, uncited photos pile up on the record's field and, at up to 6 per entry, a record's
20-photo field fills after four entries and takes no more photos (amendment 5).

- Photos are uploaded through the document path to **one files field of the record** that the block's rules name
  (§5.2). The field is a normal Customize files field (`addDocumentField`), **images-only by category**, so
  FILES-DROPZONE-1 renders it, the scanner screens it, and the quota and `maxCount` checks apply (`0048:192-204`).
  The compiler re-checks "images-only" **on every release**, not only when the block is added: a later
  `addUploadCategory` (`patch.ts:536`) that adds a PDF category to the field makes the release refuse
  (`workLog.photoFieldNotImages`).
- **Upload on Save.** The L2 input stages files in the dialog and uploads them as the Save is accepted (FILES-STAGING's
  staged model), so a cancelled dialog leaves no upload on the record. If the staging model is not yet on `main`, slice
  3 does not start.
- The entry then cites the uploaded `link_id`s. The writer checks, for each one, under the record's log lock:
  - the version is on **this tenant, environment, entity, record and the declared field** (control W9a);
  - its `actor_id` is the **author** (you cite your own uploads only);
  - it is not cited by any entry (the unique index, control W9b);
  - the count is at most the rules' `perEntry` (1-6).
  Any failure refuses `workLog.photoNotUsable`: "One photo can't be used: it was added by someone else, belongs to
  another record, or is already in an entry." and returns to the dialog with the text kept.
- **A cited photo cannot be removed.** FILES-STAGING's Remove retires a link and frees its slot (FILES-STAGING control
  C9) and protects issued PDFs, guard evidence and consumed approvals with a `guard` marker (C10, C13, C14). Slice 3
  adds the work-log citation to those markers: a link cited by an entry refuses Remove with "This photo is part of a
  work log entry and can't be removed." An **uncited** upload (a wrong photo not yet in an entry) can be removed
  (control W23). Door 2 says "nothing is deleted, photos included" and this is what keeps it true.
- Each photo on the card shows **its own upload time** beside the entry's time, so a photo uploaded months earlier and
  cited now is not read as taken at the entry's time (amendment 18). With staged upload on Save the gap is seconds.
- **Cap.** A files field holds at most 20 files per record (`schemas.ts:3315`), counted over every version ever
  published (`0048:201-203`). `perEntry` is shown in the preview sentence and the dialog says: "This Repair order
  already has 20 log photos, the most one record holds. Add the entry without photos." until FILES-LOG-CAP counts
  per entry.

### 4.4 Rules the writer enforces

- **Server identity.** The author is the execution principal; there is no author key in any input. Only `HUMAN`
  execution principals write (`workLog.humanOnly`: "Only a person can add to the work log."), as TIME-CLOCK §7.10
  (the workflow channel is `AUTOMATION`). Whether the assistant's AGENT invocation carries a HUMAN principal is
  pinned by a test first (§7.10): if it does not, the assistant is refused outright.
- **Server time (amendment 17, orchestrator ruling, owner accepts recommendations).** `recorded_at :=
  date_trunc('second', worklog_now())`, the raw server instant. There is **no floor**: a host clock that ran ten
  minutes ahead once must not stamp every later entry with that future instant beside a person's name. Order is
  `entry_no`. If the host clock steps back, entry #8 may show an earlier time than #7 and still sorts after it
  (control W14). Closed input key lists (§8 step 5); any other key, including `recordedAt`, refuses
  `workLog.inputRefused` (control W1).
- **Immutable.** No update or delete path exists for entries or photo citations.
- **Plain text (amendment 18).** `body` and `reason` are stored after trimming. The writer **normalises CRLF and lone CR
  to a newline and allows tab**; it refuses other control characters and **bidirectional override and isolate
  characters** (`workLog.textInvalid`, with a hint: "Remove special characters and try again."), because those can
  make a line read as a system mark. Text is always rendered as text, never as HTML or markup (control W11).

## 5. Customize patch kinds

Both are change-set members with versioned hash domains; IDs are derived once at draft and recorded in choices, so
replay never re-derives them (the `bindRatePlan` precedent).

**Scope in v1:** a company-owned (`entityOwned`) record type built in Customize, with the same refusal
`bindRatePlan` uses (`billing-binding.ts:205-220`). One work log per record type (door 3). Nothing in the shape, the
Tasks or the sentences is repair-specific. The fence is argued, not assumed: door a (§10), Q13.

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
  // null until slice 2: nobody may correct or withdraw, and no value nobody chose is stored (amendment 1)
  corrections: z.enum(['ownOnly', 'ownOrPermitted']).nullable(),
  photos: z.strictObject({ fieldId: id, perEntry: z.int().min(1).max(6) }).nullable(), // slice 3
});

export const WorkLogPatch = z.strictObject({
  kind: z.literal('addWorkLog'),
  entityId: id, // the record type
  blockId: id, // ns:worklog.<own>; permanent
  revision: id, // ns:revision.wl_<sha256(['worklog.block/v1', blockId, choices])>
  choices: z.strictObject({
    label: z.string().min(1).max(40), // "Work log": the section heading
    operationIds: z.strictObject({ add: id, correct: id.nullable() }), // correct: null until the block gains corrections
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
- The operations `<own>_log_add` and (once the block has `corrections`) `<own>_log_correct`: effect
  `registeredCapabilityEffect`, tier `o0`, confirmation `none`, binding `{bindingVersion: 'worklog.entry/v1',
  operation: 'add' | 'correct', blockId, rules}`. **The rules sit on the operation binding next to `blockId`**, as
  booking keeps its settings on the operation (`op->'booking'`); no new release payload family is introduced
  (amendment 13). Both operations carry the same rules object and the compiler refuses a block whose bindings
  differ. Withdraw is the correct operation with `withdraw: true` (§8).
- Each operation's **gateway permission is `write`** (amendment 3): the gateway checks it before any executor runs
  (`semantic-operation-gateway.ts:1576-1579`). The `correct` permission is **checked in SQL** by `worklog_apply`
  (§8 step 7), so a technician with `write` only can correct her own typo, and a lead's right to correct another's
  entry is not decided at the gateway.
- Each operation's mandatory `readBack` query (`schemas.ts:2847`) is the work-log read `<own>_work_log(recordId)`;
  the gateway requires its permission (`semantic-operation-gateway.ts:1591-1600`). The capability executor and its
  `prepareAuthorization` (`semantic-operation-gateway.ts:1462`) are new slice 1 code; the read-model executor follows
  `packages/postgres-provider/src/booking-owner-usage.ts`.
- The read `<own>_work_log(recordId)` and its permission, and the write and correct permissions. Minted `custom_`
  permissions only: publishing grants nothing; roles that hold every permission receive them (BOOKING-SLOT rule).
  If TIME-CLOCK slice 1 has not already pinned it, **slice 1 starts with a test that a minted `custom_` permission
  can be granted to a non-owner role** (STOP (c) if it cannot).
- **The work-log read is not offerable as a document template, report or workflow source, or to the assistant's
  discovery** (amendment 4, §7.5). It carries a marker the compiler checks: a template, report, workflow or agent
  binding that names it fails the release with "The work log can't be used in documents, reports or workflows."
  Whether the catalog can express that refusal today is not verified (§14); if it cannot, slice 1 adds it
  (STOP (d) only if it needs a product choice).
- The **Add log entry** Task, the row Tasks **Correct** and **Withdraw** (once the block has `corrections`), and the
  **Work log** section on `<own>_detail` (§6).

**Gaining the later pieces (amendment 1).** A block published in slice 1 has `corrections: null`,
`operationIds.correct: null`, no correct Task, no correct permission. Slice 2 gains them through
`setWorkLogRules` (§5.2), which publishes a **superseding revision of the same `blockId`**: it derives the
`correct` operation, the Correct and Withdraw Tasks and the `correct` permission IDs **at that draft**, records them
in the revision's choices, and the apply step mints them. The same step gains the photos rule in slice 3 (no new IDs
are needed). No block is added twice (door 3), and nothing is stored that nobody chose. Test W18: slice-1 block,
then slice 2, then Correct works.

Refusals:

- "A work log needs a company-owned record type you built."
- "Repair order already has a work log."
- "The Repair order page already shows 12 lists; a work log needs 1 more." (the page's list limit,
  `schemas.ts:1279`; TIME-CLOCK has the same refusal)
- "The Repair order page already shows 24 actions; a work log needs 1 more." (slice 2: "3 more")
- "Declare the business calendar before adding a work log." (amendment 8: no calendar, no block; §7.13)
- "Choose an images-only files field on Repair order for log photos." (a `photos.fieldId` that is not a files field
  of this type whose categories are all JPG/PNG, checked on every release)

Preview sentences (each states only what its slice does):

- "Adds to the Repair order page: Add log entry and a Work log, newest first."
- "Each entry records the name of the person who adds it and the time it was saved. Entries are never edited or
  deleted." (Not "signed": amendment 19.)
- Slice 1 only: "Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong."
- "New permissions: Add to Repair order work logs; See Repair order work logs. Roles with every permission receive
  them; no other role does."
- Categories: "Every entry is one of: Found, Did, Next." (required) or "An entry may be marked Found, Did or Next."
  (optional). None: "Entries have no category."
- `permittedLinkedWorkers`: "Only people whose sign-in is linked to a worker can add entries. Link sign-ins on the
  Staff page." `permitted`: "Anyone with the permission can add entries; the worker is shown when their sign-in is
  linked."
- Corrections (slice 2): "People can correct or withdraw their own entries." or "…their own entries; people with
  Correct Repair order work logs can also correct anyone's. A correction shows the name of whoever wrote it."
- Photos (slice 3): "Entries can carry up to 4 photos, stored in the Photos field. A record holds at most 20 photos
  in a field. Adding photos also needs permission to attach files to Repair orders. A photo that is part of an entry
  can't be removed."
- Always: "Customers never see the work log." and, where the page has a discussion: "The work log is for what was
  found and done. Use Discussion to ask a colleague something."

### 5.2 `setWorkLogRules`: change a block's rules, or add its later pieces

```ts
export const WorkLogRulesPatch = z.strictObject({
  kind: z.literal('setWorkLogRules'),
  blockId: id,
  revision: id, // ns:revision.wlr_<sha256(['worklog.rules/v1', blockId, rules, derivedIds])>
  rules: WorkLogRules,
  gains: z.strictObject({
    // present only when `corrections` goes from null to a value: derived at draft, recorded here
    operationId: id, taskIds: z.strictObject({ correct: id, withdraw: id }), permissionId: id,
  }).optional(),
});
```

- Supersedes the block's rules in the next release by replacing the rules on the block's operation bindings;
  replayed in order. Only one active rules object per block. Because the Task's category choice options are literals
  in the composition, a change to the category list re-derives the Task composition in the same revision.
- **Categories are permanent IDs.** A label may change. An option is never removed: it is marked `retired`, stops
  being offered. **Old entries keep the label they were written with** (`category_label`, amendment 6); the card of
  an entry written as "Did" never reads "To do" because the owner renamed it. A card whose current label differs
  shows "Did (now: To do)". The compiler refuses a rules member that drops an existing `categoryId`: "Found is used by
  existing entries. Retire it instead." (door 7).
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
4. (slice 2) "Who can correct an entry?" Only its author · Its author or someone given permission. Until the owner
   answers this, the block has no correction rule and the preview says so.
5. (slice 3) "Allow photos?" No · Yes, up to N per entry, in field … (offers images-only files fields, or "Add a
   Photos field", which drafts `addDocumentField` + `addUploadCategory` in the same change set).

Saving drafts `addWorkLog` through the draft path `bindRatePlan` uses. A later change of answers drafts
`setWorkLogRules`. This is how slices 1-3 offer the block while the drafter is excepted.

### 5.4 Drafter

Slice 1 adds `addWorkLog` and `setWorkLogRules` to `DRAFTER_EXCEPTIONS`, dated, owned by slice 4, as `bindRatePlan`
is (`ai-draft-kinds.ts:414-418`). Slice 4 adds choice drafts (the model picks only offered IDs; every ID is derived):

- `addWorkLog: {entityId, label?, categories?: {required, labels[]}, writers?, corrections?, photos?: {fieldLabel,
  perEntry}}`. Guidance: "Let people keep a work log on a record type you built: each entry records who wrote it
  and when, can have a kind (such as Found, Did, Next) and photos, and is never edited or deleted. Use for repair
  orders, jobs, service calls, deliveries. One per record type. Customers never see it."
- `setWorkLogRules: {blockId, …same choices}`. Guidance: "Change who may add or correct work log entries, the kinds
  of entry, or photos. Kinds can be renamed or retired, never removed."

Eval cases: WL01 "Techs should write what they found, what they did and what's next on repair orders." →
`addWorkLog{categories:{required:true, labels:[Found, Did, Next]}}`. WL02 "Add a notes timeline to deliveries; anyone
can post." → `addWorkLog{categories:null, writers:'permitted'}`. WL03 "Only the lead can fix someone else's log
entry." → `setWorkLogRules{corrections:'ownOrPermitted'}` plus the sentence that the permission is granted to the
lead's role in Roles, not here. WL04 "Let customers see the repair log." → no member; answer: "The work log is never
shown to customers. Share an update with a customer link instead." WL05 "Let techs delete wrong log entries." → no
delete; answer: "Entries are never deleted. The author can withdraw one, with a reason." WL06 "Let the assistant write
the log for Ben." → no member; answer: "Each person adds their own entries. The assistant can draft the words; Ben
confirms them before they are saved under his name."

## 6. Record page: Tasks and the timeline

### 6.1 Naming the author before saving

The Add log entry dialog states "Adding as {name}". `{name}` is the server-resolved display name of the session
principal. _Orchestrator ruling (owner accepts recommendations), amendment 14:_ **the one shape is the generic
viewer value `{source:'viewer', field:'displayName'}`**, resolved on the server, unavailable → no Task offered.
TIME-CLOCK's T7 `myName` (`{source:'timeClock', blockId, field:'myName'}`) cannot serve a Delivery type that has a
work log and no time block (there is no `blockId` to name), so `myName` becomes an alias of the generic value or is
dropped. **The first slice to land builds the generic value**; the second rebases (§13). The TIME-CLOCK design is on
its own branch, so this note does not edit it; the orchestrator carries the one-line change into its build brief. The
result sentence names the author from the writer's result: "Ana Ruiz added an entry to RO-1042 at 09:14." On a
shared tablet left signed in as Ana, "Adding as Ana Ruiz" is the guard before saving; no further guard is added
(amendment 19).

### 6.2 The Tasks

| Task | Inputs | Step bindings | Offered when |
| --- | --- | --- | --- |
| **Add log entry** | Kind (a **text input with the existing `presentation: {kind:'choice'}`**, options the live categories, required per rules; hidden when categories are off); Text (text, `multiline`, 1-4000, required); Photos (L2 files, slice 3) | `recordId` ← record; `arguments.categoryId`, `body`, `photoLinkIds` ← inputs | the viewer holds the write permission; record not archived |
| **Correct** (row Task, slice 2) | Kind (prefilled from the row); Text (prefilled from the row); Reason (required); Photos (new only) | `recordId` ← record; `arguments.entryId` ← selected row; inputs | the row's `canCorrect` column is `true` |
| **Withdraw** (row Task, slice 2) | Reason (required) | `recordId` ← record; `arguments.entryId` ← selected row; `arguments.withdraw` ← literal `true` | the row's `canCorrect` column is `true` |

- **No record `expectedRevision`.** Adding to the log changes no record field, so two technicians writing at once
  never collide. The gateway question TIME-CLOCK pins first (a capability step with no `expectedRevision` admitted end
  to end, `semantic-operation-gateway.ts:3177-3179`) is pinned first here unless TIME-CLOCK slice 1 already has. The
  composition validator's treatment of a step with no `expectedRevision` is not verified (§14).
- **No stale check is needed on Correct**: the target is an immutable row, and "already corrected" is refused by the
  writer (§4.2) with a sentence and a refresh.
- **`canCorrect`** is computed by the read for the viewer: the line is not withdrawn, and the viewer is its "own"
  author (§4.2) or `corrections = ownOrPermitted` and the viewer holds the correct permission in the row's company.
  The writer re-checks (control W5).
- **Prefill.** Correct's Text and Kind prefill from the selected row. `defaultFrom` today serves reference inputs
  only (`schemas.ts:945-959`); extending it to text inputs (including the choice presentation) with
  `{source:'selected', field}` is named composition work in slice 2 (TIME-CLOCK names the same extension for
  date-time inputs; one change serves both).
- **One tap less on a phone.** Add log entry has no review step: the dialog already shows the author and the text.
- **Refusals return to the entry step** with the inputs kept. The `returnsToEntry` marks on `packet/BOOKING-SLOT-UI-1`
  live in a table of booking codes (`apps/web/src/booking-task.ts:564-614`, read at `surface-composition.ts:3395`).
  Slice 1 either makes that table generic (a code → refusal-kind map any capability registers) or adds a second
  table for `workLog.*` codes; the builder names which in the slice 1 record (amendment 15). Until BOOKING-SLOT-UI-1
  is on `main`, slice 1 does not start.

**New composition pieces (each generic, each an optional key under one raised composition floor, ADR-0047 §7):**

| ID | Piece | Shape | Slice |
| --- | --- | --- | --- |
| **L1** | Timeline presentation | An **optional `timeline` key on the existing dataset `presentation`** (`schemas.ts:1082-1110`): `timeline?: {who, when, tag?, body, media?, marks?}`, each a column of the dataset's read. It combines with the required `selection`; row Tasks need `selectedActions: 'row'`. Renders one card per row (§6.3). Any record type, any read that returns those columns | 1 |
| **L2** | Files input | `compositionInput.type: 'files'` with `field: fieldReference` (a files field of the page's record). Renders the FILES-DROPZONE-1 block inside the Task dialog; files are staged and uploaded as the Save is accepted (FILES-STAGING); its value is the list of `link_id`s | 3 |

The first draft's **L3 choice input is dropped**: a text input already has `presentation: {kind:'choice'}`
(`schemas.ts:891-906`), so no second way to ask "one of these" is added and one composition-floor change is removed
from slice 1 (amendment 10). **Unnamed L1 work, now named:** "Show older" paging; the **Show original chain**, a list
inside a row (dataset rows are flat columns), read on tap by a second read `<own>_work_log_chain(entryId)` with the
same permission and company scope; the 8-line fold; thumbnails (§6.3).

### 6.3 The timeline

The **Work log** section is a child dataset of `<own>_detail` over `<own>_work_log(recordId)`, presented with L1,
**newest first by `entry_no`**, 20 entries per page with "Show older". Each card:

- **Header:** category chip (the label **as written**, §5.2) · **the name of the version's author** · "· worker name"
  when the linked worker's name differs · "via assistant" when `channel = assistant` · the time **of that version** in
  the zone stored with it ("Tue 8 Dec, 09:14"; "Today, 11:02" on the same day) · "#7". The name and time beside a text
  are those of the version that text belongs to (§4.2, amendment 2).
- **Body:** the current version's text, as text, newlines kept. Long text folds after 8 lines ("Show all").
- **Photos:** thumbnails of the photos cited by every version of the line, with each photo's own upload time. A
  thumbnail loads through the existing `mode=preview` route, which needs the document **view and download**
  permissions, not the minted read permission. A person who may read the log but not download files sees "2 photos
  · you can't open files" instead of broken thumbnails (the read carries a `photosOpenable` column).
- **Marks:** "Corrects Ana Ruiz's entry of 09:14 · Typo: mm, not cm" with **Show original** (the chain, oldest first,
  each with author, time and reason); "Withdrawn by Ben Okafor, 11:40 · Wrong order" with the card collapsed and the
  text under Show original; "not linked to a worker" when the author had no linked worker.
- **Empty state:** "No entries yet. Add the first one: what you found, what you did, what's next." (the categories'
  labels, when declared).

The read returns those columns already formatted as text **in each entry's stored zone**, so L1 needs no client clock
and no client formatting rules. Reads run under the record's company and read grant plus the minted read permission; a
viewer without it sees no section and no Tasks.

## 7. Edge cases

1. **Unlinked person.** Governed by `writers`.
   - `permitted` (recommended, Q2): the entry is written with `worker_*` NULL and shows "Carla Diaz · not linked to a
     worker". An office person can log "Customer called, approves the extra seal kit".
   - `permittedLinkedWorkers`: refuses `worker.notLinked`, "Carla Diaz's sign-in is not linked to a worker. Ask an
     owner to link it on the Staff page." No row is written (control W8, which also asserts `worker.notLinked`).
   - A later unlink or relink never changes an existing entry: the worker is frozen at write (control W7). A
     deactivated account's entries keep its snapshotted name.
2. **Correction of someone else's entry.** Governed by `corrections`.
   - `null` (a block that has not chosen yet): Correct and Withdraw are not offered, and the writer refuses
     `workLog.correctionsNotEnabled`: "Corrections are not turned on for this work log."
   - `ownOnly`: only the line's author may correct or withdraw. Anyone else gets `workLog.notYourEntry`: "Only Ana
     Ruiz can correct this entry."
   - `ownOrPermitted` (recommended, Q3): the line's author, the author of its current version, or a holder of the
     correct permission in the entry's company may correct it. The card then shows the corrector's name and time over
     the corrector's words, and the mark names the earlier author (§4.2). The correction never takes on the original
     author's name, and the original's name is never shown over the corrector's words.
   - Nobody can make an entry appear to be written by someone else, and nobody can remove the original.
3. **Archived record.** No hard delete (`AGENTS.md` §5). Add log entry refuses `workLog.recordArchived`: "This
   Repair order is archived. Its work log can be read and corrected, not added to." Correct and Withdraw still work
   (fixing the record of what happened is not new work), and the log stays readable (Q4). The record row is read
   `FOR SHARE` at write. **A since-deactivated author** (step 8 requires an `active` account) cannot correct or
   withdraw her own entries: under `ownOnly` nobody can; under `ownOrPermitted` a lead can. This is stated in the
   Customize preview of `ownOnly`: "If a person's sign-in is turned off, only an owner-level change of rules
   can let someone correct their entries."
4. **Two companies.** `company_id` is **read from the record row** and frozen at write (door 4; there is no
   "operation company"). The write, read and correct permissions are checked **in SQL in the record's company**
   (§8 step 7). Company A's lead never sees company B's log (control W6). A person who works for both writes on each
   record under that record's company. Photos must be on the same record (control W9a), so a company B photo can
   never appear in a company A entry. A holder of `write` without the read permission, or in another company, writes
   nothing (control W21).
5. **Customer visibility: never by default.** _Orchestrator ruling (owner accepts recommendations):_ customers see
   nothing from the log unless the business chooses by an explicit later act. Customer views are served by functions
   granted to `north_star_contact` that show generated documents whose templates, queries and fields carry
   `customer_disclose_` grants (`0116:142-158`), so a grant check on the log's read function proves little on its own.
   The design therefore holds three things: (a) the read functions are granted to `north_star_runtime` only and a boot
   check asserts `north_star_contact` gets **no new grant**; (b) **the work-log query and its chain read are not
   offerable as a document template, report or workflow source or to the assistant's discovery** (§5.1), so an owner
   cannot build a "Repair summary" PDF over it and send it on an X14 View link; (c) **the outbox row and the domain
   event carry IDs, kind, category and a digest of the text, not the text** (§8 step 14), so a workflow triggered by
   an entry cannot put the text in a message. The only copy of the text is the entry row. Log photos sit in an
   `internal` category (`schemas.ts:3335`). No customer link purpose (X14 View, Submit files, Decide, Sign) reads the
   log. If a business wants to tell the customer something, a person writes it into an X14 published update; the log
   is never the publication (door 6, Q7).
6. **Replay and double tap.** The same request key with the same actor, operation, input and release returns the
   first entry's result and ID; nothing is written twice (control W12). The writer takes the request-key lock **first**,
   so two taps on Save at once return one entry and one result, never a raw key error (control W28). A different value
   with the same key refuses. A replay is answered even if the record has since been archived or the author's account
   deactivated: that is intended, the entry was written while both were true.
7. **Two people correcting the same entry at once.** The record's log lock serializes them; the second gets
   `workLog.alreadyCorrected` naming the first. The unique index is the backstop (control W3).
8. **Retired category.** Not offered in Add log entry; still shown on old entries with the label they were written
   with; a Correct prefilled with a retired category must choose a live one when categories are required ("Found is no
   longer used. Choose a kind.").
9. **Very long text, pasted HTML, pasted lists.** 4000 characters at most (`workLog.textTooLong`: "Keep an entry
   under 4,000 characters, or add a second entry."). Pasted `<script>` shows as those characters (control W11). A part
   list pasted from a phone with tabs and CRLF is accepted (CRLF → newline, tab kept); a bidirectional override
   character is refused with a hint (control W29).
10. **Assistant, API and workflows (amendment 7, owner ruling: the assistant never writes under a person's name
    without that person confirming).** Same operations, same SQL checks. A workflow cannot write (`humanOnly`). The
    assistant sends writes on channel AGENT with the person's view and writes only as the signed-in person, through
    the same Task. **The add and correct operations are never classed `reversible`:** an `o0` operation with confirmation
    `none` issues no grant (`session.ts:2398-2406`), and a reversible plan is not asked when the host sets
    `autoApproveReversible` (`session.ts:1860-1867`), which would write model-composed text as "Ana Ruiz, 09:14" and
    Undo cannot remove an immutable entry. Slice 1 starts with three pins: the risk class the catalog gives a
    `registeredCapabilityEffect` at tier `o0` (`session.ts:2790`), the `executionPrincipal.kind` the AGENT invocation
    carries, and a test that the assistant path **asks the person** before the text is saved (control W24). If the
    kind is not HUMAN the assistant is refused outright and the sentence in the preview says so. An entry written
    through the assistant stores `channel = assistant` and the card shows "via assistant". "Log for Ben" by someone
    else is not an operation (door 5).
11. **Record type retired, block removed.** Removal of a block is out of v1. When the record type is retired, Add
    log entry is no longer offered (the Task goes with the page) and the log stays readable and correctable by the
    rules; entries keep `block_id` and `release_id`.
12. **The record changes state.** The log has no state rule in v1: entries can be added in every state (a note after
    Done is normal: "Customer reports the leak is back"). Entries carry **no record state or revision**, and no state can
    close the log (door g, Q9). A per-state limit is possible later with the `limitTimeClockStates` pattern.
13. **A company with no business calendar.** `business_calendar_at` returns no row when nothing is declared, and the
    house rule is "no UTC default" (`0073:125-143, 159-165`). _Orchestrator ruling (owner accepts
    recommendations):_ **no calendar, no work log**: the compiler refuses `addWorkLog` ("Declare the business calendar
    before adding a work log."), `worklog_apply` refuses `workLog.calendarMissing` if a release reaches it without
    one, and the zone is stored with each entry (`recorded_zone`) so an old entry is always shown in the zone it was
    written in, whatever the calendar says later (control W25). Showing UTC, or raising on read and failing the whole
    section, are both refused.
14. **A shared tablet left signed in.** Ben's entry carries Ana's name if he writes on Ana's session. The "Adding as
    Ana Ruiz" line is the guard, and the card shows no more than the session. This is not a signature and is not
    described as one (amendment 19).

Refusal codes registered in `message-catalog.ts`, each with one sentence naming the person or the record:
`workLog.humanOnly`, `workLog.inputRefused`, `workLog.requestKeyConflict`, `workLog.rulesUndeclared`,
`workLog.recordArchived`, `workLog.categoryRequired`, `workLog.categoryUnknown`, `workLog.textInvalid`,
`workLog.textTooLong`, `workLog.reasonRequired`, `worker.notLinked` (shared with TIME-CLOCK), `workLog.notYourEntry`,
`workLog.correctionsNotEnabled`, `workLog.alreadyCorrected`, `workLog.withdrawn`, `workLog.notThisRecord`,
`workLog.notPermitted`, `workLog.calendarMissing`, `workLog.photoNotUsable`, `workLog.tooManyPhotos`,
`workLog.photoFieldNotImages`. Text, category and photo refusals are marked to return to the entry step (§6.2).

## 8. The writer, `worklog_apply`

`north_star_internal.worklog_apply(r, expected_fence, action, key, input, actor)`: SECURITY DEFINER, READ
COMMITTED, `SET timezone='UTC'`, behind a platform wrapper granted to `north_star_runtime` only. It follows
`booking_apply` (`0050:398`) **and adds what that function does that the first draft omitted** (amendments 3, 12).
Order:

1. Check the principal against the actor and request. Refuse a non-`HUMAN` execution principal.
2. **Take the advisory lock on the request key first** (`0050:444`), so a double tap serializes here.
3. Hold the release pointer `FOR SHARE` at the fence. **Lock the policy epoch and compare the actor's policy
   version** (`0050:454-458`).
4. Read the operation from the pinned catalog; it must carry `worklog.entry/v1` and its rules on the binding. No
   rules refuses `rulesUndeclared`.
5. Check the input against the closed key list: add `{recordId, categoryId?, body, photoLinkIds?}`; correct
   `{recordId, entryId, categoryId?, body, reason, photoLinkIds?}`; withdraw `{recordId, entryId, withdraw: true,
   reason}`. Anything else refuses `inputRefused`.
6. **Look up the receipt after the lock** (same four values: return the first result and entry ID; different:
   `requestKeyConflict`). A replay returns here, before the archived and active checks, on purpose (§7.6).
7. Read the record row `FOR SHARE`: it exists and is of the block's entity; **read the company from the record row**
   (an operation has no company). **Permissions, in SQL, in that company** (helper `0050:235-245`): `add` needs the
   write permission and the read permission; `correct` and `withdraw` need the write permission, and a person who is
   not the line's "own" author needs the **correct** permission and `corrections = ownOrPermitted`. A missing one
   refuses `workLog.notPermitted`. **Add only:** refuse an archived record.
8. Resolve the author: principal and `display_name` from `staff_accounts` (`FOR SHARE`, status `active`); worker from
   `staff_linked_record()`; the company's calendar zone from `business_calendar_at` (none refuses `calendarMissing`).
   Under `permittedLinkedWorkers`, no worker refuses `worker.notLinked`. `corrections = null` refuses
   `correctionsNotEnabled` for correct and withdraw.
9. Validate category (declared, not retired; required per rules; copy its **label**), body (normalise, refuse control
   and bidirectional characters) and reason.
10. Lock `work_log_records` `FOR UPDATE` (insert-then-lock on first use).
11. **Correct / withdraw:** the target exists with the same `block_id` and `record_id` (else `notThisRecord`,
    control W4), is current and its line is not withdrawn (else `alreadyCorrected` / `withdrawn`, control W26), and the
    correction rule allows the actor (else `notYourEntry`, control W5).
12. **Photos:** each `link_id` per §4.3, under the same lock.
13. `recorded_at := date_trunc('second', worklog_now())`; `recorded_zone` from step 8; `entry_no := last_entry_no + 1`;
    `channel` from the invocation (`person` or `assistant`).
14. Insert the entry and its photo citations, update the lock row, emit the four trust rows (change document, domain
    event, invocation, outbox), write the receipt. **The change document and the outbox payload carry the entry ID,
    record, kind, category ID and a digest of the text, not the text** (§7.5).

The gateway checks the operation's `write` permission, the read-back query's permission and the company read scope
**before** the writer runs (`semantic-operation-gateway.ts:1576-1606`). The writer re-checks in SQL everything it
cannot trust the gateway for: the correct permission, the record's company, the correction rule and photo ownership.
Each control below says at which layer it runs.

## 9. Migrations and reader rungs (provisional; the orchestrator assigns at integration)

`main` ends at `0127`. BOOKING-SLOT-UI-1 (built, under review) holds `0128` and reader rungs 89 and 90. TIME-CLOCK
holds provisional `0135`-`0140`. This design's numbers are placeholders, renumbered by
`scripts/renumber-migrations.mjs` and `scripts/renumber-rungs.mjs`. Each slice that changes `worklog_apply` replaces
its whole body (house pattern `0126_booking_exact_sets.sql:2`), so the slices run in order.

| Provisional | Slice | Content |
| --- | --- | --- |
| `0141_work_log.sql` | 1 | `work_log_entries`, `work_log_records`, `work_log_receipts`; RLS; append-only trigger; `entry_no` unique; `worklog_now()`; `worklog_apply` for `add`; reads `work_log_for_record` (with `photosOpenable`) and `work_log_chain`. Execute to `north_star_runtime` only. Boot check: serving, workflow and contact roles hold no privilege on the tables or reads |
| `0142_work_log_corrections.sql` | 2 | `correct` and `withdraw`; the composite FK and the partial unique index on `corrects_entry_id`; `canCorrect` read column |
| `0143_work_log_photos.sql` | 3 | `work_log_entry_photos` with the unique `link_id` index; photo checks; the work-log citation marker for FILES-STAGING's Remove guard |

**Reader rung (provisional 99; 86-98 reserved).** Slice 1 raises one reader rung for the capability floor of
`worklog.entry/v1` (an older executor refuses a declaring release, ADR-0074) and the composition key `timeline` (L1);
it is **provisional rung 99**, renumbered at merge. Slice 3 adds L2 and takes a later rung (provisional 100) unless it
can share slice 1's because slice 1 is not yet merged. Each key is optional and additive. The rules ride on the
operation binding, so no release payload family is added and **no payload floor beyond these is needed**
(amendment 13). Whether one rung can carry both the capability and the composition floor is not verified (§14).
Pre-tenant (ADR-0066), a refused storage change re-baselines.

## 10. One-way doors (owner accepts recommendations)

Each door carries a plain-words recommendation. _Orchestrator ruling (owner accepts recommendations)_ applies to
every recommendation below.

1. **Author and time are the server's.** No input carries an author or a time; there is no backdating. Text may say
   "found at 08:00". The time shown is the **raw** server instant, not floored; the log's order is the entry number
   (amendment 17). _In plain words:_ nobody, not even a lead, can say an entry was written at a time it was not.
   Recommend yes.
2. **Entries are immutable.** A correction or withdrawal is a new entry pointing at the old one; each entry is
   corrected at most once; nothing is deleted. **Photos: nothing is deleted by the log, and a photo that is part of an
   entry cannot be removed by anyone** (a control, W23); an upload that is not in any entry can be removed. _In
   plain words:_ the log can only grow, and evidence in it stays. Recommend yes.
3. **Capability ID `northstar.worklog:capability.entries`, binding `worklog.entry/v1`, one block per record type,
   and its `blockId`, are permanent.** The later pieces (Correct, Withdraw, photos) arrive as a superseding revision
   of the same block, never a second block. Recommend accepting.
4. **The entry's company is the record's company, frozen at write.** Whether a record's company can change after
   creation was not checked (§14); if it can, the log stays with the company it was written under. Recommend yes.
5. **The author is the execution principal, with their display name and linked worker snapshotted at write.** No
   one writes as someone else. Recommend yes.
6. **The work log is staff-only. Customers never see it.** Sharing is a person copying words into an X14 published
   update, never a switch on the log. The risk is not the switch: it is a template, report or workflow built over the
   log, which the compiler refuses (§5.1, §7.5). Recommend yes.
7. **Category IDs are permanent; options are retired, never removed; an entry keeps the label it was written with.**
   Recommend yes.
8. **Entry text is plain text, at most 4000 characters, always shown as text.** Recommend yes.
9. **Photos are record files on a declared images-only files field, cited by exactly one entry, uploaded by its
   author, and not removable once cited.** A record's photo field holds 20; slice 3 waits for FILES-STAGING and
   FILES-LOG-CAP so the log cannot fill a record's field for good. Recommend yes.
10. **Rules are always declared in the release (on the block's operation binding); there is no default in code, and no
    value is stored that nobody chose** (`corrections` is empty until the owner answers). Recommend yes.

**Doors the first draft did not list (design read, section C):**

- **a. Company-owned record types only** (`company_id NOT NULL`). _In plain words:_ a work log can be put on a record
  type you built that belongs to one company. It cannot go on equipment shared across several companies without a
  storage change later. `bindRatePlan` has this fence for billing reasons; a log has no such reason, so it is the
  least reversible fence here. **Recommend: keep v1 company-owned** (it is what the stored shape supports and what
  every example needs) **and ask the owner Q13** whether a shared equipment unit's service history is wanted; if yes,
  widen `company_id` to nullable now rather than later.
- **b. A block's operation, Task and permission IDs are fixed at first publish** — **resolved**: later pieces arrive
  as a superseding revision of the same block with IDs derived then and recorded (§5.1). Recommend yes.
- **c. Which author and time a corrected card shows, and who owns a corrected line.** The version's author and time;
  "own" is the line's first author or its current version's author (§4.2). Recommend yes.
- **d. A withdrawal is final.** It cannot be corrected, withdrawn again or undone; to say it again, add a new entry
  (§4.2, control W26). Recommend yes.
- **e. The entry text is copied into trust rows and the outbox** — **resolved by not copying**: they carry IDs and a
  digest (§8 step 14). Recommend yes.
- **f. The displayed time is raw, not floored.** See door 1.
- **g. Entries carry no record state or revision, and no state can close the log.** _In plain words:_ a note can be
  added to a Done or Invoiced order; the log does not say what state the order was in. Recommend yes (Q9).
- **h. A second staff-writing place on the record beside the discussion.** _In plain words:_ the page now has
  Discussion (talk, can be edited) and Work log (what was found and done, never changed). The two are labelled on the
  page (§2.1.1). Recommend accepting; revisit if COMMS-1 ships messages that cannot be edited.

## 11. Owner questions (each has a recommendation; nothing waits)

- **Q1** Categories offered by default in the Customize form: Found · Did · Next, **optional**. Recommend.
- **Q2** Default `writers`: `permitted` (office staff can log too; the worker is shown when linked). Recommend.
- **Q3** Default `corrections` in the form: `ownOrPermitted` (a lead can fix a wrong part number; both names stay
  visible). The default lives in the form, never in code: nothing is stored until the owner answers (amendment 1).
  Recommend.
- **Q4** Archived record: no new entries; corrections and withdrawals allowed. Recommend.
- **Q5** Show TIME-CLOCK events ("Ana clocked in, 08:02") in the same timeline? Recommend not in v1; a later L1
  extension can merge two reads by time.
- **Q6** Offer "Add log entry" right after Clock out? Recommend later, once both blocks are on `main`.
- **Q7** A "share this entry with the customer" button? Recommend no; use an X14 published update (door 6).
- **Q8** Photos: slice 3 waits for FILES-STAGING and FILES-LOG-CAP (a per-entry count); the sentence of §4.3 shows the
  20 cap until then (amendment 5). _Orchestrator ruling (owner accepts recommendations): dependency, not "accept in
  v1"._
- **Q9** Limit writing to some states? Recommend no in v1 (a note after Done is normal); possible later as a
  `limitWorkLogStates` member on the `limitBookingStates` pattern.
- **Q10** First-party record types (for example a first-party delivery, `sales_order.notes`, `purchase_order.notes`)?
  Recommend not in v1, as `bindRatePlan` and TIME-CLOCK Q10. Those two first-party types are the very `notes` gap the
  §2.1 table names and are **excluded** by this fence; a later item can offer the block on them.
- **Q11** An edit window ("fix a typo within 5 minutes, in place")? Recommend no: Correct is one tap and keeps the
  original, which is the point.
- **Q12** Mention a colleague from a log entry (a notice in their inbox)? Recommend later, after COMMS-1's message
  store and a second inbox channel (§2.1.1).
- **Q13** A work log on a Customize-built type that is **not** company-owned (shared equipment)? Recommend no in v1,
  and decide now whether `company_id` becomes nullable (door a).
- **Q14** Limit how old an uploaded photo may be when cited? Recommend no limit: show each photo's own upload time
  (amendment 18); with upload on Save the gap is seconds.

## 12. Test plan

**Silent-harm controls** (`test/evidence/WORK-LOG-S<n>.expected-red.json`). Each names a mutation and the assertion
that turns red for the right reason, **and the layer it runs at**: _gateway_ (through the serving gateway, which
checks the operation, read-back and company read scope before the writer, `semantic-operation-gateway.ts:1576-1606`)
or _SQL_ (`worklog_apply` called directly). A control that says "the writer refuses" also runs through the gateway
(amendment 15). Concurrency controls use two database connections held at a known point. A control that drops two or
three guards at once shows the guards are needed as a set; **each single drop stays green**, which the control states.

| # | Claim | Layer, mutation → red | Slice |
| --- | --- | --- | --- |
| W1 | Author and time are the server's | SQL and gateway. Remove the closed key list → an add with `recordedAt: '2026-12-01T08:00Z'` or `authorPrincipalId: <Ana>` is accepted (assert `inputRefused`); second assertion: the stored instant equals the injected clock and the author equals the session principal | 1 |
| W2 | Entries are append-only | Drop the trigger → as the table owner, UPDATE of `body` succeeds | 1 |
| W6 | Company boundary on reads | Gateway, with an actor who **passes the gateway for the record** and holds read in both companies. Remove the company filter in `work_log_for_record` → company A's lead reads company B's entries | 1 |
| W7 | The worker is the author's own link, frozen | Resolve the worker on read → after Ben is relinked, his old entry shows the new worker | 1 |
| W8 | Linked-only blocks write nothing for an unlinked person | Skip the `writers` check → an entry with NULL worker is written under `permittedLinkedWorkers`; assert the code `worker.notLinked` and no row | 1 |
| W10 | Customers never reach the log | Boot check: grant EXECUTE on the read to `north_star_contact` → the check passes (assert it fails). **Then:** a document template, a report and a workflow that name `<own>_work_log` are each refused at compile (`workLog` marker removed → one is accepted); the outbox payload and change document of an entry contain no `body` text (assert a digest, not the text) | 1 |
| W11 | Text is shown as text | Render `body` as HTML → an entry `<img src=x onerror=…>` produces an element (assert the card's text content equals the input and no element is created) | 1 |
| W12 | Replay returns the first entry; a reused key never crosses | SQL. Compare only the key → Ben's replay of Ana's key returns Ana's result. With the lookup removed the receipt key still stops a second entry, so assert instead that **a replay returns the first result and entry ID** | 1 |
| W28 | A double tap returns one entry, not a raw error | SQL, **two connections**: move the request-key lock after the receipt lookup → the second request fails on the receipt key (assert it returns the first entry's ID) | 1 |
| W13 | Archived record refuses new entries | Drop the archived predicate → an entry is added to an archived order | 1 |
| W14 | Order never inverts | Remove ordering by `entry_no` (order by time) with a test clock stepping back 2 s → #8 sorts before #7. Raw time is stored: assert `recorded_at` equals the injected clock, not a floor | 1 |
| W15 | No rules, no log | A pinned release **written past the compiler** (a fixture, since the compiler refuses a block without rules): fall back to coded defaults → it writes an entry; assert `rulesUndeclared` | 1 |
| W17 | Only a person writes | Drop the HUMAN check → a workflow (`AUTOMATION`) adds an entry. Because step 8 also needs a staff account, dropping the check alone may still refuse: **assert the code `workLog.humanOnly`, not "no entry"** | 1 |
| W20 | The stored company is the record's | SQL. Take the company from a client-supplied value or the operation → an entry on a company B record is stored with company A; assert `company_id` equals the record row's | 1 |
| W21 | `write` is enforced in SQL, in the record's company | Gateway and SQL. Drop the SQL permission step → a holder of `write` **without** the read permission, or a holder in another company, writes an entry (assert `workLog.notPermitted` and no row). The gateway alone does not stop the SQL-direct caller | 1 |
| W22 | A renamed category never re-labels old entries | `setWorkLogRules` renames "Did" to "To do" → read the card by joining the current label: assert the old entry still reads "Did" | 2 |
| W24 | The assistant path asks the person | Class the operation `reversible`, with `autoApproveReversible` on → the assistant writes without asking (assert the plan asks; assert the stored `channel = assistant` and the card says "via assistant") | 1 |
| W25 | No calendar, no work log | Fall back to UTC → an Auckland entry shows the previous day (assert `calendarMissing`; and that an old entry keeps its stored `recorded_zone` after the calendar changes) | 1 |
| W3 | One correction per entry, even concurrently | SQL, two connections. Drop the lock row and the unique index → both commit and the line forks. Dropping only one stays green | 2 |
| W4 | A correction stays on its record and block | SQL. Drop the composite FK and the `record_id`/`block_id` check → a correction on RO-1042 replaces an entry of RO-1043. Needs two records of one type; the "another company's" case needs an actor in both companies. Dropping only the FK or only the check stays green | 2 |
| W5 | Others' entries need the correct permission (or `ownOnly`) | Gateway and SQL. Ben **holds the correct operation's gateway permission (`write`)**, else the gateway refuses with and without the mutation. Skip the correction rule → Ben corrects Ana's entry under `ownOnly`, and without the `correct` permission under `ownOrPermitted` | 2 |
| W16 | Each line shows once, at its current version, with that version's name and time | Read all rows as current → a corrected entry appears twice (assert the card count). Show the first author over the corrector's text → assert the **name and time beside the text** are Carla's, 15:40, not Ben's, 11:02 | 2 |
| W18 | A slice-1 block gains Correct | A slice-1 block (no `corrections`), then slice 2's `setWorkLogRules` → Correct and Withdraw are offered and work; drop the derived IDs → Correct does not exist | 2 |
| W19 | "Own" after a permitted correction | `ownOnly`: Carla refused. `ownOrPermitted`: after Carla corrects Ana's line, Ana may correct again and a third person without the permission may not | 2 |
| W26 | A withdrawn line cannot be corrected or withdrawn again | Drop the `withdrawn` check → a withdrawal is corrected or withdrawn twice (assert `workLog.withdrawn`) | 2 |
| W29 | Text cannot fake a system mark | Allow bidirectional override characters → a line renders as "Withdrawn by …" (assert `textInvalid`); CRLF and tab are accepted and stored as LF and tab | 1 |
| W9a | A cited photo is on this record and field, by the author | SQL. Drop the record/field/actor check → cases: **another record**, **another field**, **another person's upload**, each cited and rendered in the timeline. Dropping one check stays green on the others' cases | 3 |
| W9b | One photo belongs to one entry | Drop the unique `link_id` index and the check → two entries cite the same photo | 3 |
| W23 | A cited photo cannot be removed | With FILES-STAGING's Remove: drop the work-log marker → Remove retires a cited photo and the card loses its picture (assert it refuses; assert an uncited upload can be removed) | 3 |

**Ordinary tests:** the pinning tests first in slice 1 unless TIME-CLOCK has pinned them (minted `custom_`
permission grantable to a non-owner role; a capability step with no record `expectedRevision` admitted end to end;
the risk class and actor kind of the assistant path, §7.10); parse, apply and compile round trips for both members,
with golden output and replay byte-equality; every preview and refusal sentence; the compiler refusing a block
without rules, a rules member that drops a category, a block on a company with no calendar, and a files field that
later gains a non-image category; L1 card rendering at 390 px and 1280 px (newest first, fold, Show original,
withdrawn collapse, empty state, "Show older", thumbnails and the "can't open files" line); the category choice
offered only with categories and only live ones; L2 stages and uploads on Save, states the cap; drafter coverage and
WL01-WL06; `rental-customize-discovery.test.ts` gains "Repair order keeps a work log", flipping to accepted in
slice 1; the page refusal at 12 lists.

## 13. Slices (in order; each replaces `worklog_apply`)

| Slice | Deliverable | Depends on | Test it yourself (≤ 10 min) |
| --- | --- | --- | --- |
| 1 **Add and see** (Critical) | Pinning tests (§12); `0141`; `worklog_apply` add with every §8 step; the capability executor, `prepareAuthorization` and read-model executor; `addWorkLog` (categories, writers; `corrections`, `correct` and `photos` null) with the Customize form; L1 timeline key (provisional rung 99), the category choice by existing `presentation`, the generic viewer name; generic `returnsToEntry` marks (§6.2); refusal sentences; drafter exceptions; W1, W2, W6-W8, W10-W15, W17, W20, W21, W24, W25, W28, W29 | **BOOKING-SLOT-UI-1 on `main`** (built, under review; `0128`, rungs 89, 90). Not in parallel with any lane that raises the composition floor or edits the same schema: TIME-CLOCK slice 1, and the design branches FILES-STAGING, UNIT-DOWN, SIGN-SLOT-CUSTOMIZE, PARTS-FROM-STOCK and FORMS-UX (which of them raise the floor was not checked; the orchestrator confirms before launching, and the lane stops on STOP (b) if another is open) | In Customize add a Work log to Repair order with Found/Did/Next required; publish (the preview says mistakes can't be fixed yet). As Ana add "Found: seal leaking"; the card shows her name, the time and Found. As Ben on another device add "Did". Try saving with no kind: the sentence. Sign in as a contact: no log anywhere. Ask the assistant to log for you: it asks first |
| 2 **Correct and withdraw** | `0142`; correct and withdraw operations and row Tasks; `corrections` rule and the correct permission gained by a superseding revision; Show original; `canCorrect`; `defaultFrom` for text inputs; `setWorkLogRules` with `gains`; W3-W5, W16, W18, W19, W22, W26 | 1 | Ana corrects 4 cm → 4 mm with a reason: one card under her name at 11:30, "Corrects Ana Ruiz's entry of 09:14", Show original has the old text. Ben withdraws his entry: collapsed with the reason. Ben tries to correct Ana's entry under `ownOnly`: refused, naming Ana. Carla (permission) corrects it under `ownOrPermitted`: her name over her words |
| 3 **Photos** | `0143`; L2 files input (staged, upload on Save); citation checks; the cap sentence; the work-log marker on FILES-STAGING's Remove guard; the Customize photos question (and "Add a Photos field"); W9a, W9b, W23 | 2; FILES-DROPZONE-1 (on `main`); **FILES-STAGING (built on `packet/FILES-STAGING-1`) and FILES-LOG-CAP** | Turn photos on (4 per entry). Add "Found" with two camera photos: thumbnails on the card and in the Photos block. Cancel a dialog after choosing a photo: nothing is left on the record. Try to remove a cited photo: refused. Correct the entry: its photos stay |
| 4 **The drafter proposes it** | Choice drafts for both members, guidance, WL01-WL06 evals; exceptions removed | 3 | Ask the assistant "techs should log what they found, did and what's next on repair orders": the draft shows the preview sentences; "let customers see it" gets the plain refusal |

Slices 1-3 serialize because each replaces `worklog_apply`. Slice 1 and TIME-CLOCK slice 1 both raise the
composition floor and both may add the viewer-name value (§6.1); whichever starts second rebases on the first, and the
first builds the generic `viewer` value. Slice 3 is gated on FILES-STAGING and FILES-LOG-CAP, not only FILES-DROPZONE-1.
The slice 1 brief carries amendments 1, 13, 14 and 15 of the design read. Separate item, not in this chain:
`FILES-LOG-CAP` (Q8).

## 14. Not verified (cloud lane)

- That a minted `custom_` permission is grantable to a non-owner role, and that a capability step with no record
  `expectedRevision` passes the composition validator and is admitted end to end (both pinned first, shared with
  TIME-CLOCK).
- Whether document templates, reports or workflows can bind a read-model query today, and whether the catalog can
  express "not offerable as a template, report, workflow or assistant source" (amendment 4).
- The risk class of an `o0` capability step in the assistant and the execution principal kind of an AGENT invocation
  (amendment 7; pinned first).
- Whether the workflow automation principal can be a staff account (control W17 asserts the code either way).
- Whether record discussions are offered on Customize-built types, and ADR-0088 beyond its opening (the message store
  is not on `main`; only `0063`, `0066`, `discussion-inbox.ts` and COMMS-1's record were read).
- Which other design branches (FILES-STAGING, UNIT-DOWN, SIGN-SLOT-CUSTOMIZE, PARTS-FROM-STOCK, FORMS-UX) raise the
  composition floor; whether one rung can carry the capability and composition floors; whether a record's company can
  change after creation; ADR-0047, ADR-0066 and ADR-0074 beyond what is cited; BOOKING-SLOT-UI §3.1's minted-permission
  text; whether `withIdempotentTransaction` already serialises the double tap (W28 asserts the outcome either way).
- That a child dataset can call a platform read function with no relation to the record (TIME-CLOCK §15 has the same
  item), and that the FILES-DROPZONE-1 client can run inside a Task dialog unchanged.
- Every role granted anything on module data (only `db/migrations` was grepped for `north_star_contact`).
- No screen walkthrough; no tests run (no `pnpm`/`node_modules` in this lane; `scripts/check-records.sh` could not
  run, see the packet record).
