# ROAD-SIGNED-2 — answering a new version of ours in the real sign-in, on the page and signed like a change

Status: BUILT
CI tier: pull request
Lane 2026-12-31, `packet/ROAD-SIGNED-2` from `packet/ROAD-SIGNED-1`. Critical: which version is live, and who says yes to it. Which blocks make this? None: it is Customize itself and the general "read it and say yes" step, the platform the blocks run on. Nothing here names a record type, a page or a trade.
**Part B of ROAD-SIGNED-1 opens with migration 0525.** It removes the two stops from 0490 on `customization_upgrades` and `release_approvals`. The opening adds no function, login, right or table.

## FOR THE OWNER
- **A company answers a new version of ours itself, also in the real sign-in.** Where a change of its own does not fit the new version any more, Customize asks about it: leave it out, or change it to fit. They answer all of it and press once. Our worker prepares the version with their answers, somebody reads it on Decisions and says yes with their passkey, and it is live. One step back shows again what was put away.
- **An answer that does not fit comes back in words**, with the change that it is about, and what was sent stands filled in.
- **Nobody approves their own answers**, except an owner when nobody else can approve. Whoever may not read something that is asked about is not asked: they read that somebody else answers.
- **Answers can be withdrawn** until somebody has decided. After that, or after 23 hours without a yes, nobody can approve them, and the company is asked again.
- **What opens and what could go wrong.** On 31 December 2026 the desk approved answers in the real sign-in once ANSWERS-SIGNED-1 and both parts of ROAD-SIGNED had been read and merged (`agreement-desk-openings-answers-and-programs`, point 1). All three reached main in 0ec2b008cc. If a designer leaves out a change the company still wanted and the approver agrees, the saved data stays hidden until the company takes one step back or restores the change.
- **New in the database** (migration 0511; 0500 in its own branch). For the login of the pages, behind a verified session: `platform.staff_send_upgrade_answers` (sends answers) and `platform.staff_upgrade_answers_state` (whether it is open, who answered, how one's own answers ended, and what is under way as counts). For the login of the staff worker: `platform.staff_answers_given` (reads what was sent), `platform.staff_insert_answers_preparation` (puts the version up with the request) and `platform.staff_refuse_upgrade_answers` (says which change does not fit, by a code). Nine helpers that no login may call, and `staff_step_back_waits` of 0509 stated again on one of them. Three columns on the requests: the answers, the version made with them, and what did not fit. No table right, login, role, tick or clock.

## HOW
- **One road.** The request of 0207 has a third kind, `answers`; queue, lease, limits, withdrawal and lapse are its rows and functions. Six shared functions are changed in place, one checked text each.
- **One engine.** The page checks the answers with what a store without sign-in checks (`#answersChecked`), and sends them. The worker calls `answerUpgrade` as that person, with every check again, and `#approveOrStage` puts it up. There is no second way to a preparation.
- **The database compares.** What the worker puts up holds exactly the answers that were sent, each of them and no other, and names the person who sent them. A replaced change may be bound to more by the server and holds all that was sent.
- **A version with new answers is decided only while its request stands** (`staff_answers_stand`, inside `staff_release_terms`): prepared, not withdrawn, not lapsed, the live version the same, and the person still active, still allowed to change the application, and still allowed to give these answers (`staff_answers_needs`: a right given by name, a role handed out, an approval that goes). Every other answered version is as if nobody had answered, and is asked again.
- **Everybody who sent the same answers is a maker.** One design stands in one row, which names the first; the requests name the others.
- **The questions** are worked out behind the worker's pass. Whoever may not read a record type that is named gets one general sentence.

## KNOWN, AND LEFT
- Different answers that come to the very same version as answers given before are refused with that word, and the earlier ones are filled in. The same holds in a store without sign-in.
- "Answer again" beside answers that wait is not offered: the person withdraws them, or a colleague waits for the decision or the 23 hours.
- The assistant's proposals are not offered on this page. In a store without sign-in they are.
- Another change with a new field that waits for a decision keeps the one place for storage: the answers are then refused with that reason.
- The right to give these answers is asked until the yes is recorded, and not once more when it goes live, as for a change.

## CONTROLS (`test/evidence/ROAD-SIGNED-2.expected-red.json`)
`answers-taken-while-shut`, `answers-other-than-sent`, `answers-one-side-only`, `answers-of-somebody-else`, `answers-worker-as-itself`, `answers-sender-approves`, `answers-row-asks-again`, `answers-outlive-their-request`, `answers-take-an-approval-away`, `answers-role-from-two-companies`. Two older ones (BATCH-303, UPGRADE-REPAIR-1) name the same line where it stands now.

## FOR THE JOINER
0511 (0500 in its own branch) goes after 0509, and with it after OWNER-WHEN-STUCK-1 (0503) and PROGRAMS-SIGNED-1 (0507). If a migration with a higher number states `staff_release_terms`, `staff_release_target`, `staff_upgrade_maker`, `staff_review_claim`, `staff_review_refusal` or `staff_upgrade_refusal` whole, these lines are gone without a red there; `staff-upgrade-answers-guards` turns red. The opening follows 0511. It needs its own independent acceptance and a green full run before it lands.

## MADE READY ON BATCH 307 (`packet/ROAD-SIGNED-2-on-307`, by BATCH-305)
- **Whoever sent the answers is a certain maker.** OWNER-WHEN-STUCK-1 rewrote `staff_upgrade_made_by`, so this migration stopped on top of it. The sender is now counted in `staff_upgrade_maker`, which that function and the road of the stuck owner both ask. Without it the owner would wait for somebody who sent the same answers and can never approve them. `staff-upgrade-answers-guards` tries it, and the control `answers-row-asks-again` names the new place.
- **Asked again at the next pass.** After a withdrawal the staff worker asked the company again only once 30 seconds had passed since it first prepared the version: the wait that is meant for what broke held back what had not broken. `-guards` was red here for it, also on this lane's own commit b4a598ed73, and green where a machine is slower. The wait now ends where the version, or the report why not, is there. No control holds this one: it would turn red by the clock.

## TEST IT YOURSELF
`node --import tsx --test test/postgres/staff-owner-answers.test.ts test/postgres/staff-sole-owner-upgrade.test.ts` checks both cases. The owner can approve in the migrated store only when nobody else can. The other test restores both old stops and checks that answers remain blocked there. The control `answers-closed-in-the-sign-in` still checks the function in 0490.
`node --import tsx --test test/postgres/staff-upgrade-answers.test.ts`: an owner in a browser is asked nothing while it is shut, then two questions; a name that is taken comes back in words; they answer otherwise, sign with the passkey, it is live, and one step back shows the saved value again. `-second`: another person approves, and answers that were withdrawn cannot be found. `-guards`: everything that is tried past the pages.

## RAN HERE
- New, on PostgreSQL: `staff-upgrade-answers` and `-second` (both in a real browser) and `-guards` (also: a worker that stops in the middle). Changed to go by this road, and green: `answers-signed`, `answers-signed-refused`; `staff-sole-owner-upgrade` shuts the answers for itself.
- Neighbours on PostgreSQL, green: `staff-step-back`, `-second`, `-version`, `-guards` (before the last merge of part A), `staff-second-approver`, `staff-upgrade-settles`, `staff-upgrade-storage-waits`, `staff-owner-activation-recovery`, `staff-customize-page`, `erasing-columns`, `upgrade-answers`, `upgrade-answers-clicks`, `upgrade-not-locked-out`.
- All ten controls red as they say, by hand in trees of their own and not by the runner: GitHub's run of the controls is the measure.
- Both type checks, eslint and prettier on what changed, `regen-shared --check`, `check-expected-red.sh`, the unit tests of the page, and the architecture tests. Red only for this sandbox: `ci-checkout` (two, they need the whole history), the matrix lock and three guards of `dependency-boundaries` (they need a real Docker). Not here: `preflight`, `record-claim-fidelity`, `test-lock-observability`, the whole suites.
- On `packet/ROAD-SIGNED-2-open`: `staff-upgrade-answers`, `staff-sole-owner-upgrade` and three architecture tests.
