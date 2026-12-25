Verdict: REVISE
93d9f929442ec1c17ca45ebfce204c5ba3b4adc4

# PAPERS-LINKED-1, full review, round 1
Base b07ff7aaa. Read only: no test was run. The record still holds @@CONTROLS@@ and @@GATES@@; this judges the code.
The frame is right: the linked records are kept with the paper as sources, one check for making, answering and signing, and the maker is asked first. Four things block. Each is in what a person reads or a customer signs.

## Blocking

**B1. A kept paper tells a figure that the page keeps from the reader.**
The maker is asked with `withheldFieldIds`, `previewOwnRecordsOnly` and `previewWithheldFields` (`document-linked-sources.ts` 139, 281, 444). Whoever opens the paper later is asked only for the read permission of each list (`0304` 57-116; the signed bundle the same, 0301 814). Two people hold that permission and still may not see the figure:
- *Own records only (READ-SCOPE-1).* Role Fitter reads Sections, its own only. The job's page says "Agreed total: not shown for your role". The office makes the paper with the total. The fitter opens Files on that job and reads "Agreed total: 4,570.00". Customize does not stop it: `ownRecordsProblem` (`role-reads.ts` 673-720) looks for names of the type's own lists, fields and links, and a `worked` block names only the total's ID, which stands on the job. A linked TABLE of Sections is refused there; the figure alone is not.
- *Item cost (COST-HIDDEN-1).* Items linked to a shared record, with the column "Standard cost": left out by name for a maker without the cost right, but the colleague's paper shows that same person 20.00. The same for a total of those costs. The record says "to open it a person needs the read of every list it was made from"; for a cost that is not enough.
- Repair: in `read` (and `signatureBundle`), for a paper whose sources have a `path` or `worked`, ask the gateway what it asks the maker: own records only for each path source, and the withheld fields of the header and of each path source against the kept `fields` and `worked`. Any hit: the same 404. Old papers have neither key, so nothing changes for them. Also let `ownRecordsProblem` refuse a printed figure added up from that type, as it refuses a printed table.
- Tests: both people, with the paper made by somebody else; a control for each.

**B2. A paper with parts left out can be sent and signed, and nobody is told; the signature then holds for any price.**
The maker reads what is missing. The person who sends it does not: `contact_publications` (0116) lists it first (newest) under the same file name, and `contact_version_allowed` (`0304` 303) lets it through, because a missing column is no undisclosed column. Its sources lack the sections, so neither signing (110-116) nor the waiting move (279) compares them.
- Example: a helper without the read of Sections presses Generate twice. "Job paper Gate.pdf" has "Discount: -30.00" and no sections and no total. The office picks the newest file and asks for the signature. The customer signs. Posts goes from 2,400.00 to 9,999.00. "Agree" goes through, and the Signatures section says nothing changed. Before this lane such a person could make no such paper at all.
- Repair: a paper with `leftOut` is for inside use. `contact_version_allowed` and `contact_publications` take none, and `transition_guard_signature` returns false for one. (The e-mail door is safe: it makes its own file and never says yes.) If the owner should want it anyway, the sender must read the same sentence first. A test: such a paper is not offered and not signable; a control.

**B3. A total in another currency is not refused. Claim 6 is untrue for every total of money.**
`workedCurrency` (`linked-paper.ts` 164-182) wants three letters, but `totalTypes` states the binding: `fixed:USD` or `stored:<field>` (`line-totals.ts` 1722, 1738, 4280). So the test at 182 never matches a total, line 267 never refuses, and the paper prints the bare number. Only a calculated field has a plain code. The columns have the same hole: `currencyIsBound` (`document-templates.ts` 346) knows only `moneyFieldType`, while money made in Customize is a decimal with its currency in `reportSource`.
- Example: Section price is "Money, USD"; the quote is a CAD paper. Drafted, approved and made without a word: "Total 4,600.00", "Agreed total: 4,570.00". The customer signs what reads as CAD 4,570.00 and is billed USD 4,570.00.
- With a stored currency: only Motor, USD 5.00, on the test's own CAD "Cost sheet" prints "Total 5.00". Refused is only the mix.
- Repair: strip `fixed:` and compare; use `currencyBindingOf` for printed, summed and line columns too. For `stored:` compare the read value with the paper's currency when the paper is made, and refuse in words (all rows, not only when they differ among themselves). Unit tests with USD on a CAD paper for a total, a derived total, a column and a sum; a control. No test touches this today.

**B4. A cancelled record stands on the paper at its full price, is added up, and cannot be told apart.**
`linkedTable` prints every record that is not archived (`document-linked-sources.ts` 302-440). The company's own total may leave a stage out (a total's filter reads the stage), the table cannot, and the stage cannot be a column, because the offers and the compiler know only ordinary fields.
- Example: Posts 2,400.00, Frame 1,500.00, Doors 700.00 and Gate opener 900.00, cancelled. The job's total counts what is not cancelled. The paper lists Gate opener 900.00 like the rest, "Total 5,500.00", and below it "Agreed total: 4,570.00". The customer signs both. A person can only archive the cancelled record or give up the table.
- Repair, within RULE J (no guess, the company says it): the block takes the stages to leave out as a named choice, in the form and for the assistant; the approver reads them, and reads "cancelled ones too" when none is chosen and the design marks a move as cancelling. Rows left out stay among the kept sources, so a change of stage is seen. The stage as a printable column if it is as cheap. Test: with a mark, without one, and a total with the same filter.

## Smaller points
1. **Refused though it still holds.** Any new revision of a linked record counts: a note that is not printed, a stage. A hire's delivery goes from Planned to Loaded: the customer can no longer sign, a waiting move asks for a new signature, and the Signatures section says "changed since" (0232 looks past the header's own moves only). Safe, but linked records live their own life far more than lines do. At least the approver's text (`render.ts` 1469) should say "any change, also one that is not printed, and a move".
2. **After the move nothing holds the sections.** SIGNED-MOVE-1 stops edits of a signed record; a linked section stays editable. Agreed at 4,570.00, Doors from 700.00 to 7,000.00, the job's total 10,870.00, nobody asked. Name it in the approver's text and the record; a real stop is its own packet.
3. **PDF.** When the lines under a record pass to a new page, the OUTER headings are repeated above them (`document-pdf-worker.ts` 183-193): a quantity of 2.00 can stand under "Price". Repeat the lines' own headings.
4. **Limits not proven.** 101 records refuse in a test; 100 records with 300 rows were never made. The lines are read one record at a time (100 reads, and 100 more when a figure adds up other lines), inside 30 seconds with the drawing, and 20 pages are the most. One timed test at the limit.
5. The refusal says "Press Generate PDF again" on the e-mail page too, where there is no such button.
6. `assert.rejects(sign(invite), /./)` (`linked-paper-signed.test.ts` 313) passes on any error. Name the refusal, and show that the same invitation signs when nothing changed.
7. About 4,500 more characters in the assistant's prompt for every company, for blocks that are closed in the real sign-in: say it to the join.

## Checked and right
- All six restated functions against their last text (0060 twice, 0127, 0232, 0116, 0302): only additions, no guard lost. A paper without the new keys takes the old path in each, extra or missing sources still refuse, and it opens as before.
- Path sources: tenant, environment, company, archive, one or two links; another company's record never counts; a record added, moved to another job, archived or changed is seen; order of IDs is the same on both sides.
- The table and the lines ask before they read, so a count is told only to who may read the list. A figure that reads a withheld one is withheld. A field hidden by role cannot be on such a paper (refused in Customize).
- A total's filter and date window: the rows' own fields and the record's own dates, both compared. Clocked time refused.
- Sums exact with BigInt; more than 100 or 300 refuses with the count; an unread rest refuses; nothing is cut.
- The yes is bound to the exact list; an e-mail is never made without a part. The customer needs the disclosure of each column and of the figure.
- Drawing of old papers: old code path, digest pinned. Closed in the sign-in: worker and SQL, both blocks.

## For the join
- `staff_member_closed_part` and `STAFF_PARTS_CLOSED`: other lanes state them again; take the LAST text plus the two rows. The same for `transition_guard_signature` and `contact_version_allowed` if another lane has them.
- `document_sources_held` (0301) reads the new sources by their list and needs no change, except B1.
- Numbers 0304, reader 223, shards 451, 452, 456. The snapshot diff also holds 0299 to 0303.
- MONEY-ASKS-1 and SECTIONS-ONE-BILL-1: once a section can be billed, a move on it changes its revision; see smaller point 1.
