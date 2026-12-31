# Third read of the answers to upgrade clashes, the engine, at 134ef2e87d, by the same reader

ACCEPT WITH MUSTS. Read: 134ef2e87d against d64faa6a4c.

By reading only; nothing was run. Line numbers are at 134ef2e87d. UR = packages/customization/src/upgrade-replay.ts, CS = packages/postgres-provider/src/customization-service.ts. One must, the rest of M1. M2, 0449 and S7 hold.

**MUST**

**M1b. A part that was left out and later made again under the same name counts as gone for ever. Any later change that names it by its ID stops every later version of ours, and nothing is ever asked.**

- **Example with stages.**
  - "Oven" has Cold and Hot. V3 comes and the company leaves the stages out.
  - Later it declares stages again. The first must be "Cold" (`stagesComeBack` insists on it), so the stage gets the very same ID, and Hot comes back with its old ID.
  - Then the company says "Cold must be done within 2 days" (`declareStepDeadline`, which names the stage by its ID). V4 comes and touches none of this.
- **Why it fails.**
  - Leaving out writes every ID the change had made into `failedIds` (UR:1476). Nothing ever takes one out again: the map is only set and read.
  - When the stages are declared again and applied (UR:1710), Cold and Hot stay in it.
  - The deadline is then "blocked" (UR:1485-1489), and with live answers one blocked change refuses the whole version (UR:1756).
- **What the company sees.**
  - The report has blocked changes and no finding, so `#withQuestions` stops at once (CS:2185) and the state is "stopped" (upgrade-stands.ts:93). There is no question and no button.
  - If V4 also has a real conflict, `liveDesign` throws (upgrade-asks.ts:389) and the page says "not ready yet" for ever.
  - Taking the deadline off does not help: that is one more change that names the same stage.
  - No value is lost, but the company stays on V3.
- **Not only stages.** A saved list view gets its ID from its name (apply/list-view.ts:617). Left out, made again as "Due today", then counted on a card (`addMetricCard.view`) or in the menu: the same end.
- **Why the new test passes.** Its later step names the stage by its label ("Hot"), not by its ID.
- **Smallest cure.** Where a change is applied (UR:1710), take out of `failedIds` every ID that is declared in `trial` and was not in `authored` before it.
  - Do not use `created` for this. The design the change was drafted on still holds the retired stage field, whose options carry the stage IDs, so Cold and Hot are not in `created`.
  - `failedLayouts` has the same shape: set at UR:1477, never cleared. I did not follow a case for it.
- **Test.** In `upgrade-left-out-stays`, add one change after `further` that names "Cold" by its ID. Do the same once with a list view.

**SHOULDS**

- **S1.** An empty list of questions ("no answer fits") is kept for the same report like a full one (upgrade-refusal.ts:33-36). If we mend only the program and the version keeps its root, it is never worked out again. Do not keep an empty list. (That such a mend keeps the root is my suspicion.)
- **S2.** `#prepareAgain` still calls `prepareUpgrade` with the questions (CS:1937). Outside the real sign-in, whoever presses "make live" or "go back" while a refused version waits also waits for all the questions. It was so before; use `prepareUpgradeAtStart` there and work the questions out behind it.
- **S3.** A version answered before the first staff account is still put up for a decision: `stageDraftedUpgrades` does not ask `#answersClosed`. The yes is then refused by the trigger. Leave such rows out there. I did not follow what the approver reads.

**WHAT YOU ASKED TO LOOK AT HARDEST**

1. **M1, the old stages.**
   - Cured for what it named. The retired stage field is lent to each change from the design that change was drafted on, and what was not taken goes again.
   - It works the same for `liveDesign`, and over V4 and V5, because the same drafted-on designs are used each time.
   - Nothing else that was left out comes back: only stage fields of the company's own types are lent, and only where the type stands and has no stages.
   - What is left is M1b.

2. **M2, questions behind the open door.**
   - **Stopping:** `close()` aborts, the child is killed, the work is awaited, and only then do the pools end. An abort before the start of the child is caught too.
   - **Errors:** `questionsOf` catches everything, so nothing there takes the application down. A timeout or a crash writes no questions, so it is not taken for "no answer fits".
   - **Another version goes live meanwhile:** the live release is compared again, and the update is bound to source, base and "not resolved".
   - **Old questions for another design:** no. The row belongs to one live release and one version of ours, and findings and blocked changes must be equal.
   - **"Where nobody can answer":** read anew each time. A report without questions gets them at the next start once answering is open, provided the later migration and `#answersClosed` go together, as the comment says.

3. **0449.**
   - Only answers equal in every part to those of the upgrade behind the source release pass, both at the row and at the approval. One new or altered answer is refused.
   - The approval reads the stored upgrade row, not what is sent. The way back is read from swap and verification receipts, the same way as `live_changes`.
   - A step back carries no upgrade ID, so nobody is stopped from going back.
   - I found no way in for an answer that nobody approved.

4. **S7.** The builder looked and says so in the record. The condition is gone, so a change that is answered itself always keeps its IDs or is refused with the sentence about other parts. One that only follows a moved part still gets parts of its own. I agree with it.

**ALSO RIGHT**

- S1, the parts of earlier answers follow, with a test.
- S2, a choice left out later keeps its name of today, with a test.
- S4, "pressed last" stays, with a test.
- S5, two who ask share one piece of work, with a test.
- P-S6, only the one edit of a page is judged.

**CONTROLS**

- All 17 texts of this packet stand exactly once. So do those of the other manifests on files changed here (129 checked in all).
- `answers-closed-in-the-sign-in` now shows that the row would really get in: the same row without answers is "written".
- `answered-before-the-sign-in` is sound: the same approval without answers goes through in the same test.
- `another-part-without-the-words` certifies what it says.

**NOT CHECKED**

The page, change-to-fit.ts and taken-off.ts (yours); whether the controls really go red; real times; the schema snapshot; types.
