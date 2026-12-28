# BATCH-283 — the general blocks: lists over an engine, ticked rows, reports, rows from a file, parts of a record page

Status: BUILDING (pieces are being joined)
CI tier: pull request
Branch `packet/BATCH-283` from `packet/BATCH-282` 2ac41a5e7. Integrator lane: no new feature. Critical: rights, company separation, money and stock read by blocks.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list, the report, the button, the part of a record page and the file import, each over the shared catalogues; yes, on any record type.

## Where this stands
Joined: SMART-LIST-1, BOOKS-REPORT-1, TICK-ACT-1, RECORD-PARTS-1, WRITTEN-AT-APPLY-1, IMPORT-BOOKS-1, ROLLBACK-DRIFT-2 with its open point cured (note 67).
Next: BATCH-282 `4740b4b0b` or main, then the joined gates, the joint proof and note 48. All seven pieces are in the branch; the gates of the join are not run yet.

## Pieces
| Piece | Joined at | Migration, reader |
|---|---|---|
| SMART-LIST-1 | `096b5d556`, then `c1122b140` (accepted at `7573d72eb`, after it records only) | 0386, pages 273 and 274 |
| BOOKS-REPORT-1 | `27ccbdd11` | 0387, page 275 |
| WRITTEN-AT-APPLY-1 | `a0f514cd9` (accepted at `e4ba7fdd9`; after it its record) | 0390, none |
| IMPORT-BOOKS-1 | `5b6a4ff0d` (accepted there) | 0391, operation 276 |
| ROLLBACK-DRIFT-2 | `48c0e17d9`, its one blocking point cured here in a commit of its own | none |
| RECORD-PARTS-1 | `74adb784b` (accepted at `51b597b45`; after it its record) | 0389, page 276 |
| TICK-ACT-1 | `aafc649e1` (accepted at `f39663eb3`, its last cures read at `5d0eb0549`) | 0388, operation 275 |

## Closed parts
`closed_parts_together` is the last text and stays last: 282's rows and each lane's. `closed-parts-kept.test.ts` names each lane's rows one by one.

## What the join changed
- The gateway's file may not say "source" (`semantic-gateways`): it asks `asksAnEngine` of the list's language; the test stands as it was.
- `read-link` and `batch-279-limit-and-waits` of 282 read what is waiting the way the lists do now; their claims are the same.
- An engine may refuse with its own words (BOOKS-REPORT-1); a figure beside records and the second look at a page then stop, never an empty value.
- `keptWithTheirUnits` holds SMART-LIST-1's fuller rule: a currency all of whose amounts are kept goes with them (note 55). `mayDo` reaches lists, figures and reports by one way (notes 46, 55); no source rests on an act yet.
- **A role's tick and the ticked reminder** (READ THIS FIRST in the join review). ROLE-SEND-1 of 282 lets a role send papers without seeing the address; TICK-ACT-1 took away the page where it sent reminders and knew the older right alone. The engine now asks both, as the email's page does: the address of the record only, a typed one refused, never shown. Test: `role-sends-email`.
- **A leak that only the join had, closed**: the list "Reminders that are due" told a customer's address to a role that opens customers by a tick alone. `engine-rests.ts` asks what such a tick keeps back, once for lists, reports and figures. A name or address that is kept says "not shown to you", not a dash.
- Note 59: cured in TICK-ACT-1 itself since; the join's own text is out.
- **Note 67, for the join review:** whose lines a receipt settles is asked of the lines' parent link (definition, then operation catalog), never first of their ID, so goods can be received and billed on an order whose lines are called "Order lines". `mainLinesOf` is always the lines with the lowest order. Tests in `customization` and `label-key`, seen red first.
- Note 66: what two engines say of the rows of one type is joined (`rowsTakenOf`, one unit case); `engine-sources.ts` names `rows-taken.ts` as part of the step catalogue.
- **What an engine declares never stands in a release, also for a part** (ruling 32): RECORD-PARTS-1 still pinned it; `engines-in-use.ts` adds what the parts name when a release is loaded.
- Two pairs of engines had one name (`northstar.reminders`, `northstar.stock`): what is due on one record is `northstar.service`, what stock a record still has out is `northstar.outstanding`. A test holds every default part to an engine there is.
- **A list is offered only over what is known now, and never over what answers for one record** (`listable`): the books' lines and the movements of stock speak of a period no list asks for, so such a list would have failed when opened. Reports keep them.
- `askRests` is asked of the release a page is on. The stock engine's lists are read without one list, each in turn (`source-rights-everywhere`), the list's half of note 54.
- Note 56: the second question of "credit expected" is asked only where the part was placed.
