# LIST-SPEED-1 — a list with worked-out figures is fast on 10,000 records, for any record type

Status: BUILDING
CI tier: pull request
Branch `packet/LIST-SPEED-1` from main `5d5a975ddf`. No right, role, grant or migration; no change to what a design compiles to.

**RULE ZERO.** Which blocks make this? The List itself: no block is added, the one statement every List is read by is made faster, so built-in lists and those a company makes in Customize gain alike. Proof on a type no code names: kilns, with firings and loads of their own.

## For the owner, in plain words
A list that shows worked-out figures (what is in stock, on order, still open) now opens in a fraction of a second with 10,000 records. Before, the last page of such a list took three to four minutes and a view such as "Shortage" two and a half. Every row, figure, order and right is what it was.

## Before and after
Sandbox (16 cores, PostgreSQL 16), one company: 10,000 kilns and 10,000 items, 1,500 of each used; 15,000 loads, 7,500 purchase and 7,500 sales lines, 3,000 stock balances, 1,500 reservations. A page of 100, asked for as the page asks. The same data and the same rows for both: all 17 answers are the same byte for byte. Before: one run each (two at a time); after: the middle of three. Milliseconds.
| List | Before | After |
|---|---|---|
| Kilns (company's own type), first page | 3,047 | 111 |
| Kilns, last page | 238,410 | 107 |
| Kilns sorted by a figure (days late), first / last page | 1,843 / 176,810 | 107 / 101 |
| Kilns kept by a figure ("Too much") | 92,994 | 117 |
| Kilns searched | 4,731 | 200 |
| Kilns, a person who sees only their own (500), all / by a figure | 1,934 / 3,746 | 70 / 66 |
| Stock by item, first / last page | 10,561 / 179,680 | 92 / 112 |
| Stock by item, "Shortage" / "Reorder" | 152,698 / 120,380 | 245 / 297 |
| Stock by item, searched | 7,793 | 160 |
| Buying worklist, "To buy" | 64,501 | 239 |
| Sales orders (750), all / "To ship" / "Blocked by supply" | 1,046 / 1,144 / 14,034 | 133 / 146 / 628 |

Every page is under one second. **Not one page, and over it:** "What to order" reads its whole stock list, 100 items at a time (the most one read may give). 1,010 items to buy are 11 reads: 2.1 to 3.2 s for that list, with other tests running beside it. Before, one such read was 64 s. To go further it must read more than 100 at once, which is raising a limit: not done, the orchestrator's to decide.

## What took the time (EXPLAIN ANALYZE, before any change)
| Cause | Seen in the plan |
|---|---|
| each figure was looked up apart for each record, and each time the whole table of lines was read | 3.3 ms for one figure of one record, 16,012 rows thrown away |
| a link was compared as text, so its index could not answer | Seq Scan |
| a text that holds an ID (item on stock, on order lines) has its index on its folded copy, which no figure asked | Seq Scan |
| **not in the brief:** company separation is judged before any function that could tell something of a row, and turning an ID into text is one; so even the right words kept the index away | the same statement, that one value worked out beforehand: Index Cond |
| a later page worked out the figures of every row before it | first page 1.9 s, last page 194 s |
| one figure that goes into three others was worked out four times | the same step four times |
| rows and count each ran the whole statement | 43 s and 36 s |
| a search folded each number and choice for every alphabet | about 0.1 ms each, 8 to 10 s for the items |

**The guess about missing indexes was wrong:** every link and every text that holds an ID has one already, on built-in and on company types. So none is added: no release has to build one, no filled table is locked, a write costs nothing more and no space is used. A design that stands gains at once.

## What was built (`module-runtime-interpreter.ts`)
- IDs are compared as IDs (`holdsRecordSql`, `recordIdOf`); a text by the index of its folded copy and then as it is; the value looked for is worked out beforehand (`beforehand`).
- A list with figures is one statement (`listPageByRowSql`): which records are kept and in what order, with all that rights, own records, filters and search ask; then the count and the page from those; then the figures, for the rows of the page only. The count is read once.
- A view that keeps rows by a figure works out only the figures it goes by, once for all records together (`figureTotalsJoinSql`), and "still open" the same way. No copy is kept anywhere, no row is left out, no limit moved.
- A search folds plain letters as plain letters, all others as before.
- Lists without figures keep their statement as it was, but for that fold.
