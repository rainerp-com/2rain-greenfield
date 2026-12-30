Verdict: REVISE
0993f167b03d2a7149c6c9280c66d29576ef1930

Read of "Answers to the six musts" (YEAR-SLIPS-1, part C). Read from git only; nothing was run. The answers go the right way, and must 1 is right. Five of them leave a hole that would hand out a wrong paper or a paper to the wrong person. Each hole is closed by a ruling below. **C can start now with these rulings; write them into the record in the first commit. No further design read is needed.** The read of the finished code checks them.

RULE ZERO: held. No slip, form, year or country is known by name.

## Must 1, no page limits: RIGHT

Two things to add, so that it is true in the code:
- There is a further page limit the answer does not name: 2 seconds for each statement (`REPORT_READER_POLICY.statementMs`, set round every report read in `semantic-query-gateway.ts:1962`). The reads of fields and rights go through it. It must not hold for papers either.
- The 25 seconds of the yes include keeping the set, not only the reading. The time of whoever asks from outside (`requestDeadline`) still cuts it shorter; the route must give the 25 seconds.

## Must 2, every right: STILL TO CHANGE

The split between database and program is right, and so are whole-or-nothing and the sentences. Six rulings:

- **2a. What is gone is looked for first, by us.** The answer says a thing that left the design "cannot be asked". For fields and most links that is not what happens: `restsAsker` lets them through. A field nobody hides counts as allowed, also when it does not exist (`fieldsHiddenFromRoles`, `role-reads.ts:253`), and a link that is gone passes for everybody who has no tick role (`engine-rests.ts`, `links`). So before `restsAsker`: every list, field, link, act and permission kept with the set must stand in the running design and be active. One missing: "This paper shows something that is no longer in your design." Test: a field hidden from a role, then taken off; that role does not open the paper.
- **2b. A yes of `restsAsker` is not yet a yes.** For somebody kept to their own records it answers with `own`, and for a kept name with `hidden`; neither is a no. For papers, any plan in `own` and any entry in `hidden` is a no.
- **2c. The report itself is missing from the list.** Kept and asked too: the list the report stands beside and the report's own right (`authorizeReportBody` asks both for the page). At making both, always. At listing, opening and printing: the list always, the report's own right while the report stands in the design. When the report was taken away, all the rest is still asked.
- **2d. No papers over a source that leaves out rows by person.** A report may today be over a source that says `judged` or `rows: 'mine'` (`engine-sources.ts:796`). Such a source gives a person fewer rows without a word, and no kept right can say so. The paper would have a too small sum, and a record would get "nothing is reported any more". Refuse such a source for papers in Customize, by the assistant and again at making. Also nothing is made when a part of the source is kept from the maker, when the reader answers `partly` or `unread`, or when the chosen first day lies before the day the source goes back to (`reaches`). Today those three are only a sentence beside the report.
- **2e. The state of rights is compared, not only locked.** The program asks its half before the figures are read, up to 25 seconds before the write. `runSourceReport` does not compare the state of rights of its snapshot with that of the questions, as lists do (`engine-source-list.ts`, `held.policyVersion`). So: the snapshot must have the same state as the questions, and `report_papers_make` gets that state and the fence of the release, locks both and refuses when either moved (`statement_lock_view` in 0124 is the pattern; the old draft only locked). Listing and opening compare in the same way. Test: a right taken away between the reading and the write; nothing is kept.
- **2f. The look compares with papers that stand, so those are asked too.** "Changed in figures" and the names of those who would now get nothing tell what is on the older papers. Who may not open the standing papers of the key gets no look: "Something on the papers made before is not shown to you. Nothing was made."

Accepted as written: making asks the right to see and add files, not the tick for papers of a type. That is stricter.

## Must 3, a source: STILL TO CHANGE

- **3a. A paper that says "nothing" has no figure, so it would have no row.** With "one row for each figure" the newest version vanishes from the list, and only version 1 stands there as "replaced". Every paper has at least one row; that one has empty figures and says "Nothing is reported any more".
- **3b. A row is not a paper.** Opening, printing and counting go by the paper: three ticked rows of one paper are printed once.
- **3c. How the rights get into the source.** The catalogue asks rights by part and by column of a design, not by row; here every set has its own. So: one part that rests on the right to see and open files; the source says `judged` and `ownStep`; its own step takes the different kept rights of the company's sets, asks each different one once (2a to 2c), and gives the statement only the sets that passed. Not `partly` and no `untold`: both would tell that there is something. It is itself no source for papers (2d).
- **3d. It must stay readable.** 2,000 papers a month with two figures are 48,000 rows a year, and a source with too many rows shows nothing at all. Give it `reaches` by "made on": 400 days first, up to ten years. Narrowed to one record (the record's page), narrow in the statement itself.
- **3e. The owner's list.** Lists read under the role `north_star_module_runtime`, not as the login `north_star_runtime`. If the reading function is called there it needs that grant, and the line says so in the table. What the look needs of the standing papers (last set, version, digest of the figures, digest of the words, name) comes from the same reading half. A fourth function only with a line of its own.

## Must 4, `least`: STILL TO CHANGE (small)

Size, whole time, other currency, counts and sums, other type and no record: right.
- **4a. Quantities.** The first cure said "for a quantity its unit". Neither the answer nor part B has it (`source-report.ts:325-339` asks only money). Where the unit stands in a column, 5 KG and 5 TONNE would be held against the same number. Either `least` names the unit, with the same rule as for currency, or such a figure is refused there in Customize. The refusal is enough.
- **4b.** A report with a start and an end (`balance`) makes no papers: a paper has no place for them, and their rights are not in the list. Refuse it in words beside the refusal of a second period.

## Must 5, one moment: STILL TO CHANGE

- **5a. One snapshot has to be made, it does not come by itself.** `runSourceReport` opens its own (`withReportReadSnapshot` always begins a new one, also inside another). And any transaction of its own in between (a noted refusal, `withoutReadSnapshot`) ends the held one, and the next read opens a later one without a word (`request-context.ts`, `runOutside`). So the run gets the snapshot from whoever asks (`withReportSnapshot`), rights are asked before it, the fields are read through it, and at the end the program checks that first and last read had the same handle; if not, nothing is made. The test "changed while 2,000 are read" must change the address between the figures and the last hundred fields.
- **5b. A record that does not come back is no empty field.** Fields are read by a list; a list may leave a record out (a condition, no more active). The answer lets the maker decide about empty fields. A record or a linked record that the list did not give back is not empty but unread: nothing is made, and it says so.
- **5c. What the digest holds.** Every printed word, layout, look (0124 `template`, `brand`), key, rows left out with their sums, total, and the last set seen; the papers in the order of type and ID. Not in it: the minute it was made, "Version 2, made on ..." and the time a program worked it out. Otherwise no yes ever fits, and every press makes a new version of everything.
- **5d.** For a source that works its rows out beforehand the figures are of a slightly earlier moment than the fields. That is accepted; the look says the time of the figures.

## Must 6, the key: NEARLY RIGHT

"Within days" in the key and the five counts before the button: right.
- **6a.** The key holds the days as they were worked out (the run may move the first day), and the yes carries these days. A yes after midnight must not make papers of another period.
- **6b.** The lock and "the last set seen" are of the key without the record. The record in it is type and ID. When the first column now names another type, the papers of the old type are counted under "would now say that nothing is reported"; they do not stay standing unseen, and the sum in the database counts them.
- **6c.** "What the report counts" is: source, its choice (`chosen`), rows, conditions, day, figures with in or out, `least`, layout. Kept with the set, compared without names and labels. Who falls below a raised `least` stands apart in the look ("now below 500.00"). The paper says "Nothing is reported on this paper any more", never that the amount is 0.00.
- **6d. A press twice.** When the last set has the same digest and followed the set this press had seen, `make` gives that set back ("These papers are made"), not "Something changed". This is for the answer that got lost on the way. When nothing at all changed, no set is written.
- **6e. Two at once.** The database reads the last set after it has the lock, in a write at "read committed"; if the second one still meets the unique number, it reads "Look again", never a bare database error. Test with two real connections.

## Shoulds

- Bring rows together by the record's ID, never by the group's text: the group key holds the name before the ID (`source-report-sql.ts`, `RECORD_MARK`).
- Measure 2,000 by twelve months by two figures for the look, the yes and the list, and the size of what goes to `make`; write the three times and the size in the record.
- A merged record: the old papers stay under the old ID; the look then shows one "nothing any more" and one new. Say it in one sentence in the record.
- One long look at a time for a person, so that several do not hold all connections.

## For the owner's list

Unchanged in number: two tables, three functions, no new login, no right on by default. Correct two lines:
- `report_papers_make`: "asks the person, the company, the right to add files, the report and its list, and everything the figures and the printed words rest on, and that neither the design nor the rights changed since."
- The reading half: add the role `north_star_module_runtime`, if it is read there.
Keep the plain sentence: names, addresses and amounts printed stay kept as they were, also after the record changes. It is right and complete.
