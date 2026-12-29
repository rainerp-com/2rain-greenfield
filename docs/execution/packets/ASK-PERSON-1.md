# ASK-PERSON-1: something that runs asks a person, and goes on with the answer

Status: BUILDING (slice 1 is built with the eleven cures of the design's read; its last gates run)
CI tier: pull request
Branch `packet/ASK-PERSON-1` from `packet/AI-BASE-1` f49789b48, with `packet/BATCH-286` 067b1f1af merged, because the list where workflows ask lives there. Critical: rights, company separation, once only. Migration 0405 here (0495 to 0498 at the join, provisional). Design read: `reviews/ASK-PERSON-1-design.md` on `claude/review-ASK-PERSON-1-design`, REVISE at ff9a39e1d, no second read; its cures 1 to 11 and "take along" are in.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** One block, the question with an answer: a row of the one list there is (`northstar.workflow:source.open`) and an entry of the step catalogue ("Answer") beside it. A company puts both on a page in Customize, by hand or by the assistant, renames, moves and takes off both. No page, no second list, no second table, no kind of change; no type or trade is named.

## For the owner: what is new in the database (nothing lands before your yes)
No new login, role, permission or right on a table. "Pages" is `north_star_runtime`, "worker" is `north_star_workflow_worker`. Every new function: SECURITY DEFINER, fixed `search_path`, nothing for PUBLIC, closed behind the real sign-in.
| Function | Login | Does | What it asks inside | In plain words |
|---|---|---|---|---|
| `agent_run_people(run, text)` | worker | reads | active account and live role in the company of that run; at most 50 names | The AI finds a colleague by name, to ask them. |
| `agent_run_ask(run, ask, …)` | worker | writes | the run is held and waits for a PERSON under this ID, never for a yes; the one asked works there; not 100 open already | A run puts one question in one person's list. |
| `agent_run_asks(run)` | worker | reads; takes back | answers this run has not noted, and whom it asked that has left; a run whose own person has left loses its questions | A run hears its own answers and no others. |
| `person_asks(company, ask)` | pages | reads | the signed-in person, no AI, only what is asked of them, where they work today | Each person sees the questions put to them. |
| `person_ask_answer(ask, digest, answer)` | pages | writes | the same, asked again when the run is locked; still open, in time, the very question that was read; its run is not stopping | Only the person asked answers, once. |
| `agent_run_append`, body changed | both, as today | writes | the worker may note an answer that stands in the list, as an answer and never a yes; the run's own person no longer answers for somebody else. It also marks a question heard, over or taken back, and closes those of a run that ends or is stopped | The answer is always the asked person's own. |
| `agent_run_erase`, body changed | pages, as today | erases | as today | Erasing a chat erases its questions and their answers. |
| `workflow_proposal_rows`, `workflow_unanswerable`, bodies changed | pages, as today | reads | also: only what a workflow asked | The lists of workflows stay as they are. |

**Wider:** the AI's worker reads names of the people of a company. **Narrower:** nobody answers a question put to somebody else.
**A question for you, asked by the orchestrator:** the assistant writes the question itself and has seen all you may see. We tell it what the colleague may not see, and stop a hidden price, cost or wage as a figure. The same said in words is not stopped. Shall questions go out at once at the start? A limit "Asking another person something" holds them.

## What a person notices
- **Who is asked** opens their list, on a phone or a desk: what is asked, by whose assistant, since when. "Answer" opens one field of the right kind (done, text, number, day, choice), or "Not done" and why, or "Somebody else should do this" and who. Then "This is told", then the yes. It says that the assistant wrote it, that it never needs a password, and that it is no approval.
- **Who asks** sees in the chat what was asked, of whom, and the answer. They go on talking; a plan that waits for their yes stands beside it. An open chat says "Waits for Ben Cole".
- **Refusals**: not theirs, not there, another company: "This is not here for you to answer." Answered; taken back; too late; changed: each in its own words.

## How it holds
- **Once.** Question, wait and the tool's answer are one transaction. The answer stands in the list first; the run notes it and marks it in one more. An open answer keeps the run due, whatever its worker writes meanwhile.
- **In time** is the moment of the press. Answers are heard before time runs out, also for a paused or stopped run.
- **Waiting** costs no worker and no model. No reply by the time (7 days unless said, no highest number) is an answer too. Once a day the run looks whether both people are still there.
- **An answer is data** (`<answer-data>`): it answers its question and nothing else, stands under the name of who gave it also after a summary, and does not count as "somebody is in the chat", so a limit for that case holds.
- **What they may not see** (`ask-figures.ts`): the AI is told the kinds once for each person. Amounts are taken out of the question and its options and looked for in all the run was ever given, also through other chats. One from a field hidden from them, or from a price, cost or wage field they cannot open, is refused; also rounded or written otherwise. A worked-out one comes back once. **It catches copies of amounts, not meaning.** Whether a field is about money is told by its name; there is no better mark in a design.
- **A limit** of the kind `askPerson`, or on everything: the question does not go out, and the run's person reads it in the chat. The yes to exact words is not built, so "asks first" also means that nothing is sent.
- **100 open questions of assistants** for one person is the end; before that the AI is told how many wait. It is told that nobody gets a message, and says so.
- **One kind of row hides no other**: too many of one are named as not read, the others are shown.

## The shape, for DOOR-1 and START-1
`asked_by` is an open kind (`workflow`, `agent`); one CHECK names for each what it has and ends in `ELSE false`; `proposal_id` is the key, (run, cursor) stays unique. DOOR-1 adds `app` there and in the WHERE of `workflow_proposal_rows`, its own reasons for a lapse, and the list's name. The column "Asked by" is here. From START-1, part C: a view over such rows that tells, for the notice.

## Gates, with counts (Node 22.22.2, PostgreSQL 16 in the sandbox)
@@GATES@@

## Not checked, and what I saw on the way
@@OPEN@@

## Slices left
| | What works | Needs |
|---|---|---|
| 2 | On a record; files and records as answers; a role (fewest open, then asked longest ago, then ID); the yes to exact words; notice, reminder, who is away | START-1, part C |
| 3 | A workflow asks (`ask` beside `propose`); a person asks a person | 2, DOOR-1 slice 2 |

**Left out:** approval steps (a lane of their own), whose rights a run by the clock has (START-1), anything sent outside.
