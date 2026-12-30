# EXPLAIN-1: what changed, and what is odd

Status: BUILDING (slice 1)
CI tier: pull request
Branch `packet/EXPLAIN-1` from packet/BOOKS-ASK-1 157364665e, merged again at 3c77403a71. Reads only. Design read: REVISE at 9160e02d6c (`claude/review-EXPLAIN-1-design`); its five musts (M1 to M5) and rulings are written in below.

**A company adds this by** ticking "say what changed" on any report with two columns, or by placing the list "Odd entries". **It sees then** the lines over its limit, each with its largest causes, and the entries worth a look. **Without it** a report stays as it is.

**RULE ZERO.** Which blocks make this, and can a company build the same without us? The report block, widened by one option; one more source of the shared catalogue, shown by the ordinary list, report, card and workflow; a record type of the company's own for "it is right". The proof is a made-up type without money (kettles, by litres). No code names a type, an account or the books.

## For the owner: new functions, logins, rights, tables
**None.** No migration. Everything is read by the logins and rights reports and lists have today. New and **closed** until a review of its own: one kind of change (`declareOddRule`) and one button (`sayRight`), which makes a record by that type's own create step and right. **To know:** anybody a company lets make that record can say of an entry that it is right, also of their own. It never disappears: it is counted on the list and stands in a view of its own, with name and reason.

## 1. "Say what changed": an option of the report (`explain`), slice 2
- **Limits:** for each figure its own, in money or quantity by currency or unit, in percent of the size of the other column, and whether `both` or `either` has to be passed. Over is more than the limit, never equal. Percent of nothing is not worked out: money decides alone; if only a percent is set, the line counts as over and says "nothing before". A figure or currency without a limit is not explained, and the report says so.
- **M1, by what:** up to 3 columns that together make a cause, and an ordered list of up to 8 to try; no score. The form and the assistant fill it in: first words and records with a list of their own, then other words, choices last; never the currency or unit, the column that holds an entry together, or a row of the report. The first counts that has 2 to 200 answers in the line and whose shown causes hold at least half of the summed size of all changes. One passed over for a right: "Not everything it could be taken apart by is shown to you", never its name, also beside "Nothing here says why".
- **M2, it never costs the report:** only the lines over the limit are read again, in the same snapshot, with the same conditions, days and answers; the database ranks the causes and gives the largest, the rest, how many it holds and the sum of all; all columns in one statement for each time or side. Too slow or too much: the report stands and says "Too much to take apart here".
- **They add up:** the largest causes, then "the rest", which counts only causes that changed. If the sum of all is not the difference, nothing is explained and it says so. Rows without a figure are in no part; the line says how many. Two currencies are two lines. Steel 1,960.74 against 1,200.00: Weir +650.50, Moss +210.25, the rest -100.01, together +760.74.
- **Two lists** (BATCH-291): only where their cause columns meet; where no difference is worked out, nothing is taken apart. Turned figures and units turn the causes. Not offered for lines sorted "against"; sum lines are not explained, the lines in them are.
- **M3, the proof:** an answer that gave causes keeps their columns, links and rights with what it came from; `workedOutFrom` and `seesWhole` ask them.

## 2. "Odd entries": a source over any list or source with an amount (`oddRules`), slice 1
A rule has a name, a source (`now` or `period`; not each person's own, judged, or with a step of its own; never an odd one), a day, a figure, rows that count, months back (1 to 24), and one kind:

| Kind | A row is odd when | The company says |
|---|---|---|
| `twice` | others have the same answers in the named columns, the same figure and currency, each at most n days after the one before | columns, n (0: the same day) |
| `together` | its two answers never stood together **before**, though the first stood with others often enough before | the two columns, how many at least |
| `side` | it stands on the other side of zero than all others of its group, or than the side the company names | group and how many others, or the side |
| `round` | the figure is a multiple of a step and at least so large, for each currency or unit | step, from |
| `month` | two of its days lie in two months | the two days |

- **Rows of one entry are one thing** (`together` of the source): never "twice" of each other, shown once for a rule.
- **What was taken back, and what takes back, is odd under no rule.** The books say that a line takes back, not which: matched by the same answers and the opposite figure, whatever the day.
- **Each row says** its rule, day, figure, what opens, what it was compared with, and its source's columns, none added up. Empty names are never compared.
- One source for each source that has rules; it reaches back by its day. 20 rules for a source, fewer if they do not fit the time a list has. More than 2,000 odd rows of one rule: "too many", told only to who may read the rule.
- **M4:** each rule is a part that rests on all its lists as whole; who is kept to their own gets nothing of it. A row with a kept value in a compared column is not compared, and the list says that not everything is shown.
- The base source is asked without the odd ones, so the catalogue never calls itself.

## 3. "It is right" (M5), slice 1
- The rule names a record type of **one** company (one that all companies share is refused) with a text "unique within each company" for the mark, and one for the reason. The button makes one such record; its history says who and when.
- **Nothing is dropped.** The source has a yes-or-no column "Said to be right" and, with the right to that type, who, when and why. The ready list has two views: "Worth a look" leaves them out by an ordinary condition and says how many; "Said to be right" shows them. Archive the record, and the row is back.
- **The mark** is a digest of company, rule, kind and columns with, for `twice`, the rows that are alike; for all others only the row or entry itself, its compared answers, figure and currency. Never a count of the others. A changed row is odd again; a renamed rule keeps its marks.
- A second press is refused by the database: "Said already by …". The assistant makes it as any other record.

## 4. Rights, companies, changes of the design
One company at a time, by the readers that ask it today; another company gets no row, name or count. What the company's own design takes away is refused in words; what an engine takes away leaves the option or the rule idle, alone. The assistant gets the page's answer as finished figures, writes from these alone and works out nothing.

## 5. Tried on the exam's books, by a script outside the program (June to October, 816 lines)
`twice` (0 days) finds the insurance of 31 August, `together` (supplier and account, costs, at least 4) finds FA-715; nothing else, no false alarm. To be done again with "earlier rows only" and with the exam month before CODE FINAL.

## 6. Tests, controls, slices
- **Slices:** (1) `twice`, `together`, the mark and the list; then `side`, `round`, `month`. (2) the option for two times, then two lists, after BATCH-291 is joined. (3) assistant, proof, exam, speed: 20 rules together and a report with 8 columns to try, over 100,000 entries.
- **Controls:** a cause lost from the rest; a colleague without the right to the job gets no cause; a rule told by a kept column; a company crossed; a changed row kept away; a mark made by hand that is not counted.
- **Left out:** what is missing in one month and there twice in the next (ACCRUE-1); two lists whose cause columns do not meet; causes of causes; rules learnt by the AI; price against quantity.
