# LINES-FOLLOW-1 — stock held for a line, and parts taken for it, follow the line

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/LINES-FOLLOW-1` from `packet/BATCH-276` `0b441ccf4`. Critical: stock, bookings of stock (holds), rights. Trades: a repair and a sale from stock. No new role, permission, ledger role, account or tax rule; no question that stops a part. Design read of `e2b38dfd7`: REVISE with seven cures, all taken. Code read of `7bffff5e9`: REVISE with one point (P1), cured below. **ACCEPT at `93ce2c361`** (`origin/claude/review-LINES-FOLLOW-1` `440dc454c`); after it only this record changed.

## What a person gets
A company ticks it in Customize; without a tick a design keeps its bytes and its refusals. Operation reader 256 (provisional), migration 0348 (provisional).
1. **The hold follows its line** (`lineStock.host.linesFollow.held`). 6 held, lowered to 4: 4 held, 2 free in the same save, no stage change. Raised to 7: 6 held, and the page says 1 is not. Removed: all free. Another item on the line: that one is held as far as it is free. The newest hold is lowered first, then the next.
2. **Parts taken go back with the change** (`putBack`). 5 out, lowered to 3: the page asks "Put 2 EA back on Shelf A?", with a row for each slip, its lot or serial number, and the places that are not offered again. One yes does both or neither. Cost goes back as it went out.
3. **Lines of one record help each other** (`help`). What a line gives up is held for the record's other lines first, then for who waits. A slip uses its line's own hold, then free stock, then what another line of the same record holds beyond its need; the review names that line. Never another record's.
4. **A line in words** (`host.itemLater`, said once). "Seal, about 40 mm" has no stock, no cost and is on no bill; the page, the bill button and "Ready to bill" name it. Its item is chosen on the same line, by a person, and can be changed while nothing is out and nothing is billed.
5. **My own requests** (`operationRoleNarrowings[].own`). A role adds as before and changes, removes, brings back, moves and gives an item only to lines it made. One declaration, on the action that edits the lines.

## How it holds
- **Does this record hold?** One question for the save, the put-back and the plan of stock keys: its stage, or a live hold a move placed, and no decline that waits. P1 of the code read: where no stage always holds, a changed line did not move its hold (held 6 where 4 is asked); it does now, for a save, a removal, another item and a put-back, and an edit of the record takes its stock keys by the same question. A record that never held holds nothing.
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
`test/evidence/LINES-FOLLOW-1.expected-red.json`, 17, each red for its own reason and restored by `expected-red run`:
- Holds: `lf-lowered-frees`, `lf-own-line-first`, `lf-only-spare`, `lf-held-by-its-hold`, `lf-no-stage-always-holds`.
- Put back: `lf-back-as-read`, `lf-back-exact`, `lf-back-left-closed`, `lf-back-billed`.
- Item later: `lf-item-by-a-person`, `lf-item-slip-waits`, `lf-words-not-billed`.
- Own lines: `lf-own-judged`, `lf-own-company`, `lf-own-maker`, `lf-own-every-action`. Sign-in: `lf-closed-for-staff`.

Older controls whose text moved, repaired and run red again, their tests unchanged: `hs2-unit-asks-elsewhere`, `pbs-a9-others`, `pbs-same-right`, `pbs-slip-waits`, `declined-approval-line-holds`, `waiting-yes-to-any-record`; twelve of `staff_member_closed_part` name 0348 now.

## Gates
Node 22.22.2, PostgreSQL 16, no real Docker, as root.
- `tsc` for the tree and for the build, `eslint` on every touched file, `prettier`, boundaries, language coverage, `regen-shared --check`: green.
- Unit: 523 files, 7,246 tests. Red on the first run: four lists or pins this packet adds to, the new refusals that an opened record and a list step did not know yet (added), and one time limit on a full machine (alone 5 of 5). The corrected files run whole again: green.
- Compiler 249, one skipped: two time limits red on the full machine, alone 7 of 7. Integration 483 of 483. Architecture 433 of 437; the four that need real Docker containers are not judged here, nor is `test-lock-observability` (two of it need a user who is not root).
- Database picture made on a `C.utf8` cluster: one line changes; `migrations` 10 of 10 there.
- PostgreSQL, own files: `lines-follow` 15, `-ways` 11 (the design of P1; red before its cure), `-back` 14, `-item` 9, `-own` 5, `-edges` 6, `-clicks` 1 (Chromium), all green on fresh installs after the cure.
- PostgreSQL, neighbours, all green: `taken-line` 9, `approval-composes` 12, `waiting-stock` 10, `waiting-stock-doors` 4, `put-back-part` 6, `part-for-record-hold` 6, `parts-by-section` 8, `direct-delivery-doors` 11, `taken-line-clicks` 1, `hold-writers` 9, `waiting-stock-leaves` 8, `waiting-stock-back` 5, `line-stock-hold` 8, `put-back-owed` 6, `part-for-record-races` 7, `part-for-record-form` 1, `direct-delivery-money` 1, `role-reads` 12, `docgen-bill` 21, `bill-taken` 23, `by-name-narrows-holders` 1, `ready-to-bill` 13, `ready-lines` 7, `parts-by-section-button` 8, `held-session` 6, `direct-delivery-clicks` 1.

## Test it yourself
1. Customize, "How Jobs holds stock": tick the three answers under "When a line is changed later" and "A line may be written in words alone". Approve.
2. Open a job with 6 hoses, lower the line to 4: two are free for others at once.
3. Take 5, lower the line to 3 and save: answer "Put 2 EA back" with one yes.
4. Add a line "seal, about 40 mm" without an item, press the bill button, then choose the item on that line.
5. "Let a role change only the lines it made itself": as that role, change a line of a colleague.

## For the join
The nine points of the code read stand; none is built here, for their pieces are not on this base. First of them: `staff_member_closed_part` starts from the last text on the tip and gets only this packet's two rows.

## Filed
- From the code read: the stock keys of a record's edit have no test of their own where no stage always holds (a retry at most, no wrong figure); a described line waits from the day it was made; lines of labour without an item are on no bill once an item may be chosen later.
- The page offers the fields of every line to a role held to its own lines; the refusal comes with Save, in words.
- A save writes line by line, as before: a changed quantity and a chosen item of one line are two writes, and one yes covers both.
- No test moves a line by a step of a list for a role held to its own lines; that step runs the same write, and its refusal has its words there.
