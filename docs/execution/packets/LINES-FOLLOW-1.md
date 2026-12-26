# LINES-FOLLOW-1 — stock held for a line, and parts taken for it, follow the line

Status: BUILDING
CI tier: pending full
Branch `packet/LINES-FOLLOW-1` from `packet/BATCH-276` `0b441ccf4`. Critical: stock, bookings of stock (holds), rights. Trades: a repair and a sale from stock. No new role, permission, ledger role, account or tax rule; no question that stops a part. Design read `e2b38dfd7`: REVISE with seven cures, all taken (`origin/claude/review-LINES-FOLLOW-1`).

## What a person gets
A company ticks it in Customize; without a tick a design keeps its bytes and its refusals. Operation reader 256 (provisional), migration 0348 (provisional).
1. **The hold follows its line** (`lineStock.host.linesFollow.held`). 6 held, lowered to 4: 4 held, 2 free in the same save, no stage change. Raised to 7: 6 held, and the page says 1 is not. Removed: all free. Another item on the line: that one is held as far as it is free. The newest hold is lowered first, then the next.
2. **Parts taken go back with the change** (`putBack`). 5 out, lowered to 3: the page asks "Put 2 EA back on Shelf A?", with a row for each slip, its lot or serial number, and the places that are not offered again. One yes does both or neither. Cost goes back as it went out.
3. **Lines of one record help each other** (`help`). What a line gives up is held for the record's other lines first, then for who waits. A slip uses its line's own hold, then free stock, then what another line of the same record holds beyond its need; the review names that line. Never another record's.
4. **A line in words** (`host.itemLater`, said once). "Seal, about 40 mm" has no stock, no cost and is on no bill; the page, the bill button and "Ready to bill" name it. Its item is chosen on the same line, by a person, and can be changed while nothing is out and nothing is billed.
5. **My own requests** (`operationRoleNarrowings[].own`). A role adds as before and changes, removes, brings back, moves and gives an item only to lines it made. One declaration, on the action that edits the lines.

## How it holds
- **Does this record hold?** One question for the save, the put-back and the plan of stock keys: its stage, or a live hold a move placed, and no decline that waits.
- **Put back** needs part returns and `held`. The press answers "Send them again?" with yes itself. Refused with the reason, nothing written: what left on a closed day, books closed today, a waiting slip, a stage without Put back, a sum that does not fit, other figures than were read, a missing right. The assistant, an import and an automatic step keep today's refusal; so does a line lowered by a change of its record, and goods the supplier delivered to the customer.
- **Billed**: no line goes below what an issued invoice bills of it, whatever billed it; the sentence names the invoice to who may open it and says "Credit it first".
- **Locks** (ADR-0094 point 9): every stock key in one sorted call; line, slips, record and every record that waits, in one ID order; read again against what was shown; one plan of the entries; post; then the line. Choosing an item: the new item's key is in the first call.
- **Choosing an item** asks what an edit asks: no slip waits, no hold in the way, on no invoice, nothing out, the stage lets the lines be edited, the revision that was read. Whoever may see an item's name may choose it, as on a new line.
- **Own lines** are judged in the write itself, in the record's company, by who made the line's first change document. None: not theirs. It is in no `excludedRoleKeys`. A second role lifts it only in that company. The office's change leaves the maker as it was.
- **Signed-in owners**: `staff_member_closed_part` and `STAFF_PARTS_CLOSED` have both new parts; `narrowPermission` is opened for nobody there.

## Decisions
- "Own" is one row on the action that edits the lines, and compile works out every action that touches one: no part of the set can be left out, also not by a later change.
- Damaged goods lie there and are not free, as Put back has it today.
- A confirmed slip that was prepared before other goods of the item came back is asked for a later time (`INVENTORY_DOCUMENT_COST_ORDER`), as before this packet.
- Customize lets no stage in which goods are taken be reached with nothing held. So the review's case B1 of a put-back in such a stage cannot be designed; its case of another item is tested in a planning stage.

## Neighbours
LINES-MOVE-1 moves a hold with a line to another record: it reads the same rows; `help` never crosses records; a moved line keeps its maker, and its move belongs to the set above. PICK-LIST-1 reads what is held and needs no change. KIND-COUNT-1 restates `staff_member_closed_part`: one last text at the join.

## Controls
CONTROLS

## Gates
GATES

## Test it yourself
1. Customize, "How Jobs holds stock": tick the three answers under "When a line is changed later" and "A line may be written in words alone". Approve.
2. Open a job with 6 hoses, lower the line to 4: two are free for others at once.
3. Take 5, lower the line to 3 and save: answer "Put 2 EA back" with one yes.
4. Add a line "seal, about 40 mm" without an item, press the bill button, then choose the item on that line.
5. "Let a role change only the lines it made itself": as that role, change a line of a colleague.

## Filed
FILED
