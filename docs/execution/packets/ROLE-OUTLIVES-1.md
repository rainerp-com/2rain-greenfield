# ROLE-OUTLIVES-1: the role of a workflow that was taken off is seen, used by nobody, and taken away

Status: DRAFT (STOPPED on 1 January 2027, handed over; not read by anybody)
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

- **The list stays after the last workflow is taken off.** The source "Clocks" was there only while a design had a workflow; now also while a company has a list over it. Without one, Customize offers it as before.

## Decided
- **The very same program that comes back needs a new yes too**, by a step back or put on again. Whoever took it off ended what it may do; a right that returns with no owner saying so is what this cures. And "the same" has no honest measure: the text may be the same while the lists and acts it names are not.
- **Changed in place, also into something quite different, it keeps its role**, as today: the page of the yes says that a later version works with the same role. The line is whether a version went live without it.
- **The robot keeps the role until an owner takes it away**, as the handoff asks; the go-live takes no right by itself. It is held back by the question that the worker asks before every step.
- **While the old role is there, a program under that ID that needs no right stands still too.** Safe, and its row says what to do.
- The go-live asks the design and not `workflow_definitions`: one that rests has no row there.

## Checked (Node 22.24.0, PostgreSQL 16 in the sandbox)
Done, on BATCH-307 at b8caa12979 (the cures of a34ccc2432 were merged after these runs, except where it says so):
- Green: `role-outlives` (5 steps), `programs-role` (11), `programs-role-shared` (6), `pnpm build`, eslint on the touched files, `regen-shared --check`. With the cures: the types of the rest, the naming check.
- Each control was put in by hand, once, and was red: `counts-for-no-other` (steps 3, 4), `shared-only-by-the-mark` (steps 3, 4), `shared-no-act` ("the mark opens no act", 'ALLOW' !== 'DENY'), `nothing-beyond-the-approver` (`programs-role`: "it adds nothing to who approved the live version"; `-shared`: "nor what whoever approved it may not read").
- `is-listed` was red with its OLDER text, in steps 1, 2, 3, 5. The text now in the manifest is narrower and was not run; its two `kills` are expected, not seen.

Not done:
- `kills` is still empty for `nothing-beyond-the-approver` and `shared-no-act`; fill in what stands above. `expected-red.mjs` itself ran on none of the five.
- The PostgreSQL types were not shown: out of memory at 5 GB, and stopped in the second run at 8 GB.
- Ten unit files that name these sources were cut off by a time limit of mine: no result. Not run: the other unit suites, architecture, `programs-signed`, the clock tests, `standing-authority`, `books-hands-walk`, and everything again with the cures in.
- `check-records.sh` cannot run in this clone (no old history).
- No independent read, and not offered to BATCH-308.

## For the joiner
- **The migration is 0512 here, because numbers have to follow each other; 0512 to 0514 are kept for STANDING-YES-1, so it becomes 0515 or later.** It goes after 0510. It changes `workflow_roles_fixed`, `workflow_role_put` and `workflow_role_terms` in place and states `workflow_role_gone` and `workflow_role_standing` whole, all five of 0510 and of nobody else.
- The second trigger on `active_release_pointers` after `program_fields_kept` (0469); they share no row.
- `test/helpers/programs-walk.ts`: `sent` takes the newest preparation of a change. The same change sent again after a step back has two, and it took any.

## Test it yourself (local demo)
Give a workflow a role as PROGRAMS-ROLE-1 says, take the workflow off in Customize, and open the list "Clocks": its row says that it is not there and which role it left. Press "Give it a role", choose "No role: take it away", sign on Decisions; the row is gone.
