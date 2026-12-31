# COUNT-BUTTON-2: the button is not drawn, instead of not written

The independent read of COUNT-BUTTON-1 says REVISE with one must: `reviews/COUNT-BUTTON-1-1.md` on `origin/claude/review-COUNT-BUTTON-1-1`. Read it whole, and `lane-briefs/COUNT-BUTTON-1.md` on `origin/claude/fit-brief`, whose limits hold for you too.
**Branch:** go on with `packet/COUNT-BUTTON-1` at f4a86d3cf8. If its head is another one, stop. Then merge `origin/main` (19cfb859f3 or later) first.

**What went wrong.** Taking the Task out of the design gives the Tasks behind it other numbers. A company's own button keeps a digest of its Task, number included, so its next platform upgrade is refused.

## The ruling: the reader's third way
1. **The design stays as main writes it**, all five Tasks with their numbers. Take back what `booking-slot-kind.ts` (`writeTasks`, the room on the page) and its helpers changed for this. The refusal and `isLineType` stay as they are; what nothing uses any more goes.
2. **The page does not offer it.** `firstStepGuardHolds` in `apps/web/src/surface-composition.ts` already withholds booking Tasks that the executor refuses on a record. There "change how many" of an asking by kind that follows a role is withheld where the owner is no line, by the same question `isLineType` that the refusal asks. If the page cannot see the links of the design there, say what it sees, and find the place that can; no name of a type, trade or role anywhere.
3. **A company's own button on that Task is not drawn either**, and neither is it offered by a scan, a list of ticked buttons, or as a bare button under "More". Go through every place that offers a Task and say in the record which ones there are and what each does now. In Customize the Task is no longer offered for a NEW own button on such a record; an own button that is there stays in the design and stops no upgrade.
4. The other doors (workflow, assistant, API) meet the same refusal as today.
5. If this way proves impossible, STOP with the reason. Do not go back to taking the Task out, and do not change `upgrade-replay.ts`: UPGRADE-REPAIR-1 holds it.

## Tests
- The reader's: a chain made as main b8ffbb94cf writes it, with one own button on "Cancel ... by kind", one on a Task added to the page later, one on "Change how many". The platform upgrade is `applied`; the first two are still there and still start their Tasks; the third is not drawn. Show that it is red at f4a86d3cf8.
- A company that has the button today: gone from the page at once, with no change and no upgrade.
- The design of a company, before and after your change, is the same to the byte.
- The PostgreSQL test of COUNT-BUTTON-1, with the page asked and not the design: the job without, its line with the button. Every place of ruling 3 once.
- The new check on "withheld" has to go red when your line in `firstStepGuardHolds` is taken out.

**Record** brought up to date, at most 40 lines; the lines for the owner say that the button goes at once for everybody, and that a company's own button on it is no longer shown. Say what the first form did wrong. Before the end: your files and neighbours, both type checks (`NODE_OPTIONS=--max-old-space-size=5120`), eslint, prettier, `regen-shared --check`, `scripts/check-expected-red.sh`, the `test/architecture` files that name what you touch. Push after every part to `packet/COUNT-BUTTON-1` alone, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. The last commit is `CODE FINAL COUNT-BUTTON-2` or `STOPPED COUNT-BUTTON-2: <plain reason>`.
