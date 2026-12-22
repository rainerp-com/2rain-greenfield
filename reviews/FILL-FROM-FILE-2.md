Verdict: REVISE
a331d07f70c4e88844d70336e530294e1d788109

Round 4. Read: the round 3 review (REVISE at 1b78ba225), the ruling "FILL-FROM-FILE-2, ROUND 3", and the five commits after 1b78ba225 (no merge among them). By reading only: nothing was run; every result below is traced through the code by hand.

## Short answer
The rule is the right one and is turned round as asked. Every example of round 3 is closed. Two holes are left in the simplest file there is, a sheet of TWO columns, and both have one cause: the guess "is this a list of names and values?" (`list`, file-proof.ts:104). A third, smaller one: the rule does not know the fields the form draws but the fill leaves out. All three are small fixes in one file and one call. After them I would not ask for another full round: a look at that diff and its tests is enough.

## Blocking (each shows a wrong value as "From file", with no mark)
1. **In a two-column sheet the left column is "From file" although the sheet has many rows.** (file-proof.ts:104-109 and 212-214)
   - A sheet counts as names and values when it has two columns, text on the left, and a second heading that is no field of this form. A value of the LEFT column has no name to its left, so the code returns after `headingNotes` alone. The row count, the twin column and the rest are never reached.
   - Scenario: form with Customer name and Visit date. File `Customer name,Phone` / `Acme Ltd,555 0101` / `Beta Ltd,555 0102`. The reader names A3: Customer name = Beta Ltd, "From file", though nobody chose a row. A choice does the same: `Kind,Crew` / `Survey,Ann` / `Repair,Bob` gives Kind = Repair, "From file". Same as CSV and Excel. A third column, or a second heading the form knows, gives the right "one of 2 rows with values".
   - The ruling, (d): with more than one candidate row nothing is certain. Record claim 3 (d) says so too, and is not true here.
   - Fix: only a value whose own row name fits the field is judged as a list; everything else falls through to the table branch instead of returning early.
   - Test: both files above. Today's several-row tests use three columns or a known second heading, so none notices. One control on this branch.
2. **In a two-column list the heading above the values is dropped when the left heading is a field of the form.** (file-proof.ts:220-228)
   - The code takes a text above for "another field's value" when the text to its left is a field's name. A header row looks the same: `Description,Weekly`.
   - Scenario: form with Description and Monthly rental fee (CAD). File `Description,Weekly` / `Rental fee,100`. Result: Monthly rental fee 100, "From file". Form with Item and Weight (kg), file `Item,Grams` / `Weight,500`: 500 kg, "From file". "Imperial" or "Cents" do the same. "Pounds" is marked only because the old word list knows it.
   - This is "Weekly fee into Monthly fee" and "grams" of round 3 again, one cell higher. The test has `Measure,Pounds`, and Measure is not on its form, so it passes.
   - Fix: a text above counts as another field's value only when the reader really filled that field from that cell (`admitReply` has all places). Otherwise it is named: "“Weekly” stands above it". `Name;Acme` / `Weight (kg);100` stays certain.
   - Test: the two files above; a control on this branch (it has none today).
3. **"Could also be another field" does not know the form's other fields.** (`headingNotes`, file-proof.ts:135; called with `target.fields`, apps/web/src/form-fill.ts:190)
   - The rule sees only the fields that can be filled. Fields that pick a record, calculated ones and bank fields are left out (surface-composition.ts:6865-6873), and the reader never hears of them either, so it is drawn to the next best field.
   - Scenario: form with Customer (picks a record) and the text Customer reference. File `Customer,Visit date` / `Acme Ltd,2026-04-03`. Customer reference = Acme Ltd, "From file", although the heading is exactly the name of another field on the same page. With a calculated Amount and a typed Discount amount, `Item,Amount` / `Bolt,100` gives Discount amount 100.00, "From file".
   - The record says "Fee" is a guess when the form has two fees. That holds only when both can be filled.
   - Fix: pass the labels of ALL fields the form or pop-up draws as known names, for judging headings only. It also cures note 1. Test: the two forms above.

## The questions asked
- **Does one function decide, with no path round it?** There is one path: `admitReply` -> `admitProposal`, and a value is certain exactly when no note and no second reading was found. `headingNotes` judges the heading for cell and quote alike, `placeNotes` the file, sheet and page. `cellNotes`, `numberNotes`, `answerNotes` and `quoteProof` only add notes. Nothing goes round it; defects 1 and 2 are branches inside it that return too early.
- **Round 3 examples:** Site A/B as sheets and as files, `amount_cents`, Amount cents, pence, Variant Grams, Weight g, `weight_g`, `weightLbs`, `Unit: grams` and `GRM`, Weekly fee, rupees, TRUE under Unpaid, answer "false" on a TRUE cell, `Weight (lb)` and `Fee (incl. tax)` in a two-line file: all marked, at the cause. Its notes 1, 2, 4 and 6 are fixed too, apart from defect 1 above.
- **New shapes tried and right:** Fee and Late fee on one form (right way round certain, wrong way round marked); one cell taken for two fields; two columns "Fee"; a merged group heading over two columns; two rows of headings; a second table below; one record on two lines; a value above the headings; no headings at all; a title in thousands or in another currency; `Fee -`, `-Fee`, `Fee %`, `Fee #`; m against m², MW against mW; decomposed accents; Japanese and Arabic headings; a list with a third column; empty extra sheets; hidden sheets, rows and columns.
- **Too strict?** No, a plain one-row sheet whose columns are all on the form reads "From file", also with `Weight (kg)`, `Fee (CAD)` or a unit column saying kg. But see note 1: on real forms it will be rarer than the tests suggest.
- **Speed:** the currency reader now looks at two characters before and three after a word, and at 2,000 characters in all, so its cost is bounded. The test compares 2,000 with 32,000 characters, best of five: without the cut it is about 16 times slower, the limit is 5. Genuine and not fragile. The new rule asks each distinct text once per form and ignores headings over 200 characters. The memory is keyed by the request's own field list, so no file text outlives the request.
- **Were older tests weakened?** No. Quotes got their heading and the test PDF one page, because the rule now needs both; exact messages became patterns only where a second note is added; `Room 1, Room 12` moved to "Check this". Nothing that was marked is now certain.

## Not blocking
1. **The mark will be rare on real forms.** (a) Any column that is not a fillable field marks every number of the row: `Customer,Fee` / `Acme,100` says "“Customer” beside it says Acme", because Customer picks a record and is left out. The fix of defect 3 cures this. The sheet tests hide it: their helper adds ten such names to the form (`BESIDE`). (b) A harmless title line ("Site visit report") marks everything below. (c) In a list, one line with an empty value (`Phone;`) counts as a remark and marks everything, and one unknown first line (`Prepared by;Ann`) marks every value under it; only the top row can be a heading.
2. `Weight (KG)`, and `KG` in a unit column, are marked for a field in kg, because a unit must match in capitals too. Ignore capitals when nothing else in the text differs, except for one- and two-letter units such as mW and MW.
3. `Site,Date,` with "Date" merged over two date columns (`A,2026-04-03,2026-04-10`) into End date: the first date is "From file". Numbers name a neighbour without a heading; dates, choices and text do not. Wrong without a mark, but rare: take it along (run the check for a neighbour without a heading for every kind).
4. Text in a column that IS a field of the form is trusted: `Item,Weight,Notes` / `Steel,500,in pounds` is certain, and a field called "Weight unit" hides "grams". Rare; the person sees both on the page.
5. A cell that equals an option's internal id is taken as that option (`admitValue`), also after the owner renamed it. Compare cells with labels only.
6. One shared word is enough for (a), as the ruling says: `Item,Kg` / `Steel,500` into "Price per kg" would be certain if the reader chose it.
7. A quote with a weekday ("Visit date: Friday 3 April 2026") is marked. Only strict.

## Controls
45 entries; each `original` occurs exactly once at the tip. The six new ones remove what they name and their tests would fail with the message declared; the four re-pointed ones keep the same mutation in the new shape. `fill-list-row-name` is held by one of its four examples only (Weekly fee); the other three are also caught by the word list. No control for: a text above a list value, "could also be", the title or remark note, the page half of (d).

## Join notes
- Surface reader 120 is still shared with MENU-VISIBILITY-1, and the shard number is provisional.
- `numberReadings` now reads "1,00,000" as 100000 (before: not a number). AI-IMPORT-S1 gets this with its merge. None of the fixes asked for here touches file-words.mjs.

## Not verified
- No test, control, type check or browser run was repeated; the lane's counts, "10 of 11 red" and the 0.1 s are its own.
- How often a real reader picks a wrong cell is unknown: no real model has read a file. Text boxes, cell comments and page headers in Excel are not read, so a warning written there is not seen.
