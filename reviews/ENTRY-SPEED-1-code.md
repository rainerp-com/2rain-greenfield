Verdict: ACCEPT
2c71015dbe858272b994b8350fa4b0f9d1f30281

ENTRY-SPEED-1, read from the source with git alone. Nothing was run by me; the timings are the record's.
Read: the seven commits of its own, and the one program file the merge of the batch joined by hand.

## Musts
None.

## 1. Who may open what: as before
- The proof was never a record, and is not one now. A company opens because this person's own read of the list in that company is allowed; what comes back, and whether anything does, decides nothing. So an empty list, archived records only, or a first record of somebody else cannot give a wrong yes or no.
- It is the same read through the same gateway. The right to the list, the company, hidden fields and own records are decided there before any row is read. The long form asked nothing more: with no sort, search, figure or link, its extra checks have nothing to check.
- A refusal is thrown as before, and still becomes "Not yours to open"; any other failure is still neither offered nor called refused.
- A record of another company cannot come first: the company stands in the statement as one value now, where it stood as a list of one. With no company, or several, the old way is kept, and a missing company still stops the read.
- Between proof and read nothing is carried over: the page's own read is judged again. A record's company never changes after it is made.
- Two companies in one address are still invalid, as is one that is not offered.
- Shared types are judged by their company-owned list, launchers by the list of companies, and engine lists by the engine's rights: untouched. The design check already demands a list with exactly one company as the proof, so the new error for a list without one is not met.
- One gain not in the record: a list too slow to read to its end made its company vanish from the choice. It no longer does.

## 2. Does anything tell more
- No sentence, number, tab or menu entry does. The one row stays inside the function.
- Refusals: decided before a row is read, written down once, the same page for a record that is there, elsewhere or nowhere. Tested.
- The new `rowsAlone` is server code only (the gateway's third argument, set in one place). It leaves out a count that this page never showed.

## 3. Side by side
- Not one snapshot, and it was not one before: this page never held one. Each part reads by its own rights.
- What waits is now read at about the same time as what the list tells, not after it. If a request is answered between the two, it may be named once under "These wait for you", with the words that it is not in the list. The record says so. Harmless: the answer is checked again when it is given. The other way round, a request made in that moment in another company may be missing until the next load. The record does not say that; it is the same as having opened the page a moment earlier.
- No deadlock: what waits gives its connection back before it waits for the list. The page is not read inside a page snapshot. Should somebody put it in one, the parts would queue, and still not block each other.
- Load: the main pool has six connections. One such page may now hold about two more at its busiest moment, for a shorter time, and one count per company less is made. No part keeps a connection while it waits for another part. Many people at once wait in line, as before.
- The menu is loaded before the page is drawn, so closed lists stay out of it.

## 4. The page of what waits, with 500 waiting
- 449 ms with two companies and 468 with three, from 725 and 778; the list itself takes 235 to 278. Under twice the list, but only just. By the same share GitHub's 1,518 and 1,635 would come to about 950, and the slow machine's 2,088 to about 1,300, under the unchanged limit of 2,000. That is my reckoning; the pull request's own run must show it.
- What is told to whom is unchanged but for the moment in point 3. What the list tells is still taken off before anything more is read of a request, and each remaining one is judged as before.

## 5. Controls and rule zero
- `es1-refused-company-opens` turns a refusal into an offer and is caught by two tests; `es1-the-whole-list-again` is caught by the rows PostgreSQL itself counted. Both protect what they say.
- The test holds every kind of page of the design against the old way, for each kind of person. That is the right proof for this change.
- All 488 break-it controls on the nine changed program files still match exactly once.
- Rule zero holds: no type, list or page is named in the program.

## The other two changes
- 200,000 parents: the same conditions (tenant, environment, company, read scope, archived, stage), now in one map. No parents, or a line without one, still counts as no. The company beside the ID stood in the same join already.
- `listRecords` serves every plain list read; the rows and their order are the same.

## Small, none of it holds the merge
1. "The entry does not take longer the more records there are" is not shown for somebody who sees only their own and has none: PostgreSQL may walk all the company's records to find that out. The test checks the number of rows only for the person who sees all. It tells nothing new, for the old way walked them too; the sentence in the record should say it.
2. Nothing tests the moment in point 3 by itself. The words of the page are covered by the older tests.
