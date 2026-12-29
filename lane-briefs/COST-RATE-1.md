# COST-RATE-1: what an hour costs, by any field of the hour

**A company adds this by** a rate for hours with a condition (a task, a shop, a kind of job, any field), **sees then** jobs costed with the closest rate, **and without it** an hour costs what the person's own rate says, as today.

BLOCKS-ROUND.md holds for you whole (its base does not); in BOOKS-PLAN.md "Rules for every piece" and the paragraph of your piece hold. READ FIRST what was found: `git show origin/packet/BOOKS-CHECK-0:docs/execution/packets/BOOKS-CHECK-0.md`, the part of your piece. Do not search again for what stands there; say where it is wrong. Branch from origin/main b4d5630f7bda128e93a99e9ad9d26bab2eaf29ff. Migration number for now: 0427 (the loader refuses a gap: let it stand at the next free number, the join renumbers). Buttons, lists and tasks are offered through the shared catalogues, never in bookkeeping/workspace.ts (packet/BOOKS-PARTS-1 is taking that apart). Test of every piece: a company without it has the same screens as before; one that has it takes it off again and its history stays.

**Build.** Today a rate is by person and day, by name only (0220). Widen it: a rate may name any field of the hour record or of a record one link away; the closest match wins. Look at the price list first (PRICE-LIST-ANY-1), which chooses by several fields already: use its rule of "closest", do not invent a second one. The cost of made goods (0406) and the cost of a job must get their answer from the same function.

**Settle.** Two rates equally close: refused when they are set up, and named. An hour without a rate is counted as missing, as today, never as zero. An hour whose cost is in the books already keeps it; a new rate works from its day. Who may see a rate: the rights by name stay as they are, and a field used in a rate never tells the rate to who may not see it.

**Done when.** 2 hours at 40.00 and 1 at 25.00 cost 105.00, on a made-up hour type; the same three hours in a made good cost the same; two people change a rate at once; another company is untouched. Critical (money): the full round of tests of 0220 and 0406.

First the design, at most 90 lines, commit line DESIGN READY COST-RATE-1; one read answers by a note on your branch, go on with what does not depend on it. End with CODE FINAL COST-RATE-1. New kinds stay closed in the real sign-in; new functions, rights and logins are listed on top of the record, none taken as given. Open no pull request.
