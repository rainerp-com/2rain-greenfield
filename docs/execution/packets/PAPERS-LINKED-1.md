# PAPERS-LINKED-1 — a paper shows what stands on linked records

Status: BUILT (finished by the joining lane of BATCH-273; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-24, `packet/PAPERS-LINKED-1` from `packet/BATCH-270` b07ff7aaa. Critical: migration `0324_papers_linked` (rights and freshness of a printed file). Reader rung `LINKED_PAPER_SURFACE_READER` 235. Review: ACCEPT, round 3, at `4b9bcf4d1`. PROOF-2 list, MAKE 10 and 17.

## Start
- **Existed:** a paper printed the record's own fields and its own lines (`document-templates.ts`), kept the rows and revisions it was made from (0060), and every door asked one SQL check. The record's read already worked out its totals and named those it withheld.
- **Missing:** records that link to the record, what stands under them, and those totals; people typed them again. OWNER-PRINT-1 (stopped, unmerged) has own-line sums and a staff page; neither is taken.
- **Slice:** two layout blocks in the same template, change kind, form, drafter and approval: `linkedTable` (columns, order, sum, one table under each record; two levels) and `worked` (a total or worked-out field the record's read already gives).

## Claims
1. Sections 2,400.00, 1,500.00, 700.00 print with their lines and a sum of 4,600.00; with a discount of -30.00 the total on the paper is 4,570.00, the figure of the page. Nobody types it. A hire with its deliveries prints by the same code.
2. The paper is read with the maker's rights. A table, a column, the lines or a figure they may not see is named, nothing is made, and only a second press for exactly that list makes the paper without them. It is never printed as 0, and a part of a sum is never printed as the whole.
3. **(B1)** A made paper keeps its bytes whatever happens to the linked records later. Who opens it, or its signature bundle, is asked what its maker was asked: every list, field and figure, own records only and hidden cost included. One thing missing: 404 "This paper shows something you may not see, so it does not open for you." The approver reads which role a printed figure keeps out, whether the paper or the restriction came first.
4. **(B2)** A paper with parts left out is for use inside: no link, e-mail, signature or waiting move takes it, its file name ends "(parts left out)", and the sender reads why.
5. **(B3)** Every printed or added amount is in the paper's currency: a fixed one is refused in words at the draft, a stored one when the paper is made (columns, sums, lines, totals, the record's own money). Amounts in the new blocks print with their currency.
6. **(B4, rule J)** The company names the stages of the linked record that are left out, and the approver reads them. None named: all are printed, each with its stage beside it. No stage is guessed from its shape or its mark. **(B5)** A printed stage is a printed field: a customer link must name it ("Stage of Delivery"), and it needs its own disclosure right. Without a name of its own that right was the field's ID, already the right to report on it, and a release with such a link could not be served: `customer_disclose_permission` names it, for the owner's seat (0233) too.
7. A customer signs or answers only while what is printed or counted of the linked records is as it was: stored values are compared, not revisions. A remark, a stage that counts the same, or a new record in a stage the total never counts stops nothing; a price put back signs again with the same invitation.
8. A customer link names every printed column and figure to the approver; a figure has its own disclosure right, as a field has.
9. A paper without the new blocks has the same bytes (digest taken from the base), sources and reader floor as before. Both blocks stay closed in the real sign-in, in the worker and in the database. No role, change kind or account is new. One right has a name of its own: to show a stage to a customer. Only the owner's seat gets it, and only through a live link the owner approved that names that stage.

## Decisions
- **After the signature:** the record's own lines cannot change under a signed paper today; linked records can, unless the company sets "What was agreed stays" for them. A move that waits for the signature then refuses while a printed or counted value differs. The approver reads this.
- Limits: 100 linked records, 300 rows under them or behind a figure, 25 lists a paper; more is refused in words with the count. **100 records with 300 rows: 3.2 to 3.4 s** here for press, making and storing (the limit is 20 s).
- Rows always have an order; when none is chosen it is the line number, else the first column. The approver reads it.
- A total whose rule reads more than the stage (another field, a date window) cannot tell beforehand which new record counts, so there any new record stops the signature, to the safe side.
- At most 50 stored values of each record are compared (an address holds 16, a date with a time 9); more is refused in words at the draft. The headings of the lines go to a new page with their first line.
- An empty value prints as "-" and a choice as its name in the new blocks only. A number whose type names no currency (an item's standard cost) prints without one.
- The form holds one linked table; the language allows more. The page writes the total as it always did (4570); the amount is the same.
- **For the join:** the assistant's prompt grows by about 4,500 characters for the shipped application, for every company. It names links only, not their columns again.
- `db/schema.snapshot.json` on the base lacked 0299 to 0303; it is regenerated here, so its diff is larger than this packet.

## Not built (listed)
- Clocked hours on a paper: refused at the draft, because a paper could not tell later whether they changed.
- Names of linked records (a section's supplier) as columns; a link through a third record.
- The staff page of OWNER-PRINT-1; opening the blocks in the real sign-in.
- A maker who sees a shared list only by a tick of the role gets "unavailable", not the question.

- Under a total of totals, a new record that is not counted but has lines of its own still stops the signature: the safe side.
- A link that already prints the record's OWN stage as an ordinary field shows the customer nothing until the owner next makes a design live, which gives the right. The shipped application has no such link.
- What a button made or billed (MADE-PLAN-1) cannot be printed yet; refused in words at the draft (BATCH-273).

## Controls
19, listed in `test/evidence/PAPERS-LINKED-1.expected-red.json`; each names live text on the joined tree. The lane ended before it wrote which of them it had run red: all 19 are for GitHub, on the joined batch.

## Gates
The lane wrote no results. On the joined tree of BATCH-273 its three PostgreSQL files and `test/unit/linked-paper.test.ts` were run; the counts stand in that record.

## Test it yourself
1. `node --import tsx --test test/unit/linked-paper.test.ts` (ten seconds): form, drafter, refusals, exact sums, old bytes.
2. By clicking, in the demo: build a job, sections with a price and a link to the job, a total on the job. Customize, Document templates, Job: open "Records that link here", choose Name and Price, add up Price; under "Under the tables" choose the total. Approve, make live, open a job, Files, Generate PDF.
3. Take the right to read sections from a role and press Generate PDF: it names what is missing and makes nothing; press again and the paper has no sections and no total.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/linked-paper-clicks.test.ts` does 2 and 3 (about three minutes).
