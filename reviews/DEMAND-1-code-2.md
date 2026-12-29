Verdict: REVISE
80b5274f7f90809fdf6148d5c6063d363985a318

Read by git only; nothing was run for this review. Two musts, both short. M1 to M3 of the first read are cured in the counting; "what if" is well built and orders nothing.

## Musts
**R1. Hidden prices and quantities are told in two new places.**
- "What if" shows "Now costs" and "With the plan costs". The last price paid is read as the person, so a hidden one stays empty. The price a supplier ASKS is not: `asked` in `buying-orders.ts` looks only whether the person may open the lists, never whether the price field is hidden from them, and the source `WHAT_IF` does not rest on that field. Example: a role may read supplier prices but not the price itself. It reads "20 EA, 40.00 CAD", so 2.00 each. `line-prices-roles` promises that such a person learns none, not even from an amount. Until now `asked` served only a button; here it stands in a list for everybody who may read orders.
- "Take as spare amount" checks its rights itself, in `read` of `expected-misses.ts`, without the counted fields of the orders (`eatenFieldsOf`, which the lists do name). Whoever has the quantity of orders hidden is told "Most short: 9" by the button. The record says a hidden quantity or day tells nothing.
Cure: the amounts are empty where the price field, or what the price list goes by, is hidden (best inside `asked`, so the button is right too); add `eatenFieldsOf` to the check of the button. A test for each, with one field hidden, not one list taken away: `oneListAway` cannot see this.

**R2. Above 120,000 rows the refusal disappears as soon as somebody searches or filters.** `timeRows` answers with one ordinary ROW that holds the words. The list then searches and filters that row like any other. Example: 2,400 things by 52 weeks; a person types "VASE", or keeps a view "Likely above 0": the row does not match, and the page says that nothing was found. That reads as "nothing is expected". Without a search the words are right, and opened from one thing all 52 rows come.
Cure: refuse the list as a whole (`tooMany` does that, whatever is typed), if possible with these better words. Test: the same 2,400 things, opened with a search. "What to order" says its refusals by such a row too, since before this packet: a cure in the list block itself would mend both.

## 1. M1 to M3
- M1: cured at its cause: `planItem` keeps the day of every item where the design expects numbers. 37 rods through both lists (`expected-need-before`), and a control.
- M2: cured at its cause: a job eats the week it should begin in, or, where that is over, the one it was written in; draft and open alike. By hand: 30 + 40 = 70 for an old one, 40 for one of this week. Also tested through the pages (35, 40, 45) and with a control.
- M3: the limit is there, counted before the rows are made, "Why" once for each thing; see R2. The new memory figures say openly what they measure.
- Small points: the order closed after a part eats once (14 + 6 = 20); not kept in stock is said; added and taken off, both lists are word for word as before. The reds on the old code are the lane's word; the figures in the tests fit it.
- Told as done and not quite so: "a hidden quantity tells nothing" (R1) and "refused in words" (R2).

## 2. A figure short without a word?
Only by R2. "Was it right" above the limit is refused as a whole, which is right; so are more than 1,000,000 sums of the past.

## 3. What if
- By hand: 10 a week in earnest, 40 in the plan, a week to arrive, 2.00 each. Two weeks count: 20 for 40.00 now, 80 for 160.00 with it, 60 and 120.00 more. If the plan names only the second week: 10 + 40 = 50, 30 more. The plan's number stands in place of the real one, never on top.
- It reaches no order, plan, stock or books: every real read asks for numbers without a plan, "What if" stands for the plan and has no order button. The link is set once and cannot be changed, and set up again it must be named again.
- Seen by whoever may read all of the numbers, orders and plans; made by whoever may create these two record types; taken over by whoever may also archive a plan.
- Two people at once: one lock, everything looked at again; the second is told it changed (tested with two at once).
- Thrown away: plan and numbers stay as archived plan and records and count nowhere; brought back, they count in that plan again. Taken over: the old real numbers stay, the newest counts.
- "Was it right" by hand: misses 2, 2, 5, 4 are 3.25 on average; 5 + 4 = 9 spare. Right.

## 4. Rule zero, companies, cost
Rule zero kept: no type named, made-up types in the tests. Companies are kept apart in every read (tested for lists and plans).
Small, but do it before opening: "What if" was not measured with many items. It reads the numbers of EVERY plan before it looks whether there are more than 20, also when opened from one plan, and asks each price again for each plan, one after the other, without a time limit. Count and narrow the plans first, ask only prices whose quantity changed, and add one figure for 2,000 things and three plans.
Small: parts lists that go round in a circle give "you may not" on "What if" instead of the reason.

## 5. For the owner's list
No new grant, function, migration or login. Three new buttons use rights that exist: create numbers, change the spare amount, archive a plan. The kind of change stays closed until its own review.
