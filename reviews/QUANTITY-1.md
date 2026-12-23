Verdict: REVISE
383ae7ace4ea2c6c7f428619f462e4e365220f7a

Round 1. Read: the seven own commits (a8a5228a1..383ae7ace), 0262, the billing press, the credit rules. Run in a scratch folder, no database: the account module against my own model; the old and the new page code (the arithmetic of `billedQuantities` cut out of both trees, then `linePositionWords`) on the same facts.

**In short.** The figures are right. No amount, price, tax, posting, lock, grant or migration changes. One switched sentence is wrong: when a line changed its item after billing, the order's page now gives the same credit instruction twice, once for an item that was never billed. The old page gave it once.

## Blocking

**B1. The page tells a person to credit the same goods twice, the second time under the wrong item.**
`packages/postgres-provider/src/line-stock-position-read.ts` 568-617 (`credits` is kept per line, for all its claims) and 648-660; `apps/web/src/line-position.ts` 184-222.
The packet splits the FIGURES of a line into "the item it names now" and "the item it named before" (`apart`), but the CREDIT ADVICE beside them is still one per line. The new `apart` sentence prints it, and then the old branch prints it again under the item of today.

Example (run on both versions). 7 pumps at 5.00 are taken and billed on INV-1 (35.00). CN-1 gives 10.00 back without a quantity. The line is changed to name a filter; no filter was ever taken or billed. 2 pumps come back.
- Old page, once: "Line 1 · Filter: 7 EA billed by button, but only 0 EA still out ... credit the 2 by quantity." (wrong figures, one instruction)
- New page, two notes:
  - "Line 1 · the item it named before: 7 billed by button, but only 5 still out ... CN-1 took back 10.00 ... If it was only a price reduction, credit the 2 by quantity."
  - "Line 1 · Filter: CN-1 took back 10.00 ... void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity."
- Whoever does both from one reading credits 4 pumps where 2 came back: 10.00 too much. The database does not stop it: its limit is what was billed (4 of 7), not what came back. The page is right again only when it is opened anew after the first credit.
- With the credit button on the page it is the same: "Void CN-1 first, and then credit all that came back" stands there twice, once for "Filter".

Second form. The same, and 5 filters were also taken and billed on INV-2, of which 3 came back. The new page says of the filters "5 billed, but only 2 still out ... CN-1 took back 10.00 ... credit the 2 by quantity". CN-1 is not on INV-2, and 3 filters came back, not 2. (The old page added both items up and also said 2, once.)

Same cause, same place: `apart.out` counts all goods of the item before, also those on no bill, while `apart.billed` counts only billed ones. 7 pumps billed, 3 more pumps out and unbilled, the line changes, 2 of the billed ones come back: "7 billed by button, but only 8 still out, because goods came back." That is no true sentence. In my generated histories this was about a third of all cases where the sentence is shown (190 of 531).

Smallest right fix:
1. Keep `credits` per line AND per "slip of the item now / of the item before" (the claim's `slip` and the slip's item are both at hand). Give the item-before part to `apart`; its sentence uses only that, the line's own sentences only the other. What is still said today must stay said, under the right name: "was credited but has not come back" and a standing amount, also when `apart.billed` is 0 and `apart` is left out today.
2. For the sentence take `out` only of those slips that a live bill charges for (or say `overBilled`: "2 of the 7 billed came back").
3. Tests: the three examples above through `lineStockPositionRead` and `linePositionWords`; each credit note is named once, and never beside an item it does not bill. One expected-red control: the item-before part gets the whole line's credits again.

## What I checked and found right
- **The account.** Own model that follows each quarter unit by itself: 18,000 orders, about 3.3 million figures: take, part and whole return, exchange, bills in parts, billed whole, credit with and without a quantity, void of bill and credit in either order, cancel, more taken than asked, fractions, item change, two units. No difference.
- **Old page against new.** "Billed by button" changes only when a live bill stands on goods of an item the line named before. Finding 1 is true: the old page was wrong there.
- **The warning about typed bills** is lost only where goods were credited and kept (nothing to bill), and is new where one bill hid goods that are to bill. Both right.
- **A credit without a quantity** settles no goods anywhere.
- **Hidden figures.** Both bill columns and `apart` come only after the right to read every bill type; without it there is no column. Billed whole shows "Whole line" and "—", never 0.
- **Locks.** The billing press, Take, Put back and credit code are unchanged, so two bills pressed at once are as safe as before. The new read locks nothing and no writer uses it.
- **Old controls.** All control files of the tip compared with the base: every `original` in a touched file still occurs exactly once; none lost or re-pointed. The moved walk is the same text. Only the page's own sum was deleted, and nothing else used it.
- **The packet's eight controls** each remove the rule they name.

## Do the comparisons compare?
- `line-account.test.ts`: yes, because of the plain model (`told`). Page against account alone no longer proves anything for `billed` and `toBill`: since the switch both sides call `lineAccounts`. `kept` still has two sources. The old figures were really compared at b85139fe4, before the switch.
- `orderDifferences` proves the wiring only: both sides use `lineStockPosition` and `stillToOrder`, and for an item not kept in stock `owed` is compared with itself. Claim 5 should say so.
- Never compared on PostgreSQL: goods "not sent again", fractions, a line with bills of two items (that is where B1 is).

## Small points (not blocking)
1. `moneyBack` is `0n` and `apart.billed` is `'0'` on a line billed whole, although neither is known (`readLineAccounts` gives such a bill `credits: []`). Claim 1 says "never 0". No page reads them yet; correct it before FACTS-1 does. `issued: false` is made up there too.
2. An item not kept in stock has `toTake` 0 with 10 asked, as if known; a line without a quantity has `asked` 0.
3. A line changed to BOX after 6 EA were taken shows "Still to bill by button: 6" with unit "—", and the button refuses it. The record names this only for "still owed".
4. `readLineAccounts`, `readAccountStock` and `accountsToOrder` have no caller outside tests. The record says it for the last one only.
5. One reader is switched, not four. The reasons in the record hold where I looked (`line-stock-owed`, the invoiced guard, `ordered-for-facts`).
6. A typed line can still bill the same goods again; said openly, not new.

## Join (after batches 261 and 262)
- **Not in the record:** in BATCH-261 (b6ec2c682) `draftedElsewhere` needs a sixth argument, `suppliedClaims(view, rows)`. `line-account-read.ts` calls it with five and merges WITHOUT a conflict: typecheck fails, and under tsx every read with a draft bill throws. Add a `view` to `AccountOf` and return `line_revision` with the claims.
- `line-stock-position-read.ts`: one line of SQL in conflict; keep `slip` and `revision`, as the record says.
- BATCH-261 has a PostgreSQL shard 281 already: take the next free number, also in the first line of both test files.
- Other conflicts with 261 are shared lists and RETURN-CREDIT-1's own files. STEPS-1 and GREEN-TAG-1 also change `BLOCK-GAPS.md`; STEPS-1's change in `line-stock-hold.ts` is elsewhere in the file. There was no BATCH-262 branch yet.

## Not verified
- Nothing ran on PostgreSQL or in a browser; no control was run red. The record itself says that the last gates still run and that `owner-clicks-distribution` failed once.
- B1 was run on the page's own code with facts built by hand, not through the database. I read, and did not run, that 0262 accepts the second credit. That a person can change a line's item after billing rests on the packet's own test and on the words the press and the page have for it.
- The "20,000 histories by hand" of claim 5.
