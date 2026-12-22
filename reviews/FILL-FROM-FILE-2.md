Verdict: REVISE
1b78ba2252bcd575391b584de963d2f517ffb186

Round 3. Read: the round 2 review (REVISE at 1a70ec4eb), the ruling "FILL-FROM-FILE-2, ROUND 2", the packet's own commits after 1a70ec4eb (five) and what its two merges changed by hand. By reading only: nothing was run; every result below is traced through the code by hand.

## The two blocking defects of round 2
- **Defect 1 (a spreadsheet value the file contradicts still says "From file"): every example is closed; the class is not.** Currency in a heading, a currency column, the cell's Excel format, a title or the file name; `Weight (lb)`; `('000)`; several rows; the Total row: all say "Check this" and name the difference. What remains is below, 1 to 3.
- **Defect 2 ("1.200" as 1.2): closed at the cause.** Decimal commas are found behind signs, currencies and units, a name/value list proves nothing, both readings are named, and the reader may only choose between them. Without the fix its tests fail.

## Blocking (all: a wrong number or yes/no filled as certain, no mark; the ruling asks for proof, not for a list of known words)
1. **A value from another sheet or another file is "From file".** `otherRowNotes` (file-cell.ts:331) lets it pass when that sheet has one row of values, and `numberNotes` (:213) counts the rows of its own sheet only.
   - Scenario: a workbook with one sheet per site. "Site A": `Site,Fee` / `A,100`. "Site B": `Site,Fee` / `B,200`. The reader names 1!A2 for Site and 2!B2 for Fee. The form shows Site A and Fee 200.00, both "From file". The same with two one-row CSV files, or when only the fee is filled, from the wrong sheet.
   - The ruling: certain needs "same row". The exemption (a form spread over two sheets) is deliberate in the code but not explained in the record.
   - Fix: a value from another sheet or file than most of the form says "Check this" and names that sheet. A number is also marked when another readable sheet or file holds figures it could have come from.
   - Test: the two-sheet workbook and the two CSV files; one control on the cross-sheet branch.
2. **A heading or a unit the word lists do not know counts as agreement.** The lists are the only defence (`UNITS` :99, `SCALE` :96), so the default for a number is still "From file", not "Check this". Each of these has one heading and one row, so nothing marks it:
   - `customer,amount_cents` / `Acme,12500` into Amount (CAD): 12500.00 instead of 125.00. "Amount cents" and "pence" do the same.
   - `Item,Variant Grams` / `Bolt,500` into Weight (kg): 500 kg. `gram`, `metre` and `meter` are not in `UNITS`. `Weight g` and `weight_g` pass as well, because `LOOSE` (:107) drops single letters outside brackets; `weightLbs` passes because a unit is not split at a capital, as a currency is.
   - `Item,Weight,Unit` / `Steel,500,grams` (or `GRM`): the unit beside the number is not known and nothing is said. A currency column with an unknown word does say "its currency is not stated"; a unit column has no such rule.
   - `Site,Weekly fee` / `A,100` into Monthly fee. `Site,Fee rupees` / `A,100` into a CAD field.
   - An Excel sheet `Site,Unpaid` with a real TRUE cell for A, into the yes/no Paid: ticked, "From file". `admitCell` (file-read.ts:536) copies the cell and never looks at the reader's own answer, so it is ticked even when the reader answered "false".
   - The record lists unlisted words as a follow-up. The ruling said to close the class.
   - Fix, one rule instead of longer lists: a number or a yes/no is certain only when every word of its heading is a word of the field's label or the field's own currency or unit. Any other word: "Check this", with the heading shown. `Fee` for "Monthly fee", `Weight (kg)` and `Monthly fee (CAD)` stay certain, so today's proofs hold. A column headed unit, uom, unit of measure, Einheit or the like whose cell is not the field's own unit says so. When the reader's answer differs from the cell's value: "Check this".
   - Test: each line above, red first; one control on the heading rule, one on the unit column.
3. **`Weight (lb)` still reads as kilograms in a file of names and values with one number.** `Name;Acme` / `Weight (lb);100` into Weight (kg) gives "100: From file". `list` (:73 on) needs two rows from the first figure on, so here the row's own name counts only as text beside the value, where units are looked up as a whole cell only (:263); and "Acme", the value above, passes for the heading, so "no heading says what it is" is not said either. This is example c of round 2 in the layout round 2 called natural for ONE form; `Fee (incl. tax)` is lost the same way.
   - Fix: decide "names on the left, values beside them" from all rows, not from the first figure on, and judge the name on the left as the heading, under the rule of 2.
   - Test: this two-line file, as CSV and as Excel; the present control `fill-other-unit-named` empties `labels` and does not notice this case.

## The questions asked
- **Is the default for a number "Check this"?** For a PDF or picture, yes, always. For a spreadsheet, no: certain unless one of the lists or counts finds something.
- **Tried in the head and right:** semicolon files; -100 and accounting brackets (Excel stores the minus; "(500)", "500-", "15%", "$100" as text stay empty and are named); quoted "1,200" (both readings named); a Total row; two columns `Fee (CAD)` and `Fee (USD)`; `[$USD]`, `"US$"`, `$` and "hide three digits" formats; two rows of merged headings; hidden rows and columns; text dates (left empty); a date range in a quote; a two-digit year.
- **The two shared functions:** `currenciesNamed` exists once. `numberReadings`/`numberStyle` serve the spreadsheet side; note 2 names a second number reader.
- **Hostile files:** the parser runs in its own process with memory, processor and clock limits and an 8 MB answer. Note 3 is the one place where file text is still worked on in the server itself.
- **Form token:** kept. The signed-in path compares the header before anything else, then the route asks for the same origin; the import upload keeps its own check. Control `fill-form-token` removes the comparison.
- **Saved without the person?** No. The route calls no operation and the page never submits.
- **Marks after a saved edit:** no longer "Not saved yet"; the three refusal pages that draw the form again still bring the marks back.
- **Merges:** `options.pageFailed` is passed on; the pop-up line keeps both `taskLabel` and `renderPopupFillButton`; the fixture keeps both options; import lists are unions. No rule was lost.

## Not blocking
1. A date, a choice or a yes/no taken alone from a table of several rows is "From file" (`Site,Visit date` with rows A and B, the date of B). Numbers say "one of 2 rows with values"; let these say it too, at least when no number of the same row was filled.
2. `numbersIn` in file-quote.ts keeps its own two number patterns and groups differently ("1,00,000" is a number there and not in file-words). Harmless today, because every number in a quote says "Check this", but the ruling asked for one reader.
3. `currenciesNamed` is not linear, though its header says so: every word such as "ALL" scans the text before it again. For 2,000 characters of "ALL ALL ..." I estimate a few milliseconds a cell; `numberNotes` reads the whole column in the server's own thread, so a hostile column of 500 may hold everybody for a second or so per number field. Not measured. Look only at the two characters beside the word.
4. A format in thousands also says "the file says in", because `format.split(' ')` judges "in" alone; "US dollars" in a format says "US". Untrue-looking words, still marked.
5. `Kunde;Betrag, netto` / `Huber;3,50`: the comma splits both lines as evenly as the semicolon and wins the tie, so the amount cell is 50. The heading becomes "netto", so the rule of 2 marks it.
6. In a quote, "Yes" alone proves any yes/no field, and "Unpaid: yes" proves Paid if the reader says so: the quote need not name the field.
7. The Excel currency format is not looked at when the field is a text field; the source text does show it.

## Controls
39 entries. Each `original` text occurs exactly once at the tip, and the sixteen new ones remove what they name. Not covered: 1 to 3 above, the unit column, "its currency is not stated".

## Join notes
- Surface reader 120 is still claimed by MENU-VISIBILITY-1 too: renumber one. The shard number is provisional.
- Both places named in BATCH-254-NOTES (`pageFailed`; `taskLabel` with `renderPopupFillButton`) are right on this branch; check them again after the join.
- AI-IMPORT-S1 uses `currenciesNamed`, `numberReadings` and `numberStyle` from here. None of the fixes asked for changes their answers, except the speed of note 3.

## Not verified
- No test, control, type check, build or browser run was repeated; the lane's counts are its own. All results are traced by hand, not executed.
- No real reader exists, so how often it picks a wrong sheet or column is unknown.
- Whether a browser's Back button after a refusal page without a form refills values without their marks.
