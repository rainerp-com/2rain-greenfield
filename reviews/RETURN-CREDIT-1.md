Verdict: ACCEPT
2d18ed5a1e92892e85bd49b8eb1afdf0e99c2c1e

Independent review, round 6 (rounds 1 to 5 are kept as `.r1.md` to `.r5.md`). Range: the one commit 2d18ed5a1 (f273696dc before it is a note). No blocking defect. The lane's last gates and the record are still open; this accepts the code of this commit.

## The questions

1. **The fix is better than mine.** It names every bill the amount is taken off, and advises voiding only where none has money left. It also names goods the amount will be taken off in the NEXT step, once its own bill has given its last money. My model followed the page word for word to the end, against a truth of its own (per bill: the reduction plus what its returned goods were billed at, never more than it billed):
   - My 5,819 states again: all right (before the fix 1,134 were too low).
   - Orders of one to four bills, one reduction, all goods back at once: 4,000 histories, and 1,800 more in which 672 had a void bill: all right.
   - Two reductions: 1 of 4,000 too low (note 2).
   - Goods back in stages, some with a button draft left open in between (57 times) or a second reduction: 30 of 7,600 too low (note 1).
   - In none of these 17,400 histories was too much given, and no credit was advised that would be refused.
   - The other reading, "it was for these goods": 5,692 orders, voided and given again with the quantities named: all end at what the goods were billed at.
   - Several drafts issued in any order, and my stricter model (about 19,900 states): no failure, as before.
2. **Readable, and only for who may read it.** "... give it again with the quantity 1 on CB-1 and the quantity 5 on CB-2. If it was only a price reduction, credit the 5 on CB-2 by quantity." The credit's own bill comes first; where only that bill is concerned, the words are the old ones. The sentence still needs the right to the invoice, its lines and that credit type; otherwise the plain words stand there, without a number.
3. **The generated test holds a truth of its own**: reduction plus returned goods per bill, at most what was billed, computed without the packet's code. It reads the sentence as a person would, and fails if a refused credit is advised. Two limits: one reduction, and all goods back at once; and it calls `goodsOfAmount` and the sentence directly, so how the page puts them together is proven by the PostgreSQL tests only (whole and by slip, played to the end).
   **Controls genuine:** the re-pointed one asks the wrong bill again, the two new ones take out the other bill and the next step. Each original occurs exactly once (5,879 counted in all).
4. **Anything else in the commit:** the shard lists in `ci.yml` are only in another order (same numbers, none twice); two time estimates of tests. No migration, right, compile check or reader is touched.

## Not blocking, for the follow-ups
1. **After the page's advice was followed, a LATER return on another bill gets no way out.** CB-1 3 for 15.00, CB-2 2 for 10.00, CN-1 12.00 on CB-1 as a price reduction. 1 of CB-1 comes back and is credited as told, for the last 3.00. Later 2 of CB-2 come back. The page says "CAD 10.00 of CN-1 is taken off, and then nothing is left to give back for 2", without the two readings, because CN-1 counts as used. 25.00 would be due; 15.00 are given until a person acts.
   - Why it does not block: nothing untrue is said and nobody is told to void. The page names the credit and the amount that is taken off. By slip the billing press names the way ("Credit 2 of it by quantity"); it is not refused and ends at 25.00. That a used amount loses its way out is this packet's accepted rule (claim 4).
   - Cheap cure later: where a used amount is still taken off goods of another bill, add "If CN-1 was only a price reduction, credit the 2 on CB-2 by quantity."
2. The same with two reductions on two bills, billed whole: CB-1 2 for 18.00, CB-2 3 for 27.00, CB-3 2 for 18.00; 8.00 on CB-1, 25.00 on CB-2; 6 back. Both bills that are named are credited, then CB-3 is drafted 8.00 lower, and the page says "CAD 8.00 of CN-2 is taken off the draft". The same added sentence cures it.

## Join notes
Nothing changes against round 5. This commit adds no number. Whoever joins takes `goodsOfAmount` (`return-credit.ts`) and the new shape of the last argument of `amountCreditSentence` (`taken`, `left`). INVOICE-WORDS-1 needs this commit. The order of shards in `ci.yml` is made again by the script at every join.

## Not verified
No PostgreSQL, no browser, no CI, no control run red, and the packet's own tests were read, not run. The model's stored rows come from memory. No tax, entered units or serial numbers; prices in whole dollars in this round's walks.
