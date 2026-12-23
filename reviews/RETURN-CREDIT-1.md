Verdict: REVISE
ad7705d3837a4f829f3762acdd86acb8286021dc

Independent review, round 4 (rounds 1 to 3 are kept as `.r1.md`, `.r2.md`, `.r3.md`). Range: the packet's own commits since e5c94825b, and by meaning its joins of BATCH-260 (the hand-made one is f34dde289). The three placeholders in the record are not counted. The branch moved to 3ea51a69c while I read (PART-FOR-JOB-1 and TOTALS-SHOWN-1 joined). The files with this packet's credit, press and merge rules are unchanged there, so the defect stands there too.

Round 3's defect is cured. One wrong sentence is left. It is one condition; the check of that diff and its test is enough, no new full round is needed.

## Blocking defect

**The order page tells a person to void a true price reduction, although the goods that came back are on another bill that still has money left.** `return-credit-plan.ts:1363-1371`: "something is left to credit" is asked of the bill the AMOUNT stands on (`line.lineId === c.invoiceLineId`), not of the bills the GOODS are on.
- CB-1 is 2 for 10.00, CB-2 is 3 for 15.00, one order line. CN-1 gave 10.00 on CB-1 as a price reduction, without a quantity. 2 of CB-2 come back.
- The page says: "If it was for these goods, void it and give it again with the quantity 2 on CB-2. If it was only a price reduction, **do the same: nothing else of that line is left to credit**." That is untrue: CB-2 has 15.00 left.
- Followed to the end: CN-1 void, 2 for 10.00 on CB-2. The customer has **10.00 instead of 20.00**, and the page says only "2 of 2 that came back are on a credit note already".
- With 9.00 instead of 10.00 on CB-1 the same page gives the right way: "credit the 2 by quantity". The billing press gives the right way for 10.00 too ("Credit 2 of it by quantity ... if that was for these goods, void it first"), so page and press contradict each other. The right way works: 2 for 10.00 by hand is not refused, 20.00 in all.
- Reach: an amount that used up its whole bill line, a true price reduction, and goods of another bill of that line. Uncommon, but nothing refuses it or names it afterwards.
- The condition is older than this round (it stands so at 676f06a0e). I missed it in round 3. The new words "on CB-2" make it plain.
- **Fix:** when the goods are not on the credit's own bill (`own` is undefined), ask the drafted lines: `own ? line.lineId === c.invoiceLineId : drafted.some((d) => d.lineId === line.lineId)`. Tried in my copy: the wrong sentence was shown in 1,483 of 8,000 random states (one amount in three made to fill its bill on purpose), and in none with the fix. The case where the goods' own bill is used up keeps its words.
- **Tests:** the figures above, by slip, read on the page; the 9.00 case beside it; one control that puts the old condition back.

## The questions

1. **One lowered draft at a time: holds.** My own model: one to three bills, whole and by slip, button drafts and drafts by hand, issued in any order, removed, voided, odd cents.
   - Round 3's failing walk again: 36,000 histories; every one that ended short had the rest named (before: 21 were not).
   - A stricter model of my own: about 12,000 histories and 219,000 states, given + named = due in each without an open draft, within the cent of a void.
   - It cannot be stuck: while a line is held there is an open draft, and it is named. Who may not read credits reads "An open draft credit for these goods exists already."
2. **Ways out: not all.** The defect above. The rest works: about 180 sentences of the kind "Void CN-2 first, then CN-1" were played in the order named, and all ended at the right sum; "Credit N by quantity" is not said where that bill has nothing left; "less X" is never as much as the goods or more.
3. **Merge of duplicates: right.** It uses the button's own plan. The credit owed stands among the effects before Confirm, and Confirm works it out again, so goods that come back meanwhile are shown first. Amounts only with the invoice right, order names only if the order can be opened. Telling instead of refusing is justified: a refusal could never be cleared for some designs.
   - To decide, not a defect: who may not read invoices still learns THAT billed goods came back on an order, without a figure. The packet tests this on purpose.
4. **Join with 260: nothing lost on either side** (by reading). `covered.add(unitId)`; a changed quantity still out counts as moved; `stop` stands after the taken units; `sources()`, `billedNow` and `asDrafted` know slips and compare with what is out now; ticked stages and the total both reach the TAKEN button; `neverCancelled` is in `gateOf` for both kinds; a credit draft counts as a writer for stored totals; ONE-DOOR-1 is untouched.
5. **Migration, readers, controls: right.** The file is byte for byte the one reviewed before; no migration from 0252 to 0259 changes a function it restates or wraps; no new grant. Readers 174 to 176 stand above everything on that tip. Of 5,827 originals 5,826 occur exactly once (the last is in a document I did not extract). The new controls remove what they name, by reading.
6. **GENERAL RULE: kept.** The new refusals concern only what is new in this packet (billing what was taken, the credit button, the credit's quantity field). The one check on a total runs for the change being saved only.

## Not blocking
1. The page can name a bill with nothing left, and all goods for each amount. CB-1 1, CB-2 2, CB-3 2 at 10.00; CN-1 10.00 on CB-1, CN-2 20.00 on CB-2; 2 of CB-3 and 1 of CB-2 back: "void CN-1 and give it again with the quantity 2 on CB-3 and the quantity 1 on CB-2". CB-2 is refused, loudly.
2. The billing press does not mention an amount on another bill that is used in part. CB-1 2, CB-2 2, CB-3 4 at 10.00; CN-1 20.00 on CB-3; CN-2 2 for 10.00 on CB-1; 1 of CB-2 back: "Credit 1 of it by quantity", though 10.00 of CN-1 is open. The review of that credit says it before the yes.
3. If somebody changes the invoice of a draft credit and leaves its lines, the press may say only "Nothing is drafted" without naming the draft (`held` reads the line's invoice, the names come from the header's). By reading; nothing wrong in money.
4. The comment of `LaterReturns` in `apps/web/src/record-merge.ts` now stands above `CreditOwed`.

## Join notes the record lacks
**The tip of 260 (84079231a): done at 3ea51a69c.** Migration 0261, readers 176 (operation), 177 and 178 (surface), above both families. I checked the numbers and that the money files are the same, not the other conflicts resolved there. The record still says 0260.

**INVOICE-WORDS-1** (stands on the old b30e1ad74)
- Git leaves two copies of the migration, `0255_` and the new one. Keep only the new one. Its reader goes above this packet's.
- Keep both wordings for lines taken off a draft: this packet's "Removed ... taken on <slip>" and its quoted words. Take over this round's sentences and their fix.

**FREIGHT-COST-1.** Its migration is 0260 and its operation reader 174: both clash without a git conflict. From the file list I saw no function in common; compare the SQL bodies.

**SERVICE-DUE-1.** Its operation reader is 179.
- If this packet joins later, its operation reader 176 must go above 179.
- Both add to the merge preview (`dueHistory` there, the credits owed here). After the automatic merge, check that Confirm still compares both.

**READ-RIGHT-1.** No conflict of meaning seen. The drafts read by the type's own `_get`; on a booked type that is not enough, so use its shared read rule there. Run the rights tests again.

**STEPS-1 (261), silent**
- A step accepts every billing button that does not bill time, so "Bill what was taken" becomes a step without anybody deciding it. "Make the slip, then bill what was taken" can never bill that slip: the step makes a Ready slip, which has taken nothing. Refuse it in words when it is designed, or bill only slips confirmed before, with a test.
- The credit button falls into the refusal about clocked time; the words are untrue for it.
- The press takes its locks in its own order (button key, then order lines). Inside a step they must follow the steps' one order, and the rights must not be asked on a second connection. Its migration 0260 clashes too.

## Not verified
- Nothing ran on PostgreSQL or in a browser. No control was run red, no CI result was read. The lane's last gates are open.
- "Cancel and Bill lines at the same moment" and the whole purchase-to-credit journey are the record's claims only.
- A live release recorded before this packet was not replayed (question 6 is by reading).
- The stored rows in my model come from memory, so the queries were only read. No tax, entered units or serial numbers in it.
