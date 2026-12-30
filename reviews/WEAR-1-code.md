Verdict: ACCEPT
ffbd2de1fc78d32f032c2c755f83bad2f2f7b866

No musts. Read by git only; I ran no test and started no database. The sums below come from the text of 0408, followed line by line apart from its tests. That the tests pass is the record's word; the full run is owed.

**RULE ZERO: kept.** The button stands on any type a company has (the test makes "Harbour logs"), a way is a row and its function (the test adds a third and changes nothing else), nothing in `workspace.ts`. A company that chose nothing keeps every amount and every review as it was.

**The four musts of the design read are cured in the code**
1. Half means the company's financial year: months left from the company's calendar, kept with the asset. Tested with 1, 3, 9 and 12 months left and a year that starts in July.
2. Equal months are held against `fixed-asset-depreciation.ts`, falling ones against `spread.ts`, half is written once on each side with one rounding. 600 drawn cases.
3. One function for the last month; all six places ask it. I looked for `life_months` in the rest of the tree: nothing else asks it for the length.
4. A change is taken back by a row of its own, only while no month is booked under it, and then the old months come back exactly.

**By hand against the code, to the last month**

| Falling 30 %, 10,000.00 to 1,000.00, 60 months | No half | Half, ready in October, year ends in December |
|---|---|---|
| all months | 12 x 250.00, 12 x 175.00, 12 x 122.50, 24 x 101.25 | 3 x 500.00, 12 x 212.50, 12 x 148.75, 30 x 105.50 |
| total, last month | 9,000.00, month 60 | 9,000.00, month 57 |
| changed to equal months | from month 13: 48 x 125.00 | from month 16: 41 x 117.86, then 117.74 |
| taken back | month 13 is 175.00 again, all the rest as before | month 16 is 148.75 again, all the rest as before |
| sold | changed again, in month 20 for 6,500.00: worn 3,875.00, gain 375.00 | not changed, in month 21 for 5,000.00: worn 4,793.75, loss 206.25 |
| sold after the end | - | in month 60: 57 booked months are enough, 1,000.00 left |

**The rest that costs most**
- Several changes on one asset, with months turned back between them: the last one said counts from its month on, and only the last can be taken back. So the value a change starts from is always the one that was booked.
- Two people, and a month booked meanwhile: the answer is worked out again under the row that posting takes, and must be the one that was read. The same form sent twice counts once.
- A run confirmed on older amounts is refused for that asset; a new run of the month clears it, so the month can close.
- Own equipment: the way and its months are in what is agreed, so a choice made in between is refused. Without a choice the text and its seal are as before.
- Rights and companies: the plan and the form ask `assets_configure` in that company before they say anything; a company without it looks the same as none.
- Migration: booked wear is not touched. Every clause it changes must be found exactly once, or it stops.
- The controls: seven, each red for the reason it names.

## Shoulds
1. **An asset with half, a new way chosen, the question about half left empty: the refusal sends the person the wrong way.** Empty counts as "no", so it says to take the booked months back first. All that is needed is "yes" at that question. Let empty mean "as it is" once a month is booked, or say so in the refusal. Small; before the join if it can be.
2. The time of a run is given for equal months only. Add one figure for many falling assets, which take a loop up to their month.

## For the owner
- **No new login, right or grant.** Twenty new functions are internal; none may be run by a login. Three new tables, none readable by a login: the ways, the changes of an asset, the choices for an account. Two new columns on an asset: rate, and months of the half year.
- **Wider than before:** whoever has `assets_configure` can now also change the coming wear of an asset in use, and the way of everything new on an account. What is booked stays.
- The button is closed in the real sign-in. The record is right and complete on this.

## At the join
- 0408 changes functions by their text. A later migration that writes one of them whole again from today's main would lose these lines without a word: the preview, posting, disposal, review and register of assets, "Put asset in service", and the plan and booking of own equipment. I found no open packet branch that does.
- Renumber 0408 and shard 859, also in both control files (`WEAR-1`, `MADE-COST-1`). The pins of the assistant's words and the count of controls move with the other pieces.
- BOOKS-PARTS-1: put `chooseWear` into the part "Fixed assets".
