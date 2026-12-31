# PROGRAMS-SIGNED-1: a company's own programs in the real sign-in, walked to the end, shut by one word

Status: BUILT (read twice: REVISE at 21725f7c01, ACCEPT at 0884c52298; PROGRAMS-APPS-SIGNED-1 is in it, PROGRAMS-ROLE-1 is built and joined by itself once it is accepted)
CI tier: pull request
Branch `packet/PROGRAMS-SIGNED-1` from `packet/STANDING-YES-1` at 6943f7c9ca. Critical: rights, once only, who may start, answer and stop. One migration, `0499_programs_word.sql` (provisional).
**RULE ZERO. Which blocks make this, and can a company build the same without us?** No page, block, button or kind is new. The lists of what workflows ask and did, their buttons, and Customize are all there; this makes them work, and stay shut, behind the real sign-in.

## FOR THE OWNER
**Nothing opens with this.** Your word of 30 December, "Free, with limits", was about what code may do, not about this opening.

**What opens on one yes.** A company's own workflows run in the real sign-in. A record, a clock, a file or an email starts them. They read, prepare and ask; a person who may do the act says yes or no on the page, or somebody stops them. A few may make a record by themselves after a yes with the passkey, or without one where their approver allowed it (as in the demo). What they do ALONE up to a limit (`aloneRecords`, `aloneStock`) and the wider list of what they may prepare (`preparesMore`) are words of their own and stay shut. What happened while it was shut is not lost: on the day it opens (or opens again) those records start their workflows too, within the limits of an hour, unless the design changed in between.

**What a bad program could do at worst:** read what its rights reach and put it in the words of a question to a person, or in a record it may make; ask too often; make the records its approver allowed. It cannot post, pay, send, sign, approve, reach the internet, or see another company. Whoever approves it reads its whole text and sample runs before signing (new, below).

**What the server needs first** (CODE-ROOM-1's list; none is done by a lane): the account `erp-room`: not done. The shared group: not done. The unit file with its limits: written, not installed. The AppArmor profile (Ubuntu 23.10 and later): written, green on GitHub, not installed. No standard container, Linux 5.14: to check on the server. `CODE_ROOM_SOCKET` for the ERP, the staff worker and now `staff programs`: not set. A named owner and deputy for faults in the engine: both lines in `engine-patch-policy.md` are empty. New: an account and two logins for `staff programs` (`staff-signin.md`).

**The question:** "May a company's own workflows run behind the real sign-in: started by a record, a clock, a file or an email, asking a person before anything is posted, paid or sent, in rooms without network, once the server has those rooms? And may owners connect programs that others made, each act that is not a draft being a person's own press?" The worst that a bad app, or a taken-over process, could do stands in [the record of the apps](PROGRAMS-APPS-SIGNED-1.md).

**New in the database, one sentence each:**
- `platform.programs_here()`: the pages' and the worker's login may ask whether programs are open, and whether a decision takes a passkey. Nothing else.
- A signed "Retry" on Decisions now also lets a run go on that stood still because of a lost right or connection. It was for new versions alone. Who may sign it is the same.
- Two columns: the words a program was made with, and the review of it that an approver signs. The process that verifies releases writes the second; the pages' login cannot.
- One switch less: nothing asks the table `staff_workflow_decision_openings` any more. It was empty and stays so.
- Seven functions inside the database, which no login may call.
- No login, no right, no tick is new.

## Found by walking, and cured
1. **Nothing ran workflows there.** Only the demo started the scheduler. `staff programs` is a process of its own: two logins, no room no start, the word asked at each pass.
2. **No approval was ever recorded** of a release with a workflow that a record, clock, file or email starts, nor of any release after it. The signed terms and the approval row kept two lists of what is bound; now `workflow_approval_bindings` makes both.
3. **Whoever signed did not read the program.** The demo demands its text and sample runs; Decisions named the workflow only. They stand in the signed terms now (`whatItsProgramsDo`), made by who verifies the release, for each program that is new or changed. A program whose text cannot be found has no terms, so nobody signs it.
4. **Nobody could open a question.** The first read of a release's storage plan inside a press asked for a second connection and would have waited for the press itself (`STAFF_SESSION_HELD`). Silent: it is kept after the first time, so a test that had read the page before would not see it. `release-payload.ts` reads on the press's own connection.
5. **A run that failed could never go on**: the guard asks for a signed Retry, and Retry knew new versions only. Now it knows both; the page says that it takes a passkey.
6. **A record still started a workflow, a step still wrote, and an app was still answered** in a closed store, past the application. Those three doors ask the word too.
7. **A changed line of ours in the SDK's words stopped every live workflow** (finding of 31 December). A release keeps the words it was made with, in general; `sdk_version` says what a call may be.
8. **Three older doors did not ask** (its read): a signed Retry with a new version, the approver's own way to end a run (`workflow_apply_remedy`), and starts that waited for their turn (`workflow_resume_capacity`, which now begins none and refuses nothing).
9. **Failed runs pushed other decisions off Decisions** (its read): 64 of them hid an older release, right or seat. A Retry has 16 places of its own there now, and none while programs are shut.
10. **"Not found" where it is closed**: lists, clocks and buttons say "Workflows and apps of your company are not open here yet".

## One word: what asks it, and what does not
Asked through `code_open('programs')`: clock, email and file starts (set, take, begin), every run that begins or waited to, a step before it writes, answering, the lists of questions, runs, steps and clocks, stop, both ways, go on, both ways, who decides a step on Decisions, writing an app down, its yes, its calls. `preparesMore`, `aloneRecords` and `aloneStock` are no while it is shut.
**Stay, and why:** `staff_bind_approval`, `staff_bind_workflow_decision`, `staff_bind_retry_decision`, `staff_guard_workflow_retry`, and the signed yes in `workflow_lock_runnable_effect` ask how a person proves who they are, which must go on after the opening. `person_asks_closed` is about AI employees, `email_needs_signature`, `contact_*` and `address_configure` about mail, customer links and maps, `daily_items_signed_in_store` about work of an evening: none is a company's program. Other connections than an app stay as they were.

## Before it opens
- **A workflow that a record starts has no rights**: nobody can give its robot any. PROGRAMS-ROLE-1 builds it (ruling of APP-COMPARISON: a role for programs, signed by an owner). The test gives it by hand (`robotMay`).
- **Whoever signs the LIVE release lends the workflow its reach.** Somebody with fewer rights signs a new label, and a workflow stands still. Same place.
- **Outside apps**: walked and joined (PROGRAMS-APPS-SIGNED-1). The word alone opens no way in for them: five lists over engines, their acts by name, `roleChoices` and `roleForApps` need their own opening. Its record names them all, and the order.
- **An owner cannot write one there.** Customize describes records, fields and approvals only; the words of a workflow hold more of the design than may leave to the AI provider today. That needs a yes of its own, or a form.
- **Failed runs of a workflow that was taken off** stay among the 64 newest that `staff_retry_choices` looks at, so 64 of them hide an older Retry of another workflow (its ID can still be typed). To be left out there; open piece `retry-of-what-is-live`.
- **Papers** (`readPaper`) are read by nobody there, and no process fetches mail: such a workflow says so.
- **A company's own query** inside a workflow is refused there until CODE-READ-1 opens.
- **`standingYesWork` runs in the demo only.** Before `aloneRecords` opens, `staff programs` has to do it.

## What the opening changes, and nothing else (1 to 5 each tried in the walk)
1. The line of `programs` in `code_open`.
2. `saveWorkflow` off `STAFF_KINDS_NEVER_OPENED` and `staff_kind_never_opened`, and opened by the installer's word.
3. The acts `sayYes`, `sayNo`, `stopRun`, `tryAgain`, `answerFailed`, `setClock`, `holdClock` on `STAFF_ACTS_OPENABLE` and `staff_act_opened`, each by its name.
4. A part whose rows are a program's, placed on a page (`arrangeParts`, `placePart` in both lists), for these sources alone.
5. Customize admits these kinds in a set (`openReviewKinds`).
6. For the role of a workflow (PROGRAMS-ROLE-1; tried in its own walk, not in this one): `saveListView` with `listLabel` and with `written` (`staff-review-kinds.ts` and `staff_member_closed_part`), the act `giveWorkflowRole`, the ticks `roleChoices` and `roleForApps`.

## Tests
- `programs-signed` (new, 10 checks, real Chromium): drafted while shut and not to be sent; the owner signs on Decisions with a passkey after reading the program; a second owner signs, and the first may not sign alone any more; a record starts it, the yes is clicked, done once, also when the form is sent twice; a no; a person without the right is offered nothing and does nothing; stopped; a lost right, a signed Retry; a new version with a run open; shut again, each door also with the pages' and the worker's login by hand; and what the word is for: a workflow failed 64 times, one start waits, a question is open, the word is shut, the workflow is taken off by a change signed on Decisions, the word is on again: nothing of it begins, goes on or is asked, and the other workflow goes on.
- One check more in `workflow-clock`, `workflow-mail`, `workflow-file-starts`: with the real sign-in shut, with the word on they start once. `workflow-clock` has one for the words of the SDK. Unit: `staff-programs`.
- **Looked at once, not kept:** the whole suites of clocks, files and proposals in a store with the real sign-in and the word on. All passed but what asks for the passkey there: going on after a failure, and the yes to a step that the workflow does itself.
- The rooms are threads in these tests, for a PostgreSQL shard has no walls. `CODE_ROOM_REAL=1` takes the real keeper; run so once, as root, here.
- **On GitHub, files mode** (run 53023105140, at 49289bc83e): 20 PostgreSQL files, 19 green: the older ones of workflows, standing yes, the door of apps, the sign-in, its decisions, rights and migrations. The 20th, `programs-signed`, pressed "Stop it" while the run was still at work and was told to look again; the test waits for the run now, and is green here at 10688c829a, with the real rooms too.
- **Here, after its read and with the apps half:** `programs-signed`, `program-apps-signed`, `program-apps-signed-clicks`, `program-door`, `workflow-consumer`, `workflow-clock`, `workflow-wait-day`, `workflow-mail`, `staff-workflow-decision`, `staff-owner-seat-journey`, `staff-decision-registry`, `release-approval`, `standing-authority`, migrations; `workflow-host`, whose made-up pool had to learn the new question; both type checks, eslint and formatting of what changed, `regen-shared --check`, `check-expected-red.sh`, the architecture tests that need no Docker. Red before this and not of it: `merge-points-at` (the six tables of 0498 have no answer there).
- **Controls** (`test/evidence/PROGRAMS-SIGNED-1.expected-red.json`), fourteen, each run red here and restored, and each turns its own check red and no other. Four of the first ten proved less than they said (they broke a check in front of the wall, met another refusal first, or broke the migration) and were corrected. Three older ones moved to the live text (`code-flow-signed-in-rows-closed`, `workflow-yes-ships-closed`, `workflow-yes-closed-not-listed`), `wf3-created-binding-keys` too; `workflow-yes-only-the-installer-opens` went, for there is no row left that could open anything, and its test now tries to change the word itself.
