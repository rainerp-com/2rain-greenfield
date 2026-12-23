# COMPANY-RULES-1, slice 1 — a customer's own rule: its result, its checks, the one list, its removal, and customer B untouched

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-23, `packet/COMPANY-RULES-1` with `packet/BATCH-263` b783863fe merged. Tier: Critical. Code final at 8a67f1a47; round 1 at bcad91838. No permission, grant, dependency or migration. Operation reader 194 (provisional). One change kind: `removeCompanyRule`.
Charter and design: `COMPANY-RULES-1-charter.md`, `COMPANY-RULES-1-design.md`. Design section 9, slice 1 only.

Round 1 (REVISE at 8a67f1a47, `reviews/COMPANY-RULES-1.md` on `origin/claude/review-COMPANY-RULES-1`): B1, the control `logic-block-review-quoting` names its moved line again and is red; `validate` also found `evidence-download-unbounded`, lost by this packet's CI edit, now on batches 3 and 4. B2, the approver reads first that nobody can do the action while this version cannot ask the rule. N1 to N5 are slice 2's, by the ruling in the brief.

## OPEN, for the owner and the orchestrator
`COMPANY-RULES-1-question.md`: our setup can put a rule into a customer's application **only before their sign-in is opened**. Afterwards the database refuses it by design (0055, SQLSTATE 42501). Slice 2 can run on the staff server with a customer set up that way; a customer who already signs in cannot get a rule, or lose one, before slice 4.
**Do not give a rule to a real customer before slice 2:** nothing at the press asks the rule yet, so an action with a rule offers no yes and says why. That stops the action; it never does the steps unasked.

## Claims
1. An application without a rule is byte for byte what it was: release root, definition digest and all 21 artifact digests of customer B equal pins taken from the commit before this packet, and so do the form's choices, the assistant's prompt and schemas and the approver's text.
2. A puts a rule on, takes it off, puts it on again: B's stored release, definition, artifacts and pointer do not move. After removal A's own definition is its earlier bytes.
3. A rule answers yes or no to steps the approved design binds to it, and nothing else. Two kinds are on the list: move a linked record, make a record once.
4. One merged list (`mergedSteps`), a type of its own. The compiler, the checks, the projections, the reader numbers and the approver's words work on it; an architecture test refuses any other read of the stored steps.
5. A rule that does not go with its action is refused in either order of adding: an approval, an action that posts, a step of another action, the first move of an opened record, a field the action writes, the same step twice, the same place in the order, more than four steps.
6. A rule never runs on a save. The assistant, the calculation form and a signed-in person cannot write one or take one off; the review lists stay closed in code and in SQL.
7. A release whose rule fails its own example is refused by the rule's name. The release check reads all its steps as proposed and runs no guest.

## Decisions
- Four steps on an action with a rule, as the design says; without a rule the limit stays six (STEPS-2).
- The action's own hand-overs, returns and moves keep the owner's order among themselves; the rules' moves come after them.
- A rule may not move a record into or out of a stage that stops bookings. The booking functions in SQL (0264, 0266, 0269) read the action's own steps and would not see it. Lifting this needs a migration: for slice 2 to decide, because "Needs service" is such a stage where the owner made it one.
- A step of a rule may not "stay undone": all or nothing. A condition that waits for a linked stage is not left out because of a rule, which may answer no.
- `removeCompanyRule` takes off rules only, never a calculation, and needs its own draft.
- The assistant's schema for a calculation is now a schema of its own, so that it does not name rules. The parity row is measured by bytes instead of by sharing one object.
- Plan 5.14, 10.4, 10.6 and ADR-0073 carry the design's texts, word for word.
- CI: the new shard 302 made one evidence download 33 suites long (limit 32); that batch is now two.

## Controls (`test/evidence/COMPANY-RULES-1.expected-red.json`, 19)
All 19 run red for the declared reason and restored in the lane: 15 unit or architecture, 4 on PostgreSQL. Also the four older ones this packet touched: `logic-block-review-quoting` and the three `evidence-download-*`. `validate`: 6287 entries name live text.
- No control: the refusals "needs an approval" and "a step of another action", and "the assistant drafts no rule"; each has a test.
- "Checked for every combination of answers" is built (`everyAnswerProblem`), but has no control: with today's two kinds, leaving a step out never makes a list worse, so no design shows it.
- "Already raised for all" and the other rows marked 2 belong to slice 2.

## Gates
- Typecheck, eslint and prettier on touched files, `regen-shared --check`: clean.
- `company-rule.test.ts` 18, `merged-steps.test.ts` 3; 76 unit and architecture files around steps, calculations, holds and Customize: green, except the Docker-guard tests below. Three hand-kept lists there were updated for the new kind and run again.
- PostgreSQL 16 here: `company-rule-setup` 1, `company-rule-release` 1 (run again after round 1), `company-rule-engine` 1; unchanged and green: `step-list` 8, `linked-step` 14, `linked-step-move` 14, `step-actions` 11, `step-posting` 7, `logic-block-record` 1, `logic-block-customize` 1, `customization-world` 3, `returned-unit-rules`, `returned-unit-holds`.

## Not verified
- A real platform update with a rule in place: only that it passes the same admission (`refuseReleaseFailingItsExamples`), proved by an install.
- The pins hold for this tree's shipped application. When a join changes it, the test says so; take them again from a commit without this packet's code.
- Three Docker-guard tests of `dependency-boundaries` and one of `repository-hygiene` fail in this sandbox, the same on the commit before; there is no Docker here.
- `check:language-coverage` needs CI's receipts; the 16 new obligations are decided in `decisions/COMPANY-RULES-1.json`.

## For slice 2, and the integrator
- `previewLinkedSteps` is the one place that stops a rule's action today (`RULE_NOT_ASKED`). `holdLinks`, `record-finish.ts` and `opened-records.ts` read compiled steps as certain: look at each when a step can be answered no.
- Keep `mergedSteps` when another branch adds a read of `transition.linkedSteps`; the architecture test names it.
- Renumber 194 only through the script.

## Test it yourself
1. `node --import tsx --test test/unit/company-rule.test.ts`: the refusals and B's pins, in half a minute.
2. Read what an approver reads: the test "the approver reads the rule" prints it when you break a word.
3. In Customize of a local demo nothing is new: no menu, no field, no word.
