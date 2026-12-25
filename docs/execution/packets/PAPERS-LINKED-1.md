# PAPERS-LINKED-1 — a paper shows what stands on linked records

Status: BUILDING (gates running)
CI tier: pending full
Lane 2026-12-24, `packet/PAPERS-LINKED-1` from `packet/BATCH-270` b07ff7aaa. Critical: migration `0304_papers_linked` (rights and freshness of a printed file). Reader rung `LINKED_PAPER_SURFACE_READER` 223, shards 451, 452, 456: provisional. PROOF-2 list, MAKE 10 and 17.

## Start
- **Existed:** a paper printed the record's own fields and its own lines (`document-templates.ts`), kept the rows and revisions it was made from (0060), and every door asked one SQL check. The record's read already worked out its totals and named those it withheld.
- **Missing:** records that link to the record, what stands under them, and those totals; people typed them again. OWNER-PRINT-1 (stopped, unmerged) has own-line sums and a staff page; neither is taken.
- **Slice:** two layout blocks in the same template, change kind, form, drafter and approval: `linkedTable` (columns, order, sum, one table under each record; two levels) and `worked` (a total or worked-out field the record's read already gives).

## Claims
1. Sections 2,400.00, 1,500.00, 700.00 print with their lines and a sum of 4,600.00; with a discount of -30.00 the total on the paper is 4,570.00, the figure of the page. Nobody types it. A hire with its deliveries prints by the same code.
2. The paper is read with the maker's rights. A table, a column, the lines or a figure they may not see is named, nothing is made, and only a second press for exactly that list makes the paper without them. The preview says it as well. It is never printed as 0, and a part of a sum is never printed as the whole.
3. A made paper keeps its bytes and can be opened whatever happens to the linked records later. To open it a person needs the read of every list it was made from, a printed figure's records included.
4. A customer signs or answers only while the linked records and their lines are as printed; a move that waits for the signature refuses once one of them differs. That is what a changed line of the record itself already did.
5. A customer link names every printed column and figure to the approver; a figure has its own disclosure right, as a field has.
6. Amounts in more than one currency are never added up; a figure in another currency than the paper is refused at the draft.
7. A paper without the new blocks has the same bytes, sources and reader floor as before.
8. Both blocks stay closed in the real sign-in, in the worker and in the database (`STAFF_PARTS_CLOSED`, `staff_member_closed_part`). No new right, role, change kind or account.

## Decisions
- Limits: 100 linked records, 300 rows under them or behind a figure, 25 lists a paper. More is refused in words with the count.
- Rows always have an order; when none is chosen it is the line number, else the first column. The approver reads it. Rule J: nothing here reads a stage.
- An empty value prints as "-" and a choice as its name in the new blocks only.
- The form holds one linked table; the language allows more.
- The page writes the total as it always did (4570 or 4,570.00 by its kind of number); the amount is the same.
- `staff-kind-fields.json` names seven new words that decide nothing; the two block names stand in the closed list.
- The assistant's prompt names links only, not their columns again: about 4,500 characters more for the shipped application, for every company.
- `db/schema.snapshot.json` on the base lacked 0299 to 0303; it is regenerated here, so its diff is larger than this packet.

## Not built (listed)
- Clocked hours on a paper: refused at the draft, because a paper could not tell later whether they changed.
- Names of linked records (a section's supplier) as columns; a link through a third record.
- The staff page of OWNER-PRINT-1; opening the blocks in the real sign-in.
- A maker who sees a shared list only by a tick of the role gets "unavailable", not the question.
- A hidden cost column is left out by the same code; only whole tables, lines and figures were run on PostgreSQL.

## Controls
@@CONTROLS@@

## Gates
@@GATES@@

## Test it yourself
1. `node --import tsx --test test/unit/linked-paper.test.ts` (ten seconds): form, drafter, refusals, exact sums, old bytes.
2. By clicking, in the demo: build a job, sections with a price and a link to the job, a total on the job. Customize, Document templates, Job: open "Records that link here", choose Name and Price, add up Price; under "Under the tables" choose the total. Approve, make live, open a job, Files, Generate PDF.
3. Take the right to read sections from a role and press Generate PDF: it names what is missing and makes nothing; press again and the paper has no sections and no total.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/linked-paper-clicks.test.ts` does 2 and 3 (about three minutes).
