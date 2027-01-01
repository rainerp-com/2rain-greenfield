Verdict: REVISE
356b7c9a7ffa947459024b2004fdf872abaf1750

Nothing changes for anyone today: four whole designs give the same bytes before and after, and no part with boxes exists yet.
Three things would go wrong in silence once the first part has boxes. Example: a kite stand may be sold only after somebody inspected it. "Inspections" is put away, and a stand that nobody inspected is sold. We pressed it.
The idea and the building are right. The list of places has three holes, each closed by a few lines; we tried them. You have to decide nothing.

RAN = by me, Node 22.24, PostgreSQL 16, on made-up types; READ = I opened the line; NOT CHECKED = said. Tests stand in `PARTS-1-S1/`.

## Musts (all in `parts-away.ts`; each test is red today)
1. **The condition of a step goes without a word.** RAN on PostgreSQL (`guard.postgres.test.ts`): Sell refused an uninspected stand; with "Inspected" away the same press succeeded. `move-guard.test.ts`: `stillNamed` is empty and it compiles. Such a condition is a `formulaRules` entry bound to the step; `ruled()` looks at what it reads, never at what it is bound to. Design, section 2, says it keeps the part there. *Cure:* an entry goes only where every `boundOperationIds` is a create or an update; else it is named.
2. **An ID inside a longer one is not seen.** RAN (`row-rule.test.ts`): a company's rule "a log whose pilot has no badge: make a check", which goes without a person. "Badge" is put away: nothing is named, it compiles, and the program's own judge (`missesOf`) says the rule fits EVERY log. No database: that a record is then made is READ. Columns of a company's own lists are called `…:linked.relation.x.to.field.y`, `…:led_to.…`, `…:link_to.…` (`record-sources.ts`); `walk` compares whole texts. *Cure:* take such a text apart and ask each ID in it.
3. **What names a saved list that goes is not seen.** RAN (`ready-before.test.ts`): a press waits until the tab "Still must" is empty. "Urgent" is put away, the tab goes, and the press waits until the WHOLE list is empty, perhaps for ever. Nothing is named, it compiles. The same dead name may stand in `menuCounts`, own pages, the launcher, `draws`, a clock's `each` (READ). *Cure:* in `usedOf` the `viewId` of a saved list that goes joins `ids`, as a read that goes does. Slice 3 says which of these places may go along.

**The cures tried** (`cure-tried.patch`, a trial, not to be joined as it is): my five files without a database are green, and so are the lane's two (13 and 76). NOT CHECKED with it: PostgreSQL, type check, eslint.

## The questions of the order
1. **The same bytes:** RAN. The shipped design, a kite shop, a ready-made company and three businesses in one, each compiled in both trees: one SHA-256 over all that comes out. So a release stored by the base is the very release this code makes. Its tests of stored and older releases: 22 green.
2. **A part away changes no right:** RAN for a field, a link, an answer and a must at once (`role.test.ts`): policy, `roleReads` and each act's permission are equal before, meanwhile, after. The four controls of the lane: red for their own reason, restored. Whose records a role sees: that link stays, by control and READ. Approvals and outsiders: their places are not on the list, so they are named (READ). Must 1 is the hole. An old request sent again by its key while the box is away is refused and makes nothing twice (RAN).
3. **By chance against a walk over the whole text:** RAN, 1,219 boxes, links and answers of three designs, one by one. Of the 271 that may go, none left its ID anywhere, whole or inside a longer text, and no saved list or column left its name. The three holes came from designs these do not have. 56 of them compiled one by one: 11 pass, 45 are refused in words, no crash.
4. **`field-value.ts`:** RAN, the old switch beside the new on 11 million values by chance: no difference (478,000 good ones; no good address among them, that line is the same by READ). **`row-writers.ts`:** no type is missed. Two database functions that store rows are missing from its test, which looks for `INSERT INTO %s` alone: `0108` (custody) and `0117` (card payments). Their types are covered by `theProgram`, `engineActs` and `openAmounts` (READ).
5. **Time**, three businesses, the middle of seven: 907 and 897 ms before, 916 and 924 after. With one box away 1,175 ms, about a quarter more; the record says nearly twice.

## Shoulds
- The closed-list test also matches `INSERT INTO north_star_module.%` and names 0108 and 0117.
- A report by a linked column makes the compiler throw instead of answering (RAN, `linked-column.test.ts`). Must 2 cures it.
- A check that reads boxes of two parts goes when both are away, and then stops one from coming back alone (READ, `reads.every`). Slice 3: say so in the plan.
- The list of readers looks in `postgres-provider/src` only. `apps/api/src/program-answer.ts:840` reads the whole design too; it only closes more (READ). Name it.
- `where` says "another part of the application" for `readyBefore`; give it a name (RAN).

**RULE ZERO:** no part, box, type or trade by name (READ). The list of engines that pass the wall names engines, and an unknown one counts as a writer. New functions in the database: none.
**For slices 2 and 3:** go on. The musts touch `ruled`, `walk`, `queriesOf` and one line of `GOES`, which are slice 3's file; slice 2's wall is not touched.
**NOT CHECKED:** the lane's own PostgreSQL files, its nine designs, a role kept to its own records on a database, a real workflow or outside program with a part away, the browser, the real sign-in, two people at once.
