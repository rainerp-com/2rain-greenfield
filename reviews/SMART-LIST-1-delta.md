Verdict: REVISE
096b5d556d68928ffd6a92d1e8f57690ec61d927
Difference read: c2f7ab6d5..096b5d556 (10 files). Done by reading only; nothing was run or measured.

## Blocking

### 1. From page 2 on, every list over an engine's source is refused
apps/web/src/surface-runtime.ts:5554-5558 (`withTabs`) now sends the tabs' counts with EVERY page; before, with page 1 only.
A page after the first is asked with a cursor (apps/web/src/list-declaration.ts, end of `declaredListArguments`: `mode === 'page' && offset > 0`), and the request's parser refuses that pair:
packages/runtime/src/list-behavior/index.ts:629 `if (viewCounts && (exporting || cursor !== null)) throw malformed('view counts are requested without export or a cursor')`. An engine's list goes through this same parser (semantic-query-gateway.ts:2105, `#listSource`). `withholding` gives null for that error, so it is thrown on and the page shows "unavailable" (gateway-error-codes.ts:66) instead of rows.
Case: Maple Repairs has 120 records in "Due again", 50 a page. Page 1 opens and offers "Next". Next, Last, or typing page 3: no rows, only the error. Rows 51 to 120 can be reached by search, another view or the file alone. The same for Late, Links to send again, Ready to bill, Journals that repeat and every list a company makes over a source.
Why no test saw it: no test of a source list opens page 2; test/helpers/source-lists.ts reads page 1 only.
This came from the earlier review: it advised dropping `listState.page === 1` and missed this rule of the parser. The lane did what it was told.
Smallest cure, either:
 a. put `listState.page === 1` back (right again at once; page 2 is then slower, as at c2f7ab6d5); or
 b. let the pair through for a source only: `(exporting || (cursor !== null && source === undefined))` at index.ts:629. The cursor's digest does not hold the counts, and the reader counts over all kept rows before it cuts the page, so b gives right numbers.
With either: one test at the level of the page that opens page 2 of a source list and checks its rows, "Page 2 of N", the tab counts and that no row of page 1 is on it.
In the same line: `withTabs` gives `[]` when no saved view is left, and `parseViewCounts` refuses an empty list ("one to eight views"). Case: Birchwood's own list over Ready to bill has one view, "Customer is Birch Ltd". Tom may not read customers. Point 2 of this cure now rightly takes that view off, and then page 1 is refused as well. Send no counts when there is none.

### 2. The speed, the first point of the last review, has no figure after the cure
docs/execution/packets/SMART-LIST-1.md:88 says "AFTER: see below"; nothing is below, and "Running: the PostgreSQL files and controls". What stands there is only before: parts of 27 ms (390 without table counts), 40 ms and 75 ms, and main at 431 to 491 ms (to 830 before the tables are counted). The 750 to 907 ms of the earlier record is gone from it.
The limit is unchanged: test/postgres/due-again-pages.test.ts:344, slowest of ten under 1000 ms; that file is not in the difference.
The changes are the right ones to make it faster, but whether it is near 450 ms cannot be told from code. Wanted: the ten times of that test, just loaded and analysed, in the record, and the result of the files still running. No code is asked for here if the figure is good.

## The questions
1. Rights once for a request: SAFE. engine-source-list.ts:108-132. The memory is a WeakMap on the view OBJECT, then source and company. `AuthenticatedRequestRuntimeEntryAdapter.run` builds one view for one request, holding tenant, environment, person, release and policy version; nothing hangs on a connection, so a pooled one cannot pass an answer on. Another person, tenant or request is another object; another company another key. A right withdrawn meanwhile: `read` compares the policy version in its own snapshot with that of the view's start and gives nothing if it moved, and `verifyReportAuthority` compares it again, locked, after the read. A fault is not kept. A refusal kept is only stricter. An AI employee's off switch is still read live for each question (`boundaryDecision`, before `#listSource`). The clock still holds for a kept answer.
2. Page cut first: RIGHT in the SQL. Inner and outer use the same order, NULLS LAST, then `row_id` as the last word, so equal values and empties keep one order; one row more than the page still tells whether there is a next. Counts, tabs, "not compared", sums and the bound read `list_kept`/`list_rows`, before the cut. Bound values keep their places. A late column is still refused for order, search and condition. The file goes the same way and carries no counts, so it is not hit by point 1. Paging is broken by point 1, not by the SQL.
3. Notes and meter: SAME. The notes are the same stored JSON from the same `all_due`, picked by row ID, put into words by the same code. Two `OFFSET 0` only stop PostgreSQL from writing an expression out several times; no value, join or filter changed.
4. "Not shown to you": RIGHT on page and file (both use the cut page), first-page cards (cut before already) and the actions of the page. A view that compares a hidden column goes whole; its sort entries, totals and column go; a request that names one anyway is refused by the reader. Links to send again keeps "All" and loses "Now" and "New link" together, so the link does not betray the state. Except: no view left, see point 1.
5. See point 2.
6. Tests: none weakened. step-deadline got a message only, its check is the same; the control first-page-late-clock still finds its line once and now names the check that goes red. Every control of FIRST-PAGE-1, SERVICE-DUE-1, SMART-LIST-1 on the changed files finds its text exactly once. The two new tests read the page. RULE ZERO: kept; `steps` is an optional part of the shared contract, any engine may give it, and the list knows no engine by name.

## Filed:
- "No name of a step begins with `list_`" is only a comment (engine-source-reads.ts:79). A step so named would hide the list's own; a check in `engineRelationSql` would say so.
- `relation.text` alone is no whole statement any more where `steps` is given. All of today's callers go through `engineRelationSql`; at the join of 283 look for a branch that uses `relation.text` directly.
- The comment "The columns that are kept from the person, null when all of it is" stands over `shownFigures`, not `withheldColumns` (semantic-query-gateway.ts, SourceListReader). From before.

## Not read
Nothing was run. Of surface-runtime.ts only the list page, the file, the withheld fields, the first-page part and their callers. Not read: how the menu asks its lists, the browser half of read-link-clicks, the engines other than Due and Links beyond their registration, the workings of `placedReadings`, and controls of packets other than the four named above (SMALL-GAPS-271 has none on the changed files).
