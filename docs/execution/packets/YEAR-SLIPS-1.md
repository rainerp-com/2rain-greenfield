# YEAR-SLIPS-1: a paper for each row of a report

Status: PAUSED (the owner's order of 30 December 2026; parts A and B are built, part C is not begun)
CI tier: pull request
Branch `packet/YEAR-SLIPS-1` from main b4d5630f7b. A company adds this by choosing, in Customize, "A paper for each row" on a report of its own and a layout; it sees then a button that makes the papers; without it no report shows such a button.

**RULE ZERO.** Which blocks make this? The report over a source, the paper layout and the catalogue of sources, all three widened. Can a company build the same without us? Yes, on their forms or by the assistant. No code names a slip, a form number, a year or a country.

## New rights in the database, for the owner (part C; none is open today)
| Function, login `north_star_runtime` | | What it asks | In a sentence |
|---|---|---|---|
| `report_papers_make` | writes | the signed-in person of this tenant; that company, and the right to see and add files in it; everything the figures and the printed fields rest on; the running design and the state of rights; the last set that person saw | Keeps one set of papers, whole or not at all |
| the reading half of the source "Papers made by reports" | reads | the same, as of today, with the right to open files in place of adding them | Which papers there are, told only to who may open them |
| `report_papers_read` | reads | the same, as of today | The words of the papers asked for, to draw them |

Two tables, `report_paper_sets` and `report_papers`: no login reads or writes them directly, nothing in them is changed or deleted. Names, addresses and amounts printed on such a paper stay kept as they were, also after the record changes. No new login, no role; no right is on by default.

## Looked first
- **There:** a report over a source sorts rows by a record and knows which, with period, sums and exact decimals. The layout prints fields of a record and of what it links to. A customer statement keeps editions, but only of open items, one account at a time, 100 lines.
- **Missing:** (A) a list a company made offers the *name* of a linked record, not the record: two suppliers of one name become one row. (B) a place on a layout for the figures of a row. (C) many papers made and kept at once, from one reading.

## What is widened
- **A.** Each link of a list, the record itself, and the customer or supplier of a line of the books is a column of kind `record`, beside the column with its name, which keeps its ID. It asks the right to that link and every list on the way.
- **B.** A layout kind "For a row of a report" (reader 293), with two blocks: `row`, the figures by the names the report gives them with its further columns as a table under them, and `company`, a field of the company itself. It needs no number. Its own lines, linked tables and codes stay off it: rows come from the report. "Generate PDF", links to customers, signatures and email refuse it. The report names the layout (`papers`); a layout in use cannot be taken off, by the name of the report.
- **C.** On the report: "Make papers", a look that has made nothing, one yes. Then the papers are rows of a source.

## Answers to the six musts of the design read (fe644aaa26)
1. **No page limits.** The run takes its limits from whoever asks. The page keeps 2,000 lines, 5,000 groups, 2 MB and 5 seconds. Papers use the same run and the same SQL without the first three, with 25 seconds for the look and 25 for the yes; past that it is refused in words and nothing is made. The step that puts groups into rows looks each up once, so that 2,000 by twelve months and two figures (48,000 groups) stay in that time. An engine's own limit stays.
2. **Everything it rests on, at making, listing, opening and printing, as of today, whole or nothing.** The program works out one `EngineRests` with `restsTogether`: the parts of the source, every column used, the fields and links of the layout with their lists, the fields of the company. It is kept with the set. Which half asks what: **the database** asks the person, the company, the right to files and the read right of every list and permission in it, before it tells or keeps a word; **the program** asks the rest of it (fields, links, names, acts, own records only) with `restsAsker`, before anything is listed or drawn. Who is kept to their own records gets nothing. What is no longer in the design cannot be asked: "This paper shows something that is no longer in your design", and it opens again when that is put back. A column that the report itself shows this person as "Not shown to you" is named; for anything else: "Something on this paper is not shown to you. Nothing was made."
3. **A source, not a page.** "Papers made by reports" in `engine-sources.ts`: record, its name, report, first and last day, version, made on, by whom, newest or replaced, and one row for each figure with its currency or unit. The ordinary list shows, finds and sorts them, and the page of the record has them as a part. Who may not open a paper is told neither its name nor a count. Of our own there is only the look between the button and the yes. The same layout blocks and renderer draw it. Sending or filing one goes later through `document_versions`.
4. **`least`** names one figure and, for money, its currency. It is asked of the record's sum over the whole time, by size: 900.00 paid back is not below 500.00. A record that has an amount in another currency gets its paper. What is left out is counted and added up for every figure and currency. A row whose record is of another type than the layout's is a kind of its own, and one without a record another, each with count and sum.
5. **One moment.** The run opens one report snapshot, and the fields of the records, their links and the company are read inside it, with the gateway's own rights. Papers, what is left out and the total come out of one answer; what an engine prepared is asked once. The digest of the yes covers every printed word, the layout and all that is left out. Tests: an address changed between look and yes, and one changed while 2,000 are read.
6. **The key** is company, report, first and last day, "within days", the answers to what the source asks, and the record. The look says before the button, each with its count and the last with names: new; changed in figures; changed only in words; as they were; "would now say that nothing is reported". When what the report counts has changed since the last set, it says that first.

**The shoulds.** Kept with a set: its layout, the way it writes dates and amounts, language, zone, name and colours of the company. The lock takes the release and the rights, then the key. The papers of a report that is taken away stay in the source under its last name. Printing goes in parts, each a file, one after the other until all are done. One act with one look and yes; the button is the first to use it. Who made a set and when are columns of the source and stand in the audit trail. Break-it controls: the five you name. The proof against the bank adds up the lines of the bank account itself.

## How it holds otherwise
- **Second version.** A record that is as it was gives nothing new. A changed one gives version 2, which says "Version 2, made on ... It takes the place of version 1 of ...". One with nothing to report any more gets a version that says so. Version 1 stays and opens.
- **Once.** Pressed twice: the second finds nothing changed. Something else by now: "Something changed since you looked. Nothing was made." Two at once: the second is told to look again.
- **Never a gap.** Nothing is made while a figure is not known or something is kept from the maker. An empty field is named with its records in the look; the maker decides.
- **"Only some"** does not count, and the look says so. No papers beside a second period.
- **Undo:** none. Put it right and make them again.
- **Closed** in the program and in the database: a report over a source, and the layout with its two blocks (migration 0408 here, 0437 in the brief).
- **Left out:** sending; a chosen spot on an official form; a file for an authority; the older reports without a source, whose lists are offered as sources.

## Done when (made-up types, no name in code)
40 suppliers paid over two years, each payment in the year it was made, papers and left out together the lines of the bank account. A made-up type without money, by the same block. A second company sees nothing. Set up, changed and taken off by clicks and by the assistant. 2,000 records by twelve months and two figures, with the time it took in this record.

## Where this stands (PAUSED)
- **Done and tested, A:** links, the record itself and the party of the books as columns of kind `record`. Green: `report-record-columns` 1/1 (new), `source-report-books` 9/9, `source-rights-everywhere` 2/2, `source-report-stock`, `role-choices-source-report`, `when-paid-real`, `company-query`, `company-query-own`.
- **Done and tested, B:** the layout, its blocks `row` and `company`, `papers` on the report, form, assistant, words for the approver, reader 293, closed in program and database (migration 0408). Green: `row-paper-layout` 6/6 (new, unit), `row-paper-clicks` 1/1 (new, Chromium), `linked-paper`, `paper-names`, `staff-open-kinds`, `staff-closed-go-live-notice`, `migrations` 10/10. Whole-tree types and `regen-shared --check`: clean. Four older controls follow moved lines and were run red.
- **Written, not tested:** the refusals of "Generate PDF", email, links and signatures (only the record page without the layout is proven); the assistant by its draft functions only, not with a model.
- **Red:** `repository-hygiene` test 35 alone; it needs a real Docker. The full unit suite and prettier over the whole tree were not run.
- **Not begun, C:** making, keeping, opening. A report that names a layout shows no button yet.
- **A draft of C** from before the design read stands in history (`git show e21e5f24a5`): tables, functions, the run without page limits. It never ran whole and does not meet musts 2, 3, 5 and 6: take ideas from it, not the code.
- **Next step:** a yes or no on "Answers to the six musts"; no note has answered them yet. Then C in this order: the run without page limits, with the fields read in its snapshot; `EngineRests` kept and asked; tables and `report_papers_make`; the source; the look and the yes; the two "done when" tests; 2,000 records.
- **For C:** reports write a unit as `UNIT_M` today; a paper needs its word. Migration number, reader and shards are provisional.
