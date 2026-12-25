# WAITING-STOCK-1 — Free stock goes to the line that waits longest

Status: BUILDING (design)
CI tier: pending full
Branch `packet/WAITING-STOCK-1` from `packet/BATCH-270` at `50bda0f31`. Critical: stock, the posting kernel. No migration, permission, grant, role, account or option.

## Design
**What exists** (`packages/postgres-provider/src/`)
- A hold is the reservation row that names a record and its line; `line-stock-hold.ts` alone writes it (`insertHold`, `releaseHold`, `lowerHold`).
- "Bought for a job": a receipt holds what its order line names (`planLineStockArrivals`), under the stock keys, then the records in ID order, then the item rows (`inventory-posting-service.ts` 2590 to 2745). Read back column by column (`verifyLineStockHoldRelief`).
- What a line still needs, what is held for it and what comes on orders for it: `supplyFacts` (`ordered-for-facts.ts`), the one reading of every page.
- A person lets one hold go by the reservation's Release (`fulfillment-lifecycle.ts`, `release`). Ending a record, lowering, changing or removing a line lets go too (`applyLineStockHold`, `settleArrivedHolds`).

**What is wrong.** Goods that name no job, what comes beyond a need, what is put back and what is let go are free for whoever presses first. MAKE 24: 6 arrive, K needs 4, L needs 4: expected 4 and 2, got 0 and 0. REPAIR S32: 3 arrive, 2 and 2 needed: expected 2 and 1, got 0 and 0.

**The smallest cure.** One step, `holdForWaiting` (new file `waiting-stock.ts`), at every door where stock becomes free, in that door's own transaction.
- *A waiting line:* of a type whose lines can be ordered for, its record live and at a step where an arrival is held (`arrivalStates`), item kept in stock, same item, place and unit; it needs = to take, less held, less what is on order for it. A line whose goods are on order waits for those, as "still to order" counts it.
- *Order:* the moment the line was made (its change document; its item cannot change later), then record and line number. Nobody types it.
- *How much:* of what became free just now, first what the arrival's own lines get, then the oldest line up to its need, and so on; never more than is free after every reservation.

**Doors:** a receipt, goods taken in again, goods finished into stock, a put-back (not what is set aside), the Release of a hold (for a record or a built-in order line), a move that lets go, a line lowered, changed or removed.
- Whoever let go is not served in that same step: the line of a Release, the record of a move.

**Locks:** stock keys, then every record in one ID order (named and waiting together), then the item rows; as today. ADR-0094 point 9 stays: a record's row is taken, never an existing line after it. A move takes the stock keys of what it lets go before its row; its own row comes first there, so two crossing moves can meet a deadlock, which PostgreSQL ends and the server repeats once.

**Never:** an item followed by lot or serial number (nobody chose the number); a place where units of that item are kept for booking (a unit with a number may be booked before it is here); another company; a record whose approval was declined and is not answered yet.

**Pages.** The arrival (receipt, put-back): "Held from what came here: 4 for K, line 1". The job: its sentence "4 EA here and held for this record" is there already. The hold's number carries the arrival it came from, so no new column. Who may not read the record or the reservations gets no name and no figure.

| Worked | K needs 4 | L needs 4 | Free |
|---|---|---|---|
| 6 arrive, no name | 4 | 2 | 0 |
| K lets go | 0 | 4 | 2 |
| L is cancelled | 4 | 0 | 2 |
| 5 come for K alone, which needs 4 | 4 | 1 | 0 |

**Stays:** nothing leaves stock, no money moves, no option. Stock that lay free before is not swept up. A count that finds more, a built-in receipt or transfer, a cancelled built-in order and a declined approval leave stock free, as today.
