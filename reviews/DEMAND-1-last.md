Verdict: REVISE
20a0fac221cf334b9b6a3e54f3aaa2a9df351614

Read by git only (the difference from 1363acfdce); nothing was run for this review. One must; the other points are done.

## Must
**L1. "What to order" and the plan for made parts now say "Access denied" to the owner, where a parts list only has a mistake in it.** `list` in `buying-needs.ts` answers `refused` with the reason, and the list block throws the reason away and reports a missing right (it is also recorded as a denial). The record speaks of parts lists that go round in a circle. The same path carries every refusal of the plan: a list built inside another that was archived, a line without a quantity, a list that does not say how many it makes, more than 20,000 open lines. On main these pages name the list and what to correct. Now one such list closes the whole buying page, with a false reason and no way to find it.
My last review asked for this cure "in the same way" as R2. That was too short: R2 has true words of its own, this path has none.
Cure: the list block shows an engine's `why` when `refused` carries one, whole and whatever is typed, for every engine, and records no denial then. Without a `why` it stays as it is. The type `EngineRelation` promises just that already. Rights stay before it: who may not read is answered earlier, without these words.
Test: the step that is there, with the words that name the parts lists in place of "Access denied", with and without a search, on all three lists. If this waits, put the old row back in the two older lists until then: the words lost in a search are the smaller harm.

## Done as asked
- "What if" names, for each plan and without a quantity, what cannot be counted and what is expected but not kept in stock; also an item with two default parts lists (by reading). Only the plan that expects an item names it. These rows add nothing to a total.
- The refusal of a 21st plan says the limit of 20 and that one plan opens by itself.
- A real role, from which Customize hides the currency of the supplier's prices, reads quantities and no cost. That test found a true fault, an empty list of totals that broke the whole page; it is cured for every list, with a unit test.
- Who may not read all is told that not all is shown, whatever is typed.
- The new steps put back what they made, also when they fail; only the step with the role does not (its hiding and the person's roles). Small: nothing after it uses them.

Before the join, as the record says itself: the decision file `DEMAND-1.json` for the new words of the design is missing, and CI is red without it. No new grant, function, migration or right.
