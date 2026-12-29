# SMART-LIST-1 — a list that knows what is due or waiting

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request

RULE ZERO: the blocks are the List and its saved views, reading what engines declare in `engine-sources.ts`; yes, a
company builds the same in Customize without us: it makes the list, its columns, its views, its card and its CSV by clicking.
Base `8ff7509bbb`. Contract: commit 'contract(ENGINE-SOURCES)' (`bbedd49c96`, widened `3cca63dcec`, `2ddd588d78`).

## Questions for the owner
None stops the work. A record type all companies share (items) has no company's day: "before today" is refused there in words.

## The contracts
**ENGINE-SOURCES** (`engine-sources.ts`, `engine-source-reads.ts`). FIGURE (beside each record of a type) and SOURCE (rows of an
engine's own): typed values, unit or currency, all they rest on (lists, queries, fields, acts, permissions of the platform), one or
several companies each with its day, less than a whole company (`EngineOnly`), a row an act stands on (`EngineRowRef`). A design is
asked once for all of it. The reading half answers with a relation the list puts into its own statement: filter, sort, count and
total are the database's, before the page is cut, and an engine is asked once for a page with its tabs. An optional step before the
snapshot (`prepare`), values worked out for shown rows only (`shown`, `shownFigure`), a right the engine judges itself (`mayFigure`).
A source, figure or column that has gone idles its own lists alone. Its halves are registered apart, so a record part adds its own.
A value of kind `page` is a link to a page of the staff sign-in where the act is confirmed; only paths of its own open.
Declared: `northstar.steps`, `.due`, `.charge`, `.links`, `.ready`, `.repeats`. RECORD-PARTS-1 declares `.due` with the same IDs:
this one takes its place, narrowed by `column.of_record`; the list halves of its `.supply`, `.custody`, `.history` follow the join.
**CONDITIONS** (`condition.ts`, `condition-sql.ts`): the one language. The validation language was widened, because it alone has
all/any/not, the three-valued answer, amounts with their currency, a linked record's field and one evaluator, and the assistant
writes it already. New operands: `today` (day, week, month, moved) and `engine` (a figure or a source's column).

**Stored bytes** (BATCH-283 point 32). What a change takes over of an engine (columns with their labels, page size, query, currency)
is written into it when it is drafted (`written`); applying copies it. No design and no release holds anything of the catalogue: the
loader adds what is declared today (`engines-in-use.ts`). Proof: `engine-written.test.ts`.

## Blocks that exist near this one
| Block | |
|---|---|
| `saveListView` | widened: `conditions`, `listLabel`, `view`, `off`, `totals`; no new change kind |
| Validation predicate (`formula-validation.ts`) | widened: the one language; stored rules keep their bytes |
| `addPresentationRevision` | a colour goes by an engine's value too; one with a currency in each row has no amount to compare with |
| `chargeSoFar` on a view | absorbed: a figure of the catalogue; a stored change still writes the column it wrote, which readers meet as that figure |
| The first page's part `late` | absorbed: a card or a list of the list “Late”; a stored page keeps its part and shows that list once it is made |
| `linked`, `filters`, `before`, `band`, `record-condition.ts`, `ReportFilterV2Schema`, `DerivedValueConditionSchema` | left with their bytes; to be read into the one language, a later slice |

## Made again from the block, the hand-made code deleted
| Page | Now | What the block had to learn |
|---|---|---|
| Late | source `northstar.steps` | one statement for page, tabs and totals (10,000 rows about a second) |
| Due | source `northstar.due` | columns known for shown rows only |
| Links to send again | source `northstar.links` | `prepare`; the `page` value; `permissionIds`; the list is told to nobody who may not send |
| Ready to bill, of a button | source `northstar.ready` | `readQueryIds`; a row for each currency; no look of 200 any more: what is surely billed is left out in the database, so all of it is told and added up, to 1,000 open records, else a refusal in words |
| Journals that repeat: waiting, closed, too early | source `northstar.repeats` | — ; “Ready now”, its press and the set-up stay (TICK-ACT-1) |

What a company notices: none of these lists is there by itself. Each is offered in Customize and stands after one press; until then a
company that used the old page has neither. The assistant's Today figure asks the source and the compared values as the page does; it lists
such rows not, and says so. Card, first page, list and file say when not everything is shown to the person.

## Slices
1. Conditions, 2. figures beside records, 3. a list on a source, 4. the five pages above: DONE. Open, each by name:
5. Conditions on board, calendar, map, timeline and report rows: until then such a view opens on its List only.
6. “Ready to bill” of what a PRICE RULE charges (`ready-to-bill.ts`): it stays with its press, which makes the invoices of the rows
picked at the amount shown; the press is TICK-ACT-1's, then the page goes. 7. My time, approvals and “issued, not sent” (a figure
`yesNo`; then `notSentPlan` goes): the contract carries them, nothing is declared yet.

## Limits, said in words on the page
Steps 20,000 rows, due 50,000, months 20,000, links 2,000 and open records to bill 1,000: beyond, nothing is told as the whole. A
button with rules for its lines or goods taken is worked out record by record, so a long history can reach the ten seconds first. Not measured: 2,000 ended links in one company.

## Controls (`test/evidence/SMART-LIST-1.expected-red.json`)
A hidden amount gives neither figure nor view; a part without its right is left out; one sum for each currency; a share is not the
whole; links need the right to send. Moved to the new code, none dropped: 10 of FIRST-PAGE-1, 2 of SERVICE-DUE-1, 1 of SMALL-GAPS-271.
Every source and figure is read without one list, each in turn (`one-list-away.ts`): the same, or said to be kept back. It found two
holes, now closed: what is billed (Ready) and whether a link can go out again (Links) rest on more lists than they said.
On the base already red, not of this packet: `learn-tour` (a button of the document editor), `customization-two-stage-draft` (its size), `link-start` (`declareClockStart`).

## Test it yourself
Customize, “Save a list view”, “New list: …” (Due by a day, Due again, Links to send again, Ready to bill, Journals that repeat):
one press drafts the list, or give it a name, columns, “By a condition” and “Add up” yourself; Approve, Activate now. It stands in
the menu. Change it: the same place, the list, “Change” beside a view.

## Figures by hand
Repair shop, day 2026-06-30: due 06-29 with 80.00 left, 06-30 50.00, 05-31 0.00, 05-30 120.00: "late" is 2 rows, 200.00, 1 and 31 days. Rental company, day two hours behind: at its midnight the row of 06-30 is not late. Who may not see amounts
gets neither the column nor a view that filters by it.

## Where this stands
Slices 1 to 4 and points 32, 34, 36, 42, 43, 46, 47, 54 of BATCH-283 are in; the open slices are named above. Review at c2f7ab6d56: REVISE, two points.
(1) Speed, measured first (query by query, 10,000 due records, this machine; main 431 to 491 ms, to 830 before the tables are counted):
the notes of the 25 shown rows asked the whole engine again (27 ms, 390 without counts); all 20,004 rows sorted wide for one page (40 ms);
rights asked three times (300 small statements, 75 ms). Now: rights once for a request (the read still compares the policy's version in its
snapshot and asks for authority after it), the page cut before it is written out, the notes from the steps already worked out (`steps` of a
relation, optional), a value of a meter worked out once; the tabs come with every page, not the first alone.
AFTER, at `7573d72eb4`, alone on a machine of 4 cores, `due-again-pages` (10,000 records, five pages each; aim under 450 ms, limit of 1,000 unchanged):
tables just loaded 358, 312, 320, 317, 300 ms; counted (ANALYZE) 310, 308, 293, 296, 294 ms.
(2) The page of an engine's list asks which columns a list right keeps back: “Customer: not shown to you.” on Ready to bill, and Links to
send again opens on the views that are left. Tests at the page: `ready-lines`, `read-link-clicks`.
Runs of the older session, all ended, at the code of 096b5d556, so BEFORE the cure of page 2: green on PostgreSQL due-again (and -pages, -clicks,
-histories), source-lists, source-list-clicks (red once on a busy machine, green alone), engine-figures, view-conditions, ready-lines, read-link-clicks,
customer-link-days, step-late, first-page (and -clicks), repeating-journals (and -run), small-gaps-clicks, own-result-doors; 93 web contracts. Controls red as they
should be: the 12 of SERVICE-DUE-1 in `due-again-read.ts`, first-page-late-clock, first-page-one-connection, sl1-part-without-a-right, sl1-a-sum-for-each-currency.
All unit files but six (8 tests), each red at 19005b28b8 too: learn-tour, link-start, customization-two-stage-draft, pause-rent-amounts, zone-data-guard, zone-data-entries.
Short read of the cure at 096b5d556: REVISE, one fault, cured in `7573d72eb4` (difference 096b5d556..7573d72eb4): the counts of the tabs may come beside a
cursor for a source only, every other list and every export stays refused; no counts are asked for where no saved view is left. Tests at the page
(`source-lists`, both red on the code before): page 2 of a source list, and a list whose only view goes by a hidden amount; the parser's rule in `view-conditions`.
Green there: types, lint of the four files, `regen-shared --check`, `source-lists` 12, `due-again-pages` 10, `view-conditions` 11, four other files of the list's parser 31.
All runs have ended, at `7573d72eb4`. PostgreSQL, 23 files green: the two above, due-again (and -clicks, -joins, -histories), first-page (and -clicks), read-link-clicks,
ready-lines, engine-figures, step-late, repeating-journals (and -run), rent-stops-stock, small-gaps-clicks, customer-link-days, batch-280-read-and-change,
proof2-make-contract, linked-views, view-conditions, source-list-clicks, own-result-doors. Controls, 28 red as they should be and restored: all 8 of SMART-LIST-1,
the 6 of FIRST-PAGE-1 and the 14 of SERVICE-DUE-1 on the files changed since c2f7ab6d5. 93 web contracts green; the 35 unit and integration files that read the
list's parser or the page: 616 green, 1 red, `learn-tour`, red on the base as said above. Not run again after the cure: the other unit files.
