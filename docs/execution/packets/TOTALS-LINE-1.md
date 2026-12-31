# TOTALS-LINE-1 — a total of each line as a column, and a total that opens exactly what it counted

Status: BUILT
CI tier: pull request
Branch `packet/TOTALS-LINE-1` from `packet/BATCH-286` de8fb89785, with `packet/PROVE-1` and later batch 286 as BUILT, 95b47e2644, merged. No migration, no change kind, no package. Critical by its reads: what a person may not see.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Two blocks that exist are widened: the part "What the system knows" of a record page (its `page:lines` and `page:linked` entries offer totals as columns) and the shown total. Yes: on any record type, added, named, ordered and taken off in "Arrange a form or record page".

## Grants
None. No function, login or right is new.

**For the owner to know, no grant:** who sees only their own records was told "not shown for your role" for a total over everybody's. That stays on the page and in the list. New beside it, for who may list the counted records, is "See your own": the same total worked out over the records that name them, which they can open one by one already, and the page says that it is theirs alone.

## What a person gets
1. **Totals of each line as columns.** "Called off" and "Left" stand beside each line of a frame order; on a call-off each line shows what the line it links to has left ("Agreed line: Left"). Up to 200 lines (linked records 50, as before), and it says when there are more.
2. **A figure opens what it counted**: on the record page (also an arranged one), in a list, in a part. A percentage opens all records of the totals it is made from, and names each of those totals with a link of its own. What each record adds stands beside it when one field is added up. "Read 2026-12-29 05:10 UTC" is the moment.
3. **All decimals**: 50.00, not 50, where the total declares two.
4. **By hand** a total may count only some rows: up to two conditions, a field beside a value or beside another field. The assistant could say this already.

## How
- `readFigureRecords`, the reader of the reports, reads the list; its one new hook (`range`) narrows the rows to this record before they are counted against its limit of 10,000. Figure and list are made of the same conditions (`countedChildren`) in one snapshot, so neither can hold a record the other leaves out.
- The record's own read decides who sees it (`openTotal` on the get). Who may not open the record or read the total gets no figure, name or count.
- Totals of many rows are one get in one statement (`besides`), under the same authority as the page of one of them.
- A read states at most four links, so a table with more asks in groups of four, in the page's one snapshot and under the same rights. A row, or a link of it, that could not be read says "Could not be read just now"; "—" only means that nothing is linked.
- An older server refuses a page with such a column: surface reader 292, provisional.

## The period (item 3): not built, the reports block serves
A report on the counted records takes a date range that whoever looks picks, groups by the partner, and opens its figures. A percentage is the average of a mark the record gives itself (1 or 0 by a formula). `test/unit/totals-line.test.ts` shows that the block offers all three. On the record's own page the period stays the stored one.

## Done when
| What | Test |
|---|---|
| "Called off" and "Left" for each line, by clicks, then taken off again | `prove-1-frame-order` 6/6 (its gap round turned) |
| a percentage opens the deliveries behind it (4 in the test), also for the stored period | `prove-1-partner-score` 7/7 (its gap round turned) |
| a person who sees only their own gets their own figure and list; a total of such totals stays closed; without the right nothing is told; the condition by hand | `totals-line` 8/8, new |
| the columns offered, by hand and to the assistant; decimals; reader; a row that could not be read | `test/unit/totals-line.test.ts` 7/7, new |

A second company gets nothing: both turned proofs still say so, and `totals-line` opens a beacon under another company's address and is refused.

**Speed** (`test/performance/lines-with-totals.ts`, 200 lines, two totals each, 400 linked records): the page took 124 ms before and 138 ms with both columns (median of 7); the totals alone 32 ms.

## Limits
- Clocked time, booked time and what a button made count no records of a list: those figures are no links.
- A formula over records of several types has no one list: it names its totals, each opened by itself. More than 10,000 rows behind one record are not listed, and it says so.
- A total that adds up totals lists its records, without what each adds.
- Opened lines are called "Without a name", each with what it adds: a line type has no list, and the shared naming of the reports' records (`openedRecords`) takes the name from there. Found by the new test, not changed here.
- **Found, older, not changed:** a total that counts has room for as many digits as its bound of lines (1,000 by default, so four). A record with more than 9,999 such records opens no figure: "Your app could not be opened just now" (`MODULE_ROLLUP_VALUE_OVERFLOW`). The 10,001 are therefore tested with a sum.
- In a list the column stays left out for who sees only their own; "See your own" is on the record page.
- A total cannot be added to a type that has records (older rule, met here by hand too).
- The records stand in no order of their own. The main table of lines on a page is not changed; the columns stand in the part.
- LIST-SPEED-1's statements are not touched; a list still reads its totals row by row.

## Fault cured on the way
Customize said "One record that names this one as its “undefined”": a link's name stands on the pages, not on the link. It now says the name. That is the only change of the pinned offers of customer B (23 lines, compared with the base one by one), so `targets` in `company-rule-pins.json` is taken again.

## For the reader
- `test/architecture/general-blocks.baseline.json` (Critical) gains one line under `general`: the heading of the opened figure, a general component, with its proof on made-up types. No old line changed.
- `time-totals` asks for the same figure, now inside its link; `line-host` lists the new reader. No limit was raised.

## Controls (`test/evidence/TOTALS-LINE-1.expected-red.json`, 3), all run red and restored
`totals-line-own-records-only`, `totals-line-total-of-totals-closed`, `totals-line-withheld-tells-nothing`.

## After the read (ACCEPT at 4d8e44dcb4, `reviews/TOTALS-LINE-1-code.md`): the difference
1. **The cure:** any number of links (`totalsOfRecords`, `totalCells`). Proved on five links to one type, placed by "Add to this page": the row's own total, the first link, the fifth, and one that leads nowhere.
2. A figure over two types says which of its totals are the person's own and which are everybody's.
3. "See your own" goes by this person: the read of the record names the totals they may open (`ownTotalFieldIds`), asked with the same rights as the opened list. Only for who sees only their own is this asked at all, once for each such total.
4. An index that is not ready says so, and no longer speaks of too many records.
5. Tests: an archived landing of each person, the second page, a record's own lines, 10,000 listed and 10,001 not.
6. The line on `page-budget` is taken out: it is green on GitHub, and the sandbox figures behind it were no reason to call it red.

**Speed with many links:** the totals behind five links of 200 records take 158 ms (median of 7, slowest 196). A line table takes at most four links: a page of 200 lines with two totals each and one behind each of its four links, 259 ms before the part and 293 ms with it. Measured beside other running tests, so not to be compared with the figures above.

**Gates again (sandbox, 0 failed):** `totals-line` 8, `role-reads` 12, `role-reads-clicks` 2, `report-opens` 11, `prove-1-partner-score` 7, `prove-1-frame-order` 6, `record-parts-rows` 5, `time-totals` 15, `totals-shown` 3; unit and integration files that read totals 79, `test/unit/totals-line.test.ts` 7, `general-blocks` 6; types (both halves), eslint, prettier, boundaries, `regen-shared --check`, `check-expected-red`; the three controls red again and restored. Of the architecture tests `repository-hygiene`, `ci-tiers` and `dependency-boundaries`: red only the four matrix tests named below that need a real Docker.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- Types (both halves, exit code 0), eslint and prettier on touched files, boundaries, `regen-shared --check`, `check-expected-red.sh`: clean.
- PostgreSQL, 0 failed, on the final code: `totals-line` 7, `prove-1-partner-score` 7, `prove-1-frame-order` 6, `time-totals` 15, `totals-shown` 3, `record-parts-rows` 5. Before the last move of web code between two files: `role-reads` 12, `role-reads-clicks` 2, `report-opens` 11, `record-parts-made-up` 7, `-rights` 5, `-budget` 1, `made-totals` 3, `filtered-aggregates` 6, `rollups-nested` 2, `line-totals-derive-and-total` 2, `totals-kept` 1, `booking-slot-assistant` 1. The other four PROVE-1 files were not run again.
- Unit, integration, agent and compiler: every file once; every file that reads the pages or the gateway once more on the final code: 2,451 tests, 0 failed.
- Architecture: green but for what needs a real Docker or a user who is not root, for the orchestrator: the three `matrix pre-lock guard ...` / `refuses to start when a recent planted container remains`, `matrix lock and legacy-process waits fail busy`, `the matrix refuses to run when it cannot record its lease`.

After the last join with batch 286: types, lint, the shared lists, 179 tests of the lists, pages and parts, `totals-line` 7/7 and `prove-1-frame-order` 6/6 once more; the rest was not repeated.

## Not checked
The real sign-in; the assistant with a real model (its lines hold the same columns, by a unit test); an archived server; GitHub's Docker database.

## Test it yourself
1. Customize, "Arrange a form or record page", a type with lines, "detail": "Add what the system knows", its lines, "Add to this page", Approve, Activate. Open a record: each line has its totals.
2. Press a figure: the records it counted, and the same figure above them.
3. `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/totals-line.test.ts` (5 minutes, with the fake docker on the PATH).
