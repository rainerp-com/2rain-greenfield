Verdict: ACCEPT
641c4e07e2df8301321e2f11c4ab1d65cc374ef3

Independent review, round 5, by reading (round 4 is kept as `BILL-TAKEN-1.r4.md`). Range: the packet's six commits after affa2c49d. The sentence functions were run for real on an extracted copy, and the rules of 0243 in a model of my own. No database, no test suite. The record still holds `@@GATES@@`; that is not counted as a defect.

No blocking defect. Both defects of round 4 are cured at their cause, not only for the figures of the review.

## Defect 1 (asked for credit twice): cured
- One function, `amountCreditSentence`, words the way out on the page, in the press note and in the refusal. "N more" appears only when no live credit of the line is without a quantity (`billAdvice`). The database's own refusal of a race no longer asks for a credit.
- Way 1 followed: void CN-1 (a credit without a quantity frees nothing, so its void is never held back), give it again with 2, press: the other 3 are drafted. Way 2 followed: credit the 2 beside it, press: the same. When nothing is left to credit the second part says "do the same", and that works too.
- Several credits, a part already credited by quantity, a person who may not read credit notes, and a credit type without the Quantity: all read right (real output).
- The review asks "How many came back? Leave it empty only for a price reduction."

## Defect 2 (credits voided in turn): cured
- `beside` of a new credit leaves out what any live credit by quantity of the same bill line leaves out. It is written under the lock of the order line, and the void asks under the same lock.
- My model has take, put back, press, issue, credit with and without a quantity, and void of credits and bills in any order. Its truth: for every two live claims, would the later one have been accepted with the credits that live now and what was out then; and the sum. Old rule: broken within one run (twelve steps). New rule: about 9.7 million random histories, 131 million steps, none broken.
- Deadlocks: a void can only be held back by something supplied later than the bill line it credits, so there is no circle. In about 11 million more histories everything could be undone and billed again, but for one dead end that needs a credit whose amount is used up (first note below). About one third of the refused voids would have done no harm; the record says so, and the way out (void the later bill) works.

## 18 places: cured
`changedLineSentence` strips the zeros first. The other places that parse: the page and the credit review get `trim_scale` figures; the press compares with functions that take any length. `decimalUnits` still throws on ten real decimals, but every quantity Customize makes here has nine at most.

## Migration 0243, line by line (its changes this round)
- The two wrappers: without `creditedClaims` facts, plan and digest are byte for byte 0241's; with it `earlierMinor` joins the digest that is confirmed. All four functions are revoked from PUBLIC and both runtime roles after they are made, in the same transaction.
- `open_item_credited_claims`: row security on and forced, no policy, no grant, append and close only, as its neighbours.
- `stock_line_out`: EXECUTE to the runtime role only, tenant and environment from the trusted context, company from the server; it returns a sum and writes nothing. The page now calls it too, after the person's right to read the bills was asked. `open_item_supplied_by_key_prefix` is dropped and made again with its one EXECUTE.

## Not blocking
1. **A dead end, loud, hard to reach.** 7 billed 35.00, 2 back, credited as 2 for the whole 35.00 (the page's "do the same" leads there). 3 more taken and drafted. Now one of the 3 and one more of the 7 come back. Credit 1 more: "Only 0.00 left". Void the credit: refused, more was drafted since. Issue that draft: refused, some of it came back. Press: refused, the old bill is not settled, and the draft line stays. Removing the draft or the line does not help. Only putting back all of the 3 does. Fix: a press that is refused still takes off a draft line whose own goods came back; it cannot be issued anyway. Test: these steps, then void credit, void bill, press.
2. The void's refusal says "while it is still a draft, issue it and then void it". When that draft was removed there is nothing to issue; the button must be pressed first. Say it, or let a claim on a removed draft not count.
3. Nothing of the amount left, but every credit names a quantity: the advice is still "Credit 1 more of it by quantity". `creditable` is asked only beside a credit without a quantity. The credit is refused loudly.
4. The credit review can state a wrong figure: 7 billed 35.00, 10.00 given back before as a price reduction, now all 7 for 20.00: "7 of 7 was billed at CAD 25.00". It was billed at 35.00; 25.00 is what is left. Use the words "is the last of it, with ... left" whenever an earlier credit took money.
5. The walk accepts ANY refused void when goods are back and another claim lives (`carefully`), and no other test voids a credit beside an older bill. A rule that refuses too much would stay green. One test: bill A, bill B, goods of A back, credit, void: accepted.
6. No control for "number and amount of a credit only for who may read it", and the test takes away the right to the credit, not to its lines (claim 13 says both).
7. The page is silent when goods of a billed slip are back, nothing is credited, and as much was taken since: billed 7 is not above 8 out. The press says it. (As before this round.)
8. The record's "Left" still lists "Credit part of a bill" as undone.

## Controls
All 45 entries, and the 137 entries of every evidence file that point at files changed this round: each `original` occurs exactly once. The five new ones remove what they name. `taken-credits-voided-in-turn` brings back exactly round 4's fault; `taken-credit-not-over-quantity` changes the one figure that both checks ask. The three shorter lists of the last commits only name further tests, or drop one that no longer goes red.

## What must stand where @@GATES@@ is
Until then "gates green in lane" is not yet true. With real counts and times:
- typecheck, the production build (`tsconfig.build.json`, ordered by the ruling), eslint, prettier, `regen-shared --check`, `expected-red validate`, the written snapshot.
- PostgreSQL: `bill-taken`, `taken-claims`, `bill-taken-drafts`, `bill-taken-credits`, `bill-taken-credits-walk` (its steps, pairs, refusals and volume), the credit files of 0241, `docgen-bill`, `docgen-raise`, `time-billing`, `line-stock*`, `owner-clicks-distribution`.
- Unit, compiler, integration, web, architecture.
- Red and restored: the five new controls and `taken-credit-frees-its-quantity`, `-without-quantity`, `taken-voided-credit-counts-again`, `taken-credit-void-after-billing`; which older controls on the changed files ran, and which wait for GitHub.

## Join notes for BATCH-259 (read at BATCH-258 73b99c129, RETURN-CREDIT-1 8f4e257c0, INVOICE-WORDS-1 cf3daa0d2, MERGE-RECORDS-1 03a1ea1c7, BILL-LINES-STAGE-1 c3f22e7f7)
**Merges without a word, and is wrong:**
- **RETURN-CREDIT-1 counts by order line, newest invoice first; this packet counts by slip.** 7 on CB-1 (slip 1), 3 on CB-2 (slip 2), 2 of slip 1 back: its button drafts the 2 on CB-2. CB-1 stays 2 too high here, CB-2 reads "credited but still out", and the right credit is then refused ("only 0 came back"). For a line with claims `returnedCredits`, `backOf` and `returnedQuantityProblem` must work per claim: its quantity, less its credits, less what ITS slip has out.
- **Same packet, goods sent again** (`outAgain`): it offers no credit because the customer has them on the same bill. Here they are on a new slip, and nothing more of the line is billed until the first bill is credited. With claims, `outAgain` must not count.
- **Surface reader 156 is too low.** 258 holds 157, 161 and 162; INVOICE-WORDS-1 also uses 156 and RETURN-CREDIT-1 157. Give each its own number, 163 or higher. Operation 156 is taken (loud); operations go to 160.
- **INVOICE-WORDS-1:** `replaces: replaced(line.record_id)` and `stale.get(lineId)` merge cleanly, but `stale` is kept by slip line here. Pass `unit?.id ?? line.record_id`, or a person's corrected words are lost at the next press. Its `bill.lines.words` and this packet's `describeFieldId` can both write one field: choose one.
- **BILL-LINES-STAGE-1:** `covered.add(lineId)` in the new `stop?.ended` branch must be `unitId`. `unbilled-lines-read.ts` answers "withheld" for this source, and `withLineInvoice`'s taken branch must pass the stages.
- **RETURN-PART-2 (in 258):** `billedLines` also finds taken lines, so "Nothing was credited: credit the customer separately" would stand beside a live credit. Leave taken lines to this packet's words. "Not sent again" must come off `left` in `editedLines`.
- **MERGE-RECORDS-1:** `unbilledLines` in `record-merge-owed.ts` reads `lines.amountFieldId`, which a taken button has not (the type check stops it). Finished means: every slip line with goods out has an issued claim; what was credited and is still out counts as finished.

**By hand:**
- **Migration:** a number after 0253, and after MERGE-RECORDS-1's 0254 and 0255 if they come first. It must follow 0251, which wraps the same `open_item_post_facts` and `open_item_post_plan`; the new names do not meet. None of the five branches replaces `open_item_mark_supplied`, `open_item_supply_lines` or the prefix reader. 12 controls and the record name the file. Write the snapshot again.
- **`open-item-capability-executor.ts`:** two places. Keep `frees` beside `creditedGoods`; taking 258's side drops the sentence about billed lines from every line credit.
- **`line-stock-position-read.ts`, `line-position.ts`, `line-stock.ts`:** both sides of each. 258 gives `billed` as a text, this packet as an object with `credit`.
- **One sentence:** `creditWithoutQuantityWords` (RETURN-CREDIT-1) goes; it calls `amountCreditSentence`, which also knows several credits and "nothing left". Its "Quantity back" becomes `credits.quantityFieldId`, and `returnCreditTerms` admits taken lines.
- **Counts:** `CLASSIFIED` is a sum (this packet adds 12), and so is the table list. Shards 252 and 253 are full in 258: the walk (130 s) and `bill-taken-credits` (90 s) need places.

## Not verified
Nothing ran on PostgreSQL or in a browser. The red and restored runs, the two-at-once answers and all times are the lane's. Note 1 is found in my model and read in the press and the SQL, not clicked. Lock order is read, not raced. A credit already used on its invoice must be taken off before the void; I did not follow that step. The join notes come from trial merges, one branch at a time.
