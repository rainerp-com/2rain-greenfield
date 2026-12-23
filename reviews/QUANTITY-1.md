Verdict: ACCEPT
4978985dfb84082477ef7f89dba46add0383a51c

Round 3, short (round 2 is reviews/QUANTITY-1.r2.md on the laptop and the commit before this one). Read: 266bead20..4978985df. That is the fix b0287681e, the merge 571fbf301, and the control commit 4978985df that arrived while I read. Run in a scratch folder, no database: the packet's unit file, its controls on that file, and the page's own code (`billedFigures`, which is now a pure function, and `linePositionWords`).

**No blocking defect.** B2 is closed at its cause.

## B2, checked
7 pumps at 5.00 on INV-1, CN-1 gave 10.00 back without a quantity, the line names a filter, 2 pumps came back:
- **Before CN-1 is voided:** no word about billing by hand.
- **After CN-1 is voided:** "... corrected by crediting the quantity that came back, or voided. If you void INV-1 itself, bill the 5 of it still out by hand." The bill is named, and the loose "After a press or a void" is gone everywhere.
- **Draft:** "The press, or removing the line, takes all of it off the draft: bill the 5 still out by hand then." Said for drafts only, and true: the press takes every draft line of an item before off.
- **The bill itself voided:** by its number, with what is out of it only. The PostgreSQL test voids INV-1, bills 5 by hand and expects 25.00.
- The number is read only for kinds of bill this person was found to read; without one it says "the bill".

**Followed to the end.** My own generator, not the packet's: 40,002 pages of 21,092 orders. One to four slips of both items, up to three bills, drafts, halves, credits with and without a quantity, with and without the credit button, and applications without a credit by quantity. A person does literally one of the ways the note names, reads the page again, and goes on until nothing is said. Met: draft 5,050 times, void of the bill 6,977, credits 6,264, a credit note voided 1,531. Results:
- never more billed than is out, and never less, apart from goods credited and kept and goods of the item before that were on no bill;
- no by-hand sentence where a credit is the only way, no wrong bill named, no wrong number, no endless advice, no bill that is too high and not spoken of.

## Controls
- I put each of the 12 changes in and ran the unit file. For every control that uses this file, the tests that turn red are exactly the ones it declares, with the declared words and whole titles.
- At 571fbf301 one was not: `quantity-money-settles-no-goods` also turned the new "followed to its end" test red, and the runner refuses an undeclared red. 4978985df names it; its words are the ones I got.
- The new control `quantity-by-hand-only-off-its-bill` puts the sentence back beside a credit and is caught in both files it names.
- The corrected title in BILL-AT-CAP-1 (from batch 261) is the title of that test.

## The merges
571fbf301 and f8b6c7aba are exactly what git makes of their parents, with no conflict and nothing changed by hand. The round 1 lane's push (the units control names both its tests) and the round 2 fix are both there. The page's SQL still has `slip` and `revision`, and `item` now.

## Small points, not blocking
1. The note speaks of one line. If INV-1 also has another line of the order that changed its item, and all its goods are still out, voiding INV-1 takes that line off too and no sentence says to bill it by hand (say 4 pumps, 20.00 too little). The next press does say "it was not billed". Too low, never too high.
2. The record is still that of the first lane: "round 1: REVISE, open", 8 controls (12 now), "Not merged here", gates from before both fixes. Its status line says BUILT with gates green; for the final code that is not shown yet. The ruling asks for fresh gates and the red runs of all controls: hold the join until they are in.
3. Still open and older than this packet: the press's sentence for an edited line takes the pumps' claim off the filters ("3 EA of 10 EA is still to bill" where 10 are), and calls returned pumps "Filter". For the packet that switches the press.

## Join
- BATCH-261 98a3b7ed4 is merged, and it is its tip.
- With BATCH-262 (ab8e08043) only `ci.yml`, `package.json`, `run-matrix.sh` and `reachability-producers.ts` conflict; take the generated lists anew. Shard 286 is used on both sides (460 s there, 325 s here): pack again.
- STEPS-1 alone conflicted in `line-stock-hold.ts` and `block-pairs.ts` when I looked in round 2; I did not look at it again.

## Not verified
- Nothing on PostgreSQL or in a browser; no typecheck or lint. The unit file ran with stand-ins for outside libraries, among them zod, so no schema was checked.
- The controls that run on PostgreSQL files were read, not run red.
- That a person can change a line's item after billing still rests on tests that do it by SQL.
