# FILE-OFF-1 — a file is taken off a record with a reason, and put back

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/FILE-OFF-1` from `packet/BATCH-277` 13bc904ac. Critical by content: who may do it, company separation, and the files that signatures and invoices rest on. No right, role, account or tax rule is added. **Joined in BATCH-281: 0353 is `0370_file_off`.**

**Review:** ACCEPT at 8f46c0245 (`origin/claude/review-FILE-OFF-1`). **Code changed after it, not read by the reviewer** (e6145418e, page and HTTP only, no SQL): the accepted commit failed two gates. Every record page asked the database whether the part is open, 1 transaction more than the page budget allows, also where it is closed; and the script made its own buttons outside the closed registry. Now the list of files says it (`x-files-off`), and the registry renders the parts once, inert.

**Question for the owner:** may a role take off other people's files? Not built. Today only the person who added a file, and whoever holds all rights on that record's files, can.

## Missing, slice
- **Missing** (TASKS-REPAIR, F2): a photo or file added to a record stayed there for ever.
- **Slice:** "Take off" with a reason beside a file, the list "Taken off" with who, when, which file and why, "Open" and "Put back", for every record type with files. Nothing is erased.

## What exists and is reused
- A published file is immutable (0048) and stays so: version, bytes and audit are never touched. `document_versions.actor_id` says who added it.
- `document_fields(…, 'upload')` is the one question for "may this person add files to this record". It is asked here too, so where files may not be added none is taken off or put back. No stage limits adding files today; if one ever does, it stands in that question.
- The locks of a publication, in its order: live release, rights, record `FOR SHARE`, documents lock. A move holds the record `FOR UPDATE`, so the two come one after the other.
- Parts that stand in no design and are opened by name (`staff open-kinds`, as `lotExpiry`): `takeOffFiles`. Closed, the lists are as before and the page shows nothing new.

## What is new (migration 0353)
1. **`platform.document_link_events`**, append-only: file, number, off or on, reason, who, when, the record's revision. The last row says how it stands. No table grant.
2. **`platform.turn_document_link`**, the one door. Who: the person who added the file, while they may add files to the record; or all rights on the record's files: view, download, upload, attach **and** voiding a signature. No tick of a role brings the last one, so ticks never make an owner. The press names how many changes it saw: of two people at one moment the second reads that it changed; the same press sent twice is one.
3. **What holds a file**, refused in a sentence that names it: a signature; a customer's answer; a link for a customer (by its name); an email to a customer (by its number); an invoice issued while the file was on it (by its number); a paper made here.
4. **`platform.document_link_changes`**: the list, and which files this person may take off. A person of another company is not named, as in the list of changes.
5. **Page:** the two buttons, one question for the reason, the list, in one inert `<template>`; the script takes it out only where the list of files says the part is open. Seven page goldens gain that template. `/documents`: `changes`, `take-off`, `put-back`; the reason goes in the body, never in the address.

## What follows at once, each function from its last text
- `list_document_versions` (0060): lists and counts. `read_document_version` stays: who may read the file opens it from "Taken off".
- `document_publish_stage` (0136), `contact_upload_publish` (0128): the place is free again, for staff and for a customer. Putting back asks the same limits.
- `transition_guard_evidence` (0087): an action that needs a photo asks again. A record already past it stays.
- `move_approval_attachments` (0119): an approval that waits goes stale out loud, as when a file is added; put back, it stands again.
- `staff_member_closed_part` is not stated again: nothing here is written in a design, so no change can carry it.

## Decided here
- FILES-STAGING §4.9 refused a file that a past move or approval relied on, and knew no way back. The brief rules otherwise on both.
- "Needs 2 photos": the rule there is today asks for at least one file in a place, not for a number. It follows; a number was not built.
- A file the customer sent through a link: only the owner takes it off, because no colleague added it. The customer's page keeps its receipt, "received": that is what happened, and it lists no files of the record.
- Who added a file may also put it back after the owner took it off; the history says both.
- The part is opened for the installation, not for one company in it: it is no part of a company's design.
- Bytes that are off count against the store, because nothing is erased. No report of files exists; every reader of files goes through the functions above.
- "Undo this press" goes on treating a record with a file that is off as touched, and closing the part again leaves files as they stand.

## Where it meets others
READ-LINK-90-1: a link names its paper in `contact_grants`, asked whatever its days are; its 0353 and this one need numbers at the join. ROLE-PDF-1: papers made here are held for everybody, so its new right changes nothing here; `document-attachments.ts` meets textually.

## Controls (`test/evidence/FILE-OFF-1.expected-red.json`), all ten run red and restored here
`file-off-only-who-added-or-owns`, `-ticks-make-no-owner`, `-while-they-may-add`, `-closed-until-opened`, `-changes-stay-in-the-company`, `-stranger-not-named`, `-signature-holds`, `-customer-link-holds`, `-issued-invoice-holds`, `-approval-sees-it`.
**Older controls that follow restated text to 0353, 19, for the orchestrator to run:** DOCS-1 `documents-publication-audit`, `-stored-quota`, `-sql-page-size`, `-rejected-scan-cannot-publish`, `-stage-authority-revocation`, `generated-pdf-file-category-list`, `-count`, `-retention`; FILES-STAGING-1 `files-staging-c7-attach-authority`, `-c8-fence-epoch`, `-c8-release-fence`, `-c24-null-revision`; X14-CUSTOMER-LINKS-S2 `x14-s2-publication-live-grant`, `-stage-grant`, `-clean-verdict`, `-slot-unique`, `-demo-policy`, `-scan-policy`; X3-GUARDED-MOVES `x3-foreign-photo-evidence`. Five of them name a longer piece of the same text.

## Gates (Node 22.22.2, PostgreSQL 16, Chromium of the machine)
- **`file-off`, 14 of 14** on the last code, the pages by clicking in it; `customer-link-uploads` 1 of 1 with the new case.
- **PostgreSQL neighbours, 0 failed:** `document-attachments` 24, `document-form-staging` 28, `document-templates` 9 (1 skipped), `role-choices-files` 9, `x3-guarded-moves` 9, `x30-approval-block` 30, `job-gaps-276` 6, `staff-open-kinds` 1, `document-emails` 13, `customer-statements` 11, `contract-signatures` 28, `customer-link-views` 1. They ran before e6145418e, which touches no SQL.
- `check:schema` (353 migrations) and `migrations` 10 of 10 on a C.UTF-8 cluster, whose order the picture keeps.
- **Integration on the last code: 484 of 486, 2 skipped, 0 failed; page budget 1 of 1.** Dropzone browser spec 7 of 8, 1 skipped.
- **Architecture on the last code: 451 of 457.** The six need Docker or a user who is not root, for the orchestrator: the three `matrix pre-lock guard` / `matrix refuses to start when a recent planted container remains`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- **Unit and compiler, 563 files: 7,732 of 7,736, 1 skipped, 3 red, each green since:** the learning tour's list of buttons (the three new ones are in it now, `learn-tour` 8 of 8), and the two compile-speed budgets, which ran beside other suites and pass alone (7 of 7). The run began before e6145418e and ended after it.
- Typecheck, ESLint and prettier on touched files, `regen-shared --check`, expected-red validate (8,085), production build, boundaries, app and demo release: clean.

## Filed (the review's, no round)
A supplier's bill that holds a file is called "invoice" too. "Take off" stands beside a held file as well, and the reason is typed before the refusal is read. If the list of what was taken off cannot be read, the page says nothing. An open bill carried in from an older system holds nothing. **Owed at the join:** the older controls once more, and an issue of an invoice that meets a press at one moment (proved here with a bare lock).
**At the join with ROLE-PDF-1:** both state `document_publish_stage` again; the last text needs both changes.

## Not verified
Hosted CI; the older controls above; the page in a real sign-in with a passkey; a real virus scanner (the demo's here, the staged one in `customer-link-uploads`). That a signature, a customer's answer, a link and an email hold an *uploaded* file is proved with rows written by the test: today those are only made with papers made here, which are held anyway.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "<whose yes, where, when>" takeOffFiles`.
2. Open a record with photos, add two, press "Take off" under one, type "wrong machine". One is left, and "Taken off" says who, when and why. Open it from there, press "Put back": two.
3. Sign in as a colleague who adds files: the button stands only under their own.
4. Or: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/file-off.test.ts` (about 4 minutes).
