# SHOP-STOCK-1 — Daily stock: a pick list, stock typed in late, and an expiry date on a lot

Status: BUILDING (code final, round 2; controls and gates running)
CI tier: pending full
Branch `packet/SHOP-STOCK-1` from `packet/BATCH-270` at `50bda0f31`. Critical: stock, one migration (0304, the join renumbers). No permission, role, ledger role, account, tax rule, change kind or reader rung.

## Design
**What exists**
- Lots: `item_tracking` = batch, the company switch (0244), numbers free at a place by number (`stock-numbers-read.ts` `onHand`), a box for each lot at Take (`take-quantities.ts`) and at a shipment (`surface-composition.ts` `renderNumbers`), the trace page (`/?stockNumber=`). No date anywhere.
- Late stock: `enforceBackdate` (`inventory-posting-service.ts` 6334) refuses with `INVENTORY_BACKDATE_LIMIT_EXCEEDED`; the page shows "refused" and that code. The limit (7) is fixed when a company is set up.
- To take: `lineStockPositionRead` (owed, next, limit), `heldForLines`, `freeOnShelves` (`line-stock-hold.ts`), booked units (`booking-owner-usage.ts`). Each is on one record's page; no list over records, nothing by place.
- Closed in the real sign-in: `STAFF_PARTS_OPENABLE` and 0277 (`staff open-kinds`), as COUNT-BOOKS-1 uses it.

**Part 2, typed in late.** Same limit, same code. The message becomes a sentence: the day typed, the last day possible, and the way out (the last possible day with the real day in the note, or a stock count today). The page shows it.

**Part 3, expiry.** Closed until `staff open-kinds lotExpiry`. The owner switches it on for one company and one item followed by lot; off again at any time, the dates stay.
- One page, `/?lotExpiry`: what expires within a number of days (30 unless typed), expired stock first; an item's lots with a date for each.
- A date is set by a person who may post stock documents there (the route's own right, asked again by the database); each change is a new row with the name.
- Offered at Take and at a shipment, each lot once over all lines: usable lots by date, then lots without a date, then expired ones. The boxes start filled from the dated usable lots.
- Taking an expired lot (a shipment, a slip) is refused by the posting, on the business day it is confirmed (not the day its document states), until the same person has said yes with a reason for that lot and quantity. One yes serves one posting and stays with name, reason, quantity and document. Good to the end of its date. Counts, scrap, moves and returns to the supplier are not takings.
- An AI employee cannot give the yes.

| Worked: need 7 on 10 January | X, 5, to 31 Jan | Y, 8, to 31 Mar | Z, 4, no date |
|---|---|---|---|
| filled in | 5 | 2 | 0 |
| on 1 February | expired, last | 7 | 0 |

**Part 1, pick list.** Closed until `staff open-kinds pickList`; the owner adds it for a company. `/?pickList`: a record type, its day field and a day, or ticked records. By place: product, how many to take, for which record, the lots to take first; booked units not yet out. Short = to take, less held for the line, less its turn of what is free (records in order of day, then name). Read only; the record's own buttons take. Every figure by the reader's own rights; a refused read says so and is never 0.

| Worked: 6 free at Shelf A | needs | here | short |
|---|---|---|---|
| Job 1 | 4 | 4 | 0 |
| Job 2 | 5 | 2 | 3 |

**Undo.** Dates and switches change back; the yes is kept. The list writes nothing.

**Stays out.** A date typed while receiving; dates on serial numbers; a longer limit; reserving from the list; a pick list for the built-in sales order; one yes for several lots.
