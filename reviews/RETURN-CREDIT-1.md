Verdict: REVISE
b24f892897bb394887e091be7d584ae101e83b2f

Independent review, round 5 (rounds 1 to 4 are kept as `.r1.md` to `.r4.md`). Range: the packet's own commits since ad7705d38, and by meaning its joins of BATCH-260 up to 6fb46e93d. The placeholders for controls and gates are not counted.

Round 4's example is cured. The same defect is left where goods come back on BOTH bills. **The fix I gave in round 4 was too narrow; the lane built exactly what I wrote.** This time the fix below was measured on random orders against a truth of its own. It is again one place; reading that diff and its test is enough.

## Blocking defect

**When goods of the reduced bill and of another bill come back together, the order page still advises to void a true price reduction, and names no way that gives the customer what is due.** `return-credit-plan.ts:1350-1385`: as soon as one of the goods is on the credit's own bill (`own`), the sentence counts and asks only that bill, although the amount is also taken off the goods of the other one.
- One order line at 5.00, billed whole: CB-1 is 3 for 15.00, CB-2 is 2 for 10.00. CN-1 gave 15.00 on CB-1 as a price reduction, without a quantity. 3 come back (2 of CB-2, 1 of CB-1). By slip it is the same.
- The page: "If it was for these goods, void it and give it again with the quantity 1. If it was only a price reduction, **do the same: nothing else of that line is left to credit**. CAD 15.00 of CN-1 is taken off, and then nothing is left to give back for 1." CB-2 has 10.00 left, and its 2 goods are not mentioned.
- Due: 25.00 (CB-1 was free, and 2 of CB-2). **Every way the page names ends at 15.00**: leaving CN-1, or giving it again as 1 for 15.00 (then "earlier credits took back CAD 10.00 more ... It is taken off", and nothing is drafted).
- What works is not said on the page: 2 for 10.00 by hand on CB-2. It is not refused, and 25.00 are given. The billing press does say it for bills by slip ("Credit 2 of it by quantity ... if that was for these goods, void it first").
- It also happens when the reduction did not fill its bill. CB-1 2 for 10.00, CB-2 3 for 15.00, CN-1 9.00 on CB-1; 1 of CB-1 and 2 of CB-2 back: "credit the 1 by quantity", and a draft of 2 for 6.00. That ends at 16.00 instead of 20.00.
- Reach: the reduction is worth more than the goods of its own bill that came back, and goods of another bill came back too. Billed whole, one large return after a discount is enough, because the newest bill is credited first. In my random orders 1,134 of 5,819 states ended too low (reductions that fill their bill are drawn often on purpose). All were of this kind; goods on one bill only were always right.
- **Fix, tried in my copy: 0 of 5,819 end too low, none too high.**
  - The bills the sentence speaks of: `own ? [own, ...drafted.filter((d) => d !== own && d.full > d.cents)] : drafted`.
  - More than one, or not the credit's own: name them all in "give it again with the quantity 1 on CB-1 and the quantity 2 on CB-2".
  - The price reduction: "credit the 2 on CB-2 by quantity", only the bills with money left. "Do the same" only if none has any.
  - Only the own bill: the words of today.
- **Tests:** the first example billed whole and by slip, read on the page and played to 25.00; the 9.00 case; one control that puts `own` alone back.

## The questions

1. **Not fully cured**, see above. The rest was run again on this commit: 5,000 histories with several drafts and 1,400 of my stricter model (about 27,900 states), whole and by slip. No failure: never more by the button than came back, given + named = due, the rest always named, never stuck.
2. **Merge of duplicates: right.** Without the invoice right a person reads "Something is still open on Order M that you may not see. Ask someone who may see all of it ...": no figure, no word of billed goods, a return or a credit. With it: which order, how much, and to credit it first. One narrow rest: of more than 100 records, those not worked out are judged by the right to the types, not by a withheld amount field; no figure is shown.
3. **The joins with 260: nothing lost found** (by reading).
   - Two are git's own result without a change by hand. In the one made by hand (3ea51a69c) both boxes, `returnCredit` and `orderedOn`, stand in the form, the assistant, the offers and the reading back; both refusal sentences and both cost checks are kept.
   - A cancelled record: the credit button and the billing stop use the same claims, so no row is credited twice.
   - Migration 0261 is byte for byte the file reviewed before. No migration from 0252 to 0260 has a function it restates; no new grant.
   - 260's newer commits (to bbdf07244) change rental billing only. Conflicts with them: three lists of test shards.
4. **GENERAL RULE: kept.** No commit of this round changes a compile check.
5. **The numbers for batch 261.** The join has no git conflict here, so nothing warns: 176 would silently stand below 179.
   - The three constants are the only places in code: `CREDIT_QUANTITY_OPERATION_READER` (`open-item.ts:146`), `DOCGEN_CREDIT_SURFACE_READER` and `DOCGEN_TAKEN_SURFACE_READER` (`document-generation.ts:157` and `:146`). `reader-rungs.ts`, `document-posting-engines.ts`, `projections.ts` and the unit tests use the names.
   - No control, helper or snapshot holds a reader number. In words: `RETURN-CREDIT-1.md` (status, join notes).
   - If the migration number moves too: the file name, 12 controls in `BILL-TAKEN-1.expected-red.json`, two comments in `open-item-capability-executor.ts`, both records. 261 has no 0261 today.
   - **Picks of a query:** none by position. By name `_get`: `docgen-credit.ts:76`, `docgen-taken.ts:199`, and through `press-notes.ts` `readableRecordTypes`. On a booked type as host the bookings right alone is not enough: use `recordReadQuery` / `pinnedRecordReadQuery` there. Run `stored-release-reads.test.ts` after the join.
   - The merge's Confirm keeps both additions in the trial merge (`dueHistory`, `creditsOwed`).
6. **Controls: genuine.** All 5,877 originals I counted occur exactly once. The two new ones and the re-pointed one remove what they name. One control lost a test file from its list for a stated and true reason: there another rule holds the line.

## Join notes that are missing or out of date
- **INVOICE-WORDS-1** (24c500730) already took this packet's e1a45e308, so the note about two migration copies is done. It still lacks this round's sentences and the fix above. **Its surface reader 179 is the number of SERVICE-DUE-1's operation reader 179**, and it must stay above this packet's three when they move. No git conflict tells either.
- **FREIGHT-COST-1** (c691d39ed) moved: its migration is now **0261** and its operation reader **176**, both exactly this packet's numbers. The record still says 0260 and 174. The reader clash has no git conflict. No function is in both migrations. By hand: `plain-refusals.ts`, `surface-composition.ts`, `open-item-capability-executor.ts`.
- **STEPS-1** (521fa103f): operation reader 186, migration still 0260. What the record says of it is right.
- The record's Status says "BUILT (gates green in lane)" while this round's gates are open; say it only when they are.

## Not verified
- No PostgreSQL, no browser, no CI, no control run red. The lane's last gates are open.
- The model's stored rows come from memory; queries, locks and races were only read. No tax, entered units or serial numbers.
- My tried fix was run in the model only; the packet's tests that quote these sentences were not run with it.
