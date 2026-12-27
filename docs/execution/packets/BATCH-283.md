# BATCH-283 — the general blocks: lists over an engine, ticked rows, reports, rows from a file, parts of a record page

Status: BUILDING (pieces are being joined)
CI tier: pull request
Branch `packet/BATCH-283` from `packet/BATCH-282` 2ac41a5e7. Integrator lane: no new feature. Critical: rights, company separation, money and stock read by blocks.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The list, the report, the button, the part of a record page and the file import, each over the shared catalogues; yes, on any record type.

## Where this stands
Joined: SMART-LIST-1 at `096b5d556`, WITHOUT its cure of page 2 of a list (note 57), which is still being made on its branch and has to be merged when it says CODE FINAL and its review says ACCEPT.
Next: BOOKS-REPORT-1 `27ccbdd11`, RECORD-PARTS-1 `51b597b45` (both accepted). Waiting for a review: TICK-ACT-1, IMPORT-BOOKS-1, WRITTEN-AT-APPLY-1, ROLLBACK-DRIFT-2. Not all pieces are joined.

## Pieces
| Piece | Joined at | Migration, reader |
|---|---|---|
| SMART-LIST-1 | `096b5d556` (cure to come) | 0386, pages 273 and 274 |

## Closed parts
`closed_parts_together` is the last text and stays last: 282's rows and each lane's. `closed-parts-kept.test.ts` names each lane's rows one by one.

## What the join changed
- The gateway's file may not say "source" (`semantic-gateways`): it asks `asksAnEngine` of the list's language; the test stands as it was.
- `read-link` and `batch-279-limit-and-waits` of 282 read what is waiting the way the lists do now; their claims are the same.
