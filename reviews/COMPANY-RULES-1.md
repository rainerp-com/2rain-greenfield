Verdict: REVISE
SHA read: 8a67f1a47b7367181d9bd403f6f44843e4ecba3f

COMPANY-RULES-1, code review of slice 1, round 1. Base 088454c48 (BATCH-263). Reading only: no test, database or build was run.
The tip had moved to eaf513c1c while I read. The commits after the SHA change words, two tests and CI only, no product code; where they settle something, it is said.

## In short
The code is sound. I found no way for a rule to post, approve, act alone, reach another company or run at a press. Two small things must be fixed first: an older control is broken by this packet, and the approver reads a promise this version does not keep.

## Blocking
**B1. An older control no longer finds its text, so the controls gate is red.**
- test/evidence/SANDBOXED-LOGIC-2.expected-red.json, entry `logic-block-review-quoting`, mutates a line of packages/customization/src/logic-block-review.ts that starts with four spaces. That line moved into `describedLines` (line 97) and now starts with two. The text is there 0 times; at the base it was there once. Still so at eaf513c1c.
- Effect: `check:expected-red` (ci.yml:270) requires each text exactly once, so it fails. Until it is fixed, nothing proves that an author's description cannot pose as a sentence of the platform. That same function now also prints a rule's description, so it matters more than before.
- Fix: point the entry at the new line, same mutation, and run it. I compared all 361 older controls on the files this packet changes; this is the only one that lost its text.

**B2. The approver is told the rule works; in this version it stops the action instead.**
- packages/customization/src/company-rule-review.ts, `useLines`, says "It runs when a person presses Returned" and "The person reads the exact steps and figures and says yes or no". In slice 1 no press asks a rule: linked-step-runner.ts, `previewLinkedSteps`, answers every press with "this version cannot ask the rule yet. Nothing was done."
- Example: we put the cleaning rule on for a customer before their sign-in opens. The approval text reads as above. From then on nobody there can do Returned, at 100 hours or at 251. After the sign-in is open the rule cannot be taken off either: the draft is refused in code and our own setup is refused by the database (the lane's own test shows both).
- The packet record at eaf513c1c says "Do not give a rule to a real customer before slice 2". That is a note for us, not a gate, and the approver does not see it.
- Fix, smallest: one more line in the approval text while slice 1 stands, for example "This version cannot ask the rule yet. While it is on, nobody can do Returned." Test it beside RULE_NOT_ASKED, so that slice 2 must remove both together.

## My design changes that belong to slice 1
- C2 one merged list: in. The compiler joins once, first (compiler.ts, `decodeNormalizedPackage`). I searched for every other read of the stored steps: only the reader itself and the two editors named in the architecture test are left. Refused in both orders of adding: approval, a step of another action, first move of an opened record.
- C9 only "move" and "make a record once": in, also a button that makes one at every press is refused. An action that posts, by itself or by its list, is refused.
- C10: in. A rule never runs on a save (logic-block-binding.ts); the release check reads all steps and runs no guest; a block calculates or proposes, never both.
- C11 yes or no per step: in; any other output, an extra or a double answer is refused.
- C1, the drafting half: in for form fields, field steps and the stage. C7: the signed-in lists are unchanged and still refuse.
- Plan and ADR-0073: not at the SHA, but at eaf513c1c. I compared them with the design: word for word, nothing wider, with the full 16 December wording.
- Nothing of a later slice is switched on. The only half-there thing is B2.

## The owner's test and the limits
- **B unchanged:** without a rule `mergedSteps` gives back the same object, the reader number 194 is written only with a rule, and no shared screen, menu or prompt gains a word. One test compares B's release, all artifacts and texts with pins; another compares B's stored rows in one database while A adds, removes and adds again.
- **Never posts or approves:** a linked move that posts, books, moves stock, needs an approval or skips a posting rule is refused, for a rule as for an own step.
- **Approval binds the text:** approval compiles the body again and compares it with the stored program; the release admission compares the compiled steps with the stored design both ways.
- **Removal:** the last rule takes the optional part with it, so the definition is byte for byte the earlier one. Records already made stay.
- **Older release:** a lower server refuses the release by its number.
- **Refused, slow or broken:** at a press no rule runs, so nothing can hang or be half done. A rule that fails its examples stops the release by name.
- **Names and figures:** the sentence at the press names no record. Refusals name the rule, field labels and the rule's own example figures only.

## The database
There is no migration, and nothing in the database knows what a company rule is.
- Signed-in review: 0235 refuses a rule only because a rule brings no storage. `staff_release_terms` accepts any kind of change that has prepared storage, except the two kinds it checks by shape. A rule cannot have any today, so it is closed in effect. Slice 4 must name the kind in SQL.
- The closed list (move, make once) stands in the compiler alone. That is enough while no press asks a rule. Before slice 2, see N1.

## Not blocking
- N1. `companyRuleProblem` is asked at compile only. `verifyCompiledRelease` (release-repository.ts, beside LINKED_STEP_PROJECTION_CONTRACT_MISMATCH) asks again for steps and approvals, but not for this. One more call there puts the limit at the door of the database as well. Do it before slice 2.
- N2. `prepareLinkedSteps` does not look at `step.rule`; only the missing token stops a run. If slice 2 keeps the number 194, a slice 1 server beside it would accept a slice 2 token and run without comparing hours. Refuse a rule's step there now, or give slice 2 a number of its own.
- N3. **The owner's own example may be refused.** If "Needs service" is a stage in which the loader cannot be booked, which is what a rental business wants, the rule is refused (company-rule.ts, `proposedStepProblem`), because the SQL of 0264, 0266 and 0269 does not see a rule's step. The refusal is right and in words. Slice 2 needs a migration for it, although the design expects none. Put it in that brief.
- N4. For slice 2: record-finish.ts, record-holds.ts (`finishedLinks`) and opened-records.ts read a rule's step as certain, while SQL does not see it. On the last action of an opened record the page and the database would then differ about who still has the unit.
- N5. When a later change adds a condition to a move that a rule asks for, the approver of that change is not told: `linkedStepSentences` (render.ts) skips a rule's steps and the rule's own lines compare names only.
- N6. `everyAnswerProblem` can never refuse more than the whole list does with today's two kinds. The record says so. Keep it only if slice 2 needs it.

## Controls
All 18 new entries: the text is there exactly once, each named test exists, and each change removes the protection it names. Weak but valid: `company-rule-on-save` expects any failed comparison. Missing: the refusals "needs an approval" and "a step of another action", and "the assistant drafts no rule", have tests but no control. Changed older tests are type changes, two moved shards and one parity row now measured by bytes; none is weaker.

## Not checked
- No control or test was seen red or green; the record at eaf513c1c still has its placeholders for controls and gates.
- That B's pins were really taken before the packet: the lane says so, and only a run on the base shows it. They must be taken again when a join changes the shipped application, from a tree without this packet.
- The isolation of the guest engine itself, which this slice does not change.
