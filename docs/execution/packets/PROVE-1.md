# PROVE-1 — six things a company should make with blocks alone

Status: BUILT (gates of what was touched green in the sandbox; two older type errors from the base, named below)
CI tier: pull request
Branch `packet/PROVE-1` from `packet/BATCH-286` d13877511 (its record still said STOP, so it was not merged again).
**RULE ZERO.** This packet adds tests only: no engine, page, block, grant or migration. Each thing is made through Customize changes, as a company would make it.

## The six (one file each, `test/postgres/prove-1-<name>.test.ts`)
| # | Thing | Verdict | Test, last run |
|---|---|---|---|
| 1 | A partner's score | PROVED on made-up types, except opening a figure; NOT on the platform's suppliers and purchase orders | `partner-score` 7/7, 372 s |
| 2 | Made to size, with options | PARTLY: a rule over option lines cannot guard "Accept" | `made-to-size` main 5/5, 432 s; line-rule gap 1/1, 95 s |
| 3 | Four papers from own templates | PROVED with limits; a label has no label size and no barcode | `four-papers` 8/8, 528 s |
| 4 | A frame order | NOT PROVED: too much is not refused; no column on the papers' line tables | `frame-order` 6/6, 200 s |
| 5 | Versions of a parts list | PARTLY: no button makes version 2 from version 1 | `parts-versions` 6/6, 325 s |
| 6 | A set sold as one | NOT as stated here; the priced line names its parts since SETS-1 | `sold-set` 6/6, 340 s |

A passing test asserts the gap where there is one; no test was bent.

## What is missing, one general sentence each, and the smallest place to widen
| # | Missing block | Smallest place |
|---|---|---|
| 1 | A total on a page or list opens exactly the records it counted. | the shown total, on the report's `readFigureRecords` |
| 1 | A total may count the records the platform posts itself and reach them from the record they belong to. | the counted-records rule of rollups; a real supplier link on the purchase order (today the supplier is text, and a company cannot add the link) |
| 2 | A rule on a move reads the totals of the record's lines. | `module-runtime-interpreter.ts`, the `guards` call of `requireFormulaValidation` passes no total reader |
| 3 | A paper template takes a label size and prints a record's code as a barcode. | the template's paper sizes (LETTER, A4 only). SCAN-1 is not under this branch. |
| 3 | A paper prints an address field as its text. | `formatField`, `document-template-sources.ts` |
| 4 | A rule limits what other records may take from a record, checked when each of them is saved, under a lock on that record. | validation bindings: a rule reads a linked record's total (`loadValidationAggregates` and its binder) |
| 4 | A lines table shows a total of each line, or of the line it links to, as a column. | the columns offered by the `page:lines` part |
| 5 | A record of any type is copied, with its lines, into a new record of the same type. | `apply/line-fill.ts`, the refusal of a link to the own type, and `lineFillOffers` (still two presses) |
| 6 | (built by SETS-1) A line that names a set moves the stock of the parts in that set's list, times the line's quantity. | line stock (`declareLineStock`) opening the named list, with the `explodeStructure` read |

## Product faults seen, none fixed (for the orchestrator to place)
1. A rule "Quantity is at least Called off" (a total) is accepted, and then **no new line can be saved at all** (`MODULE_VALIDATION_OPERAND_UNREADABLE`).
2. Customize accepts "Fill lines" that leaves out a required field; confirming it shows "Your app is not available" instead of a sentence.
3. A printed field that is left empty stops the whole paper, also an ordinary optional field. A paper with an address field on the template cannot be made.
4. On the local demo server every rule that reads a total refuses (no query narrowing stated); the line-rule test runs on an installed release instead.
5. The job page offered the same fill twice, once as a button labelled only "List".

## Limits
- "Second company" is a second legal entity of the same application; a person who belongs only to it was not tried.
- Item 1: the period is stored on the partner, not picked by who looks; figures print as 50, not 50.00; the by-hand total form has no condition.
- Item 3: there is no pick list, packing slip or bill of lading kind ("Work order" used); lines print in line order, not by shelf.
- Item 2: no ready Customize form can say "when a number is over X"; acceptance by a customer link was not tried.
- Item 6 uses the line-stock fixture's order type; item 5 shows the version-2 default through the made plan only.

## Not checked
Taking each thing off again in Customize; the assistant drafting these changes; lowering a frame quantity below what is called off; GitHub's Docker database and its size limit. No expected-red control: no product line changed.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- eslint and prettier on touched files: clean. `regen-shared --check`: current. `check-expected-red.sh`: OK. Shards were provisional (881 to 886); SETS-1 closed the gap.
- Type check: **2 errors, both older**, in `test/postgres/workflow-record-created-approval.test.ts` (lines 665, 666) of the base; none in a file of this packet.
- Architecture `general-blocks`, `repository-hygiene`, `block-pairs`: 25/26; "matrix lock and legacy-process waits" needs a real Docker (`docker ps`), the orchestrator runs it.
- `made-to-size` line-rule case and `four-papers`: later edits (main test; a helper's parameter type) were not followed by a rerun of these two cases.

## Test it yourself
`PATH=<folder with docker = scripts/dev/fake-docker.sh>:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/prove-1-<name>.test.ts`
