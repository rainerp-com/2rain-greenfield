Verdict: REVISE
fe6ec9f7ef4b2425ca7fe2d2088f503de3ba6cb5

Design read of YEAR-SLIPS-1. Read from git only; nothing was run. The idea is right: one block (a paper for each row of a report), no slip, form, year or country in it, and the figures are kept, not remade. Six points have to be settled in the text before the part that makes and keeps papers is built. Part A below can start today.

## Musts

1. **2,000 rows are refused today, and by a limit of ours.** The design says only an engine's own limit stays. The report itself has three: more than 2,000 lines, the total counted with them, is "narrow" (`source-report-run.ts:450`, 500 × 4); the database is asked for 5,000 groups at most, and every month, mark, figure and currency makes its own group (`:357`, 500 × 10); and the whole run has 5 seconds (`REPORT_READER_POLICY`), while the design aims at 20. The answer may also hold 2 MB at most. So 2,000 suppliers by month fail four times over.
   *Cure:* the limits of the page belong to the page. Making papers uses the same run and the same SQL, without the page's limits on lines, groups and bytes, and with a time of its own that the design names, for the look and for the yes. Never a second way of reading. Test: 2,000 records, twelve months, two figures; and the page of the same report may still say it is too long to show.

2. **What a paper rests on is more than lists.** The table for the owner says the database asks "every list the figures and fields rest on" and, when a paper is opened, "the lists". The text further down says figure, field, link and part of the source. A person who may open the list but is kept from the bank number or the amount would then open a paper that prints it.
   *Cure:* everything it rests on is kept with the set: lists, lists of which every record counts, fields, links, names, acts, permissions, the parts of the source, and the fields of the company (`EngineRests`, joined by `restsTogether`). All of it is asked at making, listing, opening and printing, each time as of today, whole or nothing. Who is kept to their own records gets nothing. The list tells neither names nor a count to who may not open them.
   - The database cannot work this out from a report by itself. Say plainly which half asks what: the program works it out from the design, the database keeps it and asks what it can ask itself, and the program asks the rest before a word is given out.
   - When a field, link or list has since left the design, it cannot be asked any more. Then the paper is refused in words ("This paper shows something that is no longer in your design"), never opened unasked. Putting it back opens it again.
   - "It is named" may name only what the report shows this person as "not shown to you". A field or link of the layout that is kept from them is not named: "Something on this paper is not shown to you. Nothing was made."

3. **No page of our own and no second kind of paper beside the ones there are.** A store of its own is right (see the rulings), but the design adds a list with paging and search that only this block has. That is a page made by hand, and views, workflows, cards and the assistant would not find these papers.
   *Cure:* the made papers are a SOURCE in the shared catalogue, as issued papers are (`paper-source.ts`): the record, its name, the report, first and last day, version, made on, by whom, newest or replaced, figures with their currency. The ordinary list block shows, finds, sorts and prints them, and the record's own page gets them by that road. Of our own there remains only the step between "Make papers" and the yes. The PDF comes from the same layout blocks and the same renderer as every other paper. When a company later sends or files one, it goes through the door for files that exists (`document_versions`), never a second sender.

4. **The amount below which rows are left out is not defined, and money depends on it.** A report may have six figures, several currencies, and amounts below zero.
   *Cure:* `least` names one figure, and for money its currency; for a quantity its unit. It is asked of the sum of the record over the whole time, never of one month or mark. It goes by size: a supplier who paid back 900.00 is not "below 500.00". A record that also has an amount in another currency is not left out. What is left out is counted and added up for every figure and currency, not only for the one it goes by. A row whose record is of another type than the layout's (a column may hold several types) is a third kind of left out, with count and sum, or such a column is refused in Customize.

5. **The printed fields must come from the same moment as the figures.** The design has one snapshot for "figures, groups and total" and then reads fields a hundred at a time. Name, address and number could be of a later moment, and a field changed between look and yes would pass unseen. An engine's own first step also runs before the snapshot (`prepare`, `source-report-run.ts:306-325`).
   *Cure:* fields of the record, its links and the company are read inside the same report snapshot (`withReportReadSnapshot` carries the reads in between). Papers, left out rows and total come from one and the same answer of that run, also where an engine prepared it; it is never asked twice. The digest that the yes carries covers every printed word, the layout and the rows left out, not only the figures. Test: an address changed between look and yes, and one changed while 2,000 are being read.

6. **Two different questions must not share one series, and a paper saying "nothing" must be seen before the yes.** The series is known by company, report, days, the reader's answers and record. The number typed under "Within days" is not in it: made for 30 and then for 60 days, the second set would replace the first and hand out "nothing is reported here any more" to those who fell out. The same happens when somebody changes what the report counts.
   *Cure:* "Within days" is part of the key. The look says it before the button, each with its count: new, changed in figures, changed only in words, and "4 would now say that nothing is reported", with names. When the report's own meaning changed since the last set, the look says that too.

## Shoulds

- Keep with a paper also its layout as it was, the way dates and amounts are written, language, zone, company name and colours, as customer statements do (`template`, `brand` in 0124). Otherwise version 1 opens with the right words and another look.
- `make` locks as statements do: the running release and the state of rights, then the series. A set is one write, whole or nothing; say what size 2,000 papers may have and measure it.
- Existing reports must keep their choices when links become columns: the column with the name keeps its ID, the new one gets another, and the two labels differ ("Supplier" and "Supplier (record)" or similar).
- When the report is taken away altogether, its papers stay in the source with the name the report had. The rule for every piece is "off the screens, the history stays", and a paper that was given out must be found again.
- "Print these" gives 50. With 2,000 papers that is 40 presses. Offer all of them in parts, one after the other, by the way long runs go.
- Making papers is one act for the button, the assistant and a workflow, always with the rights of a person and the same look and yes.
- Who made a set, and when, stands in the record of what happened, as for other papers.
- The check in the database compares numbers the program gave it with each other. It finds a paper that was lost or counted twice, not a wrong reading. That proof is the test against the bank; keep it on the bank's own lines, not on a second run of the report.
- Break-it controls, only these: sum of papers and left out; a field kept from the opener; second version never in place of the first; the second company; two at the same moment.

## Rulings (the design asks no question in so many words; these are the choices it makes)

1. **A store of its own instead of 2,000 files: yes**, with must 3. 2,000 scanned files from 2,000 readings would be wrong and could stop half way.
2. **The record itself and each link as a column in every report: yes.** It is general and needed on its own: today two suppliers of one name fall into one row. Build it first.
3. **The layout kind "For a row of a report" with the blocks `row` and `company`: yes.** `company` asks the right to the company's record. The tick for papers gives the company's name and nothing else.
4. **Three functions: make yes; list and read become the reading half of the source** (must 3), plus one that gives the words of the papers asked for, to draw them.
5. **A new version that says nothing is reported any more: yes**, seen before the yes (must 6).
6. **"Only some" does not count; not beside a second period: yes to both.** Say on the page that the papers are of the whole report when "Only some" is chosen.
7. **Nothing is made when anything is kept from the maker or not known: yes.** Never a paper with a gap.
8. **No undo: yes.** Put it right and make it again.
9. **A layout in use cannot be taken off: yes**, by the name of the report, if that person may see the report.
10. **Closed in the real sign-in until reviewed: yes**, both halves, in the program and in the database.
11. **Left out for now: yes** to sending, a chosen spot on an official form, a file for an authority and older reports. Papers on the record's own page come with the source and need no work of their own.
12. **Order:** A, links and the record as columns: start now. B, the layout kind and its blocks: start now, closed. C, make, keep, open: after the design answers the six musts. A short answer in the design is enough; no second full read of the rest.

## For the owner's list (to be corrected in the design)

- `report_papers_make` (writes): keeps one set of papers, whole or not at all. Asks the person, the company, the right to add files or the tick for papers of that type, **and everything the figures and the printed fields rest on**, the running design and rights, and the last set.
- The reading half of the source (reads): which papers there are, only to who may open them.
- `report_papers_read` (reads): the words of the papers asked for, after **the same questions as at making, as of today**, not only the lists.
- Two tables, no login reads or writes them directly, nothing is changed or deleted in them. Plain sentence to add: "Names, addresses and amounts printed on such a paper stay kept as they were, also after the record changes."
- No new login. No right is on by default. If the source is read by another login than `north_star_runtime`, that line has to be on the list as well.

## At the join

Number 0437 is free on the packet branches on GitHub today, but provisional. This touches `source-report-run.ts`, `record-sources.ts`, the layout schema and the list of closed parts, which other lanes write in too: join by meaning, not by taking one side. A design that holds the new layout kind needs its reader number, as `linkedTable` had.
