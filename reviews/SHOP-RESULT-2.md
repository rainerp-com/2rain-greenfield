Verdict: REVISE
29ce202490995eb0fe2e83f10d0523e8d6aaa097

Read only; nothing was run. Base 4305e55481, 56 files, one migration (0326). One blocking point, small. Everything else holds by reading.

## Blocking

**B1. After the change is rolled back, a supplier's credit for goods that came in marked is refused.** The mark of a price difference is a copy of what was fixed on the goods, but 0326 proves it as *derived* (0326:149-160), not as *copied*. In the writer, a mark that is not copied must first belong to a kind of the live release (`ledger_write_entry` 0325, `ledger.dimensionKind`), and only then is `ledger_mark_derived` asked.
- Case: the owner turns on "Result by: Shop" with the link on the place. 10 pieces come in on North's shelf for 100.00 and are billed. The owner presses "Roll back the latest change": the change alone moves no storage, so it is one click (`customization-service.ts:6378`, `release-reverse-transition-policy.ts`), and no guard on the release pointer stops it (0252 stops it only when the return itself disappears). The goods go back (before or after the click), and the supplier credits 90.00.
- What happens: `open_item_post_credit_plan` (0326, "By what the goods were marked with") puts North on the difference of 10.00. The live release has no kinds, so the press ends in `ledger.dimensionKind`. The review does not say so beforehand. Every credit with a difference on such goods is refused until the change is live again.
- What should happen: posted, 10.00 on North, and its void takes 10.00 back from North. On the base the same credit posts (10.00 without a mark).
- It is the only writer with this fault: a release of held goods, a part back, a later cost and a finish go through `ledger_mark_copied`, which is asked before the kind; whole undos copy the stored sets. It also breaks the brief's own rule "a copied mark is never asked again".
- Smallest cure: move the branch from `ledger_mark_derived` to `ledger_mark_copied`: `kind = 'posting'`, reason `openItem.issue`, a `credit.issue` claim of this record made in this transaction (`claimed_xact`), and the member stands on goods of this company in `stock_return_credits_due` (`stock_mark(d.movement_id)`). That is tight enough: the difference account is an origin account (0251), so the claim's digest already binds every line with its marks. `ledger_mark_derived` then goes back to the text of 0325.
- Test: in `goods-marks-credit`, goods in for North, the live release switched to the one without the kind, 90.00 credited for 100.00: North 10.00; void: 0.00. One control on the new branch (money).

## Filed (one line each, no round)
- Kernel note, line 29: say with the cure that the price difference is a copied mark.
- The database tests give the mark only by the job and by the place; a link on the slip's line, on the slip or on a count's own paper (steps 1 and 2 of `stock_marks_of`) has a unit test of the form only. By reading both steps are right.
- No test has two kinds at once. By reading the order of kinds, sets and the comparison in `stock_finish_lines` agree.
- The record says `goods-marks-same` asks "each plan and writer twice". It does so for a release, a count and its undo as booked entries, and for the plans of a later cost, a finish and a credit; not for booking those three, nor for the void of a credit. By reading they are the same without a mark.
- The page of a count's undo shows no shop column (it says "on the same accounts"); the books take the original's shop back.
- The proof for a later cost can walk all movements of an item, one small lookup each; only for that press, not for a take.
- 30 older controls that now point at 0326 were not run red by the lane. Each `original` stands exactly once in 0326 (counted), so they can run.

## Test wanted
No run is needed to decide B1. After the cure: `goods-marks-credit` with the case above, `supplier-credit*`, `result-marks-credit`.

## What was checked, and how
1. **Restated functions.** For all 16 I searched every migration of the base for a later text (also RENAME and DROP), then compared texts line by line. Each starts from its last one: 0202, 0309, 0261 (five: plan, journal, add, charged_on, review; the undo plan of 0299 is not touched), 0288 (four), 0317, 0251 (two), 0325 (two). Every changed line is a mark, the claim's `taken_from`, words for the page, or the two named repairs (job asked for in the finish guard; an account at 0.00 left out at the end of a credit). No later text was lost.
2. **The mark is fixed once.** All inserts into `stock_accounting_obligations` come after the movements and before the entry, also when the posting waits. The table refuses updates (0104). A movement that takes one back copies that one's mark, so a shelf or link changed in between has no effect. A retry starts from nothing (one transaction); two postings have a row each. Rows from before the migration have no mark, and nor does what comes back of them.
3. **Doors.** Sale, use, delivery and built-in shipment: `stock_books_write`; held then released: reads the row, not the place; whole return: the stored sets; part return (0231): the original line's set by its number; count, correction, scrap and their undo; later cost: goods gone by job and mark, the bill's line with its own, undo by stored sets (0261 did that already); finish by account and set, undo the same; price difference, void, complete.
4. **Sums.** 60.00 and 40.00 on one slip: two rows of 60 and 40, stock 100.00. Later cost 100.01 on 4 pieces, 2 gone to two shops: 25.00 each, 50.01 in stock. Credit 90.00 and 110.00 for two times 100.00: +10.00 and -10.00, whole 0.00, both lines booked. Rounding by the largest rest or by the last goods still adds up with more rows. Lines of 0 are left out. Balance lines take no mark.
5. **Refusals.** Apart from B1 none found: an archived shop, a poster without the right, an open edit of the shop and a kind rolled back do not stop the other writers.
6. **Companies.** Every new read has tenant and environment; company where the type belongs to one. A place shared by all companies can only name a shared list (`goodsLinksProblem`), and `ledger_mark_known` asks again.
7. **Rights.** The page names a shop only with the reader's own right in that company, else "a shop you may not see". Record IDs are taken out of the answers of a later cost and a finish; the digests are the same for every reader. A role that sees only its own records of a type cannot be set up on a list the books use (`role-reads.ts`). New internal functions are revoked, `search_path` pinned, one function granted to the runtime like its neighbours, checked against the live release.
8. **Locks.** The trigger, the proofs and the page read without a lock. The order of ADR-0094 point 9 is not touched.
9. **No kind chosen.** The trigger returns after one read of the release; empty joins, the same lines in the same order, no key in any digest.
10. **No trade, no guess.** Only links the company added and its own kind are read.
11. **Speed.** One statement for each link and step, one check for each different shop, one trigger call for each posting. Nothing per right. A take of 100 lines does not ask 100 times.
12. **Controls.** The ten: each original stands once, and each change breaks the claim it names; the amounts in the tests are the brief's, worked again by hand.

Not checked: green runs, timings and the new picture of the database are the lane's word.
