# OWNER-PRINT-1 — a paper copy of an owner-built document, designed by clicking

Status: STOP (no signed-in person, the owner included, holds any file permission, and this brief allows no new grant; everything before that step is built)
Lane 2026-12-22, `packet/OWNER-PRINT-1` on `origin/packet/BATCH-251L` `cacd284d7`. Tier: Critical (release-review SQL). Migration `0223_staff_document_design_review`, surface reader rung 144 and the shard tags (179, 184) are provisional.

## Start (what exists, what is missing, the slice)
- Exists: an engine that prints a published template to a PDF, stores it and keeps it (`document-template-sources.ts`, `document-attachments.ts`, migration 0060), and the change kind `addDocumentTemplateRevision` with an AI drafter.
- Missing, found by clicking as the owner on a blank company:
  1. The template form was only on the old `/?customize` screen, which the staff ERP does not serve.
  2. A preview needed a published template.
  3. No totals and no closing text; lines printed in storage order; `6` printed as `6.000000000`; an empty value refused the whole document; a choice printed its stored ID.
  4. A saved design could not be reviewed: only a staff role may be reviewed without new storage, in the worker and in SQL (0195).
  5. **Nobody holds a file permission** (the STOP below).
- Slice: 1 to 4, on the same change kind, engine and approval. No new change kind and no AI exception.

## THE STOP: the decision needed
Listing, issuing and downloading a document ask for `northstar.documents:permission.view`, `.download` and `.upload`, and for issuing also `<app>:permission.document_attach_<record type>`. They are not in the application's own permission list, so 0192's owner seat never gets them and the role form never offers them. Measured on a blank company: 0 such grants; the Files panel says "Files are unavailable for this record."
Suggested ruling: declare these permissions in the published application once a record type has a document design. The owner seat then receives them like every other permission, and the owner puts them in a role by clicking. After it: the colleague's half of the journey, and the last assertions of `owner-clicks-document.test.ts` change to a download.
Issuing also needs the hosting company to run the existing file scanner (`staff scanner`, `DOCUMENT_SCANNER_SOCKET`). That is a fourth hosting step.

## Claims
1. A record page shows a person who may customize **Design a document**. The page offers that record type's fields, line columns, totals and words. It posts plain choices only; the server rebuilds the change each time.
2. The preview uses that record's own values, read with the viewer's own rights through the code that prints. It opens and stores no file, so it asks for no file permission.
3. A total is the exact decimal sum of the lines printed above it. A list that cannot be read whole (over 100 lines) refuses.
4. An empty value prints as a dash and a choice as its label. A value withheld from the reader still refuses the whole document.
5. An issued copy keeps its bytes when the design, the record, a line and the company's name change; its row refuses an update.
6. Typed text is text, in the page (escaped) and in the PDF (no script, link or action object).
7. 0223 lets one document design be reviewed without a storage plan, on the terms a role has. Every other kind is still refused. It gives nobody a permission.

## Listed, not built
- **Linked names.** A design cannot print the customer's name or the product's name: a link is not a field, and the SQL that re-checks an issued copy (0060) accepts only the record and its lines. Needs an engine block: a linked source with its own read right, checked at issue and at download. Without it an invoice does not say who it is for.
- Company details beyond the name (address, tax number, logo): the company record has no such fields; words can be typed.
- Renaming a printed label; retiring a design on the new page; more than one table; a design whose revision a customer link publishes.
- The approver reads field IDs in the diff (`render.ts`), not only labels.
- An opened Files panel that is refused leaves its answer unread in the browser.
- E-mail is out of scope.

## Decisions
- The page opens from a record, so "a real record" needs no second picker.
- Numbers stored to more than two places drop trailing zeros, as the record page does. This changes later issues of existing templates; stored copies keep their bytes.
- A new optional key (`totals`) takes a reader rung, so an older reader refuses it by name.
- Edits in files other topics own: `STAFF_REVIEWABLE` and the no-storage test in `customization-service.ts`; `staff_release_terms` (0217's text, one condition widened).

## Controls
New, `test/evidence/OWNER-PRINT-1.expected-red.json` (3): design-totals-exact, issued-copy-immutable, design-hidden-field-printed.
Re-pointed in `customization-service.ts`, same mutation: storage-change-prepared-without-storage. Moved from 0217 to 0223 because that function is replaced (9): second-approver-replayed-patch-authored, lcr3-unmark-terms-author-holds, role-reviewable-after-author-lost-permission, lapsed-review-leaves-decisions, builder-review-direct-alias, builder-review-upgrade, withdrawn-review-offered; with new text: staff-review-without-storage-any-kind, role-without-storage-not-reviewable.
@@CONTROLS@@

## Gates
@@GATES@@

## Test it yourself
1. Start the staff ERP, identity and worker as in `docs/operations/staff-signin.md`, with `STAFF_ERP_DRAFTING=on`. Sign in as the owner.
2. Open any saved record of a type you built. Under **Files**, choose **Design a document**.
3. Give it a name, a heading and some fields; under **Line table** choose columns and tick **Add up column**. Choose **Preview document**: you see your record as it would print.
4. **Save draft**, **Send for review**, approve on Decisions. The request line on Customize says Live.
5. Open the record and unfold **Files**: the design is offered, and "Files are unavailable for this record." is the STOP.
By test: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-document.test.ts` (4 to 5 min), and the same with `document-design-issue.test.ts` (3 min).
