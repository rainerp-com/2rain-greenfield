# WIRE-1. Does an action ask for exactly what it said it needed?

Status: Built for one action. Closed to users.
CI tier: pull request
For example, leave out the name when adding an account. The check expects the refusal for that box.
If only the account number was declared, the same refusal code would have hidden the mistake.

**RULE ZERO. Which blocks make this?** Existing behavior declarations, choices,
fillers and needs. The comparison in `act-behavior.ts` knows no trade, type,
field, operation or engine by name. A made-up hive uses the same comparison.

## Scope

The approved behavior plan, step 8, and the L2 list call for a test that fails
when a real press asks for something the action never declared.
This first check covers adding one ordinary account. The test makes one
press at a time. It knows which answer was left out and compares the
gateway's actual refusal with the declaration for those exact choices.
Unexpected errors fail the test. The comparison cannot write or retry.

The running program and its permissions stay as they are. No database
function, login, table, grant, package, switch or route is added.
Editing, switching an account off, taxes and other actions remain outside
this proof. Nothing here approves opening an action.

## Evidence

- `test/unit/act-behavior.test.ts` passed locally, 38 tests. One press
  checks an unknown choice, the wrong box, the wrong refusal, success
  with a filler and acceptance despite a missing answer.
- `test/postgres/wire-act.proof.ts` presses before the books begin, then
  with each required answer omitted and empty in turn, then with all
  four. The test checks for zero accounts at that number, then one.
- `wire-missing-declaration` removes a need while keeping other needs
  with the same code. `wire-same-code-other-box` drops the box comparison.
  Database and control runs belong to the hosted checks.
