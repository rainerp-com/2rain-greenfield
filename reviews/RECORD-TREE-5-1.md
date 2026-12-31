Verdict: REVISE
86698c2f2a512215dad73514649209ac50a035e5

RECORD-TREE-5, first read: the difference ded98e2578..86698c2f2a. Read by git only, nothing was run. One must, small. Everything else I looked for held.

## Must

1. **A customer's credit limit is added up over currencies, and nothing says so.** The built-in customer (`party`) keeps its limit in its own default currency (`party/definition.ts`: "a limit in the customer's currency"; `creditLimitFieldsOf` names `party_default_currency`). But the type has no `reportSource.amounts`, so `describedField` (list-conditions.ts) calls the field a plain number, and `numbersOf` (record-under-source.ts) offers it as `{ kind: 'quantity', unit: '' }`.
   - **How a company gets there:** a shared type of its own, "Region", with regions in regions; a link from Customer to Region (`linkableSharedBuiltIn` allows it); a tree over both. The catalogue then offers "Credit limit, with everything under it" for a region. 10,000 CAD and 10,000 USD read "20000", with no currency and no note.
   - **What it breaks:** the contract ("Never over two currencies or units") and rule 2 of the record.
   - **Cure:** the design has to say what this amount is in, and `numbersOf` has to go by that: either sum it as money with the stored currency beside it (the stored value there is an option ID, not a code: `readCustomerLimit` takes the code out of its end), or do not offer it. Do it by a general statement about the field, not by naming the type in this file. Go through the other number fields of the five built-in types that can stand in a tree in the same pass; the prices of an item each have one currency, in their label.
   - **Test:** a customer in CAD and one in USD under one record; and a control that turns it red.

## What I checked and found right

- **RULE ZERO:** no type, field, trade or page is named in the new code. The tests use made-up types.
- **A part is never told as the whole:** every type between the top and what is counted is asked whole (`wholeQueryIds`), a shared type by the right to its list (`sharedQueryIds`), the field and its currency as fields, the time by its own read. The top is left out only where none of its kind can stand under it. The page asks for a record it has already read, and a workflow is refused as soon as anybody is kept to their own (`mayReadRestsWhole`), so a figure of a top that is not theirs is not told there either.
- **Companies apart:** `placesOf` and `walkBelow` name the company at each step, the clocks and the books take it too, and two records under one ID are tested.
- **The cost against 0231's `ledger_record_pl`, line by line:** the same lines, sign, rounding, the same two counts of what waits, the same three questions. Two differences, both meant: it answers for archived records, and it asks the right to the type and not whether one record is there.
- **Rights in the function itself:** it asks for the journals and for each type before it reads; a no is one row without a figure. EXECUTE is taken from PUBLIC and given to `north_star_module_runtime` alone.
- **Adding up:** whole numbers throughout, hours rounded once; a loop, too many levels, a record in two places and too many records give no sum. A missing or second currency stays "not in one currency" whatever comes after it.
- **Never added up under a list:** `figureAdds` answers in Customize, when a change is applied, and in the gateway.
- **The ten controls** each change the line they name, and the test they name is one that would turn red for that reason.

## Shoulds (none holds it up)

1. **Numbers that are no quantity.** A plain number may be a year, a grade or a percentage; `record-sources.ts` does not add up a number without a unit for that reason, and here every one is offered. Say it in `about`, or offer only what has a unit or a currency beside what the company asks for.
2. **One slow question of the books empties the whole part.** In `engine-figure-read.ts` the new `mayFigure` stands outside the `catch` that the figures known for shown records have. If it throws, every figure of that part reads "Could not be read just now". Catch it for that one figure and call it unread, not withheld.
3. **A company's own query does not get the note.** `companyQueryOffers` hands on the figure without what stands beside it, so "not in one currency" arrives there as an empty value, and archived parts are not named. Offer the note too.
4. **At the join:** RECORD-TREE-4 has a migration 0448 as well, and suites 914 to 916 are provisional.

## For the owner: everything new in the database

- One function, `ledger_costs_of`: what the books hold as the cost of each of many records, and how often stock was taken or put back whose cost is not in the books yet. It changes nothing. One login may call it, `north_star_module_runtime`, which may already ask the same of a single record.
- No table, column, index, login, role, right, tick or clock.
- Live from the first day without a tree: the note of a figure is shown on the page of a record too; a list says why a figure is refused; and "Waits for approval" on a record's page now asks its engine whether this person may have it.
- Archived records count in these sums, and the figure says how much is on them. That is the lane's choice; the owner may want it otherwise.

Not verified by me: that the suites pass, the times that were measured, a page in a browser.
