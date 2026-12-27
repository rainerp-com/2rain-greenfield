Verdict: REVISE
1fdd85c1e77a195704bb4ee09bbe471613cbe794

Design read, from git only; nothing was run. Base 8ff7509bb. Also read: the first code 910b92f151 and SMART-LIST-1's contract bbedd49c96, pushed after this design.
The direction is right: one block, conditions and line names saved in the company's design, the engine knows no report, what fits no line stays visible, and the reader's total holds the unsorted rows too (seen in 910b92f151). Keep that. The seven points are changes to the design; none asks for another block.

## Blocking
1. **The contract is there; the block's own shape has to go, and three things must be added to it for everybody.** `engine-sources.ts` has no place for "where it stood", "rows that belong together" and "takes an earlier one back". Kept only in `ReportSource` they are a private wire. The two also disagree: here the engine asks the right; there the block checks `rests` first.
   Cure: merge bbedd49c96; add `stoodAt`, `bundle`, `takenBack` as optional parts of `EngineSourceDeclaration`; delete `ReportSource`. One language of conditions for lists and reports: SMART-LIST-1's `conditions`, not a second `SourceConditionSchema`. That also gives "between 1 and 30 days" and amounts.
2. **Rows are fetched one by one, so a normal company gets a refusal.** Example: 30 sales a day of 4 lines are 43,800 posted lines a year. Today's cash flow (0310) and income statement (0187) add up in the database and limit only the result (500 rows). The report reader's present limit is 10,000 rows (`REPORT_READER_POLICY.facts`): "too many" where the hand-made page shows figures.
   Cure: the contract answers with a relation. The block groups it in its own statement by the columns the report uses (and by bundle where it sorts against), and the limit counts what comes out. The pure reader can stay for the last step. A test with more than 10,000 lines.
3. **Stock has no "stood at" for a past day.** Movements name "Stock there now", which has no day. Example: June 12 in, 5 out; July 3 out. The June report opened in July reads 4 as its closing instead of 7 and says it does not tie.
   Cure: `stoodAt` may name only a source that speaks of a day. The stock engine offers "stock at the end of a day"; until then opening and closing are refused for stock, in words.
4. **The right to the books is too wide as written.** `ledger_report_access` alone also comes with closing the books and with steps between companies (`capability-engine-grants.ts:62-72`; said in 0318, point 0). Today's cash flow first asks the application's own right to the income statement (`cash-flow-read.ts`, `mayRead`).
   Example: a person who may only close months, and may run reports, would read every posted line.
   Cure: `rests.queryIds` of both book sources names the application's own journal inquiry, beside the engine right. A red test with exactly that person.
5. **A column needs a right of its own.** A source answers rows, "too many" or "not yours" as a whole. But cost comes only through the item value list, and customer, supplier and job are names from lists a bookkeeper may not hold (0327 asks for that; the tax report keeps the amount and drops the name).
   Cure: a column in the contract carries `rests` (queries and fields), not `fieldIds` alone. Without the right: a figure is said as "not shown to you", never 0.00 and never in a sum; a name reads "not shown to you" and its amount stays, so totals still tie.
6. **A company's own records are no source, and no made-up proof is planned (RULE ZERO 10 and 11).** Named lines, two periods, opening and closing work only on what our engines list. Example: a haulier with its own type "Fuel fill" (day, truck, litres, cost) cannot make "Fuel this month beside last month, by kind of truck".
   Cure: one general provider offers the records of any reportable list as a source, with its fields as columns and its own query and fields as `rests`. Proof owed: that report clicked together in Customize on a made-up type, plus a made-up engine source run through the whole path and not only the pure reader.
7. **Cost at every change is not said.** `engineSources(revision)` asks every engine to walk the design at each call, and the compiler lowers each report by itself. Forty saved reports are forty walks, on top of 63 s of the 90 s.
   Cure: read the sources once per design and hand them to every report, to the form and to the assistant. A test that counts: 1 report and 40 reports, the same number of walks. Point 6 builds the columns of a list only when that list is chosen.

## Can the other reports follow? (the brief asks for this in the record; it is missing)
| Report | In the way | The one-line change |
|---|---|---|
| Income statement | sales stand as -5,000.00: a figure has the books' own sign | a line may say `turned`: shown with the other sign, sums unchanged. **Do this now**: every report on the books needs it |
| Balance sheet | as above; "two periods" is refused for a source of a day (910b92f151) | compare is allowed for a source that speaks of a day: that day, and the day before the period |
| Trial balance | only "prior years' earnings" stands apart today | balances carry a column "this fiscal year or earlier" |
| Ledger detail | groups, not single lines; no running balance | SMART-LIST-1's list on "Posted lines", with the running balance as a column of the engine |
| Who owes us, What we owe | no source of open bills; lines cannot say "31 to 60 days" | open bills at a day as a source, days late as a number; the shared conditions of point 1, also in lines |
| Tax report | no source | the tax engine lists its rows and its tie; nothing in the block |
| All own companies | "one company in a run", here and in promise 2 of the contract | a source may be declared over several companies: the run names them, the right is asked for each, one refused refuses all, in one statement; and one column may be laid across (the pivot of today's reports). INTERCO-REPORT-1's engine then answers unchanged |
The last row builds no page here, but the door belongs in the contract now: INTERCO-REPORT-1 has no screen until it is open.

## Filed
- Say "one snapshot for rows, opening and closing" (`withReportReadSnapshot`, as today's reports); else a posting in between is told as a false "does not tie".
- "Today" is the company's own day, from the contract.
- A source name shown to a company, and the word for the total, come from the design too.
- Say what makes the three ready reports: the old switch (`declareMonthlyBooks`, the lot switch, the pick list page) writes an ordinary saved report that can be renamed, changed, copied and taken off. Copying a report exists nowhere yet: smallest form, "make a new one from this one".
- Where does "What the pick list is made of" (types, stages, day, place) go? Name it before the page is deleted; also the lots, "choose a number", "expired" and the unit note on a line.
- SMART-LIST-1: no clash of pages. A list shows rows, a report adds them up. Shared files: the contract, the conditions, `customize-screen.ts`, `ai-draft.ts`, `render.ts`, one reader rung each.
