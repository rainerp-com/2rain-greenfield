# ASK-PERSON-1: something that runs asks a person, and goes on with the answer

Status: CODE FINAL (slice 1; the three faults of the code's read, REVISE at 2f0396e32, are cured; joined with AI-BASE-1 at 555236cce)
CI tier: pull request
Branch `packet/ASK-PERSON-1` from `packet/AI-BASE-1` f49789b48, with `packet/BATCH-286` 067b1f1af and `packet/AI-BASE-1` 555236cce merged; the list where workflows ask lives in the first. Critical: rights, company separation, once only. Migration 0405 here; 0410 since AI-JOIN-1. Design read: `reviews/ASK-PERSON-1-design.md` on `claude/review-ASK-PERSON-1-design`, REVISE at ff9a39e1d, no second read; its cures 1 to 11 and "take along" are in.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** One block, the question with an answer: a row of the one list there is (`northstar.workflow:source.open`) and an entry of the step catalogue ("Answer") beside it. A company puts both on a page in Customize, by hand or by the assistant, renames, moves and takes off both. No page, no second list, no second table, no kind of change; no type or trade is named.

## For the owner: what is new in the database (nothing lands before your yes)

**Joined: the list that counts now is "FOR THE OWNER" in [AI-JOIN-1](AI-JOIN-1.md); this one stays as it was read.**
No new login, role, permission or right on a table. "Pages" is `north_star_runtime`, "worker" is `north_star_workflow_worker`. Every new function that a login can call: SECURITY DEFINER; all: fixed `search_path`, nothing for PUBLIC, closed behind the real sign-in.
| Function | Login | Does | What it asks inside | In plain words |
|---|---|---|---|---|
| `agent_run_people(run, text)` | worker | reads | active account and live role in the company of that run; at most 50 names | The AI finds a colleague by name, to ask them. |
| `agent_run_ask(run, ask, …)` | worker | writes | the run is held and waits for a PERSON under this ID, never for a yes; the one asked works there; not 100 open already in this company | A run puts one question in one person's list. |
| `agent_run_asks(run)` | worker | reads; takes back | answers this run has not noted, and whom it asked that has left; a run whose own person has left loses its questions | A run hears its own answers and no others. |
| `person_asks(company, ask)` | pages | reads | the signed-in person, no AI, only what is asked of them, where they work today | Each person sees the questions put to them. |
| `person_ask_answer(ask, digest, answer)` | pages | writes | the same, asked again when the run is locked; still open, in time, the very question that was read; its run is not stopping | Only the person asked answers, once. |
| `agent_run_append`, body changed | both, as today | writes | the worker may note an answer that stands in the list, as an answer and never a yes; the run's own person no longer answers for somebody else. It also marks a question heard, over or taken back, and closes those of a run that ends or is stopped | The answer is always the asked person's own. |
| `agent_run_erase`, body changed | pages, as today | erases | as today | Erasing a chat erases its questions and their answers. |
| trigger `run_wakes` on the chats | none can call it | sets when a worker looks | an answer that is not noted: now; an open question: within a day | An answer is never left lying. |
| trigger `ask_over` on what happens in a chat | none can call it | closes questions | a wait ended without an answer, or the chat ended; refuses "no reply" where there is an answer | A question ends with the chat that asked it. |
| trigger `standing_never_a_person` on the questions | none can call it | refuses | whether the one asked is a person; the function was there before | Nobody can ask a machine as if it were a colleague. |
| five inner helpers: `person_works_in`, `person_askable`, `person_ask_digest`, `person_asks_closed`, `agent_ask_heard` | none can call them | the first four read; the last marks an answer as heard, and closes the question of somebody who has left | they are the checks named above, each written once | Parts of the functions above, no doors. |
| `workflow_proposal_rows`, `workflow_unanswerable`, bodies changed | pages, as today | reads | also: only what a workflow asked | The lists of workflows stay as they are. |

**Wider:** the AI's worker reads names of the people of a company. **Narrower:** nobody answers a question put to somebody else.
**A question for you, asked by the orchestrator:** the assistant writes the question itself and has seen all you may see. Before each question we tell it what the colleague may not see of what this chat itself has looked up, and stop a hidden price, cost or wage as a figure: written as money it is stopped wherever it stands in a list that the colleague cannot open, whatever the field is called; without a money sign, English words in the name of the field tell. The same said in words is not stopped. Shall questions go out at once at the start? A limit "Asking another person something" holds them.

## What a person notices
- **Who is asked** opens their list, on a phone or a desk: what is asked, by whose assistant, since when. "Answer" opens one field of the right kind (done, text, number, day, choice), or "Not done" and why, or "Somebody else should do this" and who. Then "This is told", then the yes. It says that the assistant wrote it, that it never needs a password, and that it is no approval.
- **Who asks** sees in the chat what was asked, of whom, and the answer. They go on talking; a plan that waits for their yes stands beside it. An open chat says "Waits for Ben Cole".
- **Refusals**: not theirs, not there, another company: "This is not here for you to answer." Answered; taken back; too late; changed: each in its own words.

## How it holds
- **Once.** Question, wait and the tool's answer are one transaction. The answer stands in the list first; the run notes it and marks it in one more. An open answer keeps the run due, whatever its worker writes meanwhile.
- **In time** is the moment of the press. Answers are heard before time runs out, also for a paused or stopped run.
- **Waiting** costs no worker and no model. No reply by the time (7 days unless said, no highest number) is an answer too. Once a day the run looks whether both people are still there.
- **An answer is data** (`<answer-data>`): it answers its question and nothing else, stands under the name of who gave it also after a summary, and is not the presence of who asked: `SomebodyThere` of AI-BASE-1 alone says that, so a limit for "nobody is in the chat" holds.
- **What they may not see** (`ask-figures.ts`): before each question the AI is told the kinds, of all this chat has read by then, each once for each person. Amounts are taken out of the question and its options and looked for in all the run was ever given, also through other chats. One from a field hidden from them, or from a price, cost or wage field they cannot open, is refused; also rounded or written otherwise. Written as money, only the very same money that they may see excuses it, never a count. A worked-out one comes back once. **It catches copies of amounts, not meaning.** Written as money it is kept wherever it stands in a field of a list they cannot open; only without a money sign the name of the field tells (AI-JOIN-1).
- **A limit** of the kind `askPerson`, or on everything: the question does not go out, and the run's person reads it in the chat. The yes to exact words is not built, so "asks first" also means that nothing is sent. A limit above an amount is not about a question.
- **Stop and Stop all** end a chat that waits for somebody else too, and its question goes. An undo beside an open question works.
- **100 open questions of assistants** for one person in one company is the end; before that the AI is told how many wait. It is told that nobody gets a message, and says so.
- **One kind of row hides no other**: too many of one are named as not read, the others are shown.

## The shape, for DOOR-1 and START-1
`asked_by` is an open kind (`workflow`, `agent`); one CHECK names for each what it has and ends in `ELSE false`; `proposal_id` is the key, (run, cursor) stays unique. DOOR-1 adds `app` there and in the WHERE of `workflow_proposal_rows`, its own reasons for a lapse, and the list's name. The column "Asked by" is here. From START-1, part C: a view over such rows that tells, for the notice.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
- **Done when:** `test/postgres/person-ask.test.ts`, 17 of 17. By HTTP on a list made in Customize, and the real Stop, Stop all and Undo; killed at 8 moments, one question and one answer each time; nobody else answers; both people gone; late, stopped, paused; no yes in the database; the 101st question; 501 rows; a plan's yes beside an open question; a limit; a price after a summary and through another chat.
- **After the cures and the join:** the 16 unit and agent files that name what changed, 232 of 232; on PostgreSQL `agent-run-worker` 25, `agent-run-store` 12, `agent-limits-amount` 15, `ai-limits-button` 5; both type projects, eslint, prettier, `regen-shared --check`, `check-expected-red`; `db/schema.snapshot.json` made again. Red without its cure: Stop; a count that excuses a wage; the second telling; the count by company; an erased chat; `givenAt`.
- Before them: all unit and agent tests ran once in two parts (over 6,000), the second after the merge of AI-BASE-1. Every red was cured and its file run again green, but the two below.
- PostgreSQL beside it: `agent-run-worker` 22, `agent-run-store` 11, `ai-limits-button`, `application-grants`, `engine-grants-explicit` (26 together with the store), `workflow-proposals` 11, `workflow-told-doors` 7, `workflow-query-told` 4, `workflow-words-kept` 4, `workflow-record-created-approval`, `source-more-clicks` 5. Browser: `assistant-chats` and `assistant-panel`, 4 of 4.
- Types, eslint and prettier on the files touched, `regen-shared --check`, `check-expected-red`: green.
- **Controls run red and restored (7):** ask-note-never-a-yes, ask-never-under-a-yes, ask-own-person-answers, ask-only-the-asked, ask-right-gone-meanwhile, ask-hidden-amount, ask-answer-in-time-counts. Two older ones quote their line as it is since the merge, and were not run again: be-assistant-setting-skips-the-warning, ba2-right-of-the-answer.

## Not checked, and what I saw on the way
- **Two unit tests stay red:** `role-shared-tables` (the tables of 0394 are not in its list; cured on `packet/BATCH-286` since) and `unit-parts` (12 files of other lanes have no time; 10 are allowed).
- **Architecture: 516 ran, 509 green.** One red was mine and is cured. Six need a real Docker or a user who is not root: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- `fresh-tenant-full-replay-schema.snapshot.json` was not made: over 8 minutes here, and the numbers move at the join. `db/schema.snapshot.json` is made.
- Of the small points of the read, not done: a number that the chat's own person typed as a count ("42 pieces") excuses a wage of 42; where no page has the list, the AI does not say that nobody sees the question. What another chat read and told this one is looked through for amounts, but its kinds are not named to the AI.
- No real AI: whether one words its questions well, or uses them too often, is not known. How often an amount is refused is not measured, nor 10,000 open questions.
- The general form of a button puts a long text field beside its label on a phone. Readable, not pretty; it is every button's form, so not changed here.
- Somebody of support with an account and a role is a colleague like any other here. No mark for them exists.
- The list of chats says "Waits for an answer of somebody else"; the open chat names them.

## For the join
- **AI-BASE-1 at 555236cce is merged.** `givenAt` stands beside `cleared`; an erased chat forgets its questions, what was told of whom and the amounts asked about, also in memory. While somebody is asked, a chat has to be stopped before it is erased.
- **`assistant-panel.ts` goes away.** What a person sees, all in the talk: (1) "Asked Ben Cole", the question and what may be chosen: kind `between`; (2) "Answer of Ben Cole", the question and what was said, or that nobody answered, or that they are not here any more: `between`; (3) "Not sent, because your company wants a person to ask it: to Ben Cole": `trouble`; (4) "Waits for Ben Cole" as the standing of the chat. `question` is for the chat's own person and would need whom it is put to, and that nobody presses anything there. The words of (3) and the entries are proved by `person-ask` ("a company that wants a person to ask"), (4) by "an open question keeps nobody from their own chat". That the panel draws (1) to (4) was looked at once on a phone's size; no test keeps it.

## Slices left
| | What works | Needs |
|---|---|---|
| 2 | On a record; files and records as answers; a role (fewest open, then asked longest ago, then ID); the yes to exact words; notice, reminder, who is away | START-1, part C |
| 3 | A workflow asks (`ask` beside `propose`); a person asks a person | 2, DOOR-1 slice 2 |

**Left out:** approval steps (a lane of their own), whose rights a run by the clock has (START-1), anything sent outside.
