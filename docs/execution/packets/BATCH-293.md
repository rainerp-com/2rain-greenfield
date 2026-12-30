# BATCH-293 — the assistant's long runs, limits, questions to people, bulk changes, files of records with lines

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-293` from `packet/BATCH-291` at e857f684b2. Integrator lane: no new feature. Critical: rights, company separation, what acts with nobody watching, money. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens what exists (its own record says how); the join adds no page, block, button or right.

## For the owner: NOT approved yet, everything new
**No new login, no right on a table for any login, no tick for people, no new clock.** Two programs do the work, both with a login since long: "the pages" answer a person's browser, "the worker" goes on in the background. An AI employee, an automation and a robot are refused wherever it says "a person".
| New | What it is, in plain words |
|---|---|
| Tables of chats | `agent_runs`: one line for each chat of the AI. `agent_run_events`: what happened in it. `agent_run_contents`: its words, which its person can erase. `agent_run_saves`: how a long chat stood, so that it opens quickly. `agent_messages`: which chat wrote to which other chat of the same person. |
| Tables of tasks | `agent_task_lists`: one list for each person. `agent_task_events`: what happened to its tasks. `agent_task_contents`: what they say, which their person can erase. |
| Table of limits | `agent_limits`: what a company does not let its AI do by itself. |
| Tables of large changes | `bulk_jobs`: one line for each change to many records, and for each file brought in. `bulk_job_records`: one line for each of its records or rows, with old and new value, emptied at most 90 days after it ended. |
| The pages alone: chats | `agent_run_erase`: a person erases the words of their own chat. `agent_task_erase`: the words of their own task that is over. |
| The pages alone: limits | `agent_limits_mine`: says whether this person is an owner of the business. `agent_limit_add`: an owner sets a limit. `agent_limit_lift`: an owner takes one off. |
| The pages alone: questions | `person_asks`: a person reads the questions put to them. `person_ask_answer`: they answer one, once. |
| The pages alone: one's own large change | `bulk_job_make`: it is written down. `bulk_job_gather`: its records are noted. `bulk_job_show`: the list is closed and counted. `bulk_job_turn`: the one yes, pause, go on or stop. `bulk_job_take`: hands out the next records. `bulk_job_mark`: notes what became of them. `bulk_job_undo`: puts together the change that puts it back. `bulk_job_look`: how far it is. `bulk_jobs_mine`: the list of one's own. `bulk_job_rows`: its single records. `bulk_job_reasons`: why some were left as they are. |
| The pages alone: for an owner | `bulk_jobs_company`: which large changes run, whose and how many records, without values. `bulk_job_company_stop`: an owner stops one. |
| The pages for one's own, the worker for all | `agent_run_open`: reads how a chat stands. `agent_run_append`: adds what happened; the worker can never say yes for a person. `agent_run_words`: reads its words. `agent_runs_of`: lists a person's chats. `agent_tasks_open`, `agent_tasks_append`, `agent_task_lists_of`: read a person's tasks, add or tick one, say which lists there are. `agent_limits_of`: reads the limits of a company. |
| The worker alone | `agent_run_due`: which chat needs work next. `agent_run_heard`: "I am still at it". `agent_run_save`: keeps how a chat stands. `agent_task_lists_worked`: where a chat took on tasks. `agent_run_people`: finds a colleague by name, in that company. `agent_run_ask`: puts one question to one colleague. `agent_run_asks`: hears the answers to its own questions. `bulk_jobs_due`: which large changes and files go on; pauses those of who has left. |
| Older functions, said anew | `workflow_proposal_rows` and `workflow_unanswerable` leave out what an AI asks. `record_file_import` lets an import be written in many pieces, only by the person's own running job and only for rows that were checked. |
| Inner checks nobody can call | Who asks: `agent_caller`, `agent_limit_owner`, `person_works_in`, `person_askable`. Is it theirs: `agent_run_of`, `agent_tasks_of`, `bulk_job_of`, `bulk_job_left`. The rest: `agent_may_lock` (not on old values), `agent_clock` (one time for all), `person_ask_digest` (the very question that was read), `person_asks_closed` (closed in the real sign-in), `agent_ask_heard` (an answer is heard), `bulk_job_said` (how a change stands). |
| 29 guards that act by themselves | `history_kept`, `history_stays`: what happened in a chat is never changed. `limit_kept`, `limit_stays`: a limit is only lifted. `job_kept`, `job_stays`: what was done stays as it was. `run_wakes`: an answer wakes the chat. `ask_over`: a question ends with its chat. `standing_never_a_person`: none of these belongs to a machine. Behind them `agent_history_kept`, `agent_limit_kept`, `bulk_job_kept`, `agent_run_wakes`, `agent_ask_over`. |
| What the worker does by itself | It goes on with chats (four at once), large changes and files whose page is closed, as the person who said yes and only as far as they may now; once a day it looks whether who asked and who was asked are still there. |
Compared with batch 291 by the picture of the database, this is all: 11 tables, 36 functions a login can call (20, 8, 8), 19 that none can, 3 said anew, 29 guards.

**What stays closed in the real sign-in, and by which word.** `localDemoIdentity` (the local demo alone has it): kept chats and their worker, limits, large changes, files as a job. `person_asks_closed`, by the store's mode `pilot`: questions to colleagues. `STAFF_KINDS_AFTER_OWN_REVIEW`: `declareFirstPage` (own pages, the panel at the right) and `declareFileImport` (records from a file, rows that are lines). **Open there from the first day:** the new form of buttons, links that fill it in, one turn of a link or a scan. The table of what is different for people is in `AI-JOIN-1.md`.

## The pieces
| Piece, taken at | Migration | Reader |
|---|---|---|
| AI-JOIN-1 `293d33724d` (AI-BASE-1, PAGES-1, CHAT-BLOCK-1, ASK-PERSON-1, BULK-1, BUTTON-FORMS-1) | 0420 `agent_runs`, 0421 `agent_limits`, 0422 `person_asks`, 0423 `bulk_jobs`; same bytes as accepted | 309, 310 |
| EXCEL-IN-1 `8af1042caf` | 0424 `file_jobs` | 311 |

## The join, by meaning
- **Whose numbers a column holds** (PARTNER-CODES-1 beside EXCEL-IN-1). A small file asked a partner's codes and the word "their numbers"; a workbook, which goes in as a job, knew neither. A cell that is a partner's code and also the name of a thing of our own would have been linked to ours, though the person said "theirs". One place answers for both now (`named-link.ts`), and the job keeps what was said. Test in `partner-codes`.
- **A limit and a record made with its lines** (LINES-AT-ONCE-1 beside AI-BASE-1). A limit on the lines, on their step or on "many at once" saw only the record. Every kind of line counts as a step on its own type, every line as an act. Test in `assistant-endpoint`.
- **A limit on one step and a file that adds and changes** (EXCEL-IN-1 beside the steps of AI-BASE-1): the plan named one step. It names all it does, with their types, when it is planned and before each piece.
- **Kept chats make no record with its lines at once**, as EXCEL-IN-1 decided: a run taken up after a restart could not tell whether it was made. The person still reads all doubts of such a record, "And … more" one press away, in the new place at the side.
- **A row of a file that meets somebody else on the record it takes from** (TOTALS-RULE-1) is tried again in a job of a file and when it is taken back, as in a small file. A large change had its own way to go again.
- **A savepoint of an act** (TOTALS-RULE-1, `act-savepoints`): two places of EXCEL-IN-1 went back by hand; with the notes of the act now, so a limit on what is taken from a record asks again.
- **What waits for a yes** (START-1 beside ASK-PERSON-1): the list holds acts of a workflow that a clock started, about no record, and questions to the person. Its columns go by whether a workflow can propose anything, no longer by whether it names a record type.
- **The clock.** 0418 is the only one. A chat, a large change and a file have no clock: the worker asks its own list of what is due. No list of runs was added; a run of a workflow, a chat and a large change stay three things, each with its list from its piece.
- **`placeOf` was two functions of one name** after the merge, of a page for outside and of a page of one's own; the first has its own name in that file.
- **One helper for IDs that are made anew** instead of three; one word of a builder (`offerNote`) instead of two.
- **`workspace-entry.ts`**: EXCEL-IN-1 read one row to prove a right, ENTRY-SPEED-1 of batch 290 proves it by the company; the newer one stands.
- **The first question to the assistant**: 16,373 bytes before and after (limit 16,384).

### Functions that two pieces state in full: the last text, compared with each piece's own
| Function, its last text | Stated before in | What differs |
|---|---|---|
| `bulk_job_kept`, `bulk_job_said`, `bulk_job_gather`, `bulk_job_undo`, `bulk_jobs_mine`, `bulk_jobs_due`, all 0424 | 0423 | only what a file needs; the order of posting (`wave`) stands in `gather` and `undo` |
| `record_file_import`, 0424 | 0391 | the job of a file; nobody else stated it since |
| `agent_run_append`, `agent_run_erase`, `workflow_proposal_rows`, `workflow_unanswerable` | 0420, 0394 | 0422 replaces one line in each and stops where it is not there once |
| `staff_member_closed_part` (0415), `staff_part_waits` (0419) | | not stated by any piece here; the fourteen rows of formulas stand |

## By hand, all in ONE company of its own types (`batch-293-one-company`)
- **Held goods.** Paint, lots L-1 and L-2 of 5 each, L-1 held. One yes to three slips of 1, 2 and 1: two leave, one stays with "Number L-1 is held since …"; 5 and 2 lie there. Let go, the same yes takes nothing twice. The slip of the held one is of a time before the others left, so it is refused in words, as by hand; a new slip takes the 1: 4 and 2.
- **Yes in steps.** One yes to open two orders of 10.00 opens the one the yard agreed to. An order of 28.00 waits for the books, the second step, when one change to many lines makes it 56.00: the yes of the books no longer counts, one yes to many does not open it, and asked anew it begins with the yard.
- **The clock.** While one job changes forty records a clock starts a workflow of the company: forty of forty, each once, one run, and the 6.00 it read is written once. On a quiet machine the job took 2.5 seconds beside it.

## Checked in the lane (no GitHub run was started)
- **PostgreSQL:** every file of the two pieces (51), the one company, and the neighbours: application grants, migrations, `trust-substrate`, records with lines, copies, approvals in steps, held goods, clocks, limits on what is taken, every import, `batch-291-one-company`, `source-rights-everywhere`. `own-pages-speed` holds its 158 and 286 statements. `workflow-proposals-clicks` 8 of 8: without the workflow its part is gone because no column of the source names a record of the page's type any more, and the list of questions stays (`engineRows`, the cure of AI-JOIN-1).
- **`test/architecture`** whole and **`test/agent`** whole; both type projects, the build with its declarations, eslint, prettier, boundaries, names of new documents, regen, the controls' quoted lines (9,048), the picture of the database (made anew: the bytes git had put together).
- **What the assistant and the builder are told** was compared as text with batch 291 and with AI-JOIN-1: no word of either is gone. Seven recorded pages differ in the address of the style sheet alone.
- **Controls run red and restored:** `b293-limit-forgets-the-lines`, `b293-whose-numbers-in-a-workbook`, `given-record-bulk` (its line moved).
- **Reds that were ours, cured:** two savepoints (above); the list of batch 291 of every field of a kind of change (`staff-review-kinds`) had no answer for "rows are lines" and "a missing record may be made" in `declareFileImport`, `declareBudget`, `declareOpenItemCarryIn` (all three kinds are closed as a whole, so the answer opens nothing; at their own review the second is the one to weigh: a file then makes records of another type, with the right of who brings it); a list of who reads a change document lacked `file-row-records.ts` (IDs alone); the wait for the first file after a release goes live (5 to 30 s in one test); the names of the old panel in a test and a control.
- **Red by the crowd of this machine and green alone:** `bulk-jobs`, `first-page-clicks`, `own-pages-talk`, `proof3-hire-run`, `proof3-section-run`, `scan-camera-placed-clicks`, `scan-starts-clicks`, `side-page-clicks`, `step-buttons-clicks`: a click waits 15 to 30 seconds for a draft, a compile 90. Drafting was measured beside batch 291 and is not slower (10.6 s and 11.3 s of work for all offers of one design).
- **Red here and on batch 291 alike, for want of a real Docker, of control groups, of a user who is not root or of a quiet machine:** `repository-hygiene`, `dependency-boundaries`, `test-lock-observability` (not run), `code-room`, one case of `workflow-host`, `performance-budget`.

## To know
- **The type check of the tests needs 5.08 GB** (4.93 on batch 291) and has 5.24 on GitHub (`--max-old-space-size=5120` in `ci.yml`). It passes; one or two more batches and it will not. Raising the number is the orchestrator's.
- A slip drafted before its goods were held has the time of its draft. When they are let go after others of the item left, it is refused with why, and a new slip is made, by hand as by a job.
- The records of the pieces name the numbers of their own time (migrations 0398 to 0411, readers 284 to 296).

## Next
One read of the join. For it: `named-link.ts` and `linksOf` in `file-import-jobs.ts`; `factsOf` and `fileActs` in `session.ts`; `workflowColumns` in `workflow-sources.ts`; `takenSavepoint` in `file-import-jobs.ts`; the table for the owner. It lands only after the owner's own yes.
