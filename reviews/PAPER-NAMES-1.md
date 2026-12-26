Verdict: ACCEPT
d3e0b756e0f3b6afe81db1e5a6dd18a6ef3f6c85

Code review of PAPER-NAMES-1, the packet's own commits on base 8ad8ed8eb, after my design read of 714973f11. Read by `git show`, `git grep`, `git diff` and `git log` only; nothing was run, so what a test proves is read from its text. The commit that came on top meanwhile (09a035f756: the pages walked once for link names, tests alone otherwise) was read too and changes nothing below. The record still has `@@CONTROLS@@` and `@@GATES@@` open; this verdict does not stand in for the gates.

## Blocking

None.

## The three points of the design read
- **B1, cured as ruled.** `recordNumberFieldIds` (linked-names.ts:77) finds the stored numbers by the pages' `reference` and by the shipped `..._id` names, a unit's code apart. Form and drafter offer none of them, as an own field or through a link; the compiler refuses them through `via`. A template that prints one already still opens in the form. I listed the shipped text fields by their names: no field that says something to a reader (a tax number, an outside number) is lost. The record says at its top that the shipped order, shipment and invoice stay without linked names; slip and work order are shown on types built from blocks.
- **B2, cured.** `linkBefore` is asked for the row's own link, header and lines alike, before the linked records are read (document-linked-names.ts, `nearNow`), so the record of that day is also the one kept in `linkedNames`. The test sets the site anew, changes its name, its address, its date with time and its keeper after Issue, and expects the words of the day.
- **B3, cured for who has no right to the type.** 0346:231 restates 0301's text with `linkedNames`; the test expects no line and no bundle, and the control breaks exactly that clause. One group is still told more than the ruling says: first point of "Build in".

## Every door
1. **Button, email, preview** make papers, all through `renderTemplate` with the maker's view. An email takes only a whole paper. No list of papers, workflow, company rule, assistant or staff worker makes one.
2. **Rights when made.** The row's own link, the linked list, the second link and the field are each asked of the gateway before anything is read, old words included. A link to a record that is not seen is told by its place alone.
3. **Costs, pay, hidden fields, own records.** Decimals, money, item prices and confidential fields are refused by the compiler. A field a role does not see, and a type it sees only its own records of, cannot stand in one design with a paper that prints it, in either order (unit test).
4. **Other company.** A company's list is always asked with the paper's company, and 0346 compares it again. `recordIds` in a list request only narrows the read; the test asks for another company's client by its ID and gets nothing.
5. **Archived and merged.** Header links are read as stored, line links by a join without an archive condition, the records with archived ones: the name prints on both.
6. **Older paper downloaded, bundle:** `mayOpen` asks for every record and field on it. With the list gone, the right to the type by the design it was made with; closed where some role saw only a part.
7. **Customer's link and signature.** Bytes and `inputDigest` hold the names; the linked records are never compared. Each linked field needs its disclosure right, and the control proves it.
8. **Re-print.** A bill that drew a number prints the day of Issue; without that document it is refused in words.
9. **Older templates** have no `via`, no new key in the source and no new reader. Their own table may now have 300 lines instead of 100; SQL, the signed move and the service agree on it.
10. **Real sign-in:** `via` is closed in `STAFF_PARTS_CLOSED` and in SQL.
11. **Figures:** 3 and not 6, F-10, Filter 10 inch, Maple Farm, 12 Hill Road, SN-4471 and the site are expected in the PDF, by request and by clicks.
12. **Controls:** nine, each breaks one clause and names a failure that comes from it.

## Build in (no new round)
- **The signature door for a role held in one company.** `document_names_right` (0346:14-15) takes a right held in this company as enough for a type every company shares. The gateway does not: in such a role that right has no effect without the mark for shared names (0240). The packet's own test shows both: the buyer holds the right to items in one company, the paper does not open (404), and the database function would say yes. `signatures()` asks only the database, so this person would still read the paper's name, the signer and the time. The same holds for a printed field that the tick or the names do not show. My cure in the design read led there. Not blocking: a paper also needs the right to the company's name in all companies, which a role held in one company does not have (`COMPANY_NAME_NOT_READ`), and `via` is closed in the real sign-in; only two hand-made memberships together, as in that test, reach it. Close it before either opens. Cure: for a shared type, count the right only when held for all companies, or together with the shared-names mark in the same role; and let `signatures()` ask `mayOpen` for each line's version, as the bundle does. Red test: that buyer, no lines; with the mark, the line is back.
- **When it is joined to BATCH-276** (b21b6b725): `0346` is taken by `0346_move_in_books.sql`. The next free number is needed, and `staff_member_closed_part` must start from the last text there: it has `('addBookingSlotTasks','$.**.placeChanges')`, which this file lacks. Joined as it stands under a later number, it would open that part again for signed-in owners in the database. LOST-UNIT-2's closed parts likewise. The other six restated functions are not touched there. The moved controls must follow the new file name.
- **Tests still missing, in this order:** an item renamed after Issue, printed in the line table of an issued bill (the most ordinary case; the code is the same as the header's); an archived item in a slip's line; a type shared by all companies that links to a record of the other company; the withheld field when an old paper is opened.

## Filed
- A customer can read, but no longer sign, a paper whose linked list a later design took away: signing asks today's design, as for the other tables.
- An imported template may still print a stored number as an own field; only `via` is refused.
- Whole numbers of a linked record can be chosen, "Asked line · Quantity" among them: the 6 of the order then stands under its own words.
- An old paper whose list is gone is judged by the roles of the design it was made with; a restriction made after it and before the list went is not seen.
- The assistant's new sentence stands after a semicolon in the middle of the older one.
