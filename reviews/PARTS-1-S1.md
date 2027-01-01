Verdict: REVISE
356b7c9a7ffa947459024b2004fdf872abaf1750

FIRST PAGE, pushed early for slices 2 and 3. The read goes on.

## Musts found so far (all in `parts-away.ts`, slice 1; slice 3's plan rests on the same list)
1. **A name inside a longer name is not seen.** RAN (`PARTS-1-S1/row-rule.test.ts`, red). A list of a company's own records calls a box of a linked record `…:linked.relation.x.to.field.y`, a link `…:led_to.relation.x` or `…:link_to.relation.x` (`record-sources.ts`). `walk` compares whole texts only. Made-up case: "a log whose pilot has no badge: make a check", a rule that goes without a person. "Badge" is put away: `stillNamed` is empty, it compiles, and the rule then fits EVERY log. A report by such a column is not named either; there the compiler throws (RAN).
   *Cure:* `walk` and `written` take such a text apart with `recordColumnPath`, `recordColumnLinks` and `storedLinksOf`, and ask each ID in it.
2. **What names a saved list that goes is not seen.** RAN (`PARTS-1-S1/ready-before.test.ts`, red). A press that waits until the tab "Still must" is empty (`readyBefore`): "Urgent" is put away, the tab goes, and the press then waits until the WHOLE list is empty. That may be never: a month that cannot be closed. It compiles, nobody is told. The same dead name may stand in `menuCounts`, own pages, the launcher, `draws`, a clock's `each`.
   *Cure:* in `usedOf`, the `viewId` of each saved list that goes joins `ids`, as a read that goes does now; then every place not on the list is named. Slice 3 decides which of them may go along.
3. **The condition of a step goes in silence.** RAN (`PARTS-1-S1/move-guard.test.ts`, red). "A stand is sold only after it was inspected" is stored in `formulaRules`, bound to the step Sell. "Inspected" is put away: the rule goes, `stillNamed` is empty, it compiles, and a stand nobody inspected can be sold. Design, section 2, says such a condition keeps the part there; `ruled()` looks at what a rule reads and never at what it is bound to.
   *Cure:* in `ruled()`, `formulaRules[]` goes only where every `boundOperationIds` is a create or an update; else it is named.
