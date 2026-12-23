Verdict: REVISE
cf3daa0d2aa843c9ff0f78d205cfdd7e251dbd43

Base read: packet/BATCH-256 e785aab0c; the lane's own commits only (its merge of 38bb5b898 brought the batch's own files, nothing changed by hand in them).
The fence itself holds: I found no way for an amount, quantity, account, tax, link or day to pass as "only words". Two defects are about words that become untrue without anybody being told.

## Blocking

**B1. Typed words are kept beside other goods.** `open-item-capability-executor.ts`, `keepTypedWords`.
- What it compares: amount, role, tax code and copied cells that are not words. It leaves out every word field (`!words.has(fieldId)`), also the words the button would write now. So it never sees that WHAT is billed changed.
- Scenario: order line "Oak door", 40.00. Bill lines. The draft's words are corrected to "Oak door, left hinge". The order line is changed to "Pine door", still 40.00. Issue refuses, rightly, and says to use Bill lines again. Bill lines drafts the line again with the old words, says nothing (`wordsDropped` 0), and Issue now succeeds. The issued invoice, its PDF and the customer's link say "Oak door, left hinge" for a pine door.
- Run: I called `writeSuppliedDraft` of this SHA with a stand-in for the database. Button's words "Pine door (PD-7)", 40.00: stored line `40.00, "Oak door, left hinge"`, dropped 0. At 41.00 (control): "Pine door (PD-7)", dropped 1.
- The same happens for 2 x 20.00 changed to 4 x 10.00 (the Customize form copies a quantity only for priced lines), for another product linked at the same price, for Collect (another record name, 2 h x 45 to 3 h x 30) and for Bill time (the supply key is the entry IDs, so an entry moved to another day at the same length keeps "5 December").
- Text copied by the owner's `copy` (a serial number, a unit) is a word field too, so it is not compared, though claim 5 says "copied values".
- The packet's test holds the defect in place: "typed words outlive a line drafted again..." gives the order line the new text "By the window" and expects "Hall chair" to stay, without a note.
- The brief asks for kept words only while the claim (source, quantity, price, amount, tax, day, currency) did not change; claim 5 says the old words "may be untrue" otherwise.
- Fix: also compare what the button would write now with what it wrote then (the first old value of each typed word field since the claim, compared in the database so no value comes back), and copied text the person did not type over. Different: write the fresh words and count the line in `droppedWordsNote`. A source line that moved without changing what it says (a note, a date) still keeps the typed words.
- Test: order line text changed at the same amount; product changed at the same amount; 2 x 20 to 4 x 10; a time entry moved to another day. Each: fresh words and the note. One control that removes the new comparison.

**B2. The draft's name can be written into another field of the invoice.** `supplied-line-words.ts`, `draftName`.
- It takes the first text field of the invoice that nothing reads. The naming field of a record type is its FIRST field (`apply/record-type.ts`). When something reads that field, the next free text field is filled instead, whatever it means.
- Run on this SHA with the lane's own fixture plus one text field "Customer PO": the name goes into Name. Add a button that raises a reminder and copies the invoice's Name onto it: the name goes into **Customer PO**. By reading, not run: a check that reads Name does the same, and so does an invoice type whose first field is its Number.
- Result: the customer's invoice shows "Acme · CAD 140.00 on 2026-12-22" as the customer's own order number. No preview, approver's text or press note says that this field is filled; `render.ts` never mentions a draft's name at all.
- It is triggered by a later, unrelated design change, so the owner has no reason to look.
- Fix: write only into the field that names the type (what the pages use: the first resolve key), and only while it is a word field that the button leaves blank; otherwise give no name. Say in the preview and the approver's text which field gets the name.
- Test: the two designs above (no name anywhere, Customer PO stays blank). One control.

## Checked and sound
- **The proof.** Every accepted write goes through `updateRecord`, whose columns are exactly the patch that `updateChanges` lists, under the row lock, in one transaction. Changed and changed back: both documents name the amount, refused. Two edits in one: the amount is named, refused. A write without a document (a header re-deriving its lines, an engine): the revisions do not add up, refused. Archive and restore write `archiveStatus`, a link writes its relation: neither is a column of the line, refused.
- **Redaction.** A redacted value compares equal to another one, so it would read as "no change". No line field is redacted today (`projections.ts` writes PUBLIC or INTERNAL only). Say so beside the query, or treat a redacted pair as changed.
- **Numbers** are compared as numbers only when both sides are plain decimals and the field is not text; "1.0" and "1" are different texts.
- **Later designs.** The serving release decides. A text that a rule reads from now on turns an earlier correction into a claim, so Issue refuses and the button repairs it. The other way round is harmless: stored results of a formula are fields of their own.
- **Word fields.** ID grammar and the search pattern agree (no hyphen or underscore before the colon). New places in the four payloads read as "part of the claim". `surfaces.` is allowed whole; I found no server reader of it that sets an amount.
- **Locks.** Old lines, then header, then new lines: the documented order. Issue holds the header and compares the line set the person reviewed, so an edit during Issue is refused or waits.
- **Privacy.** Names are asked with the right of the person pressing, for all fields used, and "cannot be answered" is a no. The new read returns field names only. Owner-built types have no shared names, so a holder of names only does not see the amount in a draft's name. Only public and internal text fields can be chosen.
- **Live button.** The words change finds one button by ID, type and label, touches only `words`, and taking them off gives back the same bytes. A button without words keeps its digest and rung. An issued row is never re-drafted.
- **Controls.** The 11 new ones and the re-pointed `BILLING-1-s3b` one find their text exactly once and remove what they name. No older test was weakened.

## Not blocking
1. A line whose text another button copies on is "claimed": correcting it is refused with "(Item). Only its words can be corrected here", which contradicts itself. Say that another button uses this text.
2. The draft's name keeps the first amount after Issue ("CAD 140.00" in front of a number whose total is 240.00 after a second press), and a PDF that prints the name shows it to the customer. The record admits it; better without an amount once issued.
3. The first text of the order line is suggested even when it is a note. The page names the field; the customer reads it. Suggest it only when its label matches, else the linked name.
4. With no `view` or no `replaces`, `keepTypedWords` drops typed words and reports 0. A supplier that forgets them loses words in silence. Make both required in the type.
5. `suppliedLineStates` has the same trap: `claims` is optional. `openDraftsOf` does not need it today.
6. Claim 5 is proven for a changed amount only: no test for role, tax or copied values.
7. The kernel note should say that text the owner's `copy` put on the line may be corrected too.

## Gates that must stand where @@GATES@@ is (not counted as a defect)
Typecheck, eslint and prettier; the unit files touched (invoice-words, time-billing, g16-linked-reads-s2, rental-customize-discovery) and repository-hygiene; PostgreSQL: invoice-words, invoice-words-charges, invoice-words-link, builder-line-billing, time-billing, owner-clicks-sale, -repair, -add-boxes, starter-install, three-in-one-rental, -repair-billed, -together; `regen-shared --check`; the 11 controls red and restored, and the BILLING-1 one; the peak database size of the new files; what was not run.

## Join notes for BATCH-259
- **Reader:** `DOCGEN_WORDS_SURFACE_READER` 156 must become 169. BILL-TAKEN-1 also took 156, and BATCH-258 already uses up to 162. Git merges both without a word; only the rung table sees it. Shards 252 and 253 are taken by others too.
- **BILL-TAKEN-1, silent loss:** there `stale` is keyed by the billed unit (`unitId`), here `replaced(line.record_id)` looks it up by order line. Joined as they stand, a taken line finds no old row: typed words vanish and no note is given. Use the unit's key. Do not key by order line: two slips of one line would swap words.
- **BILL-TAKEN-1, words:** `takenDescription` must fill the line's words for taken units; do not write `words` as well (two cells for one field refuse as `openItem.supplyUnbound`). Its text holds the quantity ("7 EA · Order 1/1"), so B1's fix must cover it: 7 at 10.00 changed to 5 at 14.00 must not keep "7 EA". Pass `suppliedClaims`, `view` and `replaces` in every `writeSuppliedDraft` and `suppliedLineStates` call; a missing one compiles.
- **BILL-AT-CAP-1 (in BATCH-258), merges clean, behaves wrong:** `billing-page-facts.ts` compares raw line revisions, so a corrected word marks the record "touched" and a list never bills it by itself. Use `editsSinceClaim`, or decide it and say so on the page. A changed draft name moves the header revision and does the same.
- **BATCH-258:** its `const changed = (): never => refused(...)` must give way to this packet's `changed(row, why)`; the BILLING-1 control must point at the new text.
- **MERGE-RECORDS-1:** `requireLiveNames` reads `supply.lines[].cells`; run it on the lines `keepTypedWords` returns. It holds live the customer and records named by a cell, not the product whose name is copied as text. Its archive leaves a change document, so the fence refuses a merged line.
- **RETURN-CREDIT-1:** a credit target's `describeFieldId` stands at `documentGenerations.target.describeFieldId`, which is not on the list here, so that text counts as claimed. Harmless while credits are not supplied lines; add it when they are. Any reader it adds of an invoice line's text makes that text uncorrectable (note 1).
- **BILL-LINES-STAGE-1:** conflicts in `docgen-bill.ts`; a line stopped by its stage must not lose typed words when it is withdrawn and drafted again later (nothing carries them over today).
- **LOT-SERIAL-2:** a serial number copied as text onto the line is a word: a person can type over it and Issue accepts. Bind it, or name it as a reader, if it must be true.

## Not verified
No test, database, browser or GitHub run. Read or run as pure functions only: the PDF, the link, the clicked pages, the timing of two people, query plans of the change history on a large tenant, the regenerated lists, and the merged result with any other row. The stand-in run of B1 shows the function's choice, not a full press.
