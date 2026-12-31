Verdict: REVISE
35450fa0c9f292ce548eddbeae7eb1cd18f6c072

HAND-SCREENS-1, pieces 1 to 3, read by git only from 2639fb7c11. Nothing was run. One must, small. The rest holds.

## Must

**1. Pay rates vanish from every page a company arranged before this.**
- Before: `renderCompositionChildren` drew them after the tables whatever the layout said (`after + renderCompositionPayRates(data) + ...`), so also on a page with parts of its own.
- Now: they are a default part that stands `afterTables`. `defaultPartsFor` gives none once `parts` is there, and `noticesLeft` gives only what stands at `notices`. The layout stored then does not name them, for they were no member of it. So whoever holds the right opens an arranged job and sees no pay rates and no word about it, until somebody adds the part again in Customize. The same in the lists of the document editor (`readKnownParts(..., 'afterTables')`).
- This breaks the order ("What a person sees and may do stays the same"), and the record tells of kept notices only and does not name this loss. No test has an arranged page with pay rates.
- Cure: on a page arranged before (its order holds `page/notices`) and with no place of their own there, pay rates are still read and drawn, once, after the tables as they were, or among the notices left. The mark to go by is there already. In the general list, as a property of the default part, not as a line that names pay rates in the page. Test: an arranged page of a type with rates shows them to the holder, closed; nothing to anybody else; once when the company placed the part; and not on a page arranged from now on whose company took them off.

## Shoulds

1. **One failed read speaks for four parts** (`engine-answers/numbers.ts`). `itemNote` and `heldFor` stand outside `toldOr`. When one of them fails, `answersOfRecord` says "could not be read" for every wanted source of the engine: the page of an order then has four panels, three of them about following an item and about a place, which that record is not. Before, it was silent. Wrap each read for its own source. The same for `waitingOf` in `journals.ts`, which now takes two more sources with it.
2. **A typed number may get no answer at all.** `openAccountsCompanies` answers an empty list when the companies cannot be read. Then nothing is found, nothing is withheld, `0 === 0`, and the part says nothing. The old page failed aloud. Say `unread` when a number was typed and there is no company.
3. **"Not shown to you" is not said everywhere the record says it is.** In a part the company placed, a person without the right reads nothing for `kept_on_hold` (`heldFor` answers "none") and for the reversal of a journal without a cost column (`ledger_turned_back` answers null). Nothing leaks, but it reads as "there is none". Say it there, or put the sentence in the record right.
4. `PartWay.sends` promises in a comment that the page asks for a yes. That is true of both uses today. Nothing holds the next engine to it: a test over the engines' ways that no `sends` holds a confirmation would.

## What was asked, and the answer

- **Learns more than before:** nobody. Pay rates: the same function of the database, null for whoever may not, silent on a page nobody arranged. Movements: the same read with its own check for each company, and names only where they may be opened. The reversal: the right is checked before the journal is looked at, so "Not shown to you." is the same with and without one. Prices: the same read, and a failure shows only where the part was placed.
- **A way that is sent:** what is sent comes from the engine alone. A design gives the button its words or takes it off; the address gives nothing to it. `operationId` with the record opens the review of the reversal, `compositionAction` opens the Task of the credit: the same fields as the old forms, and both still ask.
- **Arranged before:** the stored change is applied unchanged, `page/notices` is still a member, each notice stands once. Pay rates: the must.
- **A page without a composition:** kept and on hold, and the reversal, as before; the others were not there before either.
- **Several companies:** no reversal is answered for when several are chosen, as before; each row of a number says its company, and its link opens in that company.
- **RULE ZERO:** holds. The sources stand in the shared catalogue, offered by what a design has and not by a page; the page names no engine; one page and two addresses left the list of hand-made ones.
- **Tests:** they ask as much as before. The changed patterns follow the markup; the words, the figures and the refusals are still asked. Not asked any more: that a journal's reversal is "later" by a mark; its sentence is asked instead.

## For the owner

No migration, right, login, table or package, and nothing is opened. What looks different: the movements of a lot or serial number stand on the page of the item, no more on a page of their own.
