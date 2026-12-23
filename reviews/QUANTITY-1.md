Verdict: REVISE
266bead2039c6494f4765d5941fe269f85256106

Round 2 (round 1 is reviews/QUANTITY-1.r1.md on the laptop and the commit before this one on this branch). Read: 383ae7ace..266bead20, the merge of 115c8607c against git's own merge, the billing press, 0262. Run in a scratch folder, no database: the account module and the page's own code (`billedQuantities` from its credit part on, `lineCredits`, `linePositionWords`) on facts made by hand and generated.

**In short.** The blocking defect of round 1 is closed at its cause. The merge kept both sides. But the fix added one new sentence to the same note, and followed as written it tells a person to bill goods by hand that are already on an issued bill. That is a double bill of 25.00 in the packet's own example. The fix is one condition and a few words.

## Blocking

**B2. "After a press or a void, bill what is still out by hand" is said where the only void the note names is the void of a CREDIT NOTE.**
`packages/canonical-model/src/taken-billing-words.ts`, `billedMoreThanOutSentence`: `about.before && out !== '0'` adds `BEFORE_BY_HAND` on every way out. The caller in `apps/web/src/line-position.ts` always passes `before: true`.

Example (run on the tip; the first test of `line-account-advice.test.ts` pins this very text). 7 pumps at 5.00 are on INV-1, issued, 35.00. CN-1 gave 10.00 back without a quantity. The line now names a filter; 2 pumps came back. The page says:
> ... an issued one is corrected like this: CN-1 took back 10.00 without saying how many. If it was for these goods, **void it** and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity. **After a press or a void, bill what is still out by hand** ...

- A person voids CN-1 as told. Then they do what comes "after a void": they type a bill for the 5 pumps still out, 25.00.
- INV-1 is untouched and still charges for these 5. With the 2 credited, the customer is charged 25.00 + 25.00 = 50.00 for 5 pumps that cost 25.00.
- Nothing stops it: a typed line names no slip (the record says so), and the warning about typed bills shows only when something is to bill by the button. Here nothing is.
- After CN-1 is voided the page still says "After a press or a void, bill what is still out by hand", now to somebody who has just done a void.
- The same with "Void CN-1 first, and then credit all that came back": there too only the credit is voided. In 40,000 generated pages the by-hand sentence stood on 15,407 notes; on 3,875 of them every bill that is too high was issued and the only void named was that of a credit note.
- "After a press" is wrong for an issued bill as well: a press never takes anything off INV-1.

The sentence is right in two cases only: a DRAFT that the press empties, and the void of the BILL itself.

Smallest right fix:
1. The page already reads `issued` for each bill. Say it for a draft: "The press takes all of it off that draft: bill the 5 still out by hand then." Say it for an issued bill only where the note offers to void the bill, and name the bill: "If you void the bill itself, bill the 5 still out by hand." Where the way out is a credit (`amounts` or `voids` on a bill with credit notes by quantity) and no draft is concerned, say nothing.
2. Never the bare word "void" beside a credit note.
3. Tests: in the first two cases no "by hand" stands on the page, before and after CN-1 is voided; the draft case keeps it; one new case voids INV-1 itself, bills 5 by hand and ends at 25.00. One control that puts the sentence back on every way. The claim "every way the page names ends at what is due" is true only then: today no test follows this sentence.

## Round 1, closed
- **B1.** The credit advice is built from the bills of the item now and of the item before separately (`lineCredits`). My examples now give one note each, under the right name: pumps "credit the 2", filters "5 billed, only 2 still out", without CN-1. "7 billed, but only 5 of them still out" with 3 more out on no bill.
- **No advice adds up to more than came back.** 40,000 generated lines, one to four slips of both items, credits with and without quantity, drafts, with and without the credit button: no number advised above what came back of that item, no credit note beside an item it does not bill, no wrong billed or out figure, no silent case.
- **Credited and kept, and standing amounts,** are still said, under the item before.
- **Billed whole:** `moneyBack`, `lowered`, `apart` are not known, no 0. All other figures agree again with my own model (12,000 orders, 1.9 million figures).
- **Other unit:** no figure, a sentence with a way out, and it is what the press refuses.
- **New and right:** billed goods that came back are now said also when more of the same item went out since; "No more of this line is billed by button until then" is the press's own rule.
- **Controls:** every `original` in all 4,198 code controls occurs exactly once. The three new ones remove what they name.

## The merge of 115c8607c
Both sides are kept. Compared with git's own merge, only conflicts were settled and three places changed by hand, all right: `slip` and `revision` in the page's SQL; `AccountOf.view`, `line_revision` and the sixth argument of `draftedElsewhere` in `line-account-read.ts`; the same view in the test helper. Every production file outside the packet's own is byte-equal to BATCH-261's. The page's own call passes the claims too.

## Other places that read the same count after an item change (older than this packet, not blocking)
1. The press, `docgen-bill.ts` `editedLines`: 7 pumps on INV-1, the line now 10 filters. It takes the pumps' claim off the filters: "Line 1 · Filter changed after it was billed. 35.00 stays billed on INV-1; 3 EA of 10 EA is still to bill". 10 filters are. Words only, and too low; the billing itself goes by slip. Give it to the packet that switches the press.
2. The same press names the pumps that came back "Line 1 · Filter: 7 EA ... billed on INV-1, but 2 of it came back". Bill and quantity are right, the name is not.
3. `line-stock-owed`, the "ordered for" page, the credit button and the invoiced guard go by the slip's own item or hold no quantity: right.

## Small points
1. The record is not updated yet: it says "Review round 1: REVISE, open", "8 of 8" controls (11 now), "Not merged here", and finding 2 as not switched.
2. "until then" after the by-hand sentence points at nothing; put it before.
3. The other-unit note goes on saying "are not billed" after a person billed them by hand, and then still offers to put the line back. The button's warning about typed bills is the only guard there.
4. `readLineAccounts`, `readAccountStock`: still no caller outside tests; say it under "Slice" as well.

## Join (BATCH-261 is 1d16fd43a now, BATCH-262 aa75753d5)
- 261 moved by test-only commits since the merge. With 262 only the shared lists conflict: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`. No page or read file.
- Shard 286 is taken in 262 (460 s of tests); this packet's three files there are 325 s more. Pack again.
- STEPS-1 conflicts in `line-stock-hold.ts` and `block-pairs.ts`. BLOCK-GAPS.md conflicts with GREEN-TAG-1, STEPS-1, BOOKING-EDGES-1 and HAS-NOW-1 as they stand alone.

## Not verified
- Nothing ran on PostgreSQL or in a browser, no typecheck, no control red. The gates in the record are of the first lane, before this fix.
- B2 was followed on paper from the page's real text; I did not issue the typed bill.
- That a person can change a line's item after billing still rests on tests that do it by SQL.
