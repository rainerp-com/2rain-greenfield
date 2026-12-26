# LINES-FOLLOW-1 — stock held for a line, and parts taken for it, follow the line

Status: BUILDING
CI tier: pending full
Branch `packet/LINES-FOLLOW-1` from `packet/BATCH-276` `0b441ccf4`. Critical: stock, bookings of stock (holds), rights. Trades: a repair and a sale from stock. No new role, permission, ledger role, account or tax rule; no question that stops a part.

## Exists and is reused
- A hold follows its line where no move placed it (`settleArrivedHolds`, `holdSavedLine`, TAKEN-LINE-1, WAITING-STOCK-1); the lines a stage may change are the owner's own choice (`editableIn`). A line is never left below what is out (`line-stock-out.ts`). "Held for this record" says what a line needs, holds and lacks.
- A part of a slip comes back at the cost it left at, with place and number (RETURN-PART-2, LOT-SERIAL-2). Several confirmed operations in one commit, rehearsed first (DROP-SHIP-1, `runTogether`, `rehearseTogether`).
- The posting relieves holds by one list (`planLineStockHoldRelief`), read back row by row. Which live roles give a person a right (`heldRoleGroups`, READ-SCOPE-1). An action narrowed for a role (`operationRoleNarrowings`). A link set on a saved record (`setRelationEffect`, always a person's yes).

## New: one block, "How ... holds stock", three ticks, each off until the company chooses it
`lineStock.host.linesFollow {held, putBack, help}`, written by the existing change `extendLifecycle.stock`. Without it a design keeps its bytes and its refusals. Reader rung 256 (provisional).
1. **`held`: the hold follows a changed line.** The refusal "Release the hold before changing the lines" is left out for a line; the same write lowers, moves or releases the hold a move placed. 6 held, lowered to 4: held 4, free 2. Raised to 7 with 2 free: held 6, and the page says 1 is short. Removed: held 0. The record keeps its stage. A record past its approval is changed only where its owner opened that stage for editing.
2. **`putBack`: a line lowered below what is out asks.** The save is not made; the same page asks "Put 2 back on Shelf A?" with a row for each slip line that is out: how many, lot or serial number, and the place (where it came from, or one of the places whose stock is not offered, as Put back has it today). One yes: the return is prepared and posted by its own operations, with their rights and reviews, then the line is written: one commit or nothing. Bound by a digest of all that was read, read again under the locks. Refused in words: a line that is billed, parts that left in a closed period, a waiting slip, a stage without Put back, a missing right. The assistant, an import and an automatic step keep today's refusal.
3. **`help`: lines of one record help each other.** What a line gives up is held for the record's other lines first, then for whoever waits. Taking for a line uses its own hold, then what is free, then what other lines of the SAME record hold beyond their own need; the review of the slip says from which line and how many. Never another record's.
4. **My own request.** (a) "Its item may be chosen later" on the lines: the link to the item is optional; such a line has its words and quantity, no stock and no cost. (b) "Choose the item", an action on the same line, with the right that edits the line and a person's yes; the hold follows at once. (c) `operationRoleNarrowings` gets `own: true`: the role adds as before, and changes, removes or gives an item only to lines it made itself, by who made them in the change history (nobody types it, nothing hands it on). Another role without the narrowing lifts it, as everywhere. It only takes away; no permission is added.

## Doors and functions that change
`applyLineStockHold`, `settleHeldLines`, `planLineStockHoldRelief` with its review, `linePartsOut`; the gateway's line write (`#invokeAlone`), its permission step for an `own` narrowing; the record's editor page; the form "How ... holds stock", "Restrict an action"; compile, admission and reader for the two declarations. One migration, 0348 (provisional): `staff_member_closed_part` from its text in 0347 plus the rows of this packet. Nothing is granted.

## Locks (ADR-0094 point 9)
Stock keys of every item and place the press touches, in one sorted call; then the records in one ID order (slip, record, line); then items. A line write takes its stock before its record already.

## Answers to the design read (`origin/claude/review-LINES-FOLLOW-1`, on `e2b38dfd7`) and the orchestrator's rulings
- **B1** With `held`, "does this record hold?" is asked once by the wider question (its stage, or a live hold a move placed, no decline waiting) and serves the press and the plan of stock keys. An item changed from A to B holds B as far as it is free.
- **B2** `putBack` asks for part returns and for `held` (refused in words in Customize). The press answers "Send them again?" with yes itself. Goods that left on a closed day, or books closed today: refused, nothing written.
- **B3** A line is not lowered below what any issued invoice bills of it, whatever billed it; the sentence names the invoice to who may open it and says "Credit it first". Asked again under the locks.
- **B4** All stock keys, then line, slips, record and every waiting record in one ID order, read again against the digest, one plan of the entries, post, then the line.
- **B5** Choosing the item asks what an edit asks (a slip waits, a hold, an invoice, parts out), only on the page, bound to the revision; its stock key is in the first sorted call.
- **B6** A line without its item is left out by both bill buttons and named; the record's page and "Ready to bill" name it in the same words.
- **B7** One declaration on the action that edits the lines; compile works out every action that touches one, so no part can be left out. Judged in the write, in the record's company. No creating change document: not his. Never in `excludedRoleKeys`.
- **Forgotten** Direct deliveries keep today's sentence. Damaged goods are on hand, not free. A line lowered by a change of its record keeps today's refusal. One yes sent twice brings back once. The newest hold is lowered first, then the next.

## Neighbours
LINES-MOVE-1 moves a hold with a line to another record: it reads the same rows, and `help` never crosses records. PICK-LIST-1 reads what is held for a line and needs no change. KIND-COUNT-1 restates `staff_member_closed_part` and the reservation check: one last text at the join.
