Verdict: REVISE
68af69ac5a0f97c5bbf199c287552708762b6544

Read: the difference 4aeff36432..68af69ac5a, with git only; nothing was run. The lane's figures are the
lane's; where a figure is my own arithmetic it says so. `pp/` = packages/postgres-provider/src.
All ten shoulds are taken and the first must is cured for all but one kind of text. That one kind is the
must below: one line of code and one line of test. When it is in, only that line needs a read.

## Musts

**1. A long paper with French amounts still passes the look and can never be opened.**
The counting (`pp/row-paper-share.ts`, `linesOf`) cuts a text into words with `/\S+\s*|\s+/`. In that
notation `\s` also means the no-break space, so it lets a line end inside "1 234 567,50". The renderer never
ends a line there (the no-break space is glue in its line breaker). A French layout writes that space in
every amount from one thousand up, and people type or paste it in texts. So lines are counted too few,
against the promise at the top of the file and in the record ("never too few").
- Case: layout in French (Canada), Letter; a report by supplier with four further columns of short words
  and two figures; each line holds "1 234 567,50 CAD; 1 234 567,50 USD". A column is 80 points wide. Counted:
  3 lines a cell. Drawn: 4. The look lets up to about 317 such lines pass as 20 pages; the renderer holds
  about 238. A supplier with 300 lines: the look says all is well, the yes keeps it, the drawing needs more
  than 20 pages, and every opening is refused. (My own arithmetic from the widths of the font.)
- One currency is safe. A text column is not: three telephone numbers with such spaces, in one of four
  columns on Letter, are counted as 2 lines and drawn as 3: passes to about 454 lines, opens to about 317.
- The same error cuts files too full; there each paper still opens by itself.
- Cure: let only the ordinary space and the line end part words; a no-break space belongs to its word.
- Test: in `row-paper-share.test.ts`, the cell above at 80 points counts at least what PDFKit draws, and 300
  such lines on six columns are refused by the count and by the renderer alike. The random texts there hold a
  no-break space, but it stands between two words without another space only about once in 600 parts, which
  is why the test is green.

## Shoulds

1. **One paper that is too long stops the papers of everybody**, and for a yearly paper "choose a shorter
   period" is no way out. With 800 suppliers and one of 800 lines, the only way is fewer columns for all.
   That is safe and as ordered, but the owner should know it; put it in the record. Later: a longer paper.
2. **The refusal names five and says "and n more"** (`named`, `pp/row-papers.ts:136`). Whoever must cure
   forty has to guess the rest. And where the length comes from one long text and not from the lines (a note
   with sixty line ends is more than a page), the words still speak only of lines, columns and period.
3. **The time of the look was not written down again.** 5.5 s is from before the cure; the test measures it
   and prints it, so take the line over. See answer 5.
4. **Four looks at once are four of all companies together** in one process. Four people of one company can
   keep every other company waiting up to 25 s at a time. Count for each company too, or say it in the record.
5. **"The papers are being made by a press before this one"** is also said when that press was for another
   report or another company of the same person (`make` asks only whether the person is making anything).
   Nothing is lost, but the person then waits for papers that nobody makes.
6. **"Own records only" is proven by another right than its name says.** In the new test the person kept to
   their own rounds is refused already because the report itself is closed to them ("This report is not here").
   The rule for own records in `wholeAnswer` is shown by the unit test alone. Say so in the record.

## Answers

**1. The must, way by way.**
- Many rows: 800 lines are refused at the look, by name and with the number of lines; nothing is saved. Proven
  on the database and against the renderer, with a control.
- Many pages: 20, counted with the renderer's own page breaks, repeated headings, and the sentence about the
  version in its longest form, so a later version does not tip over.
- Long words, many columns, one row taller than a page: counted with the wider of the two fonts, and refused.
  Tested against the renderer. Wrong only for the no-break space: must 1.
- A picture: these papers have none. A name or character the font lacks: refused at the look, now also on the
  paper that says nothing is reported any more. A text over 1,024 characters: refused at the look, as before.
- One too large in a set: the whole set is refused before the yes, nothing is saved (should 1).
- A change between look and yes: the yes reads and counts again. Too long by now: refused, nothing saved, and
  the look it returns to says why. Anything else changed: "Something changed since you looked".
- Limits met only while drawing: size of the finished file, time, and size of what is handed over. All three
  are covered by the share with room to spare (at most 555 KB of 1 MB and 1.8 of 4 seconds, measured by the
  lane). On a very busy machine a file may fail once and open on the next try; that loses nothing.
- Kept with each paper: its share; a file takes no more than a whole share and 25 papers.

**2. The shoulds of the first read.**
| | Cured | Test |
|---|---|---|
| 1 number at the top | off the form, refused to the assistant and in the design | unit `row-paper-layout` |
| 2 double press | "being made by a press before this one" | `row-papers`, two presses over the form's own POST |
| 3 report's own list | asked in the database; the owner's sentence is right now | `row-papers-kept`, a write that leaves the list out |
| 4 rights | hidden field, own records, report taken since, each beside a yes of the same person | `row-papers-kept`; see should 6 |
| 5 controls named as they are | yes, and the one asked for is added | control `ys1-kept-from-the-opener` |
| 6 old name | checked | `row-papers-kept` |
| 7 uploads | papers no longer count among them | none; that a fifth look waits is not tested, and said |
| 8 printing | asks the right to open, not to add | `row-papers-kept` |
| 9 name of the report | gone from the refusal | unit and clicks |
| 10 two lines for the owner | in the record | - |

**3. Tests and controls.** The three new controls go red for their own reason: the look offers the paper of
800 lines; a file of 25 papers of 120 lines does not open; a paper opens although a field on it is hidden. The
six older ones still find their text, each once; they were not run again, and the record says so. The older
control on the page limit had lost its line in the first version. I missed that in the first read; it is right
now, and was run red. The six test-matrix reds are named in the record; CI must show them green.

**4. Grants.** None new and none wider. The schema snapshot differs by one column (`share`), its check (1 to
1000) and the text of two functions that were there. No new function, login, role or open table; the closed
parts are as they were. One more question inside the write makes it narrower.

**5. Cost of the look.** No more reading of the database; only counting in the program. For 800 suppliers of
twelve lines and three columns that is about 29,000 short texts, by my reckoning well under half a second on
top. For 800 suppliers of 120 lines it is about 290,000 texts in one go: a second or more in which this process
answers nobody else, twice (look and yes). Not measured; should 3. The 25 seconds still hold for the whole.

**6. Anything worse.** The renderer itself is unchanged, so other papers, statements and labels are drawn as
before; it only exports a number. Page numbers, files and versions are the same. New for users: shoulds 1, 4
and 5. The notes for the joiner in the first report all still hold; `share` and the added question in
`report_papers_make` must go along when the migration gets its new number.
