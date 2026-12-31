# REPORT-TWO-1 — One report from two lists side by side, with the difference and the percent

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/REPORT-TWO-1` from `packet/BATCH-286` 95b47e264 (merged again at 5b15c11e3), with `packet/MADE-COST-1` f8624e8a5 merged. Critical: rights and money are read; nothing writes to either. The accepted design with the eight rulings: `REPORT-TWO-1-design.md`. Provisional: migration 0405, surface reader 292, the shards.
**RULE ZERO.** Which blocks make this? The one report block over a source, widened by a second side, and the shared catalogue `engine-sources.ts`. Can a company build the same without us? Yes: every report here was made on the form of Customize, one of them by clicking in a browser and one by the assistant. No new change kind, page or block; no type or field is named.

## FOR THE OWNER: one function tells one thing more. No new login, right, role or table
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `north_star_internal.ledger_source_lines` (0387), same name and arguments, one more column `marks` (0405) | `north_star_module_runtime`, as today; PUBLIC nothing | reads posted lines | the right to the statements, as today; for each mark the right to read the list it is of | Who may read the statements **and** the list of products reads what each product sold and cost. It is so today in the income statement by product; the right to stock value is not asked there. Anybody else is told only that there is a mark |

## Three faults of today found on the way, each cured in a commit of its own
1. **A report over "Clocked time" was offered and then stopped** (must 8). `3c41781a8`, on BATCH-286 alone: it gets its first day, says from which day it counts, and an hour with twenty decimals of zeros is read.
2. **The same still stopped where the company had no list over the clock**: the engine looks its declaration up among the "engines in use", and only lists were counted there. `077239b74`, to be taken beside the first.
3. **Names in the posted lines** (the orchestrator's point b): no name comes out. Customize refuses to hide any field a record is called by, for a made-up type and for the parties. `7c868df42` holds that with a test; nothing had to be cured.

## What a person gets
- On the form: "Set another list beside it". Any list of the company or engine source on either side; one to three columns meet: a day with a day or by month, a record by itself, its code or its name, else the words, on request whatever the capitals.
- Up to three pairs of figures, each with the difference and its percent of either side. Totals from the totals. "Not there" is never 0 unless the company says so, for each side by itself.
- Only what differs by more than an amount or a percent; the reader changes the number or asks for all; the totals stay those of every row.
- A figure opens its own rows, 50 at a time, with their sum, each a link to its record. Bars, CSV with the same words, "How it is made".
- Two currencies or units are never subtracted; the company may write "1 BOX is 12 EA".
- Two records of one name, and rows without an answer, stand apart and say why. What stands under "Without a ..." is said above the rows, for each side.
- Lists say a record itself and those its links lead to; stock says its place with name and code; the books say each mark; a unit reads as the company wrote it.

## The three needs, by hand to the cent
| Need | Figures | Test |
|---|---|---|
| (a) ours against theirs, by thing and place | 12 and 9: 3, 33.3 %; one side only on both sides; together 16, 15, 1, 6.7 % | `report-two`, `report-two-clicks` |
| (b) sold less cost | 500.00 less 300.00: 200.00, 40.0 %; 200.00 less 250.00: -50.00; without a mark 50.00 and 182.04; together 17.96, the result of the ledger's own income statement, with a rounding line and a stock difference in it | `report-two-books` |
| (c) planned against clocked | 5 less 4 hours, one half hour of them 100 days old: 1 | `report-two-time` |

**(b) is done for a company's own lines only.** The total is the result only with Income and Other income on one side and Cost of sales, Operating expenses **and** Other costs on the other; with Income and Cost of sales alone it is the gross result. For the built-in shipment all cost stands under "Without a product", and the page says how much: look again after BUILT-IN-OUT-1.

## Decisions, one line each
- No difference at all for a part of a side, and no count of rows on one side only: a sentence beside a wrong number is still a wrong number.
- By a figure that is kept from the reader nothing is filtered, and the page says so; the second pair does not take its place.
- An engine source that shows each person their own part (`judged`, `mine`) cannot be a side; it is refused on the form.
- A second side is an ordinary report on one source (`besideSide`), so its rights and conditions run through the code of today.

## Limits and filed
- A number without a unit ("Planned hours" as a plain decimal) cannot be added up in any report over a list, as before; as a quantity with a unit it can.
- The built-in journal cannot name a list that all companies share (the compiler refuses the link), so a shared kind is marked by papers and goods.
- An item's own conversion of units (a company that buys in another unit has them, some for one item) is not used: a rule on the report counts for every thing in it.
- 2,000 rows on a page; more is refused with the way out. More than two sides, named lines, sums between and a second period for two sides are left out by name.
- Nothing shows a report at set times today; the orchestrator holds that as open.

## Speed (this sandbox, 4 cores, other tests beside it)
50,000 rows a side, one of them handed over as rows and not as a statement, 5,000 keys: 190 to 270 ms. The posted books on both sides, 50,000 lines each, so that the function reads 100,000 twice: the whole page in 1.5 to 1.7 seconds. A second read for each column the reader may choose by.

## Controls (`test/evidence/REPORT-TWO-1.expected-red.json`)
Nine, each run red and restored with the repository's runner: `rt-side-without-its-right`, `rt-part-of-a-side-subtracted`, `rt-hidden-figure-told`, `rt-missing-as-nothing`, `rt-percents-added`, `rt-two-currencies-together`, `rt-two-of-one-name`, `rt-empty-is-the-same`, `rt-marks-without-their-right`. Two of BOOKS-REPORT-1 follow their line and ran red too: `br1-void-counts-as-in` (now in 0405), `br1-cost-told`. Left out of the design's list: a control for the other company; both sides are handed the one company of the run by the same line, and the tests of a second company stand.

## Gates (Node 22.22.2, PostgreSQL 16 without Docker)
- PostgreSQL, one file at a time: this packet's five, `report-two` 7, `-sql` 14, `-books` 7, `-time` 5, `-clicks` 1 (a real browser); 18 neighbours green: rights everywhere, application grants, migrations, company separation, engine grants, every `source-report` file, time sources, result report, cash flow, company query, stock, lots, role choices, opens, pick list.
- Unit, integration and compiler: the 62 files that read what changed, green but for the red below. Types 0 errors, eslint, prettier, boundaries, app release, shared files, schema snapshot and the red-control register clean.
- `company-rule-pins.json`: four pins retaken after a comparison line by line; only additions, and the approver's text is the same.
- `repository-hygiene` 13 of 14: the matrix lock test needs a Docker daemon, which is not here. `check-records.sh` could not run on this shallow clone (f4fc85482 is not in it).
- After these runs BATCH-286 5b15c11e3 (BUILT) was merged: three test files and its record, no program line.
- Whoever takes `3c41781a8` alone also needs the one-line type cure in `time-sources.test.ts`, which came in a later commit.

## Red here and not of this packet
`link-set-later`, "only the listed doors mint a confirmation grant": `own-equipment-step.ts` of MADE-COST-1 is not in that list. The list says that each door was read, so it is for the join of MADE-COST-1 with BATCH-286 to read it and enter it; it was not entered here.

## Not run
The other unit files and PostgreSQL files, the whole architecture suite, language coverage, hosted CI. A run of 553 unit files was stopped as too wide; no test had failed in it by then.

## Test it yourself
1. Customize, a list of your own, "A statement, or a report on something else", its name; then "Set another list beside it" and the other list. Say what column 1 meets and what figure 1 is set against. Draft, approve, activate.
2. Open it from the list: both figures, the difference, "Not there". Press a figure: its rows and the same sum.
3. Change it: "Open with only what differs by more than" 0, "Bars of" the difference.
4. Margin: "Result by" a list of products; ours the posted lines of Income and Other income "with the other sign", beside them the posted lines of Cost of sales, Operating expenses and Other costs, both by that mark.
