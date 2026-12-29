# REPORT-TWO-1 — the accepted design

Status: design, READ at 067eebaaf7 on 29 December 2026 (`claude/review-REPORT-TWO-1-design`); its eight rulings hold and are written below, last section. Where the text above them says otherwise, the ruling counts. What was built and run stands in `REPORT-TWO-1.md`.
Branch `packet/REPORT-TWO-1` from `packet/BATCH-286` 95b47e264, with `packet/MADE-COST-1` f8624e8a5 merged. Critical: rights and money are read; nothing writes to either.
**RULE ZERO.** Which blocks make this? The one report block over a source (`addReportRevision`, body `source-report/v1`), widened by a second side; the shared catalogue `engine-sources.ts` for what each side reads. Can a company build the same without us? Yes: every report below is made on the form in Customize, or drafted by the assistant with the same member. No new change kind, no new block, no page, no type or field named.

## THE LIST FOR THE OWNER: no new login, right, role or table; ONE function tells one thing more
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `north_star_internal.ledger_source_lines` (0387), same name and arguments, one more column `marks` | `north_star_module_runtime`, as today | reads posted lines | as today the right to the statements; and for each mark the right to read the list it names | The report on the posted books also says which product, customer or shop a line was marked with, to who may read that list; to anybody else it says only that there is one |

Its return type grows, so it is dropped and made again: its one EXECUTE grant is written again, word for word. Migration 0405 here (0486 was asked for; the program refuses a stream with a gap). Everything but need (b) works without it.

## What is there already, and is used as it is
Any list or engine source as rows; conditions; a period or a day; amounts by currency; one read-only snapshot; the rights of each source, part and column; CSV under its own right; "How it is made"; the approver's words; the closed list. A report over a source is closed in the real sign-in by the word `sourceId` anywhere in it, so the second side is closed by the same line and needs no new one.

## What is widened
1. **The second side**, `beside`, in the stored choices. Without it a report keeps its bytes.
   `beside: { sourceId, label, keep?, day?, on: [{ columnId, by? }] }`, and `ours`, the name of the first side.
   `on` answers the 1 to 3 columns of the rows one by one: our thing with their thing, our place with their place.
2. **How two columns meet.** A day with a day, or both by month. A record with a record of the same type, by its ID. Anything else by the words a person reads: a code with a code, an answer by its label, a record by its name. `loose` on a pair of words leaves out capitals and spaces around; without it "a1" and "A1" are two. Two kinds that cannot meet are refused on the form.
3. **Pairs**, 1 to 3: a figure of ours, a figure of theirs, each may be shown with the other sign (income stands in the books with a minus), and what stands beside them: the difference (ours less theirs), its percent of ours, its percent of theirs. The figures of today's reports are ours; `beside.figures` are theirs, by place.
4. **A row on one side only** says "not there" for the other, and has no difference. The company can say, for each side by itself, that missing is nothing: then 0 stands there and is subtracted.
5. **Totals are worked out from the totals**: total ours, total theirs, their difference, and the percent of that. Never a sum of percents. Under them stands how many rows are on one side only, because their amounts count in the totals.
6. **Only what differs**: by more than an amount or a percent of the first pair. The reader may change the number or ask for all. What is on one side only, what is not known and what cannot be subtracted always stays. The totals stay those of every row, and the page says how many of how many are shown.
7. **A figure opens the rows behind it**, of its side, with the same period and conditions: 50 at a time, each a link to its record where a column names one, and the sum of all of them, worked out again.
8. **A chart**: bars of ours, theirs or the difference of the first pair, by the chart that reports have. The first page takes the report as it takes any other. **Nothing shows or sends a report by a schedule today**, so none is built here; when that block comes, this report is one more report to it.
9. **The books say their marks**: each kind the company declared ("Result by ...") is a column of "Posted lines of the books", of kind record with its name.
10. **A record as a column**: a list of records gets the record itself and each link as columns, so that a job can meet a job by its ID and not by its name.
11. A column may be given the name of what has none ("Without a product").

## What is refused, in words, on the form
"Say for each column of the rows what it meets in “{theirs}”." · "“{a}” is a day and “{b}” is not, so they cannot meet." · "“{a}” and “{b}” name records of two kinds." · "Each figure needs one of the other side beside it." · "“{source}” shows each person only their own part, so nothing can be set against it." · "Two lists side by side are shown as a list; named lines, a start and an end, sums between and a second period are for a report on one." · "An amount of money and a quantity cannot be set against each other."

## Units and currencies
Each currency and unit is a line of its own inside a cell; CAD meets CAD. Where a row has CAD on one side and only USD on the other, both stand there and the difference reads "CAD and USD are not subtracted". Currencies are never turned. For units the company may write down up to six rules on the report, "1 {h} is {1} {HOURS}", "1 {BOX} is {12} {EA}"; the approver reads them and the page says them. The units of an item are not known as numbers anywhere in the design today, so nothing is turned by the item itself.

## Rights
- Each side is asked by itself, exactly as a report on it alone. Who may read nothing of one side has no such report: no link, no page, the same sentence as today.
- **A part of a side is not the side.** Where a part is left out, a person is kept to their own records, or the engine says that something is missing: what may be seen is shown, no difference, percent or chart of it, a missing row reads "not known" and not "not there", "only what differs" is not applied, and the page says why.
- A figure kept from the person reads "Not shown to you", and so does everything worked out from it: the other side and the difference would tell it. The filter and the order do not go by it either.
- A column by which rows meet or are kept, hidden on either side: no report, as today.
- Costs: the books ask for the right to the statements, the value of stock for the right to costs, as today.
- One company in a run; the second side is asked and read for the same one. An opened figure asks everything again.

## (b) Sold less cost, by product, customer, channel: what the posting knows
| | Knows today | Missing |
|---|---|---|
| Invoice, bill, credit note | account, currency, customer or supplier; for each line up to three marks of kinds the company declared, by a link of the line or of the paper | an invoice line does not mark its product unless the company says so in "Result by" |
| Goods sold, used, delivered | account, job; the same marks, from a link the company added on the line, the paper, the job or the place | the customer of a delivery has no column of its own, and the built-in link of a shipped line to its item gives no mark: only an added link does |
| Months of income or cost, corrections, undone papers | copy the mark of what they follow | |
| By hand, wages, depreciation, rounding | a mark on a journal line, if chosen | the rest has none |

So: the company declares "Result by: Product" (and Customer, Channel; three kinds are the most). One report: ours = posted lines of the income groups, turned; theirs = posted lines of cost; by product; difference = margin; percent of ours. Lines without a mark stand under "Without a product". Every line of the period is in one side, so the total difference is the result of the month to the cent, for each currency. Whether a shipped line should give its item by itself changes what is POSTED; that is a packet of its own and not decided here.

## (a) and (c)
(a) Ours: "Stock there now" or "at the end of a day", item code and place. Theirs: any list the company made, filled by the file import there is. "Not there" on either side. (c) Ours: the list of jobs, the job itself, planned hours. Theirs: "Clocked time", its record, hours; "1 h is 1 HOURS".

## Once only, two people, undo, changes of the design
It stores nothing but the choices; reading twice changes nothing. Two authors: the later one is told to reopen (as today). Undo: the version before, or take the report off. Both sides, the rows and the totals come out of one statement in one snapshot; a source that needs its own step first is read just before it, as today. When a column or a source of either side goes, this report alone is idle and says so; what the company took away itself is refused at that change and named. An older server refuses the release by a new surface reader (292, provisional).

## Speed
Both sides are put under each other and grouped once in the database, so that nothing is fetched to be matched and an empty key meets an empty key. Aim: 50,000 rows a side under two seconds; measured in the record. More than 2,000 rows to show is a refusal that says: ask only for what differs, or a shorter period.

## The assistant
The same member with the same choices; it is no new kind, so its first call does not grow. The second call grows by the shape of `beside`.

## Controls
`rt-side-without-its-right`, `rt-part-of-a-side-subtracted`, `rt-hidden-figure-by-the-other`, `rt-missing-as-nothing`, `rt-percents-added`, `rt-two-currencies-subtracted`, `rt-marks-without-their-right`, `rt-second-side-other-company`.

## Left out, by name
More than two sides. Named lines, start and end, a second period or sums between for two sides. Turning a unit by the item. The product of a built-in shipped line. A figure that opens in a report on one side only (the same reader can do it; a later slice). A schedule.

## The eight rulings of the read, as built
1. A mark asks the read that its kind names in the release (`ledgerDimensions.kinds[].read`), so a list that all companies share works like one of a single company.
2. 0405 takes the right to run the function from PUBLIC and gives it to the one login; a test reads the rights afterwards.
3. The columns of a mark rest on the whole list and, as `fieldIds`, on every field a record is called by. A mark the database keeps back stands in one row "One that is not shown to you".
4. Somebody kept to their own records of a side, or of what a used column is worked out from, has a part of it: known before anything is read, on both sides.
5. Two records of one name never become one row: each stands by itself, the other side once, and each says "2 of “ours” are called “...”; let them meet by the code".
6. A record meets by its name, by its code or by its ID; stock says its place as a record with a name and a code. An empty key meets an empty one only by ID or by the company's tick.
7. Where a column has a name for rows without an answer, the page and the file say how much stands there, for each side and currency.
8. A source that goes back only so far gets its first day in every report, and the page says from which day it counts; days asked for before that make the side a part.

The three answers: the one column more is right as it stands; no difference at all for a part of a side; the percent is of the size, and "How it is made" says so.
