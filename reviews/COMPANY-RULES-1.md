Verdict: REVISE
78c419dc66ce7d9ee3e1e6bf69b3d3ff2dc56e89

# COMPANY-RULES-1, slice 2, round 1

Read: the packet's own ten commits since 033ce634a, with the design note, the slice-2 paragraph and the brief. Reading only: I ran no test, build or database.

## Blocking

**B1. A step the rule asks for can be left undone, or replaced by another action, and the press still goes through.**
`packages/postgres-provider/src/record-holds.ts:252-268` (`stepOf`, `|| ruled`), then `packages/canonical-model/src/record-hold.ts` (`stepOutcome`, `free` / `stillHeld` / `elsewhere`) and `linked-step-runner.ts:476-492` (`moveStepOn`).

"A rule's move never takes hold" is built by calling every such move `lets`, the kind of a step that gives a unit back. That is right for the hold. But `lets` also decides what happens when the linked record stands somewhere else, and there it means "finish anyway". This happens only when a stage of the move cannot be booked, so exactly in the owner's example.

Example 1, step undone. Loader stages: Ready, On hire, In service. Only In service cannot be booked. "Needs service" goes from Ready to In service. The hire comes back at 251 hours while the loader still stands On hire.
- `at` is `wrongState` and On hire can be booked, so the answer is `free`, which becomes `letGo`, a runnable entry. A yes is offered.
- The page says the rule asks for "Needs service", and then "Loader 7 is On hire already, not Ready. Confirming finishes this record's part; it is not moved."
- After the yes: hire Returned, 150.00 charged, loader still On hire and bookable with 251 hours.
- The same step as the action's own is `keeps` and is refused as `wrongState`. The same rule with a bookable In service is `other` and is also refused.

Example 2, another action. Add a stage Repair that cannot be booked, and "Parts arrived" from Repair to In service. The loader is in Repair. The answer is `elsewhere`, and with one usable way the platform presses "Parts arrived". The approver read "It can ask for these steps and no others: Needs service". The person does read it, and their own right is asked, but the step is not in the approved list.

This breaks the design note (section 4: "a proposed step that is refused stops everything"), the approver's sentence in `company-rule-review.ts` ("If a step it asks for is refused, the action does not happen either") and the refusal in `company-rule.ts` ("A step of a company rule happens or stops the action; it cannot be left undone").

Expected: keep "never takes hold" for writing and letting go of the hold, but give a rule's step only two runnable outcomes: its own move, or already there. `free`, `stillHeld` and every form of `elsewhere` become a refusal that names the stage and who has the unit. Apply it in `moveStepOn`, so the review and the yes agree.

Tests that would catch it, on PostgreSQL: a third bookable stage (On hire) at 251 hours gives no yes, and hire, loader and charges are untouched; a second stage that cannot be booked, with its own way to In service, gives no yes and "Parts arrived" is not pressed; a loader another hire still has, with a rule that moves it out of service. One control: give the rule's step the old outcome back. Today's fixture has a loader with two stages only, so no test can see this.

## The six questions

1. **Only proposes.** No way found to post, approve or reach the network. The rule's file imports no database, gateway or kernel, and a test holds that. The rule returns yes or no; the platform picks the step. Its fields are read under the presser's own read of the record type and company. The one hole in the closed list is B1, example 2.
2. **Between review and yes.** Sound. The signed yes holds release, record revision, a digest of every value read and one entry per step. A `notProposed` entry cannot be forged: only the server's own review may issue a token for such an action. A release change, an edit or another person's press is refused. The same press twice gives the first answer.
3. **Failure.** Empty field, busy server and over 5 seconds: the press stops with a sentence and nothing is written. A rule that breaks, never ends or answers nonsense does not stop the press: the person is told and may go on without the rules' steps, and the history says `ruleFailed`. That is the approved design. No connection, transaction or lock is held while the rule runs.
4. **Customer B.** The proof is real: one database, stored release bytes and pointer compared, B presses its own button, no word of a rule, a second charge still refused as before.
5. **The 250-hour example.** Correct for a loader that stands Ready, also with In service not bookable, and written for the staff server too. Not correct for a loader elsewhere (B1). The paragraph is right that no migration is needed and no right is widened: the SQL lets go of a hold without asking for a design step, and never records one for a rule.
6. **Older server and admission.** Reader 208 is above every other number (highest is 193), written only with a rule. The closed list is asked again at admission. 548 control entries on the changed files: each text exactly once. "Not asked yet" and `RULE_NOT_ASKED` are gone together from code and controls.

## Small points

- S1. At 78c419dc6 six controls on `company-rule-press.test.ts` select an inner test by name; the outer test does not match, so I expect them not to run. The next commit, 4f4135c10, selects the outer test. Take that commit; it touches tests only.
- S2. `company-rule-press.ts`, `askRules`: the comment says a slow server never leads to "go on without the rule". The 1 second watchdog (`time-limit`) and a worker that does not start both do. Call these two busy, or correct the comment.
- S3. No test in which the hire has the loader and the rule's own move lets it go (answer yes). Only the answer no is tested.
- S4. `COMPANY-RULES-1.md:51` still says `RULE_NOT_ASKED` stops the action today.

## For the join

- Only together with BILLED-CHARGE-1: without it a charge on an issued invoice can be archived and raised again.
- Slices 1 and 2 together, from 4f4135c10 or later plus the B1 repair. Renumber reader 208 if another packet takes it.
- Shards 303 and 304 are new, and publish-5 moved from 302 to 304.

## Not verified

No test, control or CI run was seen; GitHub lists no run for this branch. The merges of batches 261 to 263 were not read. That the inner-name selection skips the tests in S1 is my reading, not a run.
