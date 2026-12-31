Verdict: ACCEPT
8799920889e71219866dda05d9ba84de254b5707

HAND-SCREENS-1, pieces 1 to 3: the cure of the first read, the difference since 35450fa0c9. Read by git only, nothing was run. No must. Three small shoulds.

## Is the must cured
Yes, for the page that is drawn.
- **A page arranged before, with tables** (a job): the body draws the pay rates right after the tables, before the work log, where they stood. The slot beside it draws only the rail there and leaves them out, so they stand once.
- **A page arranged before, without tables:** the slot of the tables draws them, once.
- **The lists of the document editor** ask the same function for the same page and show them again.
- **The holder** sees them closed. **Whoever may not** gets "withheld" from the same read as before, and a default part keeps silent about it: no heading, no word.
- **A part that got a place** is drawn there and not a second time, also when its condition hides it for this record.
- **Arranged from now on:** the layout does not hold `page/notices`, so nothing comes by itself.
- **Nobody arranged it:** unchanged; what follows the tables is given to them only where the layout has parts.
- **Nothing else appears.** Of what stands after the tables only the pay rates carry the mark; the recorded time does not. The general list says it as a property (`wasByHand`), the page names no source. RULE ZERO holds.

## Shoulds

1. **"Take off this page" does not take off, on a page arranged before.** Give a notice or the pay rates a place there and take that part off again: its source is placed no more, `page/notices` still stands, and the default is back. Customize offers the button, somebody approves the change, and the thing still stands on the page. The record says the opposite ("a company takes one of them off by giving it a place first"). Nothing is lost and nobody learns more, and it could not be taken off before either, so it is no must. Let a part that was taken off stay off; or say it in Customize and put the sentence right. What does work today is a place with a condition that is never met.
2. **The place in the body has no test.** `rate-asks` stands on Kiln loads, a type without lines. Its layout has no block of tables, so the slot draws the rates and not the new line in `renderSections`. Take `layout.parts ? renderDefaultParts(context, 'afterTables') : ''` away and nothing named in the record turns red, while every arranged job loses its rates again: the very case of the must. One arranged page of a type with lines, rates counted once, closes it.
3. **A failed read can fall silent** (`engine-answers/numbers.ts`). When `itemNote` fails, the answer is given for "How it is followed" alone. A company page that holds only the movements of a number did not ask for that one, `answersOfRecord` leaves it out, and the part vanishes without a word. Before this cure it said "could not be read". Answer for the source that was asked for.

## The shoulds of the first read
- One failed read for four parts: done, but for point 3. `journals.ts`: done.
- A typed number and no company: done, says that it could not be read, and is tested.
- "Not shown to you": answered in the record, with an honest reason.
- What a way sends: a test over the engines' files holds the names of the fields. It sees only a `sends` written over several lines; one on a single line passes unseen.

## The tests
- The two controls of the list turn red for the reason they name: without the mark the pay rates are missing, without the question for a place a notice stands twice.
- `rate-asks` fails without the cure of the list (no rates at all) and counts exactly one; the other person's page is asked to be there and to be silent.
- The test of the failed reads fails on the code before.

## For the owner
No migration, right, login, table or package, and nothing is opened.
