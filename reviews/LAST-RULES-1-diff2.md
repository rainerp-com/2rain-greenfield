Verdict: ACCEPT
795a4135c56b9f178330d370c4dd8b03c1111cdf

LAST-RULES-1, third read: only the difference `6158297e5..795a4135c`, against F to I. By reading alone; no suite, control or type check was run.

Both blocking points are cured, and I found no wrong figure on a draft. One thing must be repaired before the controls are run: the new control for F will be refused by the runner.

## Repair before the controls run
`lr-moved-line-not-for-others` (`test/evidence/LAST-RULES-1.expected-red.json`) goes red, but on one test more than it names.
- The history of a line also holds its creation (`createChanges` writes every link, from nothing to the record). So `last` is set for every line whose bill came after it was made, and the mutant `own.some(...) || last` counts any bill of another record.
- In "billed for two trips: nothing is to come" no line is moved. Under the mutant Birch's 56.00 counts for Alder all the same: 140.00, 24.00 more, and that subtest fails too.
- The runner wants exactly the named tests to fail: "also stopped passing and the entry does not declare it".
- Cure: replacement `    if (own.some((one) => one.from === bill.record))\n`. A creation comes from nothing, so only moved lines are hit. "but none that came where it no longer stood" then fails on "makes CAD 43", as named. Or name the second test as well.

## F to I
- **F. Cured** (`billsFromBefore`). The order comes from `stored_order`, one running number over the whole history, not from a clock.
- **G. Cured** at the press and in "Ready to bill". A typed figure, a shared line, another currency or another unit does not reach the sentence. One case too many: Filed 1.
- **H. Cured.** The message now carries what was said, and the control hangs on "One lot, said instead: ... CAD 36.00 more is billed", which the mutant really says.
- **I.** Filed 1, 2, 3, 4, 6, 7 and 8 of the second read are cured. Filed 5: the condition is taken out. Filed 9, the record, is not touched yet.

## Figures worked out (expected 120.00, charged 144.00, 20 %)
| Case | The code | Right? |
|---|---|---|
| moved first, then 6 pcs at 84.00 here and 4 at 56.00 there | 84.00, 43.20 less, the other bill is said | yes |
| moved, the move taken back, then the same split | 84.00, 43.20 less, said | yes |
| bill of 135.00 before the move | 18.00 more on the new record | yes |
| A to B, back to A, to B again; bill for A during either stay on A | counts | yes |
| the same; bill for A while the line stood on B | passed over, said | yes |
| bill and move at the same moment | two different numbers, so never a tie; either order is a true one, and it does not change afterwards | yes |
| 18.00 issued, then the supplier's bill void: the press | "no supplier's bill any more, which makes CAD 18.00 less" | yes |
| the same in "Ready to bill" | listed without an amount, same sentence | yes |
| the same, without the right to the supplier's papers | "was taken back after a difference was charged on", no amount, no name | yes |
| void, 135.00 typed, 18.00 issued | nothing to say | yes |
| void, 130.00 typed, 18.00 issued | 6.00 less, by the typed figure | yes |
| void, and the customer's 18.00 credited in full | nothing more is said | yes |
| 10 "Pcs " at 130.00, ordered 10 "pcs" at 150.00 | 130.00, 12.00 more, nothing to come | yes |
| "1 lot" at 130.00, ordered 10 pcs at 150.00 | left to a person | yes |
| "1 lot" at 135.00, ordered at 120.00 | 18.00 more, "more of it may still come" | yes |
| 65.00 for 5 and 41.00 for 3, 2 open; 6.00 issued | 130.00, 6.00 more, "24.00 still to come" | yes |

The assistant: its press gives the same sentences, because they stand in the refusal "nothing to bill" itself, already cut to what the person may read. "Ready to bill" gives them in its note, which is what any reader of that list gets. I found no path of its own.

## Tests and controls
- The race test counts how often each side won and prints it: "Issue was first … times, the void …". It accepts either true answer and asks the right sentence after each. It gives each side a lead in turn, and the Issue is reviewed beforehand, so the two can really meet.
- Issue, then void, has a test of its own without a race. `|Nothing new` is gone from the older test.
- The text of every control in all manifests that changes one of the files of this difference occurs exactly once (77 looked at).

## Filed
1. `docgen-bill.ts`, the new sentence of G: a line marked as an agreed total after its 18.00 was issued also has no cost and no reason. It reads "has no supplier's bill any more, which makes 18.00 less" while the bill of 135.00 stands. No bill changes. Cure: ask that `bought` is absent or `nothing`, not only that `actual` is empty.
2. The same sentence tells the whole 18.00 when the customer was credited only a part of it (5.00 credited: 13.00 is right). `chargedOn` knows only "stands" or not.
3. Older than this difference: what was issued counts as charged also after it was credited in full (`done`). Supplier's bill void, customer credited 18.00, supplier bills 135.00 again: nothing more is billed and nothing is said. The new sentence sends people down this path, so it deserves a look.
4. "Ordered cost" (`record-ordered-read.ts`) still compares the unit letter for letter: for 10 "Pcs" at 130.00 of 150.00 it tells 20.00 still to come, while the bill says nothing is. Use `unitCode` there too.
5. A supplier's bill written before the line itself was made counts while the line stands on that record, and no longer once it is moved. That follows the ruling's words, and it is said as passed over.
6. At a move after which a button bills nothing more, `says` is not shown (`bill-stage-words.ts`): the person reads "press first if something is still owed" where 18.00 less is meant.
7. `billsFromBefore` looks through all moves for every bill; index them by line.
8. Record: status, gates, thirteen or fourteen controls, and F to I are still missing.

## Not read
- The insides of `whatStandsOf`, the `open_item_supplied_*` SQL, the lock order between Issue and a supplier's void.
- The assistant's own code beyond the shared press and list.
- Any result of the lane's runs; the race count is not known to me.
