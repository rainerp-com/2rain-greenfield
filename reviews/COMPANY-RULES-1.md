Verdict: ACCEPT
033ce634aa4c418de5224978af98baa246c86add

COMPANY-RULES-1, code review of slice 1, round 2. Read: only what changed since 8a67f1a47 (round 1, REVISE), against the two blockers and the ruling in the brief. Reading only: I ran no test, database or build.

## The two blockers
- **B1, closed.** `logic-block-review-quoting` names the moved line in logic-block-review.ts, with the same mutation, and its test still asserts the reason. I counted all 375 control entries on files changed since the base 088454c48, the CI workflow included: every text is there exactly once.
- **B2, closed.** The first line about a rule that the approver reads is now: "This version cannot ask the rule yet: while the rule is on, nobody can do “Returned” on a Hire, whatever the rule would answer." That is what happens at the press. The unit test asserts this line and RULE_NOT_ASKED together, and the PostgreSQL test finds it in the stored change text. A new control, `company-rule-stops-its-action-unsaid`, takes the line out and names the right test and reason.

## The rest of the change
- The only product change is that one line and its function. No permission, grant, migration, setting or switch. An application without a rule reads nothing new.
- The first-move and posting refusals are now asked of the rule's own check alone. That is stricter than before, not weaker.
- The plan and ADR-0073 texts match the design, with the full 16 December wording.
- CI: one evidence download became two, for names ending in 2 after an odd digit and all others. Together they cover the same names once.
- A correction to round 1: I compared older controls on product files only and did not say so. The lane's CI edit after that SHA broke a second one, `evidence-download-unbounded`; the lane found it and moved it to batches 3 and 4.

## Conditions that stand, from the ruling
- Slice 1 joins a batch only together with slice 2.
- Slice 2 first asks the closed list again when a release is admitted, takes reader number 208, and makes the owner's example work when "Needs service" cannot be booked. It also looks at N4 and N5 of round 1.
- Slice 2 takes the approver's new line and RULE_NOT_ASKED away together. The test names both, but a comment asks for it; nothing forces it if only one is removed from code and test.

## Not checked
- The record says all 19 controls and four older ones ran red in the lane, and that the PostgreSQL files are green. I did not see those runs. Full CI has not run.
- That B's pins were taken before the packet. They must be taken again when a join changes the shipped application.
