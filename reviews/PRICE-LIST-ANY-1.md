Verdict: REVISE
1965fd555e9fa45e669b16c0d70ff6b73098bd44

Read: the packet's six commits on 8ad8ed8eb (PRICES-HOME-1 lies in the base and was left out), the record, the brief, the owner's rules. Read only: nothing was run. Where a point says a test is red, that follows from the text of the test and of the schema.

The design holds. There is one finder (`rankedPriceSql`, starting-prices.ts:42), used by the older documents, the lines and the supplier prices; the order of priority, quantity break and newest start is the old one, letter for letter. No second meaning of "price list". The brief's figures are all tested to the cent, a break exactly at 10 and a last day included are right by the SQL (`<=`, `BETWEEN`).

## Blocking

1. **A saved amount moves when somebody edits a remark.** `module-runtime-interpreter.ts:7522` (`follows = current === null || ...`), then the formula.
   A bought line saved before the change: 12 bolts, amount typed 85.00 as a lump sum, price left empty (it was optional). The price rule and "quantity times price, saved records keep" go live. A clerk corrects the text "What" and saves. The empty price is filled with 9.00, "something it is made of" has changed, and 85.00 becomes 108.00. Nobody touched quantity, item or price. The brief says saved lines keep their amount; the two sentences the approver reads do not say that these two rules together do this. The tests' old line has a price (7 / 85), so it is not seen.
   Cure: on a record that is already saved, an empty price is filled only when the price is asked again (quantity, unit, item or customer changed) or the person empties it in this very save; at the least not where an amount made of it already holds a value. Test: 85.00 with no price, edit the text, still 85.00; then 12 to 8, price asked, 80.00.

2. **An order in USD takes the CAD price on the buying list.** `order-from-list.ts:291-306` (`askedFor`, `priceToAsk`), `surface-runtime.ts:8935` and `8951`.
   The review page proposes supplier X, CAD, 120 at 2.20. The person changes the currency field of the order to USD and presses Confirm. The page does ask again in USD and gets "No price of this supplier in USD", but `priceToAsk` looks only at the quantity, so 2.20 stays as if typed and the draft is made: USD 264.00. The brief: "left empty and said". "Work out the amounts again" keeps 2.20 too, and forgets that it was proposed.
   Cure: keep the currency with the proposal ("120 2.2 CAD") and ask again when quantity or currency differs; the same cure fills the price when the currency was empty at first and is then typed. Test both, and a typed 2.35 that stays.

3. **A price with more places than the field is rounded, and nothing says so.** `starting-prices.ts:316` through `fitted` (`starting-value.ts:134`).
   "Supplier prices" holds six places (`price-list-source.ts:148`), a price list eighteen; a money field of a line always has two. Washers at 0.125: 1,000 on such a line start at 0.13 and come to 130.00. The supplier asks 125.00, the older priced document (eighteen places) also gives 125.00, and so does the buying order whose price is a plain number. The note says only "Price of this supplier".
   Cure: where the found price does not fit exactly, leave the field empty and say it ("0.125 has more places than this field holds"), or keep the amount exact; and say it to the owner in the change where the field has fewer places than the source. Test 0.125 x 1,000.

4. **A returned quantity is priced past the list.** `starting-prices.ts:93` (`minimum <= quantity`) with `module-runtime-interpreter.ts:8230`.
   The customer's list says 8.50 from 1 piece, the item's own price is 11.00. Two bolts come back and are written as -2 on the order: no break is at or below -2, so the item's own price is taken and 22.00 is given back for goods sold at 17.00. The older document's finder has the same gap; here it comes to every line type that is there, where -2 is the usual way to write a return.
   Cure: for a quantity below zero leave the price empty and say "Taken back: type the price it was sold at". That adds no second rule of the closest price. Test -2 for a customer price and a supplier price.

5. **The new power over saved amounts is open in the real sign-in.** `packages/customization/src/derived-value.ts:286` and `:338`, `staff-review-kinds.ts:270`, `staff_member_closed_part` (last text 0345).
   The record says no new closed row is needed, because `declareStartingValue` is closed as a kind. That is true of the prices, but `savedRecords: "keep"` stands on `addDerivedValue`, one of the everyday kinds the installer may open. Until now such a formula was refused while records exist; with the word a signed-in person can put one over typed amounts, and neither the worker nor the SQL stops it. `test/unit/staff-review-kinds.test.ts:57` ("every field of every kind ... has an answer") must be red at this SHA: neither the closed list nor `staff-kind-fields.json` names `savedRecords`.
   Cure: `savedRecords` under `untilOwnReview` for `addDerivedValue`, and one migration with the last text of `staff_member_closed_part` and this one row more (from the text of the batch it joins).

6. **The note tells a field that is hidden from the role.** `starting-value-schema.ts:217` (`priceReads`), `starting-prices.ts:129`.
   The owner hides "From quantity" and "Valid from" of Supplier prices from the technicians and leaves the price visible. The hiding is accepted, and the line still shows them "Price of this supplier, from 100, since 2026-07-01".
   Cure: add the quantity-from field and the from-date to what a price reads, so that note and price are hidden with them; extend the roles test. The price, the supplier's number and the days are already right.

## Build in

- **A second try that says nothing.** `module-runtime-interpreter.ts:7276` and `:7541`. When the write with the new price is refused, it is made again without it and the old note stays. Two cases. (a) A check "amount at most 75.00", line 12 at 9.00 changed to 8: 80.00 is refused, then 72.00 is saved with "Price list A, from 10" beside 8 pieces. (b) Another customer on an order of two lines, where the second item has two equal prices: the first line was already asked, so all is taken back and the order stands with the new customer at the old customer's prices, silently; with the lines the other way round the change is refused in words. Let a refusal of the finder always refuse, and let the second try write "Since then: ..." as it does for a billed line.
- **"The customer or the item is changed" cannot be done yet.** The approver and the form's note promise it, but no change kind writes an action that sets the customer of a saved order or the item of a saved line (the test builds the action by hand). Say so in the record and in the sentence, or name the packet that brings it.
- **Sell at list prices only, on shared orders.** `starting-prices.ts:261`: where the lines belong to no company the choice is not found and the item's own price is taken. The older finder gives none there. Refuse such a record type for price lists, as is done for supplier prices.
- **An empty amount on its way to a bill.** Amounts that had to be typed may now be empty (USD order, another unit). One test: such a line is billed. It must be refused or named, never left off the invoice quietly.
- Tests that are missing: a list valid to and including a day; two lists of which the higher priority wins at the older day; a box of 12 on a customer line; a copy from a quote, a ready-made list and an import, each with and without a price; the customer changed on an order of 100 lines (the speed test only adds lines, and it opens no page).

## Checked and right

- Typed 9.75 stays, emptied asks again, a price sent along unchanged by the form is not taken as typed. A line made by a button, step, import or the assistant goes through the same resolver as the form.
- Billed and drafted lines keep their price, with the difference in the note. Issued and posted amounts stay frozen.
- Companies: supplier prices and the last price paid are read in the record's own company; lists are shared by all companies, as before. The last price paid comes only from placed orders of that company, supplier, currency and unit, and is refused where a role sees only its own orders.
- Hiding the supplier's price takes line price, note and amount with it; with the buying list in place the hiding is refused, so the list cannot tell it either. "Equally close" names no amount.
- Locks: record before lines, lines without waiting. One statement per price, so no half-read list. About ten small reads per line.
- The way back keeps prices and amounts; older designs keep their bytes. The controls bite for their own reasons.

## Filed

- Reader number 253 is taken on the present `packet/BATCH-276` (`link-set.ts:69`): renumber when joining.
- A quantity that is itself worked out from its record changes the note, not the price.
- The last price paid may be 0.00 (a free sample), and of two lines for one item on the newest order either may be taken.
- A supplier with one expired USD price and live CAD prices gives "Type the currency first".
- Status and the results of the gates are not in the record yet.
