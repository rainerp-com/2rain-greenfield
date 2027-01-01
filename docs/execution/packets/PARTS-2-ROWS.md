One of your companies can have a part of the program and another not. The program can now write that down, and read it.
Example: Noor keeps lending kite stands in Tidewater and stops it in Harbour Kites. In Harbour nothing new begins from that second on, and the two stands that are still out can be taken back.
Only you, in person, can begin or end a part for a company; or a change that you approved. A colleague with every right cannot, nor can the assistant, a robot or an outside program.
The last good day of a batch and the pick list moved to the new place. What was on is on, what was off is off, and who switched it is still known.
If a stop comes in the very second in which somebody saves, one waits for the other. Nobody saves with an old picture.
Nothing opens and nothing changes for you today: no part is of one company yet.

# PARTS-2-ROWS: which company has a part

Status: CODE FINAL
CI tier: pull request
Base cdc865f746. Critical: rights, companies apart, a migration. **RULE ZERO. Which blocks make this, and can a company build the same without us?** No block, page or type is added; it is the memory that every block's question is answered from. No code names a part, box, type or trade but the two switches of 0306. Proved on made-up types and parts ("Kite", "Kite loan").

## For the brothers (the signatures of 535edcb940; none changed since)
Migration `0512_part_rows.sql` (the stream has no gaps, so 0503 cannot stand here; the join numbers it) and `packages/postgres-provider/src/part-rows.ts`.
- `partsOf(client, things)`: acts, reads, pages, boxes, conditions in one list, one statement. What is not in the answer is of no part with a width.
- `readPartStates(client, companies, parts, thing?)`: `.of(company, part)` gives `state`, `seen`, `chosen`; a gap in the answer throws. `.seen` is one text to compare behind the fence.
- `item_followed(company, items, day)`, `thingAnswers(...)`: one row for each item. `answer` NULL: no row was ever written; `carried` false as well: the field answers. `carried` is the mark in `part_carried`, which FOLLOWED writes with the rows of 0244.
- Door 1 `partsGoLive` (in the switch, beside `beginCreditLimits`), door 2 `addPartRow`, door 3 `thingMade` (only when the answer in the box changes, never on another edit); `aloneWithParts` for who counts before an ending. `under_way(t, e, company)`; what is of no company counts for each.
- Slice 5, the entry in `partsAway` that door 1 reads: `partId`, `label`, `width`, `boxes`, `acts`, `finishes`, `reads`, `pages`, `stops`, `open`, `answers: {question, is}`. Slice 6, the approved member: `{kind: "declareEnginePart", part, companies: [{company, state: "begun" | "chosen"}]}`: ALL companies that have it from then on; every other that had it gets `ending`. No word about a part that all had: refused (`part.companiesNotSaid`).
- The parts of 0306 are `northstar.stock:part.expiry` and `northstar.stock:part.pick_list`: whoever registers them takes these IDs. Tests: `lotDatesOn` in place of an INSERT into the old table.
- **Since the signatures:** an outside program is told only while its call is live and for its own company (found by READS); an ending takes back open requests for a yes to an act that starts, and tells who asked.

## What the owner's list needs
Three tables: `part_things` (what a part consists of), `part_rows` (who has it), `part_carried` (a mark). One is gone: `stock_part_switches`, all its rows carried over. One column on the live version, `parts_change`: a counter that makes an older picture fail. No login, role or permission. No login reads or writes the tables.
New functions somebody may call: `parts_of`, `part_state`, `thing_answers`, `item_followed` (the pages, the engines, an outside program in its call), `part_alone`, `part_row_add` (the pages; the owner in person), `part_thing_made` (the record writer, for what it writes in that transaction), `part_go_live` (the two logins that make a release live, in the switch alone).

## Decided here, one line each
- All rows of 0306 are carried over, not the newest alone (reader B); an "off" reads `ending`.
- Door 2 begins or ends a thing today only; "from the beginning" is for a company, for door 3 and for the carry-over: whether an item has moved is not asked here.
- A step back writes nothing (must 5), also where the design in between had given the part to all: then all keep it until the next change.
- One statement more at each go-live; an ordinary press and list ask nothing new.

## What was run (PostgreSQL 16, Node 22.22.2)
- `part-rows` 12, `part-go-live` 11, `part-rows-carry` 2: green. All 14 controls of `PARTS-2-ROWS.expected-red.json` red for the declared reason and restored, and the two older ones that follow their text here (`ss1-switch-by-a-colleague`, `under-way-of-a-set`).
- **The same bytes:** 100 presses and 100 lists ask 3,800 and 3,300 statements before and after, of the same texts (one digest). Median of five runs each, press 8.8 to 10.0 ms before and 8.8 to 10.8 after; list 6.1 to 6.9 and 6.2 to 7.0: no difference beyond chance.
- Both type checks, eslint and prettier on the files touched, `regen-shared --check`, the shards (three files in shards with room, none added), `check-expected-red.sh`: green. Unit files that read the schema, the migrations or the sentences: 236 green.
- `test/architecture`, all files: 9 red, the same 9 red on the base here (Docker, the lock of the test machine, an older commit that a shallow copy does not have).
- PostgreSQL files that name what was touched, green: `shop-stock-*` 4, `owner-clicks-pick-list`, the 4 of lot dates, `under-way-*` 2 and `staff-under-way-waits`, `company-moves-owed` and `-numbers`, `stock-tracking`, `batch-272-menu`, `batch-277-kind-company`, `batch-297-closed`, `credit-limit-again`, `customize-release-switch`, `release-approval`, `staff-owner-activation` and its recovery, `program-door`, `standing-authority`, `application-grants`, `engine-grants-explicit`, `erasing-columns`, `erasing-copy`, `migrations`, `owner-clicks-shop-stock`.
- Red in this sandbox, on lines that are not mine: `release-activation` 1 of 14 (`docker pause`); `inventory-backup-restore` (red on the base too, same line). In its place: `pg_dump` and `pg_restore` by hand, the same rows, the next number goes on, the answers hold.

## Not checked
A real design with a width (slice 5) and a real change that names companies (slice 6): the go-live of the tests is a copy of the live release put live by hand. Many presses at once against an ending (PRESS). A run on GitHub.
