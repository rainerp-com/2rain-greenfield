# EXPLAIN-1: what changed, and what is odd

Status: DESIGN
CI tier: pull request
Branch `packet/EXPLAIN-1` from packet/BOOKS-ASK-1 157364665e. Reads only. Nothing below is built yet.

**A company adds this by** ticking "say what changed" on any report with two columns, or by placing the list "Odd entries". **It sees then** the lines over its limit, each with its largest causes, and the entries worth a look. **Without it** a report stays as it is.

**RULE ZERO.** Which blocks make this, and can a company build the same without us? The report block, widened by one option; one more source of the shared catalogue, shown by the ordinary list, report, card and workflow; a record type of the company's own for "it is right". The proof is a made-up type without money (kettles, by litres). No code names a type, an account or the books.

## For the owner: new functions, logins, rights, tables
**None.** No migration. Everything is read by the logins and rights reports and lists have today. New and **closed** until a review of its own: one kind of change (`declareOddRule`) and one button (`sayRight`), which makes a record by that type's own create step and right. Two reader numbers (one for the option, one for the rules), provisional.

## 1. "Say what changed": an option of the report (`explain` in the choices of `source-report/v1`)
| Part | What it says |
|---|---|
| `more` | the limit in money or quantity, one for each currency or unit (`500.00 CAD`) |
| `percent` | the limit in percent of the column compared with |
| `over` | `both` or `either` has to be passed; said by the company, no default |
| `by` | up to 3 columns that together make a cause (job, part, quote), or absent: the program finds one |
| `most` | causes shown for each line, 1 to 10 |

- **Two columns** are two times (`compare`) or two lists (`beside`, BATCH-291). Without either Customize refuses: "There is nothing to compare with."
- **Percent of nothing** is not worked out. There the money limit decides alone; if only a percent is set, the line counts as over and says "nothing before". A currency without a limit of its own goes by the percent; without that its lines are not explained, and the report says so.
- **One more read, not one for each line:** the same relation, conditions, days and snapshot as the report, grouped by its rows and the cause. So the parts and the line cannot come from two states of the books.
- **They add up:** the largest causes by size of their change, then "the rest" = the line's difference less the parts shown, with how many causes it holds. Fixed code then holds the sum of all causes against the difference; if they differ, nothing is explained and the page says so. Example: steel 1,960.74 in May, 1,200.00 in April, +760.74: Weir +650.50, Moss +210.25, the rest (3) -100.01.
- **The program finds a column:** candidates are the source's words, choices and records that are no row of the report, not kept from this person, and have 2 to 200 answers in the line. Taken is the one whose shown causes leave the least unexplained (the sum of the sizes of all others); equal: the first in the source's order. The page says "taken apart by Job". None fits: "Nothing here says why", and the difference stands.
- **Named columns** make one cause together: "Job Weir, part Beam, quote Q-12". What a row does not carry reads "Not given". Job stands on posted lines; part and quote only where the company marks them or on its own lists, also through a link.
- **Two lists:** each side has its own cause columns, what comes from the second counts with the other sign. Where the company says which columns meet, they meet as BATCH-291 lets rows meet, its units included. Otherwise the causes of each side stand under its name.
- **Not offered** for lines sorted "against" (cash flow): their rows are not the line's own. Sum lines are not explained; the lines in them are. Turned lines turn their causes.

## 2. "Odd entries": a source over any list or source with an amount (`oddRules` in the design)
One rule has a name, a source (`now` or `period`; not one that is each person's own, judged row by row or works in a step of its own), a day, a figure, rows that count (a shared condition), how many months back it compares (1 to 24), and one kind:

| Kind | A row is odd when | The company says |
|---|---|---|
| `twice` | another has the same answers in the named columns and the same figure, at most n days apart | columns, n (0: the same day) |
| `side` | it stands on the other side of zero than all others of its group, or than the side the company names | group, how many others at least; or the side |
| `together` | its two answers never stood together, though the first stood with others often enough | the two columns, how many others at least |
| `round` | the figure is a multiple of a step and at least so large | step, from |
| `month` | two of its days lie in two months; or what comes once a month is missing in one month and there twice in the next | the two days, or the columns |

- **Rows of one entry are one thing** (`together` of the source): they are never "twice" of each other, and count and show once for a rule. What was taken back and booked again is not twice: each row that takes back lifts one.
- **Each row says** its rule by name, day, figure, what it opens, **what it was compared with** ("Fathom Rope stood with 5000 four times, never with 6400"; "the same as entry 212 of 31 August") and the other row, plus the columns of its source, none of which is added up, for a row can be odd twice.
- One source for each source that has rules, `northstar.odd:source.in_…`; it reaches back by its day, so every list says how far. Empty names are never compared. Not a judgement: the list is headed "Worth a look".
- **Limits:** 20 rules for a source. More than 2,000 odd rows: "too many, set the rules tighter", never a part.

## 3. "It is right"
- The rule may name a record type of the company, with a text for the mark and one for the reason. The button beside a row makes one such record; its history says who and when. The source leaves out rows whose mark is there. The list "Said to be right" is an ordinary list of that type. Archive the record, and the row is back.
- **The mark** is a digest of the rule's ID, the rows it compared, and their compared answers and figures. A row that changes, or a third of the same, is odd again. A rule that is only renamed keeps its marks.
- Two people press at once: the second mark changes nothing; the button says "Said already by …". It takes the right to make that record and to read the row. The assistant may propose it, a person says yes. Without a type there is no button.

## 4. Rights, companies
- **The report:** a cause column that this person may not see is left out of the search; a named one gives "What this is made of is not shown to you" and no part. A report that is a part already says so as today, and its causes explain what is shown. Which column was left out is never said.
- **The odd rows:** each rule is a part of the source that rests on all its source rests on and on every column the rule goes by. Who may not read one gets nothing of that rule, and the list says that not everything is shown. A reason typed by a colleague is read with the right to that type.
- One company at a time, by the readers that ask it today. A second company gets no row, no name and no count.

## 5. The assistant
`erp_query` gives the same answer as the page, with each line's causes, rest and limit as finished figures, and the odd rows as any source. It is told to write from these alone. "How do you know" is the proof of BOOKS-ASK-1, which keeps the causes with the answer. It adds nothing up, asks no right a second time, and explains no difference between two versions of a report: both columns come from one body and one snapshot. The first call stays under 16,384 bytes.

## 6. When the design changes
A cause column that is gone: the report stands, the option is idle and says which. A rule whose column or source is gone goes idle alone. Taken off, the reports and lists are as before; the records of "it is right" stay the company's.

## 7. Tried on the exam's books, by a script outside the program (June to October, 816 lines)
`twice` (same day, account, side, amount, party; 0 days) finds the insurance of 31 August and nothing else. `together` (supplier and account, costs, at least 4 others) finds FA-715 and nothing else. `side` over costs (at least 5 others) and `round` (500.00 and more, by 100) find nothing. So 2 of 2, no false alarm. With `twice` at 7 days the weekly wages would come 15 times: the ready rule says 0 days. The exam month itself was not tried.

## 8. Tests, controls, slices
- **Done when:** parts to the cent on every line over the limit, for two times and two lists; both mistakes with at most five false alarms, exam month included; the same two on kettles; 100,000 entries inside the time a report has, measured for each kind of rule and for the search; a company that added nothing has the same pages; set up, changed and taken off in Customize, by hand and by the assistant.
- **Controls:** a cause lost from the rest; a cause column told to who may not see it; a rule told by a kept column; a company crossed; a mark that keeps away a changed row.
- **Slices:** (1) the odd rows, their rules and "it is right": touches no file of BATCH-291. (2) the option of the report, two times and two lists, after BATCH-291 is joined and merged here. (3) the assistant, the exam (packet/BOOKS-EXAM-1 is needed for its data), speed.
- **Left out:** causes of causes (ask again by the row); limits by line; a rule over two sources; rules learnt by the AI; price against quantity.

## Questions for the reader; I build the first answer if none comes
1. "It is right" as a record of the company's own type, so no table and no grant; or a table of ours, with a migration? 2. May slice 1 begin before BATCH-291 is joined? 3. `side` by what is usual as well as by a side the company names?
