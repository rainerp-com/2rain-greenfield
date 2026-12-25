# PAPERS-LINKED-1 — a paper shows what stands on linked records

Status: DESIGN, building
CI tier: pending full
Branch `packet/PAPERS-LINKED-1` from `packet/BATCH-270` b07ff7aaa. Critical: a migration (0304) with the rights and freshness check of a printed file. PROOF-2 list, MAKE 10 and 17.

## What exists
- A paper is a template revision (`document-template-schema.ts`); it is read by `document-template-sources.ts`, drawn by `document-pdf-worker.ts`, and kept with the rows and revisions it was made from (`document_versions.generated_source`, 0060). No later write reaches the kept bytes.
- A table reads only the record's own lines (`document-templates.ts:172`), a header field only a stored field (`:144`). The record's read already returns its totals and names those it withholds (`authorizeRollups`, `withheldFieldIds`); a list of records that link here exists (`referenceScope`).
- Every door asks one SQL check, `document_generated_allowed`: make, download, e-mail, the customer's link, approve or decline, sign. A move that waits for a signature has its own copy (0232). OWNER-PRINT-1 (stopped, not merged) has own-line sums and a staff page; neither is taken.

## Smallest version
Two new layout blocks in the same template, same change kind, form and drafter:
1. **`worked`**: a total or a worked-out field of the record's own read, printed at its declared decimals, as the page shows it.
2. **`linkedTable`**: records that link here through one named link: 1 to 6 columns, order by one column, a sum of one column, and `lines`: that record's own line table, or records that link to it, grouped under each. Two levels, never three.
Limits: 100 linked records, 300 rows under them; more refuses in words and prints nothing.

## Who may see and do it
No new right. The template goes through the existing review; the approver reads link, columns, order, sum and lines. Making a paper asks the maker's own reads. A linked type, column or total they may not see (no right, own records only, a hidden cost) is **left out whole and named**: Generate answers with the list and makes nothing until pressed again for exactly that list; the preview names it too. A partial sum is never printed. To open the paper a person needs the read of everything it was made from, as today.

## Kept with the paper
Each linked table, its lines and the records behind a printed total are stored as sources: path of links, IDs, revisions. Making, answering and signing compare the live set, so a section changed before the customer answers asks for a new paper, as a changed line does today. After that nothing is compared on download: a changed or archived section leaves the signed paper readable. What was left out is stored as well.

## Worked amounts
Sections 2,400.00, 1,500.00, 700.00: table sum 4,600.00; discount -30.00 on the job; the job's own total 4,570.00, on the page and on the paper. A section changed to 900.00 afterwards: page 4,770.00, signed paper still 4,570.00, a new paper 4,770.00.
Another trade: a hire order with its deliveries and their items; a service contract with its visits and their parts.

## Undo
Retire the template or put the earlier revision back; made papers stay. A release without the blocks refuses nothing it had.

## Stays out
Clocked-time totals on paper (their entries cannot be compared yet: refused at the draft); links through a third record; names of linked records as columns; sums of mixed currencies (refused in words); more than one linked table in the form (the language allows more); staff sign-in stays closed.
