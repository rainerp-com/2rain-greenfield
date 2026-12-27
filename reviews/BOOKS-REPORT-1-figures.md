Verdict: REVISE
0d55e1c0b61da55df38978437e4e7573ebaee66d

Code review, the half on figures, rights and database. From git only; nothing was run. Base 8ff7509bb. The record says the unit, compiler and integration files were still running at this commit.
The figures are right: start, movement and end are three separate reads in one snapshot, the sums are made in the database, and the cash flow gives what the deleted function gave. Three small holes in rights are left. All three are one-place cures; none touches the block or a page.

## Blocking
1. **A record type the person may not read is counted as 0.00.** `packages/canonical-model/src/books-sources.ts` 236 ("What it came from") and 262 ("Job") carry no `rests`. The database answers `hidden` for each row of such a type (0379, `ledger_source_lines`), and a condition then finds no match.
   Example: a line "From sales invoices" and a rest named "Other". Somebody who may read the statements but not the invoices reads "From sales invoices 0.00, Other 15,000.00". With "keep only what came from sales invoices" the page says there is nothing to list. The same for "Job is Tower 12": costs 0.00.
   Cure: both columns carry `rests: wholeLists(...)` of the lists of their types, as "Customer or supplier" beside them does; then `sortedBy` already refuses such a report in words. (Finer, if you prefer it: refuse only when a row that is read says `hidden` in a column a condition asks.) A red test: a person with the statements and without the right to one paper type.
2. **Two currencies are added together when the currency is hidden.** `packages/postgres-provider/src/source-report-run.ts` 90 to 92 keeps the currency column and still tells the amount; `source-report-sql.ts` 156 then groups by the fixed text "Not shown to you".
   Example: a type of the company with Cost and Currency; Currency is hidden from a role (Customize allows it when the field is optional, or the role cannot add). 100.00 CAD and 100.00 USD read "200.00 Not shown to you". Today's reports are withheld whole then, and SMART-LIST-1's list does it right: "An amount without its currency would tell half: both go" (`engine-source-list.ts`, in `allowed`).
   Cure: the same rule in `seen()`: a figure whose currency or unit column is kept is kept too. Best as one shared function for the list and the report. A red test with two currencies.
3. **A field two links away asks only the last list.** `packages/canonical-model/src/record-sources.ts` 143: `wholeLists([link.queryId])`, though `link.via` may name two links. Only the link of a line to its own record is covered (the part asks it).
   Example: a report over work orders with "Customer › Salesperson › Name". Somebody who may read orders and employees, but not customers (or only their own), reads which salesperson each customer has. Today's reports ask every link on the way (`authorizeReportBody`, `linkLists`).
   Cure: `rests` names the list of every link on the path: look up each prefix of `via` in `offer.links`. `source-report-rights.test.ts` cannot see this; add a two-link case.

## The eight points of the design read
| Point | In the code | Test that fails without it |
|---|---|---|
| 1 One contract, one language of conditions | yes | yes, `source-report-sql.test.ts`, made-up engines |
| 2 Sums in the database | yes; limits count what comes out | yes, 12,100 lines in `source-report-books` |
| 3 Stock at a past day | yes, own source, own read | yes, `source-report-stock`; all moves on one day, so an in and an out on two past days is not run |
| 4 Right to the books | yes, statement right beside the engine's | yes, control `br1-engine-right-alone` |
| 5 Right per column | yes for cost and party; not for points 1 and 2 above | yes for those two (`br1-cost-told`, party in `source-report-books`) |
| 6 Own records as a source | yes; right open in point 3 above | yes, clicked on a made-up type, made-up kiln engine |
| 7 Read once per design | yes | yes, 1 and 40 reports |
| 8 One snapshot, company's day, homes of the old pages | yes | partly: no test posts during a read |

## Figures checked by hand
- Month: 1,000.00 + 300.00 - 175.00 - 100.00 = 1,025.00; the 400.00 between own accounts is nothing. Rent of 100.00 with 80.00 paid and 20.00 borrowed: "Not sorted" -80.00, by entry number. Same as 0310.
- Void: taken off on the side where it stood. Refund next year: money out of that year, under customers. Void next year: takes off "in" of that year, so "in" can be below 0. All as 0310. Turned lines and sums of lines change no total.
- One entry has one currency in the ledger, and each currency is a statement of its own. Money of the books is exact, never rounded.
- When start plus movement is not the end, the page and the print say so with an alert. The file does not (Filed).
- Hidden figures are not worked out; a hidden column in a condition or as the day of the period refuses the report; people kept to their own records are refused; every table asks tenant and company. Page, print and file are one answer; drill-down is off. One shop's result has no way in, and wages show no more than the general ledger already shows with the same right.
- All words, names and answers are bound; order, limits and places are ours.
- Lots and needs before the snapshot: neither has a start or an end, so no tie can break. A sale in between makes a lot's quantity and value a moment apart.
- Pick list: held, chosen, expired, gone, "choose the lot", unit, stage, refusals and turn come from the same `pickSheetRead`; nothing of them is lost. Lots: days, the owner's yes and refusal stay.

## Filed
- **Do this one now:** the pick list says "Made ... 14:05" in `said` (`to-take-source.ts` 90), and `said` is in the digest. One minute after opening, "Export CSV" answers "Results changed", every time. Leave the time out of the digest.
- Value of lots: each part is rounded to the cent and then added. 3 lots of an item worth 10.00 give 9.99 under "Together", 10.00 on Inventory value. Round last, or say it.
- The file says nothing when start and movement miss the end; add a row. It also leaves out `said`.
- A company that looked 60 days ahead for lots now gets 30: the saved number is kept, nothing reads it. The ready report could start from it.
- "This year" starts on 1 January, not with the company's fiscal year.
- "What it came from" reads "Not shown to you" to everybody for a type without a plain read of its own; "Another kind of record" is meant.
- "Not shown to you" is a plain word in the group key: a customer of that name would fall into it. A mark of its own is safer (point 36).
- "Free" takes off holds only: expired lots and units booked by kind still count. Say so in the label.
- A field used in a report over records can no longer be hidden from a role ("would still show it"), though the run asks for it. Add the path to `WITHHELD`.
- `prepare` (lots, needs) is not under the statement deadline; only its row limits hold it.
- `ss1-free-told-without-the-right` and `pl1-stock-without-the-right` went; the test stays, but a right in the pick list has no control any more. One would do.

## For the join
- Closed in the real sign-in: yes, `sourceId` stands in every such body (`body.engine.sourceId`), in the worker and in SQL.
- No text there is holds all rows of `staff_member_closed_part`. TICK-ACT-1's last text (provisional 0380) lacks: `('addReportRevision','$.**.sourceId')` of this lane; `addLayoutRevision` with `arrangeParts`, `placePart`, `removePart` of RECORD-PARTS-1 (also a 0380); `$.**.step` for `declareBudget`, `declareFileImport`, `declareOpenItemCarryIn` of IMPORT-BOOKS-1 (0379). This lane's text lacks six rows of TICK-ACT-1. Write one new last text with the union and compare row by row; 0378 to 0380 each stand two or three times and need new numbers.
- `engine-rests.ts`: keep this branch's function (lists shared by all companies, and engine-made ones, asked whole).
