# NIGHT-CONTROLS-3: the last four red break-it checks of main after batch 291 (tests only)

You go on on the EXISTING branch packet/NIGHT-CONTROLS-2 from 94484d13c2 (its work is accepted; leave it as it is). Read AGENTS.md; from origin/claude/lane-briefs, folder lane-briefs: RULE-ZERO.md, CI-RULES-1227.md, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md; and docs/execution/packets/NIGHT-CONTROLS-2.md, whose way of working is yours. No program file changes; if the program is wrong, stop, write how it happens into the record and end with STOP NIGHT-CONTROLS-3.

All four stand in test/evidence/START-1.expected-red.json and run test/postgres/workflow-clock.test.ts:
1. **`start1-another-role-is-no-lost-right`: SURVIVOR.** With `(error.code === 'WORKFLOW_POLICY_CHANGED' && run.kind === 'clock')` taken out of `workflow-gateway.ts`, "a role of somebody else changes between the question and the write ..." stays green. Find out why with the mutation in place (does the role really change in that moment, or is the run asked again by another way?), then make the test meet the moment by what happens, not by a clock. If that line can never decide anything, say so with the proof and STOP: whether it goes is not yours to decide. Ten runs.
2. **`start1-kept-from-the-approver`** and 3. **`start1-asked-again-at-each-start`**: "a clock asks for a yes: another person gives it, never whose clock it is" goes red with each. By the claim? Then declare it by what is said.
4. **`start1-put-away-by-whom`**: the same with "whose clock it is and whose workflow it is are two: ...".
The runner names only the first undeclared test: declare all, and see each control red and restored by the runner. If one test goes red only because an earlier one left something behind, cure the test's way back instead of declaring it.

Then run EVERY control of START-1.expected-red.json once, so no fifth is left. Gates, push rules, commit lines as in NIGHT-CONTROLS-2.md of the same folder. Add at most 12 lines to the record. Never force, no pull request, no run on GitHub, no advisor tool; invented names only. End with the commit CODE FINAL NIGHT-CONTROLS-2 AGAIN.
