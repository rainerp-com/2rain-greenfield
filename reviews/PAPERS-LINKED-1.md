Verdict: ACCEPT
4b9bcf4d1d230f11e6adb4361d792248f4e81742

# PAPERS-LINKED-1, Round 3
Reread: only the difference d79e609f8..4b9bcf4d1. Read only: no test was run by me, and the record still holds @@CONTROLS@@ and @@GATES@@, so "green" is not claimed here. B5 is repaired. Nothing blocks the code. One crossing with batch 271 must be repaired in the join (crossing 1).

## B5, the printed stage on a customer link: done
My case: 2,400.00 "Planned" and 900.00 "Held, does not pay", no stage left out, customer link "Show every delivery".
- **A link that does not name the stage is refused:** yes, in words, when the design is compiled (`packages/compiler/src/documents.ts` 138): the paper "prints the stage beside each record of a linked table", and the link "does not say so". A drafted link names it by itself (`targets.ts` with `paperFieldIds`).
- **Its approver reads it:** yes, "Stage of Delivery" (`render.ts`, `stageLabel`).
- **The database asks too:** the stage now stands in the paper's `fields` (`document-linked-sources.ts` 561, 613, 660). So `contact_version_allowed` compares it with the link and asks the right to show it, and the check that a field is open to staff reads it.
- **The right can be taken away:** yes. Without it the customer reads nothing at all, not the paper without the stage; given back, the paper opens again. Tested both ways.
- **Links approved before:** a paper without a linked table names the same fields as before, so its link compiles as before; nothing live becomes stricter. If a company later gives stages to a record type that such a paper prints, that change is refused until the link is taken off and added again or the paper says which stages are left out. The sentence says so.

## The right with a name of its own (90fc2aa00): no wider right
- Before, the right to show a stage had the ID of the stage itself, which is also the right to report on it: who may report could have shown it to customers. Now they are two rights. That is narrower.
- Only the owner's seat gets it, and only when a live link that the owner approved names that stage (`staff_owner_document_grants`: the text of 0233, one line changed). No role gets it by itself.
- Closed in the real sign-in as before: `linkedTable` and `worked` stand in the closed list of 0304 and in the worker.
- One effect to know: a link that already prints the record's OWN stage as an ordinary field asks for the new name after the migration. It shows the customer nothing until the owner next makes a design live, which gives the right. It fails closed; the shipped application has no such link.

## The small points of round 2
1. A record the total does not count: **done** when the total's rule reads only the stage. A new 300.00 in a stage never counted stops nothing; one that leaves that stage is seen. Where the rule reads more, any new record still stops the signature, and the record says so. Not said: under a total of totals, a new uncounted record WITH lines of its own also still stops it. Safe side, words only.
2. Tall headings: **done** (`document-pdf-worker.ts` 194 and 208): headings, record and first line stay together; tested at eight page positions.
3. More than 50 stored values: **done**, refused in words at the draft, and the database text no longer has that limit.
4. Signature bundle: **done**, a case and a control.

## Restated functions, tests, controls
- New here: `staff_owner_document_grants`, from 0233, its last text; one line differs. `contact_version_allowed` differs only in how the right is named. No guard is lost.
- Nothing was made weaker. Nineteen controls; each `original` stands exactly once and each named test exists. Two older manifests (`DOC-GRANTS-1`, `X14-CUSTOMER-LINKS-S1`) follow the text to 0304. No control anywhere still points at a text that 0304 replaced.
- `papers-linked-cancelled-printed` is now stopped by the database (404 instead of 201) before the page is read. The reason is right, the wording is general.
- RULE J: kept. The refusals rest on what the design says: which stages are named, which fields are printed.

## Only words left, may ride the joined batch
Status line (still "round 2"), @@CONTROLS@@, @@GATES@@; claim 9 says "No new right": say that a printed stage has a right of its own; the half sentence under point 1; the note on links that print the record's own stage.

## For BATCH-273, on top of 271 (081c3616a) and 272
1. **MADE-PLAN-1, to repair in the join.** Batch 271 has a new kind of total: what a record's own button made or billed (`source: 'made'`, `line-totals.ts` 869 and 940). It has no link to the record, and for what was raised its `relationId` is even the button. `paperPathsOf` takes it for a linked list. The owner could then choose "Billed so far: 2,400.00" for a paper and approve it, and every press would end in "unavailable". No wrong figure is printed. Refuse it in words at the draft, as clocked time is (`linked-paper.ts` 122 and 380), also inside a worked-out total. One unit test.
2. **SECTIONS-ONE-BILL-1, joined test on a signed job** (2,400.00, 1,500.00, 700.00, agreed 4,570.00):
   a. Billing half of the first section after the signature changes no printed value: the next move that waits for the signature still goes through.
   b. When the press or a step moves the section to another stage: with stages named to leave out it still goes through; with every stage printed the paper differs, the move is refused and the Signatures section says so. That is what the approver read; the owner should see it once in the test.
   c. A section moved to another job, archived or cancelled after the signature: the move is refused.
   d. Two at one moment: the customer signs while the office bills a section. The answer locks the lines, then the sections, then the job; the press takes its keys, then its own rows. Expected: one waits, neither ends in a deadlock.
3. **BILLED-STANDS-1:** a cancelled section with its record raised again: the paper prints it once, with its stage, or leaves it out.
4. **`staff_member_closed_part`:** start from 271's last text (0316) and add the two rows (`linkedTable`, `worked`); keep `STAFF_PARTS_CLOSED` the same. The try branch used 0302 and the code of an earlier round: do not take it.
5. **Migration:** after 271 (to 0316) and 272's six, 0304 moves behind them. Seven manifests name `0304_papers_linked.sql`: PAPERS-LINKED-1, DOC-GRANTS-1, X14-CUSTOMER-LINKS-S1, SIGNED-MOVE-1, DOCS-1, BATCH-266 and BATCH-268. Move them all.
6. **Reader:** 271 is at surface reader 234. 223 is lower than that; take a new number above.
7. `serving-gateways.ts` in 271 and 272 still builds the old name of the right (1642 and 1563): keep `customerDisclosePermission`, or the page and the database ask for two different rights.
8. Any new door in 271 or 272 that hands out a kept file asks `mayOpen` first. I found none in their differences.
9. Regenerate, do not merge by hand: schema snapshot, page golden, `staff-kind-fields.json`, shards.

---


# PAPERS-LINKED-1, Round 2
Reread: only the difference 93d9f9294..d79e609f8. Read only: no test was run by me. The record still holds @@CONTROLS@@ and @@GATES@@, so "green" is not claimed here. B1 to B4 are repaired. One new fault blocks (B5), made by the repair of B4; it is small.

## Blocking
**B5. The stage that now stands beside each linked record goes to the customer without anybody having agreed to show it.**
- Where: `packages/postgres-provider/src/document-linked-sources.ts` 574-580 and 620-627. The stage is printed (`headings`, `cells`) and kept in `compare`, but not in the source's `fields`. `templateFieldIds` (`packages/canonical-model/src/document-template-schema.ts` 190-212) does not name it either.
- What follows: the list a customer link must state (`packages/compiler/src/documents.ts` 126), the sentence its approver reads (`packages/customization/src/render.ts` 1423), and the check for each customer (`contact_version_allowed`, 0304: `fields` against `disclosedFieldIds` and `customer_disclose_`) never see it. The check that a printed field is open to all staff (public or internal) skips it too. Claim 8 of the record ("a customer link names every printed column and figure to the approver") is not true for it.
- Example: a hire has two deliveries, 2,400.00 in stage "Planned" and 900.00 in stage "Held, does not pay". The owner names no stage to leave out, so both are printed with their stage. The owner then approves a customer link and reads: "The PDF shows the company name and Name, Note, Price, Agreed total." The customer opens the link and reads "Held, does not pay" beside 900.00. The right to show that field to customers was never asked for, and taking it away is not possible.
- The approver of the paper does read "each with its stage beside it". The approver of the link does not, and that is the person who decides what leaves the company.
- Smallest repair: put the stage's field in the source's `fields` wherever it is printed (then 0060's check and `contact_version_allowed` ask about it by themselves), and add it, for tables that print it, to the list the link must state, both in the compiler and where the link is drafted. One case: a link that does not name the stage is refused; with it named, the approver reads "Stage".
- No test sees this: the only paper sent to a customer in the tests with stages (HIRE) leaves "Cancelled" out and so prints no stage.

## Round 1, one by one
- **B1, who opens a kept paper: done.** `document-attachments.ts` 1155 `mayOpen`, asked in `read` and in `signatureBundle`. It asks own records only for every linked list, every printed and compared field that is withheld (item cost too), and the record's own page for each figure. My case: a fitter who sees only his own visits, paper "Fees: 100.00" made by the manager: 404 "This paper shows something you may not see, so it does not open for you." It names no figure. A shared-shelf paper with an item's cost: closed for the person without the cost right, open for the maker. Files of every other kind get NULL from `document_paper_shows` and open as before. A list that was retired since is still refused by the old SQL check. The approver reads it in both orders (paper first, or restriction first).
- **B2, parts left out: done.** Not offered (`contact_publications`), refused if asked for anyway (`contact_version_allowed`), never fulfils a waiting move, file name ends "(parts left out)", the sender reads why. The e-mail page cannot make one.
- **B3, currencies: done.** `fixed:USD`, `stored:...` and money made in Customize are read as currencies. USD section on a CAD paper is refused at the draft; an amount stored in USD is refused when the paper is made ("holds an amount in USD and this paper is in CAD"). Columns, sums, lines, totals and the record's own money are asked.
- **B4, cancelled records: done as ruled**, apart from B5. Cancelled 900.00 left out: 4,600.00 and 4,570.00. None named: 5,500.00, with "Cancelled" beside the 900.00. RULE J kept: the mark "cancels" is used only in a sentence, nothing is guessed.
- Smaller 1, a remark stopped the signature: **done for what is printed; half done for what is counted**, see new point 1. Values are compared, a price put back signs again.
- Smaller 2, linked records after the signature: **done**, the record and the approver's sentence say it.
- Smaller 3, headings on a new page: **done**, with a new small fault, see point 2.
- Smaller 4, 100 with 300: **done**, made and timed (3.2 to 3.4 s in the record).
- Smaller 5, wrong words on the e-mail page: **done**.
- Smaller 6, weak refusal test: **done**: the paper is still read and only the last step refuses; the same invitation signs when the price is put back.
- Smaller 7, 4,500 more characters of prompt: **told to the join** in the record.
- Controls and gates in the record: **not done yet** (still running).

## New smaller points
1. `0304` line 67: the number of live records must equal the number kept, also behind a figure that counts only some stages. A job's "Agreed total: 4,570.00" counts "Accepted" sections; somebody adds a new section of 300.00 in "Draft". The total is still 4,570.00 and nothing printed changed, yet the customer can no longer sign. It errs to the safe side, but claim 7 says it stops nothing. Repair it, or say it in the record.
2. `document-pdf-worker.ts` 206: `inner()` writes the headings of the lines without asking whether they fit; only 34 points are kept free. Round 1's code asked. Seven narrow columns with a heading such as "Quantity to be delivered on site" take four or five lines and run into the page number, or break across the page. Repair: keep the measured height of those headings plus one line.
3. `0304` line 53: a table whose columns need more than 50 stored values (three addresses at 14 each and one date with time at 9) asks PostgreSQL for more than 100 arguments and stops with a technical error instead of words. Rare; refuse it at the draft, or build the object in parts.
4. No case or control opens the signature bundle (the second door of B1) as a person who may not see a figure. The code is right; add one line to the case in `linked-paper-signed.test.ts`.

## Restated functions
All start from their LAST text; the added lines are the only difference: `document_source_allowed` and `document_module_generated_allowed` (0060), `contact_lock_source_lines` (0127), `transition_guard_signature` (0232), `contact_version_allowed` and, new in this round, `contact_publications` (0116; no later file restates it), `staff_member_closed_part` (0302). No guard is lost. A paper without the new blocks takes the old branches word for word.

## Tests and controls
Nothing was made weaker. Fifteen controls; each `original` stands exactly once in its file and each named test exists. The change of the page golden is only two script lines from this packet, not a changed page.

## For the lane that joins batch 271
- Provisional: migration 0304, reader rung 223, shards 451, 452, 456.
- If another lane restates one of the seven functions above, start from the last text and keep both additions; `staff_member_closed_part` goes together with `STAFF_PARTS_CLOSED`.
- New functions: `document_path_unchanged`, `contact_left_out`, `document_paper_shows`. The two of the first round (`document_path_records`, `document_source_rows`) are gone.
- Any new door that hands out a kept file must ask `mayOpen` first; the SQL check alone does not know own records only or a hidden cost.
- Regenerate `db/schema.snapshot.json` after the join: its diff also holds 0299 to 0303. Regenerate the section-blocks page golden and `staff-kind-fields.json`, do not merge them by hand.
- The assistant's prompt grows by about 4,500 characters for every company; check it against the other lanes' growth.

---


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
