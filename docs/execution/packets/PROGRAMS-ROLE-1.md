# PROGRAMS-ROLE-1: an owner gives a workflow that a record starts a role made for programs

Status: BUILT (read ACCEPT at 35cbba77a1, finding read-PROGRAMS-ROLE-1-1)
CI tier: pull request
Branch `packet/PROGRAMS-ROLE-1` from `packet/PROGRAMS-SIGNED-1` at c40239b002, with its 0de6a6e09 merged in, which holds PROGRAMS-APPS-SIGNED-1. Critical: a way to give a right. Joined with PROGRAMS-SIGNED-1. Ruling: note `open-for-PROGRAMS-SIGNED-1`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The list over the source "Clocks", two more columns of it and one more button on its rows, placed in Customize like the others; the role is the company's own; what drafts it are the form "Staff role" and the general "suggests" of a button. No page. The tests use made-up types.

## For the owner
**Nothing opens. All of it is shut in a signed-in store by the word `programs`.** Once that word opens:
- **An owner may give a workflow that a record starts one of the company's roles for programs, and take it away, each with their passkey.** The worst it could do: the workflow reads and does what is in that role, as far as its approved text does it and whoever approved it may.
- New table `workflow_roles`: each choice, and which yes signed it. No login may read or write it.
- New functions the application's login may call: `workflow_role_put` (an owner chooses; gives nothing), `workflow_role_standing` (what a workflow has and lacks, for whom the list shows it to), `workflow_role_choices` (the roles for programs, for an owner). The login of the worker: `workflow_role_gone`.
- No new login, right, tick or clock, and no new kind of decision: it is signed under "Connect a provider account", as an app is.

## What it does
- The mark and the decision of 0469. A role for programs goes to an app or a workflow's robot, never to a person; a person's role gives a robot nothing; a robot holds only what an owner signed last for it, in that one company, or less (a trigger on the memberships).
- It never adds: the grants of the workflow, and what its approver might then and may today, are asked as before.
- **Every choice waits for the passkey, also a smaller role and taking it away** (the ruling says both are signed; for an app less holds at once).
- Taken away, no step of a run goes on, also a proposal or a wait. What it asked for lapses, as with every run that stands still.
- The review of such a workflow, and what is signed, say that it needs a role and what for. Its row says "It waits for a role", what the role lacks, and when the person who approved the live version may not do it. A view of the list tells whoever looks after it.
- A new version has the same robot: the same role, never a wider one. If the role held more than the old version used, the new one may use that; the page of the yes says so.
- What a clock, an email or a file starts is as it was.

- **A list that all companies share** is read by the mark of 0469 (`appShared`) on that role (ruling of APP-COMPARISON, 20:06Z): the rule of an app in `current-policy.ts`, not a second one. Reading alone; the mark and the read in one role; never the list of companies nor what an item costs; only while the approver reads that list for all companies. Without the mark it stands still and the page names the tick.

## A limit, told on the page
What it does BY ITSELF needs the tick "by itself" and an act that the release lets a program do alone (`app-alone.ts`), which is narrower than what a workflow could be approved for. For another act the page says: let it propose it. APP-COMPARISON: leave it so.

## Checked (Node 22.24.0, PostgreSQL 16 in the sandbox)
- **In the real sign-in, word on in the test alone** (`programs-role`, 11 steps): it stands still without a role; only an owner chooses, only a role for programs; nothing before the passkey, and not when another role was chosen after the page was read; it works; no person holds the role and a person's role gives nothing; a version of the role with less is taken, with more refused; taken away, a run that waits stops at its next step; an approver without the right stops it; a version that names more gets no more; given by clicking in Chromium and signed with a passkey; word off: put, list and signature refuse, also past the application.
- `programs-role-shared` (6 steps, a made-up shared type): read and mark; without the mark; in two roles; no act; not what the approver may not read.
- Before the last merge, each green on its own: `programs-signed`, `workflow-consumer`, `-clock`, `-clock-each`, `-condition`, `-told-doors`, `-mail`, `-file-starts`, `-record-transitioned`, `-company-query`, `staff-workflow-decision`, `staff-company-memberships`, `program-apps`, `program-app-do`, `one-key-list`, `staff-decision-registry`; `workflow-flow`, `step-buttons`, `design-writes`; ten architecture files; both type checks.
- On the merged tree: `programs-role`, `-shared`, `program-door`, `program-app-rights`, `program-apps-signed`, `standing-authority`, `erasing-columns` (83 of 83), both type checks, `role-choices`.
- Five controls, each red for its reason, and three of DOOR-1 that now name the live text in 0510.
- **Red and not of it:** `workflow-host` "Booking registers a bounded sweep" (its made-up pool does not know `programs_here`; told to PROGRAMS-SIGNED-1); `merge-points-at` lacks the six tables of 0498.
- **Not run:** whole suites; `check-records.sh` (this clone has no old history); making the drafted role by clicking in the form "Staff role".

## For the joiner
- The migration is 0510 (0501 in its own branch) and stays after 0507 and 0508: it renames `connection_staff_terms`, `connection_consume`, `connection_choices` to `..._apps` and wraps them, and states `program_stands_in_its_company` whole (from 0469).
- Both new tests stand in `postgres-990`, as `programs-signed`; the shared lists are generated.
- For "What the opening changes" of PROGRAMS-SIGNED-1: the opening also has to open the list of clocks in the real sign-in: `saveListView` with `listLabel` and `written` is closed there today, and `giveWorkflowRole` among the acts (`test/helpers/programs-walk.ts`, `openAll`). The ticks of a role for programs wait for `roleForApps`.
- `robotMay` is still in `programs-walk.ts` for `programs-signed.test.ts`, which is PROGRAMS-SIGNED-1's.

## Test it yourself (local demo)
Save a workflow that a record starts, make the list "Clocks" in Customize, press "Give it a role" on its row, choose "A new role, made for this workflow", publish it, press again, choose it, sign on Decisions.
