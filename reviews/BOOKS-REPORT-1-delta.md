Verdict: REVISE
d8ec8614a495c3144dc1b88c1f68f670c1b8444d

Read: the whole difference 0d55e1c0b..d8ec8614a, both halves. Nothing came in by merging; all of it is the lane's own. From git only: no test, type check or container was run.

All five points are cured where they were found, each with a test that would fail without the cure. One hole of the same kind is left one column further on; it is a small cure.

## The five points
| Point | In the code | Test that fails without it |
|---|---|---|
| Figures 1: a paper type or job that may not be read counted as 0.00 | `books-sources.ts:258`, `:278` ask the lists; `source-report-run.ts:181` then refuses | `source-report-books.test.ts:308`; control `br1-paper-type-as-zero`. For "Job" the wiring is there, but no test asks it |
| Figures 2: two currencies added together | `keptWithTheirUnits` (`engine-sources.ts`), used by report (`source-report-run.ts:101`) and list | `source-report-stock.test.ts:323`; control `br1-two-currencies-as-one` |
| Figures 3: two links away asked the last list only | `record-sources.ts:154`, every link on the way | `source-report-rights.test.ts:64`; control `br1-last-link-alone` |
| Block B1: a hidden field and a report shut each other out | `role-reads.ts:77-81`; also the older reports' added-up field | `source-report-rights.test.ts:126`, both orders; clicked in `source-report-clicks.test.ts:241` |
| Block B2: a part shown as the whole | `source-report-run.ts:343`, on page and paper, and as a "Note" in the file (`runtime/source-report.ts:249`) | `source-report-stock.test.ts:323`, page and file |

## Blocking

**D1 (permissions, money; point 42). "Customer or supplier" does not ask the paper it is read from, so a line on it still counts as 0.00.**
The name is found along paper, then customer. `packages/canonical-model/src/books-sources.ts:267` asks the list of customers alone. `packages/postgres-provider/src/books-source-read.ts:175` answers "Not shown to you" for each row whose paper type may not be read. That is a value in the row, not a kept column, so `sortedBy` (`source-report-run.ts:181`) does not see it and the condition finds no match. The form offers conditions on this column ("is ...").
- Example: lines "Acme" (Customer or supplier is Acme Ltd) and a rest called "Other". Somebody may read the statements and the customers, but not the sales invoices. Acme was billed 15,000.00. The page reads "Acme 0.00, Other 15,000.00", without a word. Kept to "Customer or supplier is Acme Ltd", it says there is nothing to list. As a list by customer it is right: "Not shown to you 15,000.00".
- The same in small: "What it came from is Another kind of record". A type outside the list of papers that may not be read arrives as `hidden`, not as `other` (0379, `ledger_source_lines`), so that line reads 0.00.
- Cure: "Customer or supplier" rests on the lists of the papers that name one AND on those of the parties, as "What it came from" does. For the second: that column is told only to somebody who may read every listed paper, so a `hidden` that is left there is of another kind; let the reader say `other`. One case more in `source-report-books.test.ts`: a line on the supplier, without the right to the office payment. It fails today.

Nothing else blocks.

## Filed

1. **Do this one now.** The form gives a false alarm on every report that counts rows. `goneWords` (`customize-source-report.ts:134`) looks in `source.columns`, but "How many" is added by `reportColumns`. Opening "Fills by place" says, as an alert: "Not there any more, and left out when you save: How many." It is not left out. Use `reportColumns(source)`, and one assertion in the form test.
2. "Due by a day": when the name of the records is hidden from a role, the name comes back empty (`step-due-read.ts`, `titles`), so the report says "Not given" and "Name is empty" is true for all. Point 36 wants "Not shown to you". No other record's name or figure is told.
3. A person kept to their own records reads "Due by a day" of those only, without the sentence of point 46 (`partly` counts parts, not own rows). The list is the same.
4. A figure is hidden by the rights of the movements alone (`source-report-run.ts:184`). If a source for the start and the end had stricter rights on the same amount, that amount would be told there. No source has this today; take both when working out `hidden`.
5. "What it came from" and "Job" are now all or nothing: without the right to one paper type every row reads "Not shown to you". Safe, but coarse. The finer way: refuse only when a row that is read is itself not shown.
6. A paper type without exactly one plain read is `hidden` to everybody, the owner too, and is still offered as an answer. Do not offer it (filed by the figures half too).
7. "How it is made" is folded, so paper shows its heading without the sentences.
8. The note in the file when start and movement miss the end has no test of its own.

## What else was asked
- **What is hidden, and where it could show through.** A sort, a line's condition, the kept rows or the day by a kept column refuse the whole report, in words that name nothing. A kept name is replaced before grouping and sorting, so neither order nor a forged `only0` tells it, and no link opens from it. A kept figure is not asked of the engine; its cells, "Not sorted" and start and end say nothing. A count stays, as it should. A line's own name is the company's word, seen by all who may open the report. The one gap is D1.
- **Time of day (45).** `made` is left out of the digest (`module-runtime-interpreter.ts:1516`) and gone from the pick list's sentences; the test waits for the next minute. Held.
- **One walk (46).** A change applied again asks no engine at all; an own-record report works out its one list, as older reports do. Tested. `of()` for a list of the company no longer walks the engines. Held.
- **Line in the middle, commas.** Place 1.5 goes between 1 and 2, IDs stay, sums follow the name. Held.
- **Reports saved before.** Stored bytes, digest of the contract and figures stay. Two changes are meant: the page says when it was made, and a condition on paper type or job is refused to who may not read them. A file link on a page left open over the upgrade asks to open the report again.
- **Start and end.** A posting between the reads is now tested; both come from one snapshot.
- RULE ZERO: no page, type or report is named in the new code. The made-up engine carries the tests.

## For the join
1. `engine-source-list.ts`: SMART-LIST-1 has a fuller rule there: a currency goes too when all its amounts are kept. Move that into `keptWithTheirUnits`, so that lists and reports both have it (point 43, "hidden together"), and drop its own copy.
2. One sentence for a part: `NOT_ALL_SHOWN` in SMART-LIST-1's `apps/web/src/withheld-names.ts` ("Not everything is shown to you") and `NOT_ALL_COUNTED` here. Keep one, in the canonical model; page, print and both files use it.
3. `role-reads.ts` `WITHHELD`: keep the lines of both lanes, the views' conditions and `report.body.engine`.
4. `engineSourceIndex.of()` now asks `named` alone when `ofCompany` says yes. A provider that says `ofCompany` must therefore have `named`. CODE-READ-1's queries of a company (`company-query.ts:1002`) list `sources` and say nothing: a report on such a query then goes idle when the query is retired, instead of the retiring being refused. Decide which is meant.
5. New sources of the other lanes: each column that is a name out of another list needs the lists of the whole path in `rests` (point 42). D1 is the pattern to look for: a reader that writes "not shown" into a row whose column does not say so. A test over all sources would find it.
6. As before: `engine-rests.ts` keeps this lane's branch; `mayDo` goes to `askRests` (`semantic-query-gateway.ts`), or sources that rest on acts are always refused in a report; 0378 to 0380 get new numbers and one last text of `staff_member_closed_part`; `staff-kind-fields.json` is worked out again (`part=cashFlow` stands in it again, as at the base).
