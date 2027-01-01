# ROLE-OUTLIVES-2: what the read of ROLE-OUTLIVES-1 asked beside it

Status: BUILT (not read yet)
CI tier: pull request
Branch `packet/ROLE-OUTLIVES-2` from ROLE-OUTLIVES-1 at 908cc4063a (read ACCEPT). Critical: who may do what, one migration. From the six shoulds of `reviews/ROLE-OUTLIVES-1-1.md`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The list over the source "Clocks" and its button "Give it a role", as they are. No page, no block, no act.

## For the owner
**Nothing opens. All of it stays shut with the word `programs`.** No new table, column, function, login, right, tick or clock.

## What it does
- **Two owners at one moment.** One signs a role for a workflow while another takes it away: the second choice was weighed against the role from before that yes. It said "nothing to take away", or it took the role away and the workflow went on with steps that need no right. It is now weighed after the first yes is done, and stops the workflow.
- **The page that takes a role away says what comes after:** put back later, the workflow is like one that never had a role; and where another workflow has the ID now, that one then does the steps that need no role.
- **"Give it a role" can be put on the list as long as the list is there**, also after the last workflow is taken off. Before, somebody had to save a workflow first to take the role away.

## Decided
- **A workflow whose role was taken away, taken off and put back, does the steps that need no right**, also an old run that somebody lets go on. It uses no right. Holding it still would also hold another workflow under that ID that never needed one. So it is told, not stopped.
- **Roles that a workflow left behind before 0512 are not marked by a migration.** Only a store on the demo that ran 0510 without 0512 can have one; there is no tenant (ADR-0066).

## Checked (Node 22.24.0, PostgreSQL 16 in the sandbox)
- `role-outlives` (7 steps): new are the two owners at one moment, on two connections and as the login of the application (the page alone refuses by itself when something changed), a second company whose role a go-live marks too and a yes elsewhere does not free, and the new sentences.
- One control, by `expected-red.mjs`: red in that one step with the older order ("nothing" for "needsPasskey"), green again.
- `programs-role`, `workflow-clock` (unit, with the button while the list is there), `design-writes`, `step-catalog`, `clock-asks`, `engine-buttons-stored`, `placed-things`; four architecture files, red in them only what needs the real Docker; build, both type checks, eslint, naming check, `regen-shared --check`; the schema snapshot written again.
- **Not run:** the whole suites; an old run that somebody lets go on after a step back (read in the code, by the reader too); `check-records.sh` (no old history here).

## For the joiner
The migration is 0513 here and goes after that of ROLE-OUTLIVES-1, whose texts of `workflow_role_put` and `workflow_role_terms` it changes in place.

## Test it yourself (local demo)
Give a workflow a role, take the workflow off in Customize, and take the button off the list "Clocks". "Give it a role" is still offered there; put it back, press it, choose "No role: take it away", and read on Decisions what you sign.
