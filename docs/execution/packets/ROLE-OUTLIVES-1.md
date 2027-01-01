# ROLE-OUTLIVES-1: the role of a workflow that was taken off is seen, used by nobody, and taken away

Status: BUILT (not read yet)
CI tier: pull request
Branch `packet/ROLE-OUTLIVES-1` from `packet/BATCH-307` at 67912e75b1. Critical: who may do what, one migration. From should 1 and 2 of `reviews/PROGRAMS-ROLE-1-1.md`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The list over the source "Clocks" and its button "Give it a role", as they were: some rows more, and one answer more in a column that is there. No page, no block, no act. Nothing knows a workflow, a type or a page by name; the tests use made-up types.

## For the owner
**Nothing opens. All of it stays shut with the word `programs`.** No new table, login, right, tick or clock.
- One new column, `left_at` on `workflow_roles`: when the workflow was taken off. One new function that no login may call (`workflow_roles_left`), run by the database whenever another version goes live.
- `workflow_role_standing`, which the pages may call already, tells one thing more: why a role stands there that is not used.

## What it does
- **Taken off the design, a workflow leaves its role behind, and the list says so:** "This workflow is not there any more, its role is: …". The same button, for the same owners, offers one thing there: take it away, with the passkey.
- **Whatever has that ID later does not work with it.** It stands still, its row says why, and an owner gives it a role (a new yes) or takes the old one away. After that it is like a workflow that never had a role.
- **A role that waited for its passkey when the workflow went is dropped**, so that nobody signs it for another one.
- **One that rests keeps its role**, and is on the list now too ("This workflow rests, and keeps its role"). So is one that something starts now that takes no role (a clock, an email, a file): its role stood there unseen as well.

- **Who takes away a role that nothing works with reads that on the page to sign**, and not that the workflow stops: where it was taken off, and where a clock, an email or a file starts it now and it runs on.
- The review of a workflow says that a later version keeps the role, and that one left behind counts for nothing.
- **The list stays after the last workflow is taken off.** The source "Clocks" was there only while a design had a workflow; now also while a company has a list over it. Without one, Customize offers it as before.

## Decided
- **The very same program that comes back needs a new yes too**, by a step back or put on again. Whoever took it off ended what it may do; a right that returns with no owner saying so is what this cures. And "the same" has no honest measure: the text may be the same while the lists and acts it names are not.
- **Changed in place, also into something quite different, it keeps its role**, as today: the page of the yes says that a later version works with the same role. The line is whether a version went live without it.
- **The robot keeps the role until an owner takes it away**, as the handoff asks; the go-live takes no right by itself. It is held back by the question that the worker asks before every step.
- **While the old role is there, a program under that ID that needs no right stands still too.** Safe, and its row says what to do.
- `workflow_role_terms` takes the release pointer first, as the go-live does, so that the two never wait for each other in a ring.
- The go-live asks the design and not `workflow_definitions`: one that rests has no row there.

## Checked (Node 22.24.0, PostgreSQL 16 in the sandbox)- At 849cb8134, on BATCH-307 at 955b5576ec: `pnpm build` and both type checks, eslint, the naming check, `regen-shared --check`. Both schema snapshots were written again from all 512 migrations.
- `role-outlives` (6 steps, one of them by clicking in Chromium and signed with a passkey), `programs-role`, `programs-role-shared`.
- Neighbours: `programs-signed`, `workflow-clock`, `staff-step-back`, `standing-authority`, `erasing-columns`, `books-hands-walk`, `program-door`, `program-apps-signed`, `staff-workflow-decision`. Fourteen unit files and `design-writes` that name these sources, `workflow-flow`, `workflow-host`: 406 tests.
- **Six controls, each run by `expected-red.mjs`, red for its reason and green again**: three of this work, and the three that should 2 missed (the approver, the mark, the act).
- Ten architecture files. Red in them and not of it: four that need the real Docker (`docker ps failed`).
- **Not run:** the whole suites; `check-records.sh` (this clone has no old history).

## For the joiner
- **The migration is 0513 in batch 309 (it was 0512 in the lane), because numbers have to follow each other; 0512 to 0514 are kept for STANDING-YES-1, so it becomes 0515 or later.** It goes after 0510. It changes `workflow_roles_fixed`, `workflow_role_put` and `workflow_role_terms` in place and states `workflow_role_gone` and `workflow_role_standing` whole, all five of 0510 and of nobody else.
- The second trigger on `active_release_pointers` after `program_fields_kept` (0469); they share no row.
- `test/helpers/programs-walk.ts`: `sent` takes the newest preparation of a change. The same change sent again after a step back has two, and it took any.

## Test it yourself (local demo)
Give a workflow a role as PROGRAMS-ROLE-1 says, take the workflow off in Customize, and open the list "Clocks": its row says that it is not there and which role it left. Press "Give it a role", choose "No role: take it away", sign on Decisions; the row is gone.
