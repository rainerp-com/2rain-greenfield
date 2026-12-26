# PAPER-NAMES-1 — A printed paper shows the name of a linked record

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/PAPER-NAMES-1` from `packet/BATCH-276` 8ad8ed8eb. Critical: one migration (rights of a printed file). Trades: a distributor's packing slip, a repair shop's work order.

## Exists and is reused
- The template block with its form, drafter, import, approver's text, PDF and customer link; the question before a paper with parts left out (`leftOut`, 409, second press); the read snapshot a paper is made in; the check of who opens a kept paper (`document_paper_shows`, `mayOpen`).
- Link names in the words of lists and forms (`relationLabels`); rights by the person's own list reads: withheld fields, own records only, shared names, ticks of a role.
- The change documents (0006, order by 0298) and the number an issued bill draws (0076): together they say what a linked record said on the day of issue.

## New
1. A header field, and a column of any table, may carry `via`: one or two links, each with the list it is read by. The field is then the linked record's.
2. Reading: the links of all rows, then the linked records, a hundred in one read. So a list can be asked for named records (`recordIds`); it narrows a list the person may read already and opens nothing.
3. A place the maker may not read is named in the question and stays empty; no name and no number is told. It counts as a part left out, so that paper cannot be sent or signed.
4. Refused at the draft and in the compiler: amounts of money of a linked record, an item's prices and costs, pay, confidential fields, a link of another company's kind, a third link, a table with no column of its own.
5. The paper keeps which records and fields it printed this way (`linkedNames`). They decide who may open it and what a customer link must name. They are never read again to see whether they changed: a sent or signed paper holds what stood there.
6. An issued bill (it drew a number at Issue) prints linked fields as they stood at Issue, also when printed later. Every other kind of paper has no such moment and prints today's words.

## Doors and functions that change
- Schema `DocumentTemplateRevision`; `compileDocumentTemplates`; `documentOffers`; `templatePatchFromForm`, `canReviseTemplateInForm`, `draftDocumentTemplate`; `renderReleaseDiff`; the form page; the prompt lines.
- `readDocumentTemplateSources`, `linkedPaperReader`, `renderTemplate`, `mayOpen`; the list contract (`recordIds`).
- Migration 0346: `document_module_generated_allowed`, `document_paper_shows`, `contact_version_allowed` (last text 0324) and `staff_member_closed_part` (last text 0345), each stated again; one new function without a grant of its own.
- A new surface reader. `via` stays closed in the real sign-in.

## Questions
None so far. No role, permission, account or tax rule is new.
