Verdict: REVISE
34d4cb1e0d64297e5bd948855063ad5c58113fd6

HAND-SCREENS-2, the dates of lots; the whole difference from 8799920889. Read by git only, nothing was run. Two musts, both small. Rights, writes and RULE ZERO are in order.

## Musts

1. **What may not be seen, or could not be read, can still be told as nothing** (`apps/web/src/engine-answers/numbers.ts`).
   - `lotAnswers` tells "You may not see the stock movements of ..." in `source.lots` alone, and `lotsOf(at).catch(...)` answers "unread" for `source.lots` alone. `answersOfRecord` drops an answer to a source the page does not hold. So on a page where a company kept "Expired lots that were allowed" or "Who entered the expiry dates" and took "Lots on hand" off, the part vanishes, exactly as it does where no expired lot was ever allowed. The old page said it. Without the new `catch` the shared reader would have said "unread" for each source that is wanted. It is should 3 of the last read again, in the new lines, and the record says it is cured.
   - With one company hidden and another one empty, the part says "You may not see ... South" and then "No lot of this item is on hand." with no company named. That also speaks for South.
   - Cure: say unread and withheld for each of the three sources that is wanted (`withheldOf` in `rows.ts` does it for a right), and name the company in "No lot ..." when there are several. Tests: a page that holds only `expired_allowed`, once hidden and once failing; one hidden company beside an empty one.

2. **Turned off for an item, its history can be read by nobody any more, and the record does not say so.** The old page showed "Expired lots that were allowed" and "Who entered these dates" whether the item was on or off, and an owner always had the way there. Now `lotsOf` asks only companies where the item is on (`shown.added`). One press of "Expiry dates for its lots" takes from sight who let expired goods go, and why. The only way to read it again is to turn the dates on, which stops goods for everybody. The review of that press says the days "stay in the history of each lot", which no page shows then. The order was that what a person sees stays the same.
   - Cure: show these two parts also where the item is off and there is something in them, to the people who saw it before (an owner; a colleague in a company that dates any lot), without "Lots on hand". Test: turn off, both are still there; the right to see movements is still asked.

## Shoulds

1. **"Its lots have an expiry date" can show a wrong "No"** (`datesForLots`). With several companies the form opens with no company and starts with `on: 'no'`. That is then a typed answer: choose a company where it is on, press "Update the choices below", and it still says "No". An empty answer counts as "no" too, and turning off lets expired lots go. The review does show now and after, so it is no must. Start `on` only when the company is known, and ask again when it is empty.
2. **An item that is not followed by lot gets a review and a yes, and only then the refusal.** The old page said it first and had no switch. Ask the item's mode in `read`.
3. **Who may not bring stock in has no test for the list.** The unit test that held this for the old form is gone. `shop-stock-expiry` presses the two other acts as the buyer, not `dateLotsFromList`.
4. **All or none at the write has no test of its own now.** The row with another day is caught by `readList` before the database is asked. One `setDates` with a good lot and a lot that has another day, and nothing written, closes it. By reading it holds: one transaction, and the database refuses another day without a reason.
5. `allowExpiredLot` still tells the person that the yes "stays on the page of the lots". That page is gone.

## The questions of the handoff
- **More than before:** nobody. An owner sets the first two, by their own hand; the database refuses anybody else, robots included. The list goes by the right to bring stock in, in the company of the page. A company this person has no role in is not in `shown.added` and is not named.
- **Less than before:** must 2.
- **Several companies on one page:** each by name; one alone is not named. Company names that cannot be read become "a company", never nothing.
- **The three acts, asked at the offer, the review, the yes and the write:** yes. `ownerOnly` and `needs: 'any'` lead to the engine's `may`, before and after the reading and again at the yes. Closed, no button stands and the write is refused.
- **What changes is shown:** yes, for each. A second press finds it so and writes nothing.
- **The list:** every row is judged before the review; what was read is in the digest and is read again at the yes; a lot that got another day meanwhile changes the digest, or the database refuses all rows. Rows that have the day already are shown and not written.
- **The changed tests:** they press the real buttons and ask as much as before, but for shoulds 3 and 4. The menu test asks what the link was drawn from, which is fair.
- **The shoulds of READ-HAND-SCREENS-1-2:** 1 cured, in Customize and in the command, so for the assistant too. 2 cured, and its control takes away the right line. 3 cured for `itemNote`, and made anew for the lots (must 1).
- **RULE ZERO:** holds. Parts over a shared source, acts in the catalogue, offered by what the design says is an item in stock or a company. No page is named by an engine; one hand-made page fewer.

## For the owner
No migration, right, login, table or package, and nothing is opened. After this, an owner turns the dates of lots on by buttons that have to be placed first; placing them in the real sign-in stays closed until the owner says yes. The record says so.
