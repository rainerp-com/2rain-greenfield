Verdict: REVISE
31d6024801102e1afd65d5998511a8151d7aae51

Code read of SETS-1 for stock and money, over BATCH-286 at 5402467863. Git reads only; nothing was run, so "green" below is the record's word.
One thing blocks: a sold line can still take its goods twice after two ordinary changes. The cure is small. The rest holds.

## Blocking
**B1. One line can still leave both ways.** That goods of their own are never also parts is asked once, when parts are first written (`partsOfLine`, set-parts.ts 629). Nobody asks it again. Take and the hold of the priced table read live whether the item is kept in stock (line-stock-draft.ts 412, line-stock-hold.ts 363), and `setWithoutParts` lets a line pass as soon as its parts agree with its number, before it looks at the line's own goods. Two ordinary ways in:
- a) Sets are turned on first, by the item link; "Lines take stock" on the priced lines later (`apply/line-stock.ts` has no word about sets; it is allowed without a hold). An open order with a priced line of 3 WHEEL has a part line of 3 WHEEL from before. Now its own line owes 3 as well: two slips, 6 wheels leave for 3 sold. The tests know only the other order (shelf first, then sets).
- b) An order stands with 5 CART, not kept in stock, and its 15 wheels as parts. The company starts to keep built carts and changes that one field of the item, which nothing forbids. The own line now owes 5 CART and the parts still 15 wheels. The record's Limits say only that "saved lines keep their parts".
- The way back is the same gap: CART kept, 3 of 5 out from the own line, then "not kept". Take of the parts refuses and says "save that line again"; that save writes parts for all 5, on top of the 3 that are out.
- Buying counts such a line twice too, where both tables are counted as needed.
Asked: one answer to "own goods or parts" for a saved line, used by both tables. Least: a line with live parts is no stock line of its own for hold, Take, what is owed and what is needed; and no parts are written while goods of the line itself are held or out. Tests: a) and b) in PostgreSQL, 3 leave for 3, and the way back.

## Fix in the same round, not a reason by itself
**S1. A line that gets its set after it was saved may stay without parts, and the hold is silent.** Parts are written for an update only where the record has no loose stock line; only a create goes past that (`creates: kind === 'createRecordEffect'`, interpreter 5229; set-parts.ts 740). It is narrow, because the link of a saved line cannot be changed in general. It happens where the priced lines may choose their item later (chosen before sets are) and CART is chosen on the saved line, or where the parts list of CART is made only after the line was saved. With one loose bolt on the order no part is written, and saving again does not help. The hold then passes without a word: it reads only `refused` and drops `byHand` (line-stock-hold.ts 1707). Take notes that the line "was there before its parts were written", which is not so here, and with the bolt already taken it says only that nothing is left.
Asked: a write that names the set counts as a new line, and the hold tells `byHand` as Take does. One test with a loose bolt.
**S2. One long list breaks "How many whole sets" for all lists.** `readOpened` refuses above 5,000 lines together, and `wholeSets` calls it outside its `try` (stock-source-read.ts 349). 300 lists of 20 lines, or one of 10,000, end in an error instead of the "too many" the record promises. One test.
**S3. Write in Limits: billing "by what was taken" never bills a set.** On the priced table that button bills only what left from the line itself and names the set line each time as "does not come from stock and is not billed by this button" (docgen-bill.ts 2549). Such a company bills whole lines.

## 1. The six conditions and the twelve tests
- (1) every door: kept. Save, Fill lines, header number, Raise and template lines all reach `#keepSetParts`. The three doors called impossible are so: `refusalIn` refuses every lines table, template cells carry no link, a self-acting workflow may link only to its own trigger.
- (2) hold asks as Take: kept, but see S1. (3) made-plan rule at every level: kept. (4) rounding: kept, `neededOf` is the one place. (5) turning on: kept for hand-written parts, broken the other way round (B1a). (6) loose line: kept in `newLineCostFor`; see S1 for what a loose line switches off.
- Tests 1, 3, 6, 7, 8, 10, 11, 12: there, with the numbers, and each would go red without its rule. 5/10, 150.00/145.00, 500.00, 10 in Buying, 3 / 2 and 1.
- 2: there but for the doors above. 4: 15 for 5 by list and by item; "a kept item inside a list stays one part, whoever makes it" is not tested (RIM stands only as a line of its own). 5: 0.5 x 5 whole only in the unit test, enough. 9: five presses at once, six rounds, no forced order; it shows no deadlock, it does not prove one away. The order in the code is one and the same, so I accept it.
- The five controls hit the right lines. None covers B1.

## 2. One order with plain goods and sets
Apart from B1 each reader goes by the Take operation or by the lines table, so two tables add up and none is lost: holds, free, owed, slips, put back, pick list and sheet, going out, what is needed, reports on movements. Both tables hold and let go by the same moves; whether an approval holds again is asked once before either.

## 3. Goods leave once
Two presses, a changed number while held or out, line taken off and back, a new list, list in list, thirds, serial number at Take, one wheel back, dropped: right in the code and tested. Another set on a saved line is refused while parts stand. Lowering below what is out is refused by the writer of the part itself. Moving the line is refused for the line and for the part.

## 4. Cost and margin
The cost is the books' own answer by sold line; nothing is worked out twice. 150.00 then 145.00, margin 350.00 then 355.00, books equal. One bill line of 500.00; parts carry no price, so totals and tax see one. Small: with 3 of 5 out the report sets the whole 500.00 against the cost of 3. Say "so far" there, or show how much is still owed.

## 5. How many whole sets
Per place, holds off, a part named twice summed, an empty list said so without a figure, never below zero: right.
10,000 things in a list: see S2.

## 6. Turning on and off, company, rights
On with hand-written parts: nothing doubled. Off: parts stay plain lines, still let go with the record. Rung 284 stops an older runtime. Lists and lines are read in the record's company, with a control. Without the right on the parts nothing is saved.
Small: "need FRAME in a part of its unit" is said before the right on the parts is asked and has no version without the name (set-parts.ts 709), so a person without that right learns a part.
Small: a list with nothing on it, named by its link, is held and taken as nothing, without a word. A note at Take would do.

## 7. Rule zero
Kept. Any record type with two lines tables; no code names a type, page or trade; the tests use invented types.
