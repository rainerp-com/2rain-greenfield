# PICK-LIST-1 — One pick list for the day over every kind of record the company chooses, by place and item

Status: BUILDING
CI tier: pending full
Branch `packet/PICK-LIST-1` from `packet/BATCH-276` at `cbb12a54e`. Stock (read only), one migration (`0345_pick_list_sources.sql`). No new role, permission, ledger role, account, tax rule, change kind or reader rung. No question for the owner, no STOP.

## Exists already and is reused
- **The page "Pick list"** (SHOP-STOCK-1): closed by the word `pickList` (0277), added by the owner for one company, one record type at a time, a row for each line. It stays as it is for a company that makes no choice below.
- **What a line needs:** `readLinesOf`, `slipLinesOf`, `lineStockPosition`. **What is held and free:** `heldForLines`, `freeOnShelves`, `booked-stock-read`. **Whose turn it is:** the moment a line was made (`waitingSince`, WAITING-STOCK-1). **Which lot first:** `onHand` with LOT-EXPIRY-1's order. **A box of 12:** `unitFactors`, the company's own Unit conversion list. No new sum of what is needed or held.
- **Stock typed in late** (part 2 of the brief) was built by SHOP-STOCK-1: `lateStockSentence` says the last day possible and the way out, a count today. This packet proves it at the doors a person uses and repairs any that still shows the code.

## New
1. **The company's choice, once for a record type:** these stages, by this date. The owner makes it on the pick list's page, reached from Customize; it works at once, for that company alone. The stages are ticked by name; none is guessed, and one the design marks as cancelled is not offered.
2. **The list:** all chosen types together, from a day to a day, one place or all. By place, then item: needed, there, short, and for each record what it takes, older line first. A box of 12 counts as 12. The lot a prepared slip names, else the one that goes first.
3. **It never shows a part as the whole.** Who sees only their own records, may not read a chosen type, or may not see stock reads one sentence and no list. Records without a day, or with an earlier one, are counted in words.
4. It says the moment it was made. It has no costs, writes nothing and holds nothing.

## Doors and functions
- 0345: table `platform.pick_list_sources` (append-only, no grant), `platform.pick_list_sources_on(c)` for a person who works in the company, `platform.pick_list_source_set(...)` for the owner seat. Both ask `stock_part_open('pickList')`. No older function is stated again, so `staff_member_closed_part` keeps its last text.
- `canonical-model/src/pick-sheet.ts` (sharing out, pure), `postgres-provider/src/pick-sheet-read.ts`, `daily-stock.ts`, `surface-composition.ts`, one link in Customize.
- No lock is taken: ADR-0094 point 9 is not touched.
