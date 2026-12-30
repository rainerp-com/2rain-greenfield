# LIST-SPEED-1 — a list with worked-out figures is fast on 10,000 records, for any record type

Status: CODE FINAL (read at `3acc5e4dd`: REVISE; its points are cured, the same reader reads the change alone)
CI tier: pull request
Branch `packet/LIST-SPEED-1` from main `5d5a975ddf`. No right, role, grant or migration; no change to what a design compiles to.

**RULE ZERO.** Which blocks make this? The List itself: no block is added, the one statement every List is read by is made faster, so built-in lists and those a company makes in Customize gain alike. Proof on a type no code names: kilns, with firings and loads of their own.

## For the owner, in plain words
A list that shows worked-out figures (what is in stock, on order, still open) now opens in a fraction of a second with 10,000 records. Before, the last page of such a list took three to four minutes and a view such as "Shortage" two and a half. Rows, figures, order and rights are what they were. (Until the read that was not true of one thing: the page that searches everything lost words in Cyrillic, Greek or Chinese letters in some fields. Cured below.)

## Before and after
Sandbox (PostgreSQL 16; before on 16 cores, after on 4), one company alone: 10,000 kilns and 10,000 items, 1,500 of each used; 15,000 loads, 7,500 purchase and 7,500 sales lines, 3,000 stock balances, 1,500 reservations. A page of 100, asked for as the page asks. Before: one run each; after: the middle of three on the final code. Milliseconds.
| List | Before | After |
|---|---|---|
| Kilns (company's own type), first page | 3,047 | 120 |
| Kilns, last page | 238,410 | 121 |
| Kilns sorted by a figure (days late), first / last page | 1,843 / 176,810 | 95 / 126 |
| Kilns kept by a figure ("Too much") / searched | 92,994 / 4,731 | 170 / 208 |
| Kilns, a person who sees only their own (500), all / by a figure | 1,934 / 3,746 | 110 / 87 |
| Stock by item, first / last page | 10,561 / 179,680 | 84 / 85 |
| Stock by item, "Shortage" / "Reorder" / searched | 152,698 / 120,380 / 7,793 | 232 / 197 / 149 |
| Buying worklist, "To buy" | 64,501 | 201 |
| Sales orders (750), all / "To ship" / "Blocked by supply" | 1,046 / 1,144 / 14,034 | 142 / 149 / 590 |
| "What to order", its two whole lists: to buy (1,010) / short (250) | 11 pages, one of them 64,501 | 458 / 313 |
| The parts plan's whole list (10,119 items, 6 portions) | not measured | 2,132 |

Every page is under one second; the parts plan's whole list is not: it is every item there is. **A database that fifty other companies of 10,000 share** (point 4 of the read), milliseconds:
| List | 200 records: main | 200: now | 10,000 records: before point 4 | 10,000: now |
|---|---|---|---|---|
| Kilns, first page / searched | 499 / 489 | 82 / 102 | 230 / 265 | 128 / 165 |
| Kilns, "Too much" / own only | 385 / 58 | 59 / 67 | 633 / 170 | 184 / 84 |
| Stock, first page / searched | 267 / 522 | 99 / 127 | 115 / 237 | 109 / 227 |
| Stock "Shortage" / "To buy" | 480 / 261 | 100 / 84 | **12,671 / 13,101** | 266 / 243 |
| Sales "To ship" / "Blocked by supply" | 317 / 312 | 125 / 161 | 1,920 / 2,671 | 354 / 1,541 |

The reader's worry was right. PostgreSQL expected one row of the company and compared every record with every sum (18,747,500 pairs in one plan); "To buy" of a small company was slower than on main (451). Cured; only views of a person's own few records stay about 10 ms behind main (67 and 58). Over a second there: "Blocked by supply", which PostgreSQL answers by a company's index instead of the item's.

## What took the time (EXPLAIN ANALYZE, before any change)
| Cause | Seen in the plan |
|---|---|
| each figure was looked up apart for each record, and each time the whole table of lines was read | 3.3 ms for one figure of one record, 16,012 rows thrown away |
| a link was compared as text, so its index could not answer; a text that holds an ID (item on stock, on order lines) has its index on its folded copy, which no figure asked | Seq Scan |
| **not in the brief:** company separation is judged before any function that could tell something of a row, and turning an ID into text is one; so even the right words kept the index away | the same statement, that one value worked out beforehand: Index Cond |
| a later page worked out the figures of every row before it; one figure that goes into three others was worked out four times | first page 1.9 s, last page 194 s |
| rows and count each ran the whole statement | 43 s and 36 s |
| a search folded each number and choice for every alphabet | about 0.1 ms each, 8 to 10 s for the items |

**The guess about missing indexes was wrong:** every link and every text that holds an ID has one already, on built-in and on company types. So none is added: no release has to build one, no filled table is locked, a write costs nothing more and no space is used. A design that stands gains at once.

## What was built (`module-runtime-interpreter.ts`)
- IDs are compared as IDs (`holdsRecordSql`, `recordIdOf`); a text by the index of its folded copy and then as it is; the value looked for is worked out beforehand (`beforehand`).
- A list with figures is one statement (`listPageByRowSql`): which records are kept and in what order, with all that rights, own records, filters and search ask; then the count and the page from those; then the figures, for the rows of the page only. The count is read once.
- A view that keeps rows by a figure works out only the figures it goes by, once for all records together, and "still open" the same way: the sums stand in one map ahead of the statement and each record looks its own up (`totalOfAllSql`), so there is no join whose way PostgreSQL chooses by what it expects. No copy is kept anywhere, no row is left out.
- A search folds a text of plain letters as plain letters, all others as before, and the answer has the language of the database again. But for that, lists without figures keep their statement.

## The four points of the read
1. **Search.** `lower(... COLLATE "C") COLLATE "default"`. Test: 9 words in a 14th text field of a made-up type (Cyrillic, Greek, Chinese, ß, İ), 25 searches, the answers taken from main. Red before: "Кр" found nothing and "12" found "Кран 12".
2. **"What to order".** `stockListRows` asks for the whole list in portions of `LIST_PORTION` (2,000 rows, or that many named records); the size of a portion, never a bound. How: the third argument of the gateway, `{ listPortions: true }`, which only server code can give; it is no part of a request, and `list.listPortions` in one is refused as malformed. A page stays at 100 rows and 100 named records for everybody else, and rights, filters and figures are asked of a portion as of a page. Red before: 12 reads for one list. **At the join with BUY-ENOUGH-1** its `listRows` stays: set its portion to `LIST_PORTION` and give that argument. The refusal over 2,000 items in `read` stands here until then; it goes with BUY-ENOUGH-1.
3. **A view of a few records** (up to 500 named, or that hold one record) asks for each by the index. Red before: 10,090 loads read for three kilns. Of more it reads the lines once, which is cheaper. `foldedColumns ?? []`. The test has ties across pages and texts that are nearly an ID.
4. **Many companies in one database:** the table above. Red on the reviewed code: 557,730 pairs compared.

## Proof
- `test/postgres/figure-lists.test.ts` (shard 850), 13 parts: the figures against the stored rows, what PostgreSQL read by its own account, and the four points. With the link compared as text it is red: "3336939 rows ... a figure has lost its index". No time is asked.
- The same 18 questions on main and on the final code (1,000 records): the same rows, order, counts and figures; only filler text made anew for each run differs.
- Control `ls1-other-company-counted`: red and restored on the final code. The four re-pointed ones are unchanged since the read and were not run again.

## Gates (sandbox, 4 cores)
- Types (both halves), eslint and prettier on touched files, `regen-shared --check`, `check-expected-red.sh`: green. After the last change of the program, 17 PostgreSQL files, all green: the new test, `page-budget`, `replenishment`, `order-lists`, `order-lists-supply`, `item-flow`, `engine-figures`, `view-conditions`, `first-page`, `buying-orders` (3), `made-plan` (3), `supplier-credit`, `line-stock-part-return`.
- Before that change, which touches only views by a figure or by what is open: 30 more files that read lists and search, among them `find-anything`, `list-search-key`, `list-search-tenants`, `role-choices`, `role-reads`, `source-lists`, `company-query` and four click-throughs: green but `saved-filter` 1, red on main here too. `order-lists` and `replenishment` ran out of time once beside five others.
- 56 unit, compiler, integration and architecture files that touch the reader: green. Not run: the full run, the other click-through tests, the rest of the unit tests; and from the first round `dependency-boundaries` 17 to 19, `repository-hygiene` 10 and `test-lock-observability`, which want a real Docker or a user who is not root.

## For the reader to look at, and filed
- `totalOfAllSql` and `figureParentAmongSql` hold the company, tenant and environment themselves; `figureSumSql` must add the same (both use `figureTermSql`). `byIdSql` finds a row by its ID, and what else it must meet is asked after.
- Filed: a text with a folded copy but no place in the search key loses other alphabets in "begins", "exactly" and "nearly": so on main already. In a shared database a figure of one row may be looked for by its company's index instead of the item's ("Blocked by supply", the parts plan's whole list: 6.8 s).

## Test it yourself
1. Open "Stock by item" in a company with many items: go to the last page, then to "Shortage". Both open at once, with the figures you know.
2. Or: `node --import tsx --test test/postgres/figure-lists.test.ts` (about four minutes).
