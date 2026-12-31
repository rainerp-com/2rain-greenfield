Verdict: ACCEPT
35cbba77a19d0aaaad3f89b21d95655ea868c86a

The one read of PROGRAMS-ROLE-1, by BATCH-305, who wrote none of it. The difference to 0de6a6e09 (PROGRAMS-SIGNED-1, not read here). By git only; I ran nothing.

## Musts

None.

## Shoulds, nothing waits for them before the join; 1 before the word `programs` is opened

1. **A role outlives its workflow, and nobody sees it.** When a workflow is taken off the design, its robot keeps the role (nothing revokes the membership), and `workflow_role_standing` lists live workflows only, so no row is left on which an owner could take it away. Another workflow saved later under the same ID works with that role at once, while its review says that it "stands still until" an owner gave it one. The harm is bounded: that workflow needs its own approval, and is cut to what its approver may. Cure: list such a role as "the workflow is no longer live" with the button to take it away, or let the review say that a role is there already and which.
2. **Two controls that were ordered are missing.** The handoff asks for one that the role adds nothing beyond the approver, the ruling on shared lists for four (without the mark; the approver may not read it; two roles; a write). The manifest has the one of the two roles. All of it is tested; only that the test turns red for its reason is not shown.
3. **"The last signed one counts" goes by the wall clock** (`signed_at DESC`). A clock that steps back between two signatures lets the older yes stand as the last. I found no way to more rights by it: the consume compares and fails, or the page names the wrong role. The same is so in 0469 (`program_last_yes`). A number that only rises would end it for both.
4. **The record.** Status still says DRAFT. The owner's list names the four functions a login may call and is right in that; it leaves out what is changed of older things: the guard on who holds which role (`program_stands_in_its_company`, stated whole), and the three functions of "Connect a provider account", which are wrapped. One line.

## What was asked, point by point

- **RULE ZERO:** kept. A source, two columns, a button and the company's own roles; no type, trade or workflow by name.
- **1, one kind of role, one decision.** The mark and the decision of 0469. The choice is an owner's (`connection_owner`) and the signature too (`connection_staff_authority` of 0469: the owner's seat, a person). One decision kind uses these readers, so no other yes can carry such a choice. The digest holds the choice's own ID, the role's version and its rights: another choice made after the page was read ends the yes. Two owners at once stand in line, and one open choice is possible at a time.
- **To no person, and nothing from a person's role.** The guard stands on every insert and change of a membership. For the robot of a workflow it asks beside that: a named company, and nothing that is not in the last signed choice for that workflow in that company. A membership without a company is refused. A go-live that narrows a role lands inside what was signed; one that takes the mark off ends it, and the run stops.
- **2, it never adds.** The question to the approver (held on that day, and today) is asked after the role, unchanged. For a shared list the approver has to hold the read for all companies on both days.
- **Shared lists.** The branch of an app is used, not a second one. Mark and read have to be in one role, and the mark in the company of the run: a robot with a role in two companies does not use the tick of one in the other. That is the place I looked at longest, for `own` was loosened there for a robot from "every" to "one of"; it stays right, because the mark is held against the company by itself. Reading alone; the list of companies and the cost of an item are left out before the question.
- **4 and 5.** The robot is the same in every version, so a version that names more gets no more. `workflow_role_gone` is asked at each load of a run, also before a step that asks for no right; a step that is under way ends whole.
- **6, shut.** `code_open('programs')` is asked where a role is chosen, shown, listed to sign and signed. A choice that waited while it was shut can be signed after it is opened again; that is said by the test and is no harm.
- **What the login of the pages can make up:** `workflow_role_standing` takes the needs from the application. A page server that was taken over could ask it for any permission, and learn whether a robot or its approver holds it. It gives nothing, and that login knows more already.
- **A person without the right** learns that a workflow has a role only where the list shows them the workflow; the choices are for owners.

## For the joiner

- `books-hands-walk` counts the acts by who does them. `giveWorkflowRole` is one more of a person's: the middle number rises by one. The branch did not change that test, so it is red until somebody does.
- `connection_staff_terms`, `connection_consume` and `connection_choices` are wrappers after this migration; what 0469 and PROGRAMS-SIGNED-1 wrote stands under the names `..._apps`. A later migration that exchanges a line in place has to name those. This one stays after PROGRAMS-SIGNED-1 and PROGRAMS-APPS-SIGNED-1, whose exchange would otherwise find the wrapper.
- `program_stands_in_its_company` is stated whole from 0469. No migration between them changed it.
- Merge a522667b3e of PROGRAMS-SIGNED-1 first, as its note says. `merge-points-at` needs the answers for the six tables of the standing yes (in BATCH-305) beside `workflow_roles`.

## For the owner

Nothing opens. When `programs` is opened, an owner may give a workflow that a record starts a role made for programs, and take it away, each with a passkey. The worst: it reads and does what is in that role, as far as its approved text does it and whoever approved it may.
