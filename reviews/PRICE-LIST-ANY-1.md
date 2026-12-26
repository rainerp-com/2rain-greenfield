Verdict: ACCEPT
aedaf1cad4f0119403a0de652a1ca680ee761c92

Second read: the packet's own commits after 1965fd555, without what the merge of BATCH-276 (cf9771dba) brought, against the six points and the "Build in" of the first read (bb3ce97d2) and the rulings in bb30cbaf5c. Read only: nothing was run. That tests are green and controls red is taken from their text, not seen.

## Blocking

None.

The six points:

1. **Saved amounts.** `module-runtime-interpreter.ts`, `if (prices && old && current === null && !moved && !cleared) continue;`. 12 pieces at a typed 85.00 stay 85.00 when the remark changes; 12 to 8 pieces gives 10.00 and 80.00. The line asks for `prices`, so the older rules (LOOKUP-KEEP-1, MARKUP-1) go the way they went.
2. **Another currency on the buying list.** The proposal keeps its currency (`askedFor`, `priceToAsk`). CAD to USD empties 2.20 and says so, back to CAD finds it anew, a typed 2.35 stays, nothing is made meanwhile.
3. **Never rounded.** `startingPriceOf` leaves 0.125 empty on a field with two places and says why. The rule offers a field that keeps every place; 1,000 at 0.125 is then 125.00.
4. **Goods that come back.** `abs()` stands in the one finder, so the older documents have it as well. -2 at 8.50 gives 17.00 back. For a quantity above zero the SQL is the same as before. The last price paid skips returned lines.
5. **Closed in the sign-in.** 0347 is the text of 0346 with one row more, compared line by line; the worker closes the same word. No later text of that function is on the present BATCH-276.
6. **The note.** Quantity and date are among what a price reads, so note and price are hidden with either of them.

Also there: the refused new price is said in the note, two equal prices always refuse, record types shared by all companies are refused, an empty amount is named on the bill, the approver reads only what can be changed today, and copies from a quote and a ready-made list are tested. Reader 254 is free on the present BATCH-276.

Older ways: the third try is reached only after a price note was written, so a save without price rules tries as often as before and gives the same refusal. New lines made by buttons, steps and imports are still filled (`old` is empty). A price copied from a quote stays 9.75. All 687 controls whose file this branch changes find their text exactly once.

## Build in

- **One control bites only by luck.** `pla-equal-prices-pass-in-silence`, `test/postgres/line-prices-people.test.ts` ("another customer with two equal prices"). `heldLines` takes the lines by record id, and the test makes the ids with `randomUUID()`. Only when EASY comes before TWICE has a price been filled before the refusal, and only then does the broken code save in silence. In the other half of the runs the break is refused as well, the test stays green and the nightly run reports a dead control. Give the two lines fixed ids, EASY the lower one. The code itself is right in both orders.
- **"Keeps every place" beside a required price.** `apply/declare-starting-value.ts` (`placesField`), `apply/starting-price.ts` (`if (field.presence === 'required')`). Only the new field may be empty. Where "Price" had to be filled in, it still has to: the exact price is found, but the line is not saved until somebody also types the old one, and the approver is not told. Make the old field optional in the same change, or say it in the sentence. No amount is wrong.
- **The page of the older priced document still looks at the sign.** `apps/web/src/document-editor.ts`, `tieredValue` (`compareExact(minimum, quantity) > 0`, and quantity "1" for anything below zero where prices have no dates). For -2 the dated page proposes nothing while the server fills 8.50. Without dates, -12 is proposed at the price of 1 (10.00) where the server finds 9.00, and the 10.00 sent along counts as typed. That was so before this packet; use the size of the quantity there too, so that page and server agree.
- **The record.** It still says "Status: BUILDING", "No migration" and "no new row". Write 0347, reader 254, the rulings and the results of the gates with their counts.

## Filed

- A line saved without a price because its order had no date yet, or because the list was made a day later, stays without one until its quantity, item or customer changes or somebody types it. That is the ruling; the sentence to the approver says it.
- Where "Price" itself was hidden from a role by name, a new "Price exact" is another field: the owner has to hide it as well. What may not be read of the lists or supplier prices is still hidden with it.
- From the first read, unchanged: a last price paid of 0.00 (a free sample) counts; of two lines for one item on the newest order either may be taken.
