# FILE-OFF-1 — a file is taken off a record with a reason, and put back

Status: BUILDING
CI tier: pending full
Branch `packet/FILE-OFF-1` from `packet/BATCH-277` 13bc904ac. Critical by content: who may do it, company separation, and the files that signatures and invoices rest on. No right, role, account or tax rule is added.

**Question for the owner:** may a role take off other people's files? Not built. Today only the person who added a file, and whoever holds all rights on that record's files, can.

## What exists and is reused
- A published file is immutable (0048) and stays so: version, bytes and audit are never touched. `document_versions.actor_id` says who added it.
- `document_fields(…, 'upload')` is the one question for "may this person add files to this record", with the record's read right, the company and the attach right in it. The same question is asked here, so where files may not be added none is taken off or put back. No stage limits adding files today; if one ever does it stands in that question.
- The locks of a publication, in its order: live release, rights, record `FOR SHARE`, documents lock (FILES-STAGING §4.9). A move holds the record `FOR UPDATE`, so a move and a take-off come one after the other.
- Parts that stand in no design and are opened by name (`staff open-kinds`, as `lotExpiry`): the row is `takeOffFiles`. Closed: page, lists and answers are as before.

## What is new (migration 0353)
1. **`platform.document_link_events`**, append-only: file, number, off or on, reason, who, when, the record's revision. The last row says how it stands. RLS and the immutability trigger as its siblings; no table grant.
2. **`platform.turn_document_link`**, the one door for both presses. Who: the person who added the file, while they may add files to the record; or all rights on the record's files, which is view, download, upload, attach **and** voiding a signature. The last one is what no tick of a role brings (ROLE-CHOICES-1), so ticks alone never make an owner. Anybody else is refused in words. The press names how many changes it saw, so of two people at one moment the second reads that it changed.
3. **What holds a file**, each refused in a sentence that names it: a paper made here; a signature; an invoice issued while the file was on it (its number); a customer link; an update or an email to a customer. Asked by the version itself in every table that names one.
4. **`platform.document_link_changes`**: what was taken off and put back on this record, by whom, when and why, and which files this person may take off. Names under the rule of the list of changes: a colleague of another company is not named. The file opens by `read_document_version`, whose text stays.
5. **Page:** "Take off" beside each such file, one question for the reason, and the list "Taken off" with "Open" and "Put back".

## Doors and functions that change, each from its last text
- `list_document_versions` (0060): without files that are off.
- `document_publish_stage` (0136) and `contact_upload_publish` (0128): a file that is off no longer fills its field or category. Putting back asks the same limits.
- `north_star_internal.transition_guard_evidence` (0087): it no longer counts for a stage that demands a photo. A record already past that stage stays.
- `north_star_internal.move_approval_attachments` (0119): an approval that waits goes stale out loud, as it does when a file is added.
- `/documents`: `changes`, `take-off`, `put-back`. `DocumentGateway`: three optional methods.
- `staff_member_closed_part` is not stated again: nothing here is written in a design, so no change can carry it.

## Decided here
- FILES-STAGING §4.9 refused a file that a past move or approval relied on, and knew no way back. The brief rules otherwise on both.
- A file the customer sent through a link: only the owner may take it off (no colleague added it). The customer's page keeps its receipt, "received": that is what happened, and it lists no files of the record.
- Bytes that are off still count against the store, because nothing is erased.

## Where it meets others
READ-LINK-90-1: a link names its paper in `contact_grants`, asked whatever its days are. ROLE-PDF-1: papers made here are held for everybody; its new right changes nothing here.
