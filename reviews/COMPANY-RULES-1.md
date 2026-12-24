Verdict: ACCEPT
1eaa41d8e8fd4c2e61c55c2836b1a60e7624e77f

# COMPANY-RULES-1, slice 2, round 2

Read: 0b5e9ed32, 4d09392b5, 5c6d464fe, f9b175e24 and 1eaa41d8e, against blocker B1, the small points and the ruling. Reading only: I ran no test, build or database. For the join I made a trial merge in Git's object store with packet/BATCH-267 at 130420b50; no working tree was touched.

## B1 is closed

- A rule's step has a kind of its own, `asked` (`record-hold.ts:45`, `:103`). It has two runnable outcomes: its own move, or already in that stage. Everything else is `wrongState`, which offers no yes. The page names the unit, its stage, the stage asked for and who has it.
- Never swapped: `free`, `stillHeld` and `elsewhere` can no longer be reached for a rule's step, so "Parts arrived" is not pressed for "Needs service".
- A colleague's press in between: the unit's revision and the outcome are asked again under its lock at the yes. The test moves the loader after the review; the press is refused as stale and hire, loader and charges are as before.
- The rule runs twice, or the press is sent twice: two different answers are a failed rule. A repeated press gets the first answer.
- The same step also set by hand on that button: refused in the design, whichever comes first, because the check reads the one merged list. Two links that name one unit are refused at the press.
- An action's own steps are unchanged; the older kinds have the same code and a test of their old outcomes.
- The hold is let go only with the rule's own move or where that is done, in the same transaction, so a refusal takes it back.

## The release check: no guard is lost

Both guards asked the same question of the same object: is this the release checker? The one that stays (`askCompanyRules`) stands before the rule runs and gives no answers. The one that went only threw away answers that could not exist. If an ordinary press ever came without answers, `previewLinkedSteps` still refuses it.

## Small points of round 1

All four done. An engine that does not start, or starts too slowly, is "press again". The worker reports ready before it reads the customer's program, so a broken program is a failed rule and never "press again" for ever. The person may then go on without its steps. The limits hold: no new right, no posting, approval or network, and nothing changed for an application without a rule.

567 control entries on the changed files in this tree: each text exactly once. In the trial merge 826 entries were counted on the files this packet changes: three fail only because `package.json` is in conflict, `CI-EVIDENCE-DOWNLOADS-1` is itself in conflict and could not be read, and one is point 7 below.

(Corrected: the first version of this review said the trial merge was clean too. That count had not finished.)

## The join on packet/BATCH-267 must do

1. **`raisedStanding` must follow MANY-MAKERS-1** (`company-rule-raised.ts:41`). There it asks only for the type of the record made. Since migration 0274 two "once" buttons may each make an Extra charge from one hire, each from its own line table. Example: a parts charge of 60.00 stands, and the rule asks for the wash charge of 150.00 made from the wash lines. The page says a charge already stands, and the 150.00 is not made. At 249 hours the page advises to remove the parts charge. Ask `platform.docgen_raised_against`, with the button's own line table, as the button itself does; when the rule says no, name only a record that this button made. Add a test with two buttons. On this packet's own base the case cannot occur.
2. **`removeCompanyRule` must be in both lists of kinds that are never opened**: `STAFF_KINDS_NEVER_OPENED` and `staff_kind_never_opened` (0277). `saveLogicBlock` is there; the change that takes a rule off is not. The worker still refuses a signed-in person, but the database list would let the installer open it.
3. **`refused-words.ts:73, 108, 240` and two new reads in `customization/src/linked-step.ts`** read an action's stored steps. `merged-steps.test.ts` will be red. Give them the merged list; do not add them to the exceptions.
4. Text conflicts: `step-list-words.ts` and `ai-builder-parity.test.ts` keep both sides. `ci.yml`, `package.json`, `run-matrix.sh`, the reachability list, `CI-EVIDENCE-DOWNLOADS-1` and two shard tags: pack again. Shards 303 and 304 are taken there.
5. BILLED-CHARGE-1 is in 267, so that condition is met. No migration here, so 0284 stays MAKE-STOCK-1's. Reader 208 is above 267's highest operation reader that I found (203).
6. Take customer B's pins again from 267 without this packet if they differ.
7. **Not from this packet:** on 130420b50 itself the control `linked-doc-admission` (`BUILDER-DOCUMENT-1.expected-red.json`) names text that is no longer in `customization-service.ts`. Point it at its new line. Run `node test/helpers/expected-red.mjs validate` after the join.

## Not verified

No test, control or CI run was seen; the red and green lines are the lane's own. The join points come from the trial merge and from reading.
