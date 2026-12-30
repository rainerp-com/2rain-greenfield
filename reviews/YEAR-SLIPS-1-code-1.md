Verdict: REVISE
4aeff364322c83a64780e7e012d1adf2a8afed34

Read against b4d5630f7 with git only; nothing was run. One must. Rights, figures, versions and company separation
hold; I found no way through the pages to see a paper one may not see. Paths: `pp/` =
packages/postgres-provider/src, `cm/` = packages/canonical-model/src.

## Musts

**1. A paper that can never be opened is made and kept; the same for a file of 25.** `pp/row-papers.ts:126-127`
calls 400 KB "what the renderer takes of one paper", and :670-676 checks only those bytes. The renderer stops
elsewhere: 20 pages for each paper (`pp/document-pdf-worker.ts:123`), 4 seconds of drawing (:30) and 1 MB of
finished file (`pp/document-pdf.ts:52`). A table line takes about 17.6 points, so a Letter page holds under 40 lines
and 20 pages about 760.
- Case: a report by supplier with "bill number" as its second column; one supplier has 800 payments. The paper is
  800 short lines, about 28 KB. The look says all is well, the yes keeps it (and the page says it cannot be taken
  back), and every opening answers that no PDF could be made within the limits.
- The files have the same gap: they are cut only at 25 papers and 120 KB of kept words (:129). Papers of 120 short
  lines, 25 in a file, are 3,000 lines in about 105 KB: ten times what was measured (25 papers of 12 lines took 1.5
  of the 4 seconds), and near 1 MB of file. When it fails, none of the 25 can be saved by the one press.
- The page numbers are read from the code; the size and time of a file of 25 are reckoned, not measured.
- Cure: hold each paper at the look against what the renderer really takes (lines or pages; or raise the page limit
  for these papers) and refuse in words before the yes. Cut files by lines too.
- Test: one record with 800 lines is refused at the look, or opens; 25 papers of 120 lines: every file the page
  offers opens.

## Shoulds

1. **"Number at the top" does nothing.** The form offers it (`apps/web/src/customize-screen.ts:7518`) and the
   assistant may set it, but printing passes `identity: null` (`pp/row-papers.ts:350`) and neither `#words` nor
   `rowPaperRests` reads it. Print it (then also in the digest and the rests), or take it off.
2. **A double press says "Nothing was made" while the first press is making them.** `#alone`
   (`pp/row-papers.ts:403`) answers 429; `apps/web/src/document-http.ts:345-349` turns all but 409 into "failed".
   The papers are safe and there is one set; the sentence is wrong. Say that they are being made. Test over the
   form's own POST; the present test uses one gateway for each press.
3. **The record says more than the database does.** `report_papers_make` (0408:116-150) asks the right to add files,
   the company, the lists it is TOLD (`made->'lists'`), the release and the epoch. It takes on the program's word:
   which lists, which rests, content, titles, record IDs, `total`, `apart`. It checks that papers and left out make
   that total, not that the total is the report's. A caller past the pages can so keep a false paper under a real
   report, with their own name on it, and by `list` or `read` get papers whose lists they hold though a field on
   them is hidden from them or they are kept to their own records. That split was accepted (ruling 2). Cheap to add:
   the report's own list must be among `asked`. And correct the sentence for the owner.
4. **Rights that no test on the database shows:** a field hidden by a role when a paper is opened; a person kept to
   their own records; the report's own right taken since. Only a list taken away, a part gone from the design, and
   unit tests of `wholeAnswer` stand. These are the critical rights; one test with three people would do.
5. **"The five you name" is not so.** Of the five controls the design read named, only the sum and two at once are
   there. Field kept from the opener, second version beside the first, and second company are tests without a
   control. The other four built (rights of the write, gone, one moment, unread) are good. Say it as it is; I ask
   for one more only, the kept field, together with 4.
6. **The paper "nothing is reported any more"** prints the old name without the check on characters
   (`pp/row-papers.ts:1265`); every other word passes `printable`. A name the font cannot draw, on a layout that
   never printed the name, comes out wrong.
7. **A yes holds one of two places for uploads for up to 25 s** (`document-http.ts:126`). Two people making large
   sets stop every upload and generated PDF of that process with "File transfers are busy". A look holds one
   connection and an open snapshot as long, one for each person. Give it its own count.
8. **Who may open files but not add them** is refused by "Print papers" with words about making. They can still open
   each paper from the list. Ask only the right to open there.
9. **Retiring a layout names the report that uses it** (`packages/customization/src/apply/document.ts:77-91`)
   without asking whether the person may see that report. The people who design see nearly all; small.
10. For the owner, one line each: a role held for one company only gets no papers at all; papers of a record merged
   into another stay under the old record.

## For the joiner

- **Migration.** 0408 is taken on main (`0408_outside_door`). Take the next after BATCH-291, 0420.
- **`staff_member_closed_part`: the silent loss.** 0408 here is the text of 0407 plus five lines. Main has replaced
  it since, last in `0415_formulas_closed.sql`, with 14 more lines (formula kinds of `addDerivedValue`, `expression`
  of `addValidation`). A new file never conflicts, and running later it would open those again in the database.
  Rebuild from 0415 (BATCH-291 leaves it) plus the five lines: `documentKind` reportRow, block kinds `row` and
  `company`, `papers` on `addReportRevision`. The controls that point to 0407/0408 or 0415 must then point to the
  new file.
- **Reader.** `ROW_PAPER_SURFACE_READER = 293` (`cm/row-papers.ts:18`): 293 is another reader on main and 291 goes
  to 308. Take the next, 309, in every list of readers, not only the constant.
- **Two-sided reports (BATCH-291, `cm/source-beside.ts`).** `composeRowPapers` knows one side: a report with
  `beside` would print the left side only, and `turned` (the other sign) would be ignored. Refuse `papers` with
  `beside` in `sourceReportMisfit`; put `turned` and the word of `none` into `whatCounts` and what is printed.
  `sourceReportBindingProblem` conflicts: keep both sides and the layout check.
- **Two columns for one thing.** Here `recordColumnId` and `partyRecord`; in 291 `itself` / `led_to` in
  `cm/record-sources.ts`, and marks in `cm/books-sources.ts`, which merges by itself. Keep one kind, or every picker
  shows the record twice.
- **Paper gaps (batch 290).** `cm/document-template-schema.ts` merges cleanly, yet a field may now say `empty:
  'leaveOut' | 'stop'`. `#words` (`pp/row-papers.ts:979-988`) knows neither: "stop" would print a dash and keep the
  paper. Do it for `field` and `company`. A link by a partner's code (`via[].partner`) is unknown to
  `rowPaperRests`: refuse it in `rowPaperRefusal`, or ask its rights properly. `lineOrder` and the readers of linked
  names changed their arguments; the compiler will say so.
- **`companyBy`.** 291 moved the choice of the page's query to `sourcePageQuery`
  (`packages/customization/src/apply/list-view.ts:327`, used by `source-list-targets.ts` too). Put `companyBy`
  there, or the list "Papers made by reports" cannot be made.
- **`runtime/src/source-report-run.ts`** is split here (prepare, read, run) and changed there (two sides): join by
  meaning. Papers must keep their own limits, the page its own.
- Taken again, not merged by hand: schema snapshot, tenant manifest, reachability producers, `ci.yml`,
  `company-rule-pins.json`, the count of classified controls. Keep `silent` in `oneListAway`.
- One matrix-script test ("the wrapper refuses when it cannot record its own lease") was red and never compared with
  the base; CI must show it green.

## Answers

**1. The musts and rulings.** All kept in the code.
- 1, all lines: kept. Papers run without the page's limits, 25 s (`row-papers-many`: 2,000 by 12).
- 2 and 2a, gone is refused before rights: kept (`pp/row-paper-rights.ts:39-58`, control). The test uses a stand-in
  for a field taken away; the record says so. 2b, whole answers: kept, unit test only. 2c, the report's own right:
  kept, no test (should 4). 2d, a report that can say only part: kept; "since" and "partly" without a test,
  recorded. 2e, release and rights unmoved, under lock: kept, test and control. 2f, compare only what one may open:
  kept, test.
- 3a to 3e, a source and an ordinary list: kept (`row-papers`, 0.8 s measured).
- 4, 4a, 4b, no slip in code, refusals in words: kept (`unit/row-paper-layout`).
- 5a, one moment, and 5b, one lock: kept, each with a control. 5c, 5d, versions and "Figures read": kept.
- 6a to 6c, days as worked out, records whose type is no longer named, what counts: kept. 6d, same press: kept one
  after the other (should 2). 6e, two people at once: kept, two connections.

**2. Who sees what.** Making, look, print and the list ask today's rights again through one place. A right taken
since closes the paper; a hidden field or own-records-only makes the answer not whole, so it is closed; a right by a
tick for one company gives nothing. The list says nothing of what it leaves out, so search, sort, file and
assistant, which all read this source, tell no count. Refusals name a paper only to who may see it (but should 9).
Tenant and company are in every key and every query. Both tables have row security forced and no grant to anybody.

**3. The figures.** Look and yes read in one repeatable snapshot, and the yes compares the digest of every title,
figure and printed word. Sums are exact. `least` goes by size and by its own currency; two currencies stay two lines
and are never added. No record, other type and below `least` are counted and summed; the database checks that they
and the papers make the total. A version comes only when figures or words changed; "nothing is reported" comes once.
Rows go by record ID, so two of one name stay two.

**4. Limits.** Measured by the builder: look 5.5 s, yes 5.6 s, list 0.8 s, 1.7 MB kept, 81 files. The missing one is
must 1. What a long look holds: should 7.

**5. Widened parts.** The record column asks the link and both whole lists; without them the row is "Not shown to
you" (`report-record-columns`, `source-report-books`). Existing columns keep their IDs, page reports their limits,
one-paper PDFs their output. "Generate PDF", email, customer links and signatures refuse the new kind. Nothing older
is weaker. The 24 changed expected-red files follow the moved text only.

**6. RULE ZERO and closing.** No slip, form, year, country or type is named in the code. The four parts are closed
in `staff-review-kinds.ts` and in 0408. The rights in the record match the schema snapshot: three functions for the
serving login, one of them (list) for the module login, nothing for PUBLIC, no new login. `search_path` is set and
helpers are revoked.

**7. Tests.** The six controls each go red for their own reason. Claimed too widely: shoulds 3 and 5. Not tested and
said so: French words, a source that goes back only so far, print on paper. Not tested and not said: shoulds 1, 2, 4
and must 1.
