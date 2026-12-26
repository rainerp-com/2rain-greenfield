Verdict: ACCEPT
3b1462793dbc94148907fc8bb975327ef74c9557

Third read, small: only the difference from aedaf1cad to 3b1462793. Read only: nothing was run.

## Blocking

None.

1. **"Price exact" hidden with "Price".** When the field is made, it joins the hidden fields of every role that has "Price" there (`apply/declare-starting-value.ts`, `placesField`). From there it is an ordinary hidden field, so every door asks the one rule for it: page, list, search, reports, export, history and assistant leave it out; a paper, an email or a customer link that would name it is refused. "Looked up", "comes from" and an amount made of it are hidden with it. The approver reads the names of the roles. The control bites for its own reason.
2. **The old "Price"** becomes optional in the same change, and the approver reads it.
3. **The page and the minus sign.** -2 is priced as 2 and -12 as 12, with and without dates; quantity 0 and an empty quantity go as before. Tested on the page.
4. **The control of two equal prices.** The test adds lines until one stands before the refused one, so it bites every time.
5. **The record** says 0347, reader 254, both rounds and the limits. Still to fill in when the gates end: `@@CONTROLS@@`, `@@GATES@@` and the status.
6. **f4bc2e4c2, a new business.** The UTC day is taken only by the check of a release (`verificationSentinel`), which writes samples and takes them back. A person's save, a changed customer and a refreshed total still take the company's own day. The test installs a first release with such a design.

All 341 controls whose file this difference changes find their text exactly once.

## Build in

- **Hidden later, it is not hidden along.** `apply/declare-role-reads.ts` (`hiddenFields` is taken as ticked) and `placesField` (the hiding stands inside "the field is not there yet"). Two ways: (a) "Price exact" is live and the owner hides "Price" from the technicians afterwards, or from a new role; (b) the rule was taken off, "Price" was hidden, and the rule is set again, so the field is there already. In both the technicians go on reading 0.125 and the 125.00 made of it, and nothing tells the owner. The ruling speaks of the moment the field is made, so this does not block; the owner's meaning is the same. Cure: when a field is hidden, hide its `everyPlaceField` too if there is one, and do the hiding in `placesField` also for a field that is there. One unit test for each way.
- **"Price exact looked up" stays on a page without "Price".** `applyStartingValue`, `evidence`: `offForms` clears forms and lists, not the table of lines on the record's page. Where the owner took "Price" out of that table, "Price exact" is gone too, but its "looked up" column shows the same amount. The new test does not see it: it searches for the exact name of the one field. Roles that may not see the price do not see this column either. Cure: `onlyBeside(authored, wanted, price)` for the two evidence fields of the exact price, and count them in the test.
- **An amount made of the old "Price".** Where "quantity times Price" is live already and the owner then chooses the field with every place, 1,000 washers get 0.125 in "Price exact", "Price" stays empty, and so does the amount; the order's total lacks 125.00 until the formula is changed. The line is named on the bill, so nothing is lost in silence. Say it to the approver: "“Amount” is still made of “Price”; make it of “Price exact”."

---

# Second read: ACCEPT at aedaf1cad4f0119403a0de652a1ca680ee761c92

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
