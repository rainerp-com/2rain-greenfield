Verdict: ACCEPT
915f810f3eb5eb8bcb5a888926c5a8077e351b78

Read with git only, against main b8ffbb94c; nothing was run. The fault is cured: approved work without a day, customer or currency is told, both beside good work and alone. No amount, line, order or lock changes.

## Musts
None.

## Every way a line can still fall out (the candidates' query, docgen-collect.ts 652-662)
| Condition | Told now? |
|---|---|
| Day empty | Yes, by name for this customer: five in full, the rest by number, "and more" beyond 50. |
| Currency empty (own currency field) | Yes, the same way. |
| Customer empty | Yes: one sentence, number, three names, "More than ..." beyond 50 of a type. |
| Day before or after the period | **No.** As ordered; the record says so for an earlier day, and a test holds it. |
| Day filled in, but another currency than the bill | **No** (Should 2). |
| Type with one fixed currency, bill in another (line 635 skips it) | Only where its day is empty. With a day: **no** (Should 2). |
| Archived, or not in a billable stage | No, rightly. |
| Another company's | No, rightly. |
| Quantity or price empty, no rate found, linked price archived | Yes, by name; it was so before. |
| Comes to 0.00, or is negative | Yes, by name; it was so before. |
| On another draft | Yes, "it stays there"; it was so before. If its day is empty it is not told there, rightly: it is on a bill. |
| Second Collect button, or a Bill button or rate plan on the same type | Bills are kept apart by record, across invoice types. A Bill button or rate plan beside Collect is refused in Customize. |
| Number of rows | The query has no limit. More than 200 open refuses the whole press in words, before the new question is asked; the empty ones are told once the period is shorter. |

## Shoulds
1. **The number is wrong when the press only refuses.** A refusal holds 600 characters (`oneSentenceEach`, docgen-bill.ts 236). The sentence with the number of the rest is dropped whenever another sentence follows it, and then counts as one "more like this".
   - Case: 52 dives of CAD 80.00 without a day and nothing else to bill, plus one record without a customer. The page says four in full, then "2 more like this.", then the one without a customer. That reads as 6 dives (CAD 480.00). There are 52 (CAD 4,160.00).
   - The same happens when a record held on another draft, or the plain sentence, comes last.
   - Not a must: nothing is billed wrongly, and once a press drafts something, the notes are not cut and the number is right.
   - Cure: in docgen-collect-blank.ts put the sentence with the number before the ones in full, or tell fewer in full in a refusal. Add a test of many records alone; today's test of five and fifty has good work beside it in every press.
2. **Another currency: the record says more than the code does.** Point 3 of the record says "Work in another currency than the bill is told as well ... Else nobody would hear of it." The code tells it only if the day is empty too.
   - Case: two hours signed off at USD 40.00, with a day inside the period, for a customer who is always billed in CAD. The press says "Nothing new to collect for this customer and period." USD 80.00 is never billed and nobody hears of it.
   - This was so before and the orders did not ask for it. Correct the sentence in the record, and put this to the orchestrator beside the question about an earlier day: it is the same silence.
3. **No test or control for another company.** `s.company = $3` (docgen-collect-blank.ts, in `some`) is right as read, but no test has a second company. Take the line away and everything stays green, while names of company B are told in company A. `w.made` already takes a company: add one row of another company without a day and one without a customer, neither named, and a control on that line.
4. **The record does not say whether speed was measured with billed lines.** The press now sends the ID of every record of the type that is on a bill (`billed`, `$6`), for each record type, and that list only grows. Measure once with about 100,000 billed lines. If it shows, look up the rows first and drop the billed ones afterwards, in steps.
5. **The record's table of readers misses one:** `unbilled-lines-read.ts` (with `bill-stage-words.ts` on the page) also asks for collect buttons. It goes by lines already on a bill, never by the day, so nothing has to change there. Add the row.

## What was looked at and is right
- **Says too much:** no.
  - An empty day or currency is asked for this customer alone.
  - Name, number and "and more" are given only for types the person may read, asked again when a stored note is shown.
  - A role kept to its own records is refused beside Collect. A field hidden from a role and named by the button, or the name Collect shows, stands in the same refusal list.
  - Others learn only that something is on no bill.
- **What was billed before:** the new question only reads. It runs after the withdrawals are chosen, under the same customer lock. Old invoices, shipped designs and digests are untouched. A line this press takes off its draft counts as unbilled, rightly.
- **Speed:** one question for each record type for each press, never when a page opens. At most 51 rows come back of each kind. The customer link has its index (tenant, environment, link), which also serves the empty link. Thousands of old lines without a day cost no more than 51 rows sent. 5 to 6 ms on 10,000 rows is acceptable.
- **RULE ZERO:** kept. No type, field or trade is named in shipped code; the labels are the company's own. The tests use made-up types.
- **Controls:** ten. Each finds its text exactly once, on the branch and in the tree joined with batch 294. By reading, each reddens for the reason it names.
- **Rights, migrations, functions, logins:** none, as the record says.

## What I could not check
- That the tests, the ten controls and the 40 other files are green: I ran nothing.
- The times in the record, and the plan PostgreSQL chooses with many billed lines.
- Whether the new sentences look right on the page.

## For the joiner (packet/BATCH-296)
- merge-tree against e57bcda86d and against packet/BATCH-296 at ba5b99c0e5 gives the same three conflicts, all lists of suites: `.github/workflows/ci.yml`, `package.json` (three places), `scripts/run-matrix.sh`. Keep both sides.
- **Suite 881 is taken** in batch 294 (`bulk-agent`, `source-own-records`). 882 to 891 are used there too, and 892 to 895 in batches 295 and 297. Take 896 or later, in the first line of `collect-says.test.ts` and in all three lists.
- In `ci.yml` put the new number in batch 294's shard list; do not bring back main's old row of that shard.
- `record-names.test.ts` joins by itself. `docgen-collect.ts` is the same in batch 294 as on main, so nobody's lines are lost.
- No migration number and no reader number is needed.
- Shoulds 1, 2 and 3 are small enough to do in the join.
