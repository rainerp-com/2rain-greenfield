# YEAR-SLIPS-1: a paper for each row of a report

Status: DESIGN
CI tier: pull request
Branch `packet/YEAR-SLIPS-1` from main b4d5630f7b. A company adds this by choosing, in Customize, "A paper for each row" on a report of its own and a layout; it sees then a button that makes the papers; without it no report shows such a button.

**RULE ZERO.** Which blocks make this? The report over a source and the paper layout, both widened. Can a company build the same without us? Yes, both on their forms or by the assistant. No code names a slip, a form number, a year or a country.

## New rights in the database, for the owner (none is open today)
| Function (migration 0437), login `north_star_runtime` | | What it asks inside | In a sentence |
|---|---|---|---|
| `platform.report_papers_make(company, papers)` | writes | the signed-in person of this tenant; in that company the right to see and add files, or the tick for papers of the type; every list the figures and fields rest on; the running release; the last set that person saw | Keeps one set of papers, whole or not at all |
| `platform.report_papers_list(company, report, time, ...)` | reads | the same, without adding | Which papers there are, by name and version |
| `platform.report_papers_read(company, ids)` | reads | the same, by the lists each paper was made from | What stands on a paper |
Two tables, `report_paper_sets` and `report_papers`, row security forced, no login reads or writes them directly, no change and no delete.

## Looked first
- **There:** a report over a source sorts rows by a record and knows which (`opens`); `rows by` columns, sums, period, exact decimals. The layout prints fields of a record and of what it links to. A customer statement keeps editions, but only of open items, one account at a time, 100 lines.
- **Missing:** (1) a list a company made offers the *name* of a linked record, not the record: two suppliers of one name become one row. (2) a place on a layout for the figures of a row. (3) many papers kept at once.
- **Why not "Generate PDF" 2,000 times:** each is scanned, stored as a file and tied to one record; it takes the better part of an hour, stops half way, and the figures would come from 2,000 readings.

## What is widened
1. `record-sources.ts`: each link of a list, and the record itself, is a column of kind `record`, with the right to that link and list. Every report, not only this one, can then have rows by it.
2. Report choices: `papers: { layout, least? }`. Only with rows whose first column is a record. Further columns (a mark, a month) become a table on that record's paper, with a sum. Not beside a second period.
3. Layout: one more kind, "For a row of a report", which needs no number; one more block, `row`: the figures by the names the report gives them, and that table; and one more block, `company`: a field of the company itself. "Generate PDF" refuses such a layout in words. Fields of the record and of its links as today. Its own lines and linked tables stay off this kind: rows come from the report.

## What a person reads and presses
On the report: "Make papers" (or "Make them again"). It opens a page that has made nothing yet:
"40 papers, together 61,250.00 CAD. 3 rows below 500.00 are left out, together 410.00. 1 row names no record: 75.00. All of it is 61,735.00, the total of the report." Then by name what is missing: "Address is empty: Supplier 7, Supplier 19." Then "38 are as they were made on 12 January, 2 have changed", and one button.
After it: the papers, 50 to a page, found by name, each opens; "Print these" gives one file of the 50. Older versions stand under the newest and open too.

## How it holds
- **One reading.** Figures, groups and total come from one run of the report in one snapshot. The database adds up the papers and what was left out and refuses the set unless they make the total, for each figure and currency, to the last decimal.
- **Kept, not remade.** What is kept is every printed word and number, not a link to them. Opening draws the PDF from that. A later change of the report, layout, name or books changes no paper.
- **Second version.** A row that is as it was gives nothing new. A changed one gives version 2, which says on the paper "Version 2, made on ... It takes the place of version 1 of ...". A record that has no row any more, or fell below the amount, gets a version that says nothing is reported here any more. Version 1 stays and still opens.
- **Once.** The yes carries the digest of what was read. Something else by now: "The figures changed since you looked. Nothing was made." Pressed twice: the second finds nothing changed. Two people at once: one lock for a report and time, and the second is told to look again.
- **Which paper it is:** company, report, first and last day, answers the reader gave the source, record. A report of what is there now has one series, whose versions follow each other.
- **What the maker may not see.** A figure, field, link or part of the source kept from them, or only their own records: nothing is made, and it is named. An amount that is "not known" is never printed as the whole. Who opens a paper is asked the same again.
- **"Only some"** chosen by the reader does not count here: papers are always of the whole report.
- **Design changes.** Taking "a paper for each row" off takes the button and the list away; added again to the same report, the old papers are there. A layout in use cannot be taken off first: it is refused by the name of the report. A changed design between look and yes: look again.
- **Undo:** none; a paper given out cannot be called back. Put the figures right and make them again.

## Cost, and what is left out
Fields are read a hundred records at a time; kept in one write. Aim, measured in the record: 2,000 rows made in under 20 seconds. A PDF is drawn only when opened. No limit of ours on rows; an engine's own limit stays and refuses in words.
Closed: a report over a source and the new layout kind both wait for a review of their own (`STAFF_PARTS_CLOSED` and the same in the database).
Left out: sending them; papers on the record's own page; a figure in a chosen spot of an official form; the older reports without a source (the same list is offered as a source); boxes as a file for an authority.

## Done when (made-up types, no name in code)
`report-papers-paid.test.ts`: 40 suppliers paid over two years; each payment in the year it was made; papers + left out = the bank. `report-papers-own-type.test.ts`: hours of wardens by a made-up type, no money. A second company sees nothing; clicks and the assistant set it up, change it, take it off; 2,000 rows.
