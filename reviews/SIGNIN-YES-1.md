Verdict: REVISE
380e138b0e97600be5b20683fa3711eb71ab3236

Round 1, by reading only (code final 556a6db61; the tip adds only the draft record). Base: packet/BATCH-263.

**In short.** I found no defect in what this ships. The new decision is closed, bound to one step, used once and
asked again before the write. It opens no automation and gives no login a new right. One blocking defect remains, in
the proof: the test named as evidence that the ERP login cannot forge a release approval would also pass if that login
could. The orchestrator is asked to sign ADR-0073 item 1 on that test. The fix is in the test only; a short re-read is enough.

## Blocking

**B1 (medium, false proof for a security sign-off).**
`test/postgres/staff-workflow-decision.test.ts`, subtest "the runtime and the worker cannot make up a release approval
or its verification" (the loop over `evidence`, about lines 829-855); control `signin-item-1-runtime-writes-no-evidence`.

- The loop sends a plain INSERT on the runtime login and accepts error `42501` as "no right to write".
- No company is set on that connection. These tables have row rules that demand one
  (`0004_release_activation_contracts.sql:1015-1025`), and PostgreSQL reports a row-rule refusal with the same `42501`.
- Failing scenario: the revoke of INSERT on `release_activation_attempts` disappears from 0207. The runtime login now holds the
  right, and it can set its own company with `set_config`, as every request does. The test still reads `42501` and stays green.
- So the control cannot give the red it names ("north_star_runtime wrote release_activation_attempts"). That table has no
  insert trigger that would answer first. Its result is not in the record yet (`@@CONTROLS@@`).
- The real right is taken away today (0207:684-692), and `application-grants.test.ts` pins the list. So no hole is
  open; but claim 7 and the ADR text "Shown on the real logins by" this test are not true for the runtime login.
- Fix expected: do the INSERT in a transaction with tenant, environment and principal set to the real ones, and accept only
  the missing right (message "permission denied for table ...", or `has_table_privilege` and
  `has_any_column_privilege` false beside it). Do this for every table in the list and both logins.
- Proof of the fix: the same control, red for its own sentence, with the result in the record.

## Checked, and in order
- **Closed.** `staff_workflow_decider_holds` asks the opening table first. Review, issue, consumption and the step all pass
  through it. No migration, starter, release or command writes the table.
- **Who.** An active account, approver role, right to the operation and to read the record, in the run's company. Robots
  and "design reviewer only" are refused.
- **Exact and once.** The signed terms hold run, cursor, fence, release, input and plan digest, and are built again at
  consumption. The row takes only a proof consumed in the same transaction; the column is unique; a decided row can not change.
- **At the step.** Same operation, same input, live fence, not used by an earlier step, person asked again. A no, a lapsed
  right or other figures suspend the run and write nothing.
- **Automations.** `workflow_lock_runnable_effect` keeps every condition of 0054 and only adds a refusal. The gateway
  still runs only creates with their unattended proof. Nothing new can run.
- **Rights.** No GRANT in the migration; new functions are revoked from PUBLIC. The old door stays revoked.
- **Demo store.** The trigger and the new question act only in a signed-in store.
- **Company A and B.** The plan's company must equal the reviewed company, also for a person who may decide in both.

## Before anyone opens it (not blocking while closed)
- N1. `staff_workflow_choices` lists waiting runs even while the kind is closed, and all kinds except approver share 64
  places (0208:176-181). 64 newer waiting steps would push a pending release or change off the Decisions page, also steps this
  person may not decide. Return nothing while closed, and give this kind its own places. The signed-in server runs no workflows today.
- N2. OWNER QUESTION: the person whose own entry started the run may approve its step, even when others could. For company
  changes the second person stays. The record names this; the owner should answer before opening.
- N3. The yes is bound to the figures, not to the source record's state. If the appointment changes or is archived after
  the yes, the step still creates what was signed. The page shows only that record's ID. Say so in the record.
- N4. If the yes no longer applies at consumption (right lost, run cancelled), the refusal is raised and retried until the proof
  expires. The page keeps saying "Confirmed". Record it as not applied, as for `reviewer` and `approver`.
- N5. If that is done, the shown reason for "decision target unavailable" speaks of a person who can not be named; wrong for a step.
- N6. The terms can say "Change", "Archive" or "Move", but the gateway runs only creates. A person could sign a change that is
  then suspended. Refuse such a step at review.
- N7. Two equal questions in a row, then two equal steps: the second is suspended although two yeses were given. Safe, but name it.
- N8. Figures show IDs for choices and links; the listing parses the release per step (both already in the record).
- N9. The record says BUILT and "gates green" while `@@GATES@@`, `@@CONTROLS@@` and `@@LEFT@@` are empty. Fill them.
- N10. X42 S1 also asked for a read-only worklist in the pilot. The Decisions page takes its place; say so.

## Controls
Ten; each original text stands in its file exactly once, and each kill is named.
- Genuine by reading: ships-closed, only-the-installer-opens, own-company, needs-to-read, needs-its-proof, exact-figures,
  covers-one-step, asked-again, and `signin-item-1-approval-needs-its-proof`.
- Not genuine: `signin-item-1-runtime-writes-no-evidence` (B1).
- Tested but without a control: a decided row never changes. No test and no control for: an approval at an older fence, a robot
  or "design reviewer only" as the decider. X42 S1 asks for the fence and the robot by name; add both.
- The search for functions that write evidence reads one level only; a helper called by a permitted function would be missed.

## Joining
- With SIGNIN-PAGE-1 (b53e3945e): conflict only in `.github/workflows/ci.yml`; keep both lines.
- With SIGNIN-CARE-1 (21066919d): conflict in `test/architecture/expected-red-live-target.test.ts` (the count of controls); add up.
- With SIGNIN-KINDS-1 (ba2ef8b55): no text conflict.
- YES, CARE and KINDS each bring a migration 0272. Renumber (YES has 0293), regenerate the snapshot, add up the table counts.
- No doubled switch: this table opens a decision inside a workflow; KINDS' table opens kinds of change. No function is replaced by
  both. KINDS' installer command must not write this table.

## Not verified
Nothing was run: no test, database, control or browser. B1 follows from the policy text, the test's connection and
PostgreSQL's order of checks. The final versions of SIGNIN-CARE-1 and SIGNIN-KINDS-1 were read only for the join.
