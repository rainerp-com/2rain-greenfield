Verdict: REVISE
9160e02d6c63aa96d0fd8b76c7a15a76db72d00c

Read with git only: the design, the report block, the shared catalogue and the assistant's answers at this commit, and the two-lists report on packet/BATCH-291. Nothing was run. **The shape is right and stays.** The five musts below are cured while building: write each into the design in a line or two and go on. No second design read.

RULE ZERO holds: one option of the report block, one more source of the catalogue, a record type of the company's own. No account, type or page is named, and lists a company made itself are sources too (`record-sources.ts`), with their links.

## Musts
**1. The column the program finds will nearly always be a useless one.** "The least unexplained" is 0 for every column with no more answers than causes shown. So "How it was posted" (two answers) beats Job, and "Journal entry" wins where a line has few entries. The example "taken apart by Job" would not come out. On a company's own list the candidates also include every text and choice of every linked record.
*Cure:* no score.
- The option holds an ordered list of up to 8 columns to try, beside the columns named to go together. The form and the assistant fill it in: first words and records that rest on a list of their own (job, customer, part), then other words, choices last. Never the currency or unit, never the column that holds an entry together, never a row of the report. The company changes the order.
- For each line, the first in that order counts that has 2 to 200 answers there and whose shown causes hold at least half of the summed size of all changes.
- If a column was passed over because this person may not see it, the line says "Not everything it could be taken apart by is shown to you", without the name, also beside "Nothing here says why". The order asks for that; the design leaves it silent.

**2. The option may never cost the report.** The step that sorts gives nothing beyond 5,000 groups (`groups * 10`), and the whole report then says "choose a shorter period". Rows times causes pass that easily. A statement has 2 seconds, a report 5. "One more read" is also not true once columns are tried.
*Cure:*
- Only the lines over the limit are read again. The database ranks the causes and gives back the largest, the rest, its count and the sum of all. All columns to try go in one statement for each time or side (grouping sets).
- Same snapshot, same conditions, also the days and answers the reader chose on the page.
- Too slow or too much: the report stands as without the option and says "Too much to take apart here".

**3. The proof must know the causes.** `workedOutFrom` and `seesWhole` go by the columns the report itself uses. A cause column is none of them, so a question to a colleague, or an old answer after a right was taken away, would hand on names and figures by job to somebody without the right to jobs.
*Cure:* an answer that gave causes keeps their columns, links and rights with what it came from, and both functions ask them. Control: a colleague who may see the report but not the job gets no cause.

**4. A rule may not judge from a part.** Some sources give a person kept to their own records just those rows. Posted lines give "Another job" or "Not shown to you" inside a row. "Never stood together" is then untrue, two hidden things count as the same, and each person gets another mark.
*Cure:* each rule rests on all its lists as whole (`wholeQueryIds`), so whoever is kept to their own gets nothing of it. A row with a kept value in a compared column is not compared for this person, and the list says not everything is shown. The sentence uses only columns the rule rests on; day, number and title of the other row are asked too. "Too many" is counted for each rule, and only told to who may read that rule.

**5. "It is right": the mark as designed gets lost, and it can hide something unseen.**
- *Lost:* for `together` and `side` the compared rows are the whole group, so the next ordinary bill of that supplier changes the digest and the row is odd again every month. *Cure:* for `twice` the mark is made of the rows that are alike; for all other kinds only of the row or entry itself, its compared answers, figure, currency or unit. Always with the company, the rule's ID, its kind and columns. Never a count of the others.
- *Unseen:* whoever may make that record can make one by form, file or many at once, and the engine then drops the row without a word. *Cure:* the engine drops nothing. The source gives a yes-or-no column "Said to be right" and, with the right to that type, who, when and the reason. The ready list has two views: "Worth a look" leaves them out by an ordinary condition, "Said to be right" shows them. The first always says how many were left out. Whoever may not read the type still learns that it was said, not by whom.
- *Twice at once:* nothing stops two records of one mark; one is archived and the row stays away. *Cure:* the mark is a text field "unique within each company", which exists and leaves archived records out. The second press is then refused by the database and says "Said already by ...".
- The type has to belong to one company. A type that all companies share is refused, or a reason crosses over.
- Taking back is archiving, by whoever has that right on the type. Controls: a changed row, a second company, a mark made by hand that is counted.

## Rulings
**The three questions.**
1. **A record of the company's own type**, no table and no grant. With must 5 a table would add nothing.
2. **Yes, slice 1 begins now.** But "touches no file of BATCH-291" is not so: that branch changes `engine-sources.ts`, `engine-source-list.ts`, `schemas.ts`, `step-catalog.ts` and `staff-review-kinds.ts`. Keep the rules, the source, its reader and the change kind in files of their own; in the shared ones only add lines. Merge the branch when it is joined, before slice 2.
3. **Both.** A named side costs one comparison.

**The report.**
- Several figures: each has its own limit (up to six) and is taken apart by itself; a figure without one is not explained. "Only what came in" and "only what went out" are added by row and work the same.
- Over means more than the limit, never equal to it. Percent is taken of the size of the other column, so a line below zero works too.
- Two currencies or units are two lines to explain, never one rest. Rows without a figure are in no part: the line says how many there are.
- "The rest" counts only causes that changed. A cause that stands in one column only counts as 0 in the other.
- Two lists: where BATCH-291 works out no difference (not there, a part, two units, one name for several), nothing is taken apart and its own reason stands. Its turned figures and units turn the causes as well.
- A row in both columns (periods that overlap, the same list twice) counts in each and cancels out; one test.
- Sorted "against": not offered, as designed. The file of the report stays as it is.
- A column that is gone: as for any report. What the company's own design takes away is refused in words, what an engine takes away leaves the option idle. No second way. The same for the rules.

**The odd rows.**
- **What was taken back, and what takes back, is odd under no rule**, not only under `twice`. Otherwise every void stands on the wrong side. The books only say "takes an earlier one back", not which: match by the same answers and the opposite figure, whatever the day of the taking back.
- `together` compares with **earlier** rows only. Else a mistake copied into the next month makes both disappear. Try this again on the exam's books.
- `twice` compares within one currency or unit. With days between, rows that follow each other within n days are one group with one mark. `round` has its step and smallest amount for each currency or unit.
- The base source is asked without the odd ones, as a company's own query already does (`planning` in `company-query.ts`), or the catalogue calls itself for ever. No rule over an odd source.
- **The assistant** says "it is right" the same way it makes any other record in that company, and the proof names it. No ban of its own: the owner decided that limits are the company's. The words "a person says yes" go.

**Do the five kinds earn their place?** `twice` and `together` do by the exam. `side` and `round` are in the order and cost one pass; no list suggests them by itself. `month`: only "two of its days lie in two months".

**Cut from the first slices.**
- The second half of `month` ("missing in one month, twice in the next"): what is missing is ACCRUE-1's.
- Two lists whose cause columns do not meet: not offered. Two heaps of causes under two names explain no difference.
- Slices: (1) `twice`, `together`, the mark and the list; then `side`, `round`, `month`. (2) the option for two times, then two lists. (3) assistant, proof, exam, speed.

**Speed.** Measure what a person opens: a list with **20 rules together**, not each kind alone, over 100,000 entries and as far back as the rules go; and a report with 8 columns to try. The base rows are read once for all rules. `twice` and `together` go by groups and windows, never by a join of the rows with themselves. If 20 rules do not fit into the time a list has, lower the number and say so; do not raise the time.

## Shoulds
- Show beside "Said to be right" who booked the entry, where the source knows it. A company can then see that somebody passed their own.
- The trial in section 7 leaves the exam month out. Run it again with the rulings above before CODE FINAL, and count false alarms on all months.
- Say in the option's form what it needs ("a job stands only on lines that carry one"), so that "Not given" surprises nobody.
- The parts for the made-up type: litres, one row without a figure, one row below zero, a link to a second made-up type.

## The owner's list
- **No migration, no table, function, login or right.** I found nothing in the design that needs one.
- **New and closed until a review of their own:** one kind of change (rules for odd entries) and one button ("It is right"). The option of the report comes with the report's own form.
- **To know:** anybody a company lets make that record can say of an entry that it is right, also of their own. It never disappears: it is counted on the list and stands in a view of its own, with name and reason.
