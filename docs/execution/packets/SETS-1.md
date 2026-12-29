# SETS-1 — One line that stands for a set: its parts leave the stock, and how many whole sets there are

Status: DESIGN
CI tier: pull request
Branch `packet/SETS-1` from `packet/BATCH-286` de8fb8978, with `packet/PROVE-1` 04b17f80f (tests only) merged.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Lines take stock" (`declareLineStock`), widened by one answer, and "Lines can contain another list" (`declareStructure`), as it is. No new block, page, button or record type. Yes: on any record type with two line tables, also one it made this morning.

**Stock and money functions this touches: NONE.** No posting, cost or books function (SQL or TypeScript) is changed, so nothing here meets MADE-COST-1 or TAX-IN-COST-1. **Migration: none** (0475 stays free). **Grants: none.**

## The choice, and why
A slip counts for each record line ONE item: 15 readers (`lineStockPosition`) and 29 files ask "is the slip line's item the line's item?": holding, waiting, picking, returning, buying for a line, billing what was taken. To let one line stand for several items would change them all, and each one missed would be a silent wrong quantity.
So the parts are ordinary stock lines, in a second line table of the same record, and the platform keeps them in step with the priced line in the very write that saves it. Every engine works on them unchanged. The priced line stays one row with one price; papers and bills read its own table.

## What is widened
`declareLineStock` gets `sets` (also as an edit of lines that take stock already, every recorded choice repeated):
| Key | Says |
|---|---|
| `lines` | the record's other line table, the one that is priced |
| `thing` | a link on it: to a parts list type, or to an Item |
| `quantity` | how many, a number on it |
| `of` | a link on the stock lines to the priced line they stand for |
| `each` | a decimal on the stock lines: how many for one set, as it was then |
Compiled as `lineStock.host.sets`, with a reader rung, so an older runtime refuses the release and never skips it.

## What a person does and reads
1. Adds the line "Set, 5, 100.00". In the same save the parts stand below: 5 frames, 10 wheels, each naming its line.
2. A link to an Item: goods kept in stock are ONE part, themselves (a thing made and kept on the shelf stays an ordinary thing). An Item not kept in stock that a parts list makes is opened. One that nothing makes is a service: no parts.
3. Books, takes, delivers, puts back by the buttons there are. 1 wheel of 10 comes back alone (part returns). Lots and serials are asked for each part.
4. Changes 5 to 7: each part becomes `each` × 7. To 0 or removed: its parts are removed with it. Brought back: they come back.
5. Names another thing: the old parts go, the new ones come.

## Held as it was
`each` is written when the thing is put on the line, and is read from there afterwards. A later version of the list, or a changed list, touches no line that is saved. To take the new version a person names it on the line. A person may change one part by hand (another wheel): it stays, and follows the quantity.

## Refusals, in words; nothing is saved
- "Line 1: Set has two parts lists marked as the default. Mark one, or name the list." / "... has several parts lists and none is marked as the default."
- the parts list's own sentences: a loop, an archived sub-list, more than 8 levels, more than 5,000 rows, no quantity, makes nothing.
- "Line 1: Set has a part that names no item: line 3 of its list."
- "Line 1 would need 0.001 of Bolt, less than its quantity can say."
- more than 200 parts for one line.
- what an edit of the parts is refused for today, with today's sentence: a slip waits; parts are out and the line is lowered or removed; the record's stage lets no line be edited.
- Short parts at Take: the posting's own sentence, by item; the whole slip is refused.

## Once, and two people
The parts are written in the transaction of the line's save, under its receipt: a second press answers as done. The record's row is held FOR SHARE, as every line write does; Take holds it FOR UPDATE, so a slip sees a line with all its parts or without them. **Take asks again**: a set line whose parts are missing or do not fit (a line that came by a door that does not write them) is refused by name; it never takes too few in silence. Holds: the stock keys of all parts are taken before the request key, in the one sorted call there is.

## Undo; a changed design
Remove the line. Taking `sets` off leaves the parts as plain lines. A link or field it names cannot be removed while it stands. Lines saved before it was turned on get parts at their next save; until then Take names them.

## Whole sets
A figure "Whole sets" for one record of a parts list type (and the Item a list makes), told by the shared catalogue (`engine-sources.ts`), so pages, lists and reports can show it: for each place the lowest of (free now ÷ needed for one), rounded down, and the part that stops it. Free = on hand less reserved less booked, the reading "Free to take" uses. A part twice in the set is added up first. Never stored. 7 wheels and 9 frames: 3, stopped by Wheel. It asks the reads of stock, item and list; without one of them it says so and shows no figure.

## Cost and books
Take posts the parts as today: the books are those of parts sold one by one. The cost of a set line is the sum of what its parts cost, less what came back, by "Count the parts of each line for what it names" (`costFor`), widened to name a line of the same record. Nothing is posted for it. Shown only to who may see costs.

## Rights and companies
The parts are written with the right that adds a stock line, asked in the record's company; without it the save is refused. Who saves the line sees the parts, not the list. List, items and lines are read in the record's company only. The assistant drafts `sets` by the same kind. The kind waits for a review of its own already (`staff-review-kinds.ts`); `sets` stands there in words.

## Cost on 10,000 records
One save reads one list (indexed by its parent) and writes its parts: about 3 statements a part. The figure reads one list and the balances of its items; a list page of 25: 25 such reads. No scan of the orders.

## Left out
Parts from a place named on each line (the place stands on the record). Billing "what was taken" by whole sets (a bill reads the priced lines). Stock on the priced table itself beside `sets` (refused: goods would leave twice). A set put together by choices.

## Questions for the reader
1. The parts in a table of their own, rather than one line with several items. 2. Hand-changed parts are kept. 3. Take refuses rather than repairs.
