# MADE-UNIT-1 — A finished piece becomes a record of its own, once, and the undo of the finish takes it off again

Status: BUILDING
CI tier: pending full
Branch `packet/MADE-UNIT-1` from `packet/BATCH-274` 610cd3762. Critical by content: stock. No migration, table, permission, role, account, tax rule or change kind. No STOP. Two trades: a metal shop (a trailer it builds for its own fleet), a repair or tool shop (a rebuilt pump, a tool set), a rental yard (kits it assembles).

## What exists and is reused
- `addLinkedStep` with `opens` (GREEN-TAG-1): a confirmed step also opens one record of a type the company built, by that type's own create, with the person's own rights, in one transaction. Today only a move, a Return or an Exchange can carry it. Its form, assistant, approver text and page sentence exist.
- The finish and its undo (MAKE-STOCK-1): one line; an item followed by unit is finished one piece at a time with its serial number; the undo is refused once stock was sold or moved.
- The unit that is stock (UNIT-STOCK, BOOKED-NUMBER-1): its record names the item, its place and its number, so where it is and whether it can be booked is read there, as for a unit typed by hand.
- Archive: refused while a booking or a live record names the record.

## What is new
1. "Put into stock" of finished goods can carry `opens`. It copies from the finish document, its one line (number, item, place) and the record it was made on (fields the company maps).
2. A record is made only for an item followed by unit, because only there does a piece have a number of its own. Other goods (a lot, 200 bolts) go into stock as today and the page says so.
3. Once per piece: the new record's ID follows from the finish document, which can be posted once. Two people, a second press or a later finish cannot make it again. A unit somebody archived is not made again.
4. "Take out of stock again" archives the record it made, in the same transaction, and names it before the yes. While something stands on it (a booking, a live record that names it, sold, moved) the undo is refused and says what. It asks the stored record, not today's design, so it also holds after the choice was taken off.
5. The compiler asks that the piece's number is copied. Where the unit moves stock when booked, its item, home place and number are the finish line's own.

## Doors and functions that change
`openingStep`, `openedRecordProblem` (canonical-model); `openedRecordTargets`, `openedRecordSentence` (form, assistant, approver); `#invokeAlone`, `#invokeOpening` and one new branch for the undo (gateway); `planOpenedRecord` and a reader of what a finish made (`opened-records.ts`); the document stock executor posts on the host's connection when it is a part of one press, and its review names the unit. Reader: one new operation rung (240, provisional).
Locks stay as ADR-0094 point 9: stock first, then the documents, the item and places, and the unit's own row last.

## Decided, one line each
- Rights: the two a finish needs today, and the person's own right to add (undo: to archive) a record of that type, as for every opened record. Nobody gets a right, and no new one exists.
- Money: nothing is posted for the record; the cost stays where MAKE-STOCK-1 put it. Own equipment on the books is not part of this.
