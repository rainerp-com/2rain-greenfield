Verdict: REVISE
affa2c49d74f2cc83b0074f88224ee57e59d4adc

Independent review, round 4, by reading (round 3 is kept as `BILL-TAKEN-1.r3.md`). Range: the packet's own commits after dd8bdb246, and what merge 13672acc4 resolved by hand. BATCH-256's own content was not reviewed again. Small scripts ran the packet's real sentence functions and my own model of the claim rules on an extracted copy; no database, no test suite. No closing record had been pushed when this was written.

Both findings of round 3 are closed at their cause for the ordinary story: 7 billed, 2 back, 2 credited by quantity, the other 3 are billed 15.00, the 2 only when sent again. Two defects remain in the credit part. Both are small to repair.

## Blocking defects

**1. After a credit without a quantity, the program tells the person to credit the same goods a second time.**
`billAdvice` (`taken-billing-words.ts`), used by the press note and the refusal in `docgen-bill.ts`; the page's `billedMoreThanOutSentence` says the same in other words.
- Order of 10 at 5.00, 7 billed 35.00, 2 come back. Somebody issues the credit note for them, 10.00, and leaves Quantity blank. It is optional, so this is the likely slip.
- Every press then says (real output): "7 EA taken on O/1 is billed on CB-1, but 2 of it came back. **Credit 2 more of it by quantity**, or void the credit first, then the bill to correct it. CB-1: a credit note takes back an amount of its bill without a quantity, so everything billed there still counts as billed."
- The person does what it says: 2 more, 10.00. It is accepted (20.00 of 35.00). The bill now stands at 15.00 for 5 goods worth 25.00. The customer has 10.00 too much, the rule is satisfied, and the next press bills the other 3 without a word. A smaller amount is no way out: a credit line needs an amount above zero.
- The review of the second credit does list the first one ("Credits already taken off this invoice", or "not used on any invoice"), but nobody reads there that it was for these goods, and the program itself asked for "2 more".
- When the blank credit took the whole 35.00, the advice cannot be followed at all: nothing is left to credit.
- RETURN-CREDIT-1 reads the same case the other way: a credit without a quantity stands for as many as its amount pays for. After the join one page would say "nothing left to credit" and "credit 2 more".
- The packet's own test asks for this sentence (`bill-taken-credits.test.ts`, "a credit without a quantity frees nothing"), then does the other thing: it voids the credit and gives it again with its quantity.

Fix: when a live credit of that line has no quantity, the first way out is that credit: "CN-1 took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was for something else, credit 2 by quantity." The same on the page, in the press note and in the refusal; the number only for a person who may read credit notes. "2 more" stays right only when every live credit names a quantity. Better still, the review of a credit on a taken line without a quantity asks "how many came back?" there and then.
Tests: 10.00 and 35.00 without a quantity, on page, note and refusal. One control that brings "more" back.

**2. A credit can still be voided after its goods were billed elsewhere, by way of a second credit.**
`open_item_mark_supplied` (0243): `beside` stores the claims that were live when THIS credit was issued. A second credit note of the same bill line therefore counts everything the first one made possible as if it had been there anyway.
- 7 billed 35.00, 2 back, CN-1 takes back 2. The other 3 are taken and billed 15.00 (possible only because of CN-1). 50.00 less 10.00 is 40.00 for 8 goods: right.
- CN-1 has a wrong date or text. Voiding it is refused, as it should be. So the person issues CN-2 for the same 2, 10.00, accepted because 5 of 7 are left. CN-1 can now be voided: right, CN-2 stands in its place.
- CN-2 is voided too. The check looks for a claim that is not in CN-2's `beside`; the 3 are in it. Accepted. Both bills stand whole: 50.00 billed for 8 goods worth 40.00.
Rule 6 ("the void is refused when something of the origin line was supplied after the credit and would not have been without it"), claim 11 and the ruling ("refused if the goods were billed elsewhere meanwhile", "never more live claims than goods out") are broken. The order page shows "10 billed, only 8 out" afterwards; at the void nobody is told, and the refusal that protects the first credit is gone.
My model of the rules finds this in random histories within seconds; every counterexample needs a second credit. The lane's walk cannot see it: `taken-credit-model.ts` carries the code's own rule (`before: m.claims.length`), and its test that no more is claimed than is out runs only after a press.

Fix: a new credit leaves out of `beside` what is missing from the `beside` of another live credit of the same claimed line. With that rule 10 million random histories of my model show no case. Its cost: a void is now and then refused that would have been harmless; voiding the later bill first solves it.
Tests: the five steps above. In the lane's model the rule must come from the facts: for every two live claims, would the later one have been accepted with the credits that are live NOW and what was out THEN? One control.

## Findings of round 3
- **Currency:** closed. One list (`takenLineTotals`, `comparedAmounts`) for form, assistant, import, handed-over change, approver, page, Confirm and press; only a retired field and the price itself are left out. An amount fixed to CAD is compared on a CAD order and named as not compared on a USD order; it may be named as the total; an amount with its own stored currency is read from the line or the record on both sides. A line that is not from stock no longer states an amount of another currency as its own. Hidden cells stay hidden, the currency cells too. The control removes just this.
- **Credits:** in the database a credit frees exactly its quantity, never more than was billed, over all its lines and earlier credits, checked at the review and again under the order line's lock. Zero and negative are refused. It gets no claim row. A blank quantity is stored as such and frees nothing.
- **`htb-time-without-the-right`:** the nine entries equal batch 255's.
- **Merge 13672acc4:** hand work is numbers, one import line, and the record's and lines' names passed to `oneSentenceEach`. Right.

## Migration 0243, line by line
No table grant; the new table has forced row security, one row per credit line, append and close only. Every new internal function has a fixed search_path and is revoked. The two wrapped functions of 0241 give the same bytes when the credit declares no quantity; with it, the freed quantities are in the digest that is confirmed. Two credits, or a credit and a press, wait for each other at the order line. A bill with a live credit cannot be voided. `open_item_supplied_by_key_prefix` is dropped and made again with its one EXECUTE.

## Not blocking, one line each
- The refusal at a void says "Void that bill, or take the line off its draft, and then void this credit." The second way does not work: a removed draft line keeps its claim until the next press, and that press drafts it again. Say "issue it and void it", or let a claim on a removed line not count.
- A credit by quantity for goods that did NOT come back (2 of 7, all 7 still out): no button ever bills those 2 again, and neither the credit's review nor the page says that they are still with the customer. After an edit the words are then untrue: "5 EA of 10 EA is still to bill, once it is taken", while only 3 can be taken. Say at the review "2 of them have not come back", and take credited goods that are still out off `left`.
- Cents: 3 billed 10.00, credited one at a time, is suggested as 3.33 three times; 9.99 goes back and 0.01 stays billed for nothing, without a word, while the right last part, 3.34, is remarked on. Only with prices or quantities finer than a cent or a unit. The last part should be compared with what is left (RETURN-CREDIT-1 already counts so).
- A credit note published before this packet cannot get the Quantity later; it can only be made again. Say so in the record.
- "Not compared" is right for a USD order with an amount fixed to CAD, but appears at each press; acceptable, since converting is not allowed.
- The record still shows round 2's gates and "35/35"; the five new controls and this round's runs are missing from it.

## Controls
- 5,387 `original` texts of the evidence folder checked at the tip: each occurs exactly once (18 in workflow and document files were not in my copy). The new ones remove what they name: `taken-fixed-currency-compared`, `taken-credit-frees-its-quantity`, `-without-quantity`, `taken-voided-credit-counts-again`, `taken-credit-void-after-billing` (the last covers one credit only, see defect 2).
- The three older ones with a further kill are fair: they silence the whole sentence about totals, so the new currency case must go red with them; claim and mutation are unchanged. `b255-draft-total-told` and `s3b-void-release` follow moved text with the same mutation; `taken-returned-then-shipped-again` still removes all of rule 3.
- Without a control: "never more than was billed, by quantity". It is checked twice, in the plan and at the mark; one control must remove both.

## Join notes for BATCH-258 (seen at 713a36014)
- **Migration:** 0243 is taken there; this one becomes 0252 or later, and must come AFTER 0251, which renames and wraps the same `open_item_post_facts` and `open_item_post_plan`. In that order both wrap cleanly (names `..._base_...` and `..._credit_...` do not meet). Nothing there replaces `open_item_mark_supplied`, `open_item_supply_lines` or the prefix reader. `taken-claims.test.ts` and ten controls name the file.
- **Readers:** operation 156 is taken (`LINE_STOCK_RETURN_CHOICE_OPERATION_READER`), which fails loudly. **Surface 156 merges without a word and is too low**: 157 and 161 exist there, so an older runtime would accept the release. Both take 162 or higher. Shards 252 and 253 are taken; `CLASSIFIED` and the table count are sums, never one side.
- **Text conflicts:** 16 files. By hand: `open-item-capability-executor.ts` (keep `frees` in the review; `#creditWarnings` no longer says that credited lines stay billed, so taking 258's side drops that sentence for EVERY line credit; and `#void` releases after the locks for a credit, before them otherwise), `linked-document-draft.ts` and `open-item-role.ts` (three kinds of credit; a saved one must be read back as itself), `line-stock-position-read.ts`, `line-position.ts`.
- **RETURN-CREDIT-1:** one Quantity per credit line: `returnCreditMembers` must name `credits.quantityFieldId` and add no "Quantity back"; `returnCreditTerms` must admit `taken` lines. Its press then writes the credit that frees here. Settle one meaning of a credit without a quantity (defect 1). Its refusal "more than came back" makes the credit for goods still out impossible where it is in use.
- **RETURN-PART-2:** its page text "Nothing was credited: credit the customer separately" is untrue once a credit is live; this packet's sentence replaces it on taken lines. "Not sent again" must come off `left` in `editedLines`.
- **LOT-SERIAL-2:** one claim, one bill line and so one credit line per number, always quantity 1; `takenDescription` must add the number or nobody can credit the right one.
- **INVOICE-WORDS-1:** pass `suppliedClaims` for taken rows as for the four other suppliers, or corrected words count as a changed claim; `takenDescription` is the one function that words the line. Ten files conflict.
- **MARK-SENT-1:** nothing shared but `open-item.ts`. A credit note is a document for a customer and is marked too.
- **GENERATE-POOL-1:** the page reads the order itself (`hostRow`) only through the gateway and holds no client; the press uses its own client inside. Add this press, its page and the issue and void of a credit to `pool-of-one`.
- **MERGE-RECORDS-1:** finished means every slip line with goods out has an issued claim; count a claim less its credits, and a credited quantity that is still out as finished. A live credit or an open draft credit blocks like a live bill.

## Not verified
Nothing ran on PostgreSQL or in a browser; the red and restored runs, times and pairs at once are the lane's own. Defect 1's sentences are real output; that the second credit is accepted, and the five steps of defect 2, are read from the SQL and run in my own model of it. Lock order between a press and a credit is read, not raced. The unit files do not start in my copy (a font package is missing).
