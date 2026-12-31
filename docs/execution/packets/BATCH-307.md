# BATCH-307 — a company arranges its menu, one step back in the real sign-in, a company's own programs walked to the end, with a role of their own, and shut by one word

Status: IN PROGRESS (joined; what ran stands below, its read is asked for)
CI tier: pull request
Branch `packet/BATCH-307`, on batch 306 at 97e68af1e8. Integrator: no new feature. Critical: which version is live and who says yes to it, rights, strangers' programs, migrations, `ci.yml`. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** "Arrange the menu" is one block for every list and page, made by us or by a company. Signing, the step back and the word that shuts programs are the platform the blocks run on. The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
**One new table; no login reads or writes it. No new login, role, right to data, tick of a clock or night job.** 39 new functions; a login may call the nine below, the others work inside.
| New | What it is |
|---|---|
| `staff_request_step_back`, `staff_step_back_state` (the pages) | Asks for one step back, and tells the page whether there is one, what stops it as counts, the name of a colleague who asked already, and how the person's own last request ended. |
| `staff_review_request_kind` (the staff worker's login that records approvals) | Whether a request is a change or a step back. |
| `programs_here` (the pages, the worker of workflows, the two logins of the door for apps) | Two yes or no of the whole store: are a company's programs open here, and does a decision take a passkey. |
| `programs_open` (the half of the pages that reads lists) | The first of those two. |
| Table `workflow_roles`; `workflow_role_put`, `_standing`, `_choices` (the pages) | Which role made for programs an owner gave to a workflow that a record starts, and which yes signed it. Choosing gives nothing before the passkey; the other two read what a workflow has and lacks, and the roles an owner may choose from. |
| `workflow_role_gone` (the worker of workflows) | Whether the role of a run was taken away, so that it stops at its next step. |
| Columns `kind` on `staff_customize_review_requests` and `staff_step_back_by` on `release_activation_preparations` | What was asked for, and who asked for a step back. A request may name no change now, for a step back from a version of ours has none. |
| Columns `sdk_words` on `workflow_definitions` and `review_words` on `workflow_verification_evidence` | The words a program was made with, and the review of it that an approver signs. |
| Trigger `zz_programs_begin` on `workflow_instances`; `staff_workflow_retry` holds failed runs too | No run begins while programs are shut; a run that failed goes on by a signed Retry alone where people sign in with a passkey. |
| Processes `staff programs`, `staff door`, `staff answer` | None starts by itself, and each does nothing, or ends, while programs are shut. |

54 functions changed, by checked texts in place; stated whole are `workflow_bind_release_approval` (0507), `program_stands_in_its_company` and, around their older texts, `connection_staff_terms`, `connection_consume` and `connection_choices` (0510). **Three carry the lines of two pieces, and stand in the picture with both:** `staff_release_terms` (what a program does; who asked for the step back), `staff_release_target` and `staff_own_approval` (the owner when stuck, of batch 306; the step back).

**Opens from the day this lands:**
- **One step back in the real sign-in** (ROAD-SIGNED-1, part A). Decided by the desk on 31 December on your word that it decides openings inside the product (board: `agreement-desk-openings-answers-and-programs`, point 2). Whoever may change the application asks, somebody else signs it with a passkey, or the owner where nobody else can. The worst it could do: two people take the latest change back by mistake; they make it again, and what was typed is there again.
- A yes whose terms changed before it was recorded, or that another go-live overtook, now says so with the reason. Batch 306 still told nobody.

**Opens when the installer names it:** `declareMenu`, "Arrange the menu" (ARRANGE-MENU-1), by the same word of yours. A second person approves. The worst it could do: a menu in which people do not find a list. They still find it in the search, by its address and from its records, and one press takes the menu as it comes.
**Stays shut:** a company's own workflows and the apps of others where people sign in with a passkey (PROGRAMS-SIGNED-1, PROGRAMS-APPS-SIGNED-1), and the role that an owner gives to a workflow (PROGRAMS-ROLE-1). One word in the database, `programs`, shuts all of it, also past the application. The question for you stands in the record of PROGRAMS-SIGNED-1, with the worst that a bad program could do; the server needs its rooms first. Answering a new version of ours stays shut too (part B).
**In the demo** nothing of programs changes, but that a release keeps the words of the SDK it was made with: a changed line of ours no longer stops a live workflow.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| ARRANGE-MENU-1 `1925c5a42b` | `read-ARRANGE-MENU-1`, `-2` | none | surface reader 425, as in its branch |
| PROGRAMS-SIGNED-1 `0884c52298`, with PROGRAMS-APPS-SIGNED-1 `ff1a13a56a` inside | `read-PROGRAMS-SIGNED-1-2`; `read-PROGRAMS-APPS-SIGNED-1-2` | 0507, 0508 (were 0499, 0500) | none |
| ROAD-SIGNED-1, part A `324ce8adcd` | `read-ROAD-SIGNED-1-2`, `-3` | 0509 (was 0499) | none |
| PROGRAMS-ROLE-1 `cd87262bb5` | `read-PROGRAMS-ROLE-1-1` at 35cbba77a1; after it one test and its record | 0510 (was 0501) | none |

The second reads of ARRANGE-MENU-1 and PROGRAMS-SIGNED-1 were done by the member who joins here, who wrote none of either.

## The join
- **The order is what holds it** (board: `road-signed-in-place`): 0503 states two functions whole, 0507 and then 0509 change them and others in place. Each exchange stops the migration where its text is not found once; all 510 ran. 0510 makes a table and asks `program_guard_tables` behind it.
- Conflicts in meaning, both sides stand: `staff-services.ts` (the reader of files beside the door for apps, both among those that share no account with a privileged login), `staff-identity-http.ts` and `staff-field-preview.ts` (the owner when stuck, and the step back, which is never stuck), ADR-0006 (both amendments), and `customization-service.ts`, where 306 and PROGRAMS-SIGNED-1 each only took functions out.
- One control of HARDEN-1 and one of CHANGE-KIND-SCAFFOLD-1 name their place anew: a second service, and a second function, stood beside the old words.
- `books-hands-walk` counts the acts by who does them: 15, 119, 68 (306: 15, 118, 68); the one more is giving a workflow its role. The walk of programs opens its acts beside those that 305 opens by name.
- The picture of the database was made anew after each migration.

## Checked in the lane
GATES-HERE
