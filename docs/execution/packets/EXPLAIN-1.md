# EXPLAIN-1: what changed, and what is odd

Status: BUILDING (slice 1 is built; slice 2 waits for BATCH-291 to be joined)
CI tier: pull request
Branch `packet/EXPLAIN-1` from packet/BOOKS-ASK-1 157364665e, merged again at 3c77403a71, and packet/BOOKS-EXAM-1 at cc4fb1caf3 for the exam's data. Reads only. Design read: REVISE at 9160e02d6c (`claude/review-EXPLAIN-1-design`); its five musts (M1 to M5) and rulings are written in below.

**A company adds this by** ticking "say what changed" on any report with two columns, or by placing the list "Odd entries". **It sees then** the lines over its limit, each with its largest causes, and the entries worth a look. **Without it** a report stays as it is.

**RULE ZERO.** Which blocks make this, and can a company build the same without us? The report block, widened by one option; one more source of the shared catalogue, shown by the ordinary list, report, card and workflow; a record type of the company's own for "it is right". The proof is a made-up type without money (kettles, by litres). No code names a type, an account or the books.

## For the owner: new functions, logins, rights, tables
**None.** No migration. Everything is read by the logins and rights reports and lists have today. New and **closed** until a review of its own: one kind of change (`declareOddRule`) and one button (`sayRight`), which makes a record by that type's own create step and right; where that step asks for a yes, the button gives it for the one record the person read and agreed to (`odd-right-action.ts` is new on the closed list of such places, please read it). **To know:** anybody a company lets make that record can say of an entry that it is right, also of their own. It never disappears: it is counted on the list and stands in a view of its own, with name and reason.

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

## 5. Slice 1, as it is built
- **One source, "Odd entries", for all rules** (not one for each source): one list, one button, each rule a part. A row says its rule, day, figure, what it is, what it was compared with; the other columns stay on the entry that opens. 20 rules in one design.
- **`twice` takes empty answers as alike** when at least one of its columns is filled in: a journal has no supplier, and two of them are still twice. For `together` and `side` an empty answer is not compared.
- **"Taken back" goes by columns the source names** (`takesBack.alike`, the account for the ledger) with those of the rule: the last one before it on them, as brackets close. A source that hides a name inside a row says with which word (`keptAs`), so that two hidden names are never one.
- Files of its own: `odd-rules.ts`, `odd-source.ts`, `odd-names.ts`, `odd-source-read.ts`, `odd-right-action.ts`, `declare-odd-rule.ts` (form and change), `odd-rule-words.ts`. In shared files only lines were added.
- **Slice 2 begun, no shared file touched:** `source-explain.ts`: over the limit, which cause, parts that make the difference, what does not hold together. Its test is `source-explain.test.ts`.

| Done when | Where |
|---|---|
| Both planted mistakes of the exam, at most five false alarms: 2 of 2, **4 false alarms** in all six months (two are the exam's own corrections, one a refund, one two equal bank amounts on one day) | `odd-entries-exam.test.ts` |
| A type that is no money (casks by litres): each kind of rule, the marks, two people at once, a changed entry, another company, a missing right, taken off | `odd-entries.test.ts` |
| The books: once for each entry, taken back and booked again, a copied slip, a hidden name; **20 rules over 100,000 rows: 1.8 to 2.0 s of the 5 s a list has** | `odd-entries-books.test.ts` |
| Set up, listed, read and said to be right by clicking | `odd-entries-clicks.test.ts` |
| The form and the assistant give the same change; every refusal; idle or refused when the design changes | `declare-odd-rule-customize.test.ts` |

**Controls**, all six red as declared and restored: `xp1-kept-column`, `xp1-part-of-a-list`, `xp1-old-mark`, `xp1-said-in-silence`, `xp1-taken-back`, `xp1-hidden-is-same`.

**What ran** (Node 22.22.2, PostgreSQL 16): both type projects, eslint, prettier, `regen-shared --check`; the files above; `books-ask` 33, `source-report-books` 9, `books-proof-back` 5; `source-lists` 12, `source-rights-everywhere` 1; the architecture tests, less those that need Docker; every part of `test:unit:core` (reds cured and run again; `unit-parts` stays red: 13 files of the lanes merged here have no time).
**Found beside it, not cured:** the closed list of places that give such a yes (`link-set-later`) lacks `agent-trail-action.ts` of BOOKS-PROOF-1, and stays red until its lane lists it. `refusal-words` misses sentences for `agent.noProof` and `agent.proofKept`, and the build with declarations stops at `assistant-endpoint.ts` `namedRecords` (TS2742); both are in the base. A report on the books by "Paper" without "What it came from" names no paper. A unit reads "UNIT_L" on every list of records.
**Limits:** "only" of a rule asks choices and yes or no; other conditions fit the design, not the form. A kind of rule looks at one source. The list opens with 62 days; older slips need more days, set on the list.

## 6. What is left
- **Slice 2,** when BATCH-291 is joined and merged here: the option for two times, then for two lists; controls: a cause lost from the rest, a colleague without the right to the job who gets a cause.
- **Slice 3:** the assistant and the proof with causes; a report with 8 columns to try over 100,000 entries.
- **Left out:** what is missing in one month and there twice in the next (ACCRUE-1); two lists whose cause columns do not meet; causes of causes; rules learnt by the AI; price against quantity.

## Test it yourself (local demo, ten minutes)
1. Customize: a record type "Checked entry" for one company, with a text "Mark" that must be filled in and is unique within each company, and a text "Reason".
2. Customize, "Worth a look", over "Posted lines of the books": the same twice; Debit less credit; Day; alike in account number, customer or supplier, and job; 0 days. "It is right" goes on Checked entry. Approve, activate, then add the list "Odd entries" in one press.
3. Post one journal twice on one day. It stands there once. Press "It is right", give a reason: it stands under "Said to be right" with your name.
