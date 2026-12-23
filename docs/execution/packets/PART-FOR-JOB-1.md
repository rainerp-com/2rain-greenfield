# PART-FOR-JOB-1 — Buy something for a record: ordered for its line, held when it arrives, its cost on that record

Status: BUILDING (first commit; nothing below "Slice" is built yet)
CI tier: pending full
Branch `packet/PART-FOR-JOB-1` from `packet/BATCH-257` cf1686bb8. Numbers (reader rung, shards) are provisional.

## Start: what exists, what is missing, the slice
- **Exists:** an owner-built order whose lines count as On order, and an arrival matched line by line to it ("Receive stock and reduce On order": `linked-document-draft.ts`, `stockSettlementRead` in `item-flow.ts`).
- **Exists:** "Lines take stock" on any record type, its hold (the supplied reservation row, `line-stock-hold.ts`), released by the owner's moves, relieved by a slip, held again by a put back inside the posting transaction (`planLineStockPutBackHold`).
- **Exists:** ordered, taken and still owed per line on the record (`line-stock-position-read.ts`); the cost of a take on the record (`costObjectLink`); a bill line that names a record as its cost.
- **Missing:** nothing ties an order's line to the record's line it is bought for. A Raise button copies "short" lines from two stored numbers, once per record, one record per order, and cannot see stock, holds or earlier orders. What arrives is free for anybody.
- **Slice:** one optional setting on the existing change "Lines take stock" (`orderedOn`): the link by which an owner-built order's line names this line. No new change kind, permission, grant, role, table or AI exception. From it: (1) "Order for this" opens the order's own form filled with the lines still short, new or on an order that is still a draft; the person chooses the supplier and saves with their own create right; (2) both pages say what is ordered, expected, received, held and taken, and for whom; (3) Receive stock holds what arrives for that line in the same posting transaction; (6) a cancelled record or lowered line lets the hold go, and the order's line says it is free stock.
- **Reached:** owner-built documents (Customize, "Add to"). The built-in purchase screens are not reached.
- **Only proved, not built:** (4) and (5), the cost by the ways that exist, each once.
