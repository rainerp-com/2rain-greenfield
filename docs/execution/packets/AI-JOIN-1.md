# AI-JOIN-1: the five AI packets, and the forms of buttons, as one branch

Status: BUILT (with the cure after the second step; second step, on main; the first step is ACCEPTED at 24ca2bebca, `claude/review-AI-JOIN-1-join`)
CI tier: pull request
Branch `packet/AI-JOIN-1` from `packet/BATCH-287` 1144b05546 (it holds batch 286). Merged, each in a commit of its own and in this order: BUTTON-FORMS-1 274ca0cd1a, AI-BASE-1 62ef5e1a36, PAGES-1 c563d73d57, CHAT-BLOCK-1 aa75ca19f8, ASK-PERSON-1 b4af75048e, BULK-1 cc67407b22. **Second step:** main b4d5630f7b (batches 287 and 288, BUILT-IN-OUT-1) merged into it in one commit, 5362121a9d; see 'Second step: on main'. What stands above that part tells of the first step, but for the numbers and the owner's part, which are of today.

**RULE ZERO.** Nothing new is built here, so no block is new. What the five made can be put together by a company itself, as each record says; the test of all five together stands on a made-up type and is arranged with the same changes Customize makes.

## What clashed, and what was kept
| Merge | Clash | Kept |
|---|---|---|
| BUTTON-FORMS-1 | none | |
| AI-BASE-1 | the form of a button: its layout, and "Update the choices below" after a box | the layout; the button stands under its box, in the ask itself (`under` of `drawnAsk`) |
| | a group that may stay empty, and a refusal that says where it belongs | both: `optional` first, then `{ at, says }` |
| | who may press: the engine's own word, a window, an owner alone | all three, in the program, in the words of the approver and in the test |
| | the ends of the catalogue, imports, one walk of the design | the lines of both; an import that came twice stands once |
| PAGES-1 | what an address opens: a scan, a link, a code; a frame, an own page | the frame is judged first, then scan, link and code, then the own page |
| | the head of an answer: page script, frame | the frame, then the script where the page has none |
| CHAT-BLOCK-1 | `assistant-panel.ts`: changed here, deleted there | deleted; its marks and events are those of the side place |
| | AI-BASE-1's two migrations under three numbers | the same bytes, once, 0405 and 0406 |
| ASK-PERSON-1 | whether a limit is about a deed: steps, a question | both (see below) |
| BULK-1 | kinds of a deed: what it books besides, "many at once" | both: a job is "many at once" besides all else it is |
| | the sum on a card: what this deed is, whether a job was begun | both |
| | asking the limits right before a deed, in two places | one function for a job and for a single deed, with the amount a limit goes by |
| all | lists, shards, tables, counted controls, times of files | the lines of both, made again by the scripts |

## What merged without a clash and was wrong
- **The cards of a question** came into `live-parts-client.ts` by themselves, in the marks and styles of the deleted panel. They have those of the block now: "Asked", "Answer of", "Not sent". Seen by a browser in the panel and on a page (`ai-five-together`).
- **A limit on named steps held questions to colleagues.** "Asks first before Place order" was about any deed without a step. A question is no step. Test in `agent-run-rights`.
- **A job's list was not among what the AI has read.** Its preview shows old and new values, but it reads its list itself, so a colleague was asked without the AI being told what is kept from them. It is noted now; `ai-five-together`.
- **A job carried only one of its kinds and no step** to the limits that are asked before each piece. It carries all, and its step. Test in `agent-run-rights`.
- **The number of a job stood where a sum looks for a record**, so two could have counted as one. A job is about no one record.
- **"Name of this chat"**, a hidden box on every page, answered to a search for "Name" in a form (seen in `scan-starts-clicks`). It is called "What this chat is called".
- **The words of the review of a limit** say of jobs what holds now; the test of AI-BASE-1 asked for the older ones.
- **A job for "all that match"** on a list that a pressed bar narrowed takes the same narrowing, and works beside a page of the company: looked for, and right. In the test of all five.
- **BULK-1's own small fault:** two files of the pages named the database package, which their contract forbids. They take the types from the file of the job's pages.
- **Lists of batch 287 that ask for every new thing:** the new steps, the section of own pages, the records of a job and the questions of an AI have their answer there now (`design-writes`, `role-shared-tables`, `source-rights-everywhere`).
- Looked at and right: `givenAt` beside `cleared`; `agent_limit_add` with eleven answers in all callers; ASK-PERSON-1 changes two functions of AI-BASE-1 by replacing one line in each, and refuses to run where that line is not there exactly once.

## The numbers
Migrations, provisional: 0408 `agent_runs`, 0409 `agent_limits` (both in their text at 62ef5e1a36), 0410 `person_asks`, 0411 `bulk_jobs`, behind main's last, 0407 `bill_first`. They were 0405 to 0408 in the first step. **Batch 289 lands before us with 0408 to 0412, so ours become 0413 to 0416.** To do then: `git merge` main (never a rebase: BOOKS-ASK-1 stands on 24ca2bebca), `node scripts/regen-shared.mjs --after-merge origin/main`, look that the order is still the one above (the script goes by name), put right by hand the bare numbers it lists (seven comments in the program, four records), and make both pictures of the database anew. `person_asks` looks for one line in each of four functions of `agent_runs` and of an older migration and stops where it is not there exactly once. Readers 294, 295 and 296 are free on main (287 to 292 are taken). 861 shards, no gap, no number twice.
Both pictures of the database were made anew: that of the kernel is what the merges gave, that of a replayed company does not change, as nothing here changes a company's own tables.

## The points that were owed
- **ASK-PERSON-1:** (1) an amount written as money is kept wherever it stands in a list the colleague cannot open, whatever the field is called; the English words only add. Tested with a wage called "Taux horaire", and over all with a price called "Prix". (2) A talk saved before there were questions is taken up. (3) Without a money sign a figure is excused by exactly its own value. (4) Stop reaches a question asked by a chat that was opened from this one; another colleague is judged anew, for the kinds and for an amount that stands nowhere. (5) The owner's table is below, with both corrections.
- **BULK-1:** its Limits name two counts of one shelf, and by which day a count in the books is posted.
- **The other last reads** leave nothing at the join that is not done above.
- **SCAN-TURN**, a commit of its own (0ed3237330): an address that a scan goes to gets the mark of a turn, by the two functions of BUTTON-FORMS-1, for every button on a scan. Back after the yes, a page loaded again and a second tab say "done already" and offer to open it anew; the same code scanned again is another turn. `scan-turn-clicks`, with and without scripts; without the cure Back offers a second yes.

## Second step: on main
**What clashed, and what was kept** (16 files)
| Clash | Kept |
|---|---|
| `composition-root.ts`: the assistant of the demo, and the switch that made built-in orders ask for a yes | the assistant and its workers of the first step; the switch is out |
| `module-runtime-interpreter.ts`: a list read behind a record, and main's lists that work figures out by row | main's reader; behind a record it asks no count, and works out no figure of a row before that one |
| `list-behavior/index.ts`: the same, and main's portions | both; `afterRecordId` names one record |
| `document-stock-executor.ts`: imports | the two that are still used |
| `refusal-words.ts`, `serving-gateways.ts`, `line-host`, `step-buttons`, `reachability-producers.ts` | the lines of both |
| `ci.yml`, `run-matrix.sh`, `package.json`, `CLASSIFIED`, the number of tables | main's, made again by the script. `ci.yml` was taken whole: git had put the job `postgres-d` there twice and dropped `postgres-commercial-2` |
| recorded pages | written again: seven pages, only the address of the style sheet and one line of the page's script, as in the first step |
| `company-rule-pins.json` | taken again; compared with main as text: the two kinds of change for pages, three buttons for an owner, the list "Asked of you", the parts offered on record pages, and nothing else |

**What merged without a clash and was wrong**
- **The AI could enter no currency any more.** It knew the currencies from the forms of the built-in orders, and those are gone: "CAD is not a currency code such as CAD", on every record. The same on main today. It takes what the platform knows now, and still none that nobody named. `agent-limits-amount`.
- **The first request of "Describe a change" was three bytes over its limit**, as both sides had added words. One word less in the line for pages.
- **Nine shards were over their time**, filled by both sides. Twelve files moved.
- **A refusal in a job began with the code of the engine**, such as `INVENTORY_COUNTED_LATER:`. The person reads the sentence alone.
- **A page of the company's own was measured against one list** of 10,000 records. LIST-SPEED-1 made that list's page 111 ms where it was 2,000, so the page was "slower" without having changed (195 ms, 206 to 225 before, the same 157 statements). It may cost no more than its parts as lists of their own: in milliseconds less than was allowed before. `own-pages-speed`.
- **"Such as placing a purchase order"** on the form of a limit says "the order"; a comment names no built-in record.
- **Two counts of one shelf in two jobs**, the later one first: BULK-1 had it as a limit. COUNT-ORDER-1 cures it; proved for two jobs in `bulk-stock-days`, and its Limits say so.
- Looked at and right: a job goes in the order of the days beside COUNT-ORDER-1, TAX-IN-COST-1 and MADE-COST-1; the operations of MADE-COST-1 are "Money, stock and postings" for `risk.ts`, so a limit holds them; its buttons, and those for own equipment, are pressed by a person alone, as all buttons of an engine; an action with a step of BILL-FIRST-1 beside it stays refused to the AI and to a job, as every action with such a step; "the same paper is never taken twice" is asked where the deed is done, so it holds for the AI as for a person. Main has no new source of lists, so none needs an answer for what the AI reads. The list of steps and the two groups "posts" and "sends" hold both sides.

**The tests that stood on built-in records** prove the same on "Barrel order", a type made in Customize with its lines, amounts and "Place order" (`test/helpers/barrel-orders.ts`): `agent-run-worker`, `agent-limits-amount`, `ai-limits-button`, `person-ask`, `side-page-clicks` (words), `assistant-chats`, `assistant-panel` (it left the list of the frozen design). `bulk-agent`: orders, claims, and supplier bills of the company's own, with the entries in the books counted. `bulk-stock-days`: goods from the company's own arrivals. What is different, and why:
- "Total with taxes and charges" as the amount of a limit was worked out for the built-in orders alone. The limit goes by the order's own "Total", 20,000.00 to the cent.
- A bill that was issued is "not done" when the AI is told to issue it again; the built-in one was "left as it is". The engine of a company's own bills says no itself. Nothing is booked twice.
- Bills in place of invoices with goods sent out: "nothing to bill" is a bill without a line.
- `look` and `document-stock-valued` stay on the frozen design, as main put them there: they look at the retired pages and post the retired receipt themselves. What the AI pieces changed in them is proved on own types in `assistant-panel`, `bulk-stock-days` and `bulk-rest`.

**What ran on main** (Node 22.22.2, PostgreSQL 16, the machine's Chromium; no more than what the merge could touch)
| What | Result |
|---|---|
| `ai-five-together`, `scan-turn-clicks` | 7 of 7, 1 of 1 |
| PostgreSQL: all of the five packets, the new ones of 287, 288 and BUILT-IN-OUT-1, `source-rights-everywhere`, and lists, counts and transfers whose code clashed | 76 files, 617 tests, 0 red at the end |
| Unit, agent, compiler and integration files that either side changed, `company-rule`, `design-writes` and `role-shared-tables` among them | 194 files, 3,082 tests, 0 red at the end |
| `part-pairs` | 11 files, 1,926 tests, 0 red |
| `compile-perf`, alone on the machine | 5 of 5 |
| The whole `test/architecture` | 56 files; red are the six tests below, which this machine cannot run |
| Browser specs `assistant-chats`, `assistant-panel`, `look`, `planner-map`, `meta-sales` | 10 of 10 |
| Controls that quote what the merge put together, or run on a test that is new here, by the official runner: `ls1-other-company-counted`, `x6-w5-count`, `list-filters-count-equals-list`, `today-sum-ignores-matching-records`, `b270-post-refusal-lost`, `bulk-asked-again-after-a-deadlock`, `ask-hidden-amount`, `bulk-shipped-stock-in-its-order` | 8 red as declared, restored |
| Types (both projects), eslint and prettier on all that differs from main, `regen-shared --check`, `check-expected-red`, `check:schema` (411 migrations), `check:boundaries`, the shipped and the demo release as compiled | clean |
| Both pictures of the database, made anew | the same bytes as committed |

**Every red seen, and its cause**
- The faults of the merge named above: `agent-limits-amount` (currency), `customization-two-stage-draft` (three bytes), `test-reachability` (shards), `own-pages-speed` (the measure).
- `surface-data-binding`, `company-rule`: recorded pages and pins, taken again and compared.
- `bulk-shipped-stock-in-its-order`: without the order of the days COUNT-ORDER-1 now stops the second test's harm by itself, and says so. The control names that reason; before the repair it was red for another one than it declared.
- `agent-run-worker`, `bulk-agent`, `ai-limits-button`, `bulk-stock-days`, `figure-lists`: my own steps while I moved them to own types (a release that did not go live, a reference left out, the end of a word, a bound that said nothing). `figure-lists` has a new case for a list read behind a record: 206,620 lines read, 376,600 without the cure; its bound lies between.
- `record-claim-fidelity`: a scratch file of mine lay in the tree; green without it.
- **For a machine with a real Docker, or a user who is not root:** the same as in the first step: `dependency-boundaries` 17 to 19, `repository-hygiene` 10, and `test-lock-observability` 8 and 20 ("the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease"); that file ran to its end this time.

**Not run:** the full CI; the other PostgreSQL, unit and browser files; the other controls; a real AI service; the real sign-in; an upgrade of a company that has data from main to this.

**What a reader reads now** (only what is new since 24ca2bebca)
1. The merge 5362121a9d, in `module-runtime-interpreter.ts` (`listSharedRecords`, `listPageByRowSql`: `behind`, `uncounted`), `list-behavior/index.ts`, `composition-root.ts`.
2. The currency: `#unsupportedValue` in `packages/operations-agent/src/session.ts`, six lines.
3. What a job says of a refusal: `withoutCode` in `bulk-jobs.ts`.
4. Two sentences: the hint in `ai-limits-action.ts`, the line for pages in `declare-first-page.ts`.
5. The tests on own types: `barrel-orders.ts`, `bulk-stock-days`, `bulk-agent`; the new case in `figure-lists-cases.ts`; the measure in `own-pages-speed`; the control `bulk-shipped-stock-in-its-order`.
6. FOR THE OWNER: the sentence on amounts held back, "asks before every change", and the last paragraph.
7. The cure of the empty part: `engineRows` in `page-part-answers.ts`, and the case `workflow-off-and-back.ts`.
The four migrations are the same bytes under new numbers. No right, login or function is new.

## Cure after the second step: a part that nothing can stand in
- **Cause.** Since ASK-PERSON-1 the source of what is asked of a person is there in every design that keeps something for each company, also without a workflow; it then names no record. The page went on to ask it for the rows of its own record, the read refused that ("changed"), and the part stayed, empty, with the words that it could not be read. Seen red on f97f08017a: `workflow-proposals-clicks`, step 4, one part where none was due.
- **The lines.** `engineRows` in `apps/web/src/page-part-answers.ts`: a source of which no column names a record of the page's type (`narrowsTo`) gives nothing there, for everybody, as a source that is gone. It goes by what the source says of itself. It is the same for every source, also where a workflow on another type stays. Lists, the menu, rights and what is offered did not change.
- **The new case**, `test/helpers/workflow-off-and-back.ts`, in the same file on the same database: the list "Asked of you" in the menu, an open question in it, parts on the pages of two made-up types. Without the workflow: no part, the list and the question stay. Put back: one part on each page. Taken off again: gone, the question stays.
- One stub of a source in `company-code-joined` said nothing of its columns, which no real one can; it now names its record. The older click test is as it was.
- **Ran:** `workflow-proposals-clicks` 8 of 8 (red before the cure, 3 of 5), `person-ask` 17, `own-pages` 20, `workflow-proposals-design` 4, `record-parts-rows` 5, `company-code-joined` 11; types (both projects), eslint and prettier on the files touched, `regen-shared --check`, `check-expected-red`. `company-rule` was not run: no offered part moved. No full CI; no migration, right, login or function.

## FOR THE OWNER: everything new, in one place (it takes the place of the tables of the five)
Nothing lands before your yes. "The pages" is the program that answers a person's browser; "the worker" is the program that goes on in the background. Both have a login since long.

**Logins, roles, rights on tables: none is new.** Neither login can read or change one of the new tables directly; each has only the functions named here, and each function asks again who is there. An AI employee, an automation and a robot are refused wherever it says "a person".

**Eleven new tables**
| Table | What is in it |
|---|---|
| `agent_runs` | One line for each chat of the AI: whose it is, in which company, how far it is. |
| `agent_run_events` | What happened in a chat, step by step, without its words; nobody can change or delete it. |
| `agent_run_contents` | The words of a chat, which its person can erase. |
| `agent_run_saves` | How a long chat stood at one moment, so that it opens quickly. |
| `agent_messages` | Which chat wrote to which other chat of the same person. |
| `agent_task_lists` | One line for each list of tasks that a person shares with their chats. |
| `agent_task_events` | What happened to those tasks; nobody can change or delete it. |
| `agent_task_contents` | What the tasks say, which their person can erase. |
| `agent_limits` | What a company does not let its AI do by itself, such as "asks first above 5,000.00 CAD"; a limit is lifted, never changed. |
| `bulk_jobs` | One line for each change to many records: whose, what is changed, how far it is. |
| `bulk_job_records` | One line for each record of such a change, with its old and new value; the values go once it can no longer be put back, at most 90 days after it ended. |

The list of questions of workflows (`workflow_proposals`) is there already; it now also holds what an AI asks a colleague.

**Functions the pages alone can use** (for the person who is signed in, in the company they work in)
| Function | In plain words |
|---|---|
| `agent_run_erase` | A person erases the words of their own chat, and with it its questions and answers; never those of somebody else, and never while it works. |
| `agent_task_erase` | A person erases the words of their own task that is over. |
| `agent_limits_mine` | It says whether this person is an owner of the business; it changes nothing. |
| `agent_limit_add` | An owner of the business sets a limit for the AI; nobody else can, and a limit only takes away. |
| `agent_limit_lift` | An owner of the business takes a limit off again; nobody else can. |
| `person_asks` | A person reads the questions that were put to them, and no others. |
| `person_ask_answer` | The person who was asked answers, once; nobody can answer for them, also not who asked. |
| `bulk_job_make` | A person writes down which change they mean for many records; no record is changed by it. |
| `bulk_job_gather` | The records that are meant are noted, as they are now; no record is changed by it. |
| `bulk_job_show` | It closes that list and gives the number, before the yes. |
| `bulk_job_turn` | A person says the one yes, pauses, goes on or stops, for their own change; the same yes twice counts once. |
| `bulk_job_take` | It hands out the next records of their own running change, those of an earlier day first. |
| `bulk_job_mark` | It notes what became of each of them. |
| `bulk_job_undo` | It puts together the change that puts their own earlier one back; it cannot begin while the last records are still being done. |
| `bulk_job_look` | A person sees how far their own change is. |
| `bulk_jobs_mine` | A person sees the list of their own changes. |
| `bulk_job_rows` | A person sees single records of their own change, with old and new values; an owner cannot see those of others. |
| `bulk_job_reasons` | A person sees why some of their records were left as they are, counted by reason. |
| `bulk_jobs_company` | An owner of the business sees which changes run, whose and how many records, without any value. |
| `bulk_job_company_stop` | An owner of the business stops one of them; what was done stays done. |

**Functions both the pages and the worker can use** (the pages for the signed-in person's own; the worker for the chats of everybody, because it does the work of all)
| Function | In plain words |
|---|---|
| `agent_run_open` | It reads how one chat stands. |
| `agent_run_append` | It adds what happened: the pages only what the person does, the worker only what the AI does, so the AI can never say yes for a person. |
| `agent_run_words` | It reads the words of one chat. |
| `agent_runs_of` | It lists a person's chats in one company. |
| `agent_tasks_open` | It reads a person's list of tasks. |
| `agent_tasks_append` | It adds or ticks off a task of that person. |
| `agent_task_lists_of` | It says which lists of tasks a person has. |
| `agent_limits_of` | It reads the limits of one company; it cannot change them. |

**Functions the worker alone can use**
| Function | In plain words |
|---|---|
| `agent_run_due` | It says which chat needs work next. |
| `agent_run_heard` | It says "I am still at it", so that no second worker takes the same chat. |
| `agent_run_save` | It keeps how a long chat stands. |
| `agent_task_lists_worked` | It says where a chat took on tasks. |
| `agent_run_people` | The AI finds a colleague by name, at most 50 names at a time, only in the company it works for. |
| `agent_run_ask` | The AI puts one question into one colleague's list, never to a machine, and never more than 100 open ones for one person in one company. |
| `agent_run_asks` | A chat hears the answers to its own questions and no others; the question of somebody who has left is closed. |
| `bulk_jobs_due` | It says which changes to many records go on; at the same time it stops one that was paused for 90 days, empties one whose time is over, and pauses those of whoever has left. |

**Two older functions of the pages** say what they said: `workflow_proposal_rows` and `workflow_unanswerable` leave out what an AI asks, so the lists of workflows stay as they are.

**Checks that no login can call** (they only work inside the functions above)
| Check | In plain words |
|---|---|
| `agent_caller` | Who is asking: this person, or the worker. |
| `agent_run_of`, `agent_tasks_of` | Is this chat, is this list of tasks, theirs? |
| `agent_may_lock` | It refuses to work on old values. |
| `agent_clock` | What time it is, for all in the same way. |
| `agent_limit_owner` | Is this a person, in this company, and an owner of the business? |
| `person_works_in` | Does this person work in this company today? |
| `person_askable` | Can this person be asked: an account that is active, and a role there? |
| `person_ask_digest` | Is it the very question that was read? |
| `person_asks_closed` | Is this the real sign-in, where questions to colleagues are closed? Then none is read, put or answered. |
| `agent_ask_heard` | It marks an answer as heard, and closes the question of somebody who has left. |
| `bulk_job_of` | Is this change to many records theirs? |
| `bulk_job_left` | Does its person still work there? |
| `bulk_job_said` | It tells how such a change stands, in one form for all. |

**Guards that act by themselves** (nobody can call or go round them; five functions stand behind them, and one that was there)
| Guard, on which tables | In plain words |
|---|---|
| `history_kept`, `history_stays` on the eight tables of chats and tasks (`agent_history_kept`) | What happened in a chat is never changed or deleted, also not by whoever installs the program; only words can be erased, once. |
| `limit_kept`, `limit_stays` on the limits (`agent_limit_kept`) | A limit is never changed or deleted, only lifted. |
| `job_kept`, `job_stays` on the two tables of large changes (`bulk_job_kept`) | What was meant and what was done stays as it was, until its values are emptied after their time. |
| `run_wakes` on the chats (`agent_run_wakes`) | An answer that nobody has heard yet wakes the chat, and a chat with an open question looks at it once a day. |
| `ask_over` on what happens in a chat (`agent_ask_over`) | A question ends when the chat that asked it ends, or its time is over; it is never called "no reply" where there is an answer. |
| `standing_never_a_person` on chats, lists of tasks, limits, large changes and questions | None of these can belong to, or be put to, a machine instead of a person; this guard was there before. |

**What the worker does now**
- It goes on with every chat that has something to do, up to four at once, also when the page is closed.
- It goes on with changes to many records whose page is closed, as the person who said yes and only as far as they may today.
- Once a day it looks whether who asked and who was asked are still there.

**What is different for people**
- **The AI does at once what it is asked**, without asking first, as you decided on 28 December; a limit makes it ask, or forbids. Adding a limit is by hand, by an owner.
- **An AI employee whose setting for money is "ask"** now also asks for a step that books or names an amount.
- **Chats go on** when their page is closed, and may write to each other; everybody sees only their own, you too.
- **The AI may ask a colleague** by name, and tells who asked. It is told first what the colleague may not see. An amount from a list they cannot open is held back when it is written as money, or when its field has a money word in its name; a bare number of another field, or the same said in words, passes. A question for you stands in the record of ASK-PERSON-1: shall questions go out at once at the start?
- **One change to many records** asks for one yes, with the number and examples; a record that somebody changed since is left alone and named; changed fields can be put back.
- **One change that books many slips books them in the order of their dates**, so that a later one does not block an earlier one.
- **Every form of a button** has one question under the other, and a refusal stands beside the box it is about.
- **A link can open such a form filled in.** It never does anything: the person still reads it and says yes. Secret and hidden values never stand in a link.
- **After a yes the Back key says "done already"** for a form that a link or a scan opened; the same code scanned again is a new one.
- **A company can make pages of its own** and arrange the panel at the right for each role. For the record at the side of such a page, a record page may stand in a frame of our own site, never of another.

**What stays closed behind the real sign-in**
- The kept chats, their worker, their tasks and the limits: there the assistant is the one talk of before, in memory, and it asks before every change.
- Questions to colleagues, because only a kept chat asks them.
- Changes to many records, by the AI and by the button, and their worker; a plan there has at most twelve steps.
- Pages of one's own, the arranged panel, and the talk, list and tasks as parts of a page: the changes that make them cannot be approved there.
- **Open there from the first day**, as they are only another form of what is there: the new form of buttons, links that fill it in, and the one turn of a link or a scan.

This list was held against the picture of the database, made anew: between main b4d5630f7b and this head there are 11 new tables, 36 new functions that a login can call, 19 that none can, 2 changed ones, 29 guards on tables, no new login, and no right on a table for either login. Each stands above; nothing else is new there.

## What ran in the first step, on the joined program (Node 22.22.2, PostgreSQL 16, the machine's Chromium)
| What | Result |
|---|---|
| All five at once: `ai-five-together` (new), six parts by clicks, on a type called Barrels and a scripted model | 6 of 6 |
| One scan, one turn: `scan-turn-clicks` (new) | 1 of 1; red without the cure |
| PostgreSQL: every file the five add or change, their neighbours, and all 42 that BUTTON-FORMS-1 could not run | 117 files, 0 red at the end |
| Unit, agent, compiler, integration and page files that touch what was joined | 166 files, 2,414 tests, 0 red at the end |
| `part-pairs`, for the first time to its end | 11 files, 1,926 tests, 0 red |
| `compile-perf`, alone on the machine | 9 of 9 |
| The whole `test/architecture` | 56 files; red are five tests that this machine cannot run, below |
| Browser specs `assistant-chats`, `assistant-panel`, `look`, `planner-map`, `meta-sales` | 10 of 10 |
| Controls that quote a joined line or a renamed file, by the official runner: `ask-answer-in-time-counts`, `ask-hidden-amount`, `ask-note-never-a-yes`, `link-hidden-choice`, `bulk-limit-after-the-start`, `ba2-right-of-the-answer`, `be-assistant-setting-skips-the-warning`, `ai-settings-decide-asking`, `learn-tour-banner-on-refused-screen`, `pages1-second-press-unasked` | 10 red as declared, restored |
| Drafting of `combined-business-publish-set-2`, side by side with batch 287 | 61.6 s, there 61.0 s |
| Types (both projects), eslint and prettier on all that differs from batch 287, `regen-shared --check`, `check-expected-red`, `check:schema`, `check:boundaries` | clean |

**What a customer without rules is offered** (`company-rule`) was pinned again. Compared kind by kind with batch 287, only these moved: the two kinds of change for pages, three buttons for an owner on the page of the company, the list "Asked of you", and the parts offered on record pages.

**Every red seen, and its cause**
- `scan-starts-clicks`: the hidden box "Name of this chat"; cured. My own part in it scanned again on the page "done", which finds nothing there on batch 287 either (Limits); the part has a file of its own now. The file's own six parts were green in that same run, and it was not run again.
- `person-ask`: my new parts looked for a column of another name, for a list that a person without a sign-in cannot have, and for an amount where none had been read. The tests were wrong.
- `design-writes`, `role-shared-tables`, `source-rights-everywhere`: see above. The last one reads with a pool of its own, where the answers of a server were not set up; set up in the test's helper.
- `surface-runtime-contract`: BULK-1's fault above. `surface-data-binding`: seven recorded pages, written again; they differ in the address of the style sheet and one line of the page's script.
- `clock-corrections`, `document-sends-carried` (two of the 42): they read the box of a button in its old spelling; they read the new one, with its explanation.
- `own-pages-talk`: a click waited over 15 seconds while six other runs shared the machine; alone green, 3 of 3.
- `ai-five-together`: while it was made my script and my locators, never the program. When all was over it was red once more: on a quiet machine 400 records were done before the Stop came. The test holds half of them back now until the Stop was pressed; green quiet and beside other runs.
- Types were killed twice for lack of memory beside other runs, and four workers of my queue by a time limit; what they were at ran again.
- **For a machine with a real Docker, or a user who is not root:** `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"; `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline"; `test-lock-observability` "the matrix refuses to run when it cannot record its lease" (the file then ran out of its time here, so its later tests did not end).

## Limits, and what is not proven
- **On the page "done" of any button a scan does not know the company**, so a code of one company is "not on any record" there; people go back to the list first. The same on batch 287, not of the five; small: `submitStepButton` gives its page no company.
- **A scan that answers a question of a button** starts today only "Count one on the lines", which writes nothing by itself; it has the turn as well, but a button that writes and is filled by a scan does not exist to be tested. A Task that a scan starts keeps its own state, as before.
- **A job over many records by the AI** asks a limit above an amount more often than needed: what a posting rule books is known for one record, not for a job, so it asks. The same where a limit goes by an amount that the step does not name itself.
- **A limit on a sum that is set while a job runs** looks at that job alone, not at what the chat did before it. The next deed of the chat counts all.
- **Goods written down for a moment before a later count**: a person reads on the page, before the yes, that the stock will differ from what was counted (COUNT-ORDER-1). In a company without its stock in the books the AI and a job post such a movement without that sentence; it is no refusal for a person either.
- **No form names a currency of the company any more**, so the AI asks for it unless a record it read or the person names one.
- **A list read behind a record** works out fewer figures than one read page by page, about half; it is not one way through the lines in all.
- What another chat read and told this one is searched for amounts, but its kinds are not named to the AI. The same said in words is not stopped.
- Not run: the full CI, the other PostgreSQL and unit files, the other controls (their lines did not change), other browsers, a phone, a screen reader, a real AI service, the real sign-in.
- One version of the program at a time was tried.

## Test it yourself (local demo, ten minutes)
1. The page of your company, "More", "Hold the AI back": "Asks first", "Many changes at once", above 500 CAD.
2. In the panel: "raise the price of all parts with BOLT in their name by five percent". Read the card. Write "ask Ben first" instead of yes.
3. As the other person open "Asked of you", answer. Then say yes as the first, press Stop, and write "undo that".
