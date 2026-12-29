# ASK-PERSON-1: something that runs asks a person, and goes on with the answer

Status: DESIGN (slice 1 is being built)
CI tier: pull request
Branch `packet/ASK-PERSON-1` from `packet/AI-BASE-1`, with `packet/BATCH-286` merged, because the list where workflows ask lives there. Critical: rights, company separation, once only. Migration 0405 here (0495 to 0498 at the join, provisional).

**RULE ZERO. Which blocks make this, and can a company build the same without us?** One block, the question with an answer. It stands in the one list there is (`northstar.workflow:source.open`) and is answered by a button of the step catalogue ("Answer") beside its row. A company puts list and button on its own pages in Customize, names, moves and takes off both. No page, no second list, no second table, no type or trade named.

## For the owner: what is new in the database (nothing lands before your yes)
No new login, role, permission or right on a table. "Pages" is `north_star_runtime`, "worker" is `north_star_workflow_worker`.
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `agent_run_people(run)` | worker | reads | names of active people with a role in the company of that run | The AI learns what colleagues are called, so that it can ask one of them. |
| `agent_run_ask(run, ask, …)` | worker | writes | the run is held and waits for exactly this question; the person asked works in that company | A run puts one question in one person's list. |
| `agent_run_asks(run)` | worker | reads | answers that this run has not heard yet | A run hears the answer to its own question, and no other. |
| `person_asks(company, ask)` | pages | reads | the signed-in person, only what is asked of them, today in that company | Each person sees the questions put to them, and nobody else's. |
| `person_ask_answer(ask, digest, …)` | pages | writes | the same; still open, not too late, the very question that was read | Only the person asked can answer, once. |
| `agent_run_append`, body changed | both, as today | writes | the worker may note an answer only if it stands in the list; the run's own person can no longer answer in the place of somebody else | The answer is always the asked person's own. |
| `agent_run_erase`, body changed | pages, as today | erases | as today | Erasing a chat erases its questions and answers too. |
| `workflow_proposal_rows`, `workflow_unanswerable`, bodies changed | pages, as today | reads | also: only what a workflow asked | The lists of workflows stay as they are. |

**Narrower:** the owner of a run can no longer answer a question put to somebody else. **Wider:** the AI's worker reads the names of the people of a company.

## What is there (read, 29 December)
- **The one list**: `workflow_proposals` (0394) holds what a workflow asks a yes for. It has no answer but yes and no, needs a workflow run, an act and a record.
- **The wait**: `run-state.ts`, kind `person` with a `taskId`. Used only for "look at this deed" and "I go round in circles", both to the run's own person.
- **A fault in it for our use**: the pages answer EVERY open wait of kind `person` as the run's own person (`looked` in `assistant-runs.ts`), and the database lets them. With a question to somebody else that would be an answer in their name. Closed here, with a control.
- **Notices** (285) tell of views over records. A view over an engine's rows cannot tell yet; START-1, part C, widens that. `personal-inbox.ts` is the older list for signing in; nothing is added to it.
- The task list of the chats (AI-BASE-1) is a person's own plan of work. Nobody else sees it, so a question to somebody else does not belong there.

## The shape, agreed with DOOR-1
DOOR-1 widens the same table from its slice 2. This packet comes first and leaves room for it:
- `asked_by` is an open kind: `workflow` (all rows of today) or `agent`; DOOR-1 adds `app`, a person comes with slice 3. One CHECK says for each kind which columns it has. The workflow's columns may be empty for other kinds.
- The key of a row is `proposal_id`; (run, cursor) stays unique.
- A row wants a yes to an act (status `done`, `declined`) or an answer (status `answered`, column `answer`). An answer never has an act, so it can never become a yes.
- **What I need of DOOR-1:** that it adds its kind to that CHECK and keeps "exactly one asker". **Left to it:** the new name of the list ("Waits for a yes"), the column "Asked by", limits for apps.
- **Of START-1:** views over rows that tell somebody, for the notice; a run by the clock asks with the rights settled there.

## The question
- **What**: at most 2,000 letters, and the form of the answer: `done` (nothing more), `text`, `number`, `day`, `choice` (2 to 12 given options). Later `file` and `record`. The kinds are those the fields know.
- **Always possible beside it**: "Not done", with why, and "Somebody else should do this", with who or why. Both are answers; the asker decides what next.
- **Whom**: a named person. Slice 2: a role. The rule, fixed code: of the active people with that role in the company, not away, the one with the fewest open questions; at a tie who was asked longest ago; then the ID. The choice and its reason are written on the row.
- **By when**: always. 7 days unless said, at most 30. "No reply" is an answer too.
- **What the AI gets**: who, when, how, the value, as marked data. It is told that this is no yes to any plan. A plan's yes is another wait, bound to its digest, and stays with the run's own person.

## Nobody learns from a question what they may not see
The words are the AI's, and it has read with the rights of its own person. So:
1. The run keeps which reads and acts it has used (`SessionNews.reads`, kept through a restart and a summary).
2. Before a question goes out, each is asked for the person asked, with their rights of now: may ask it, no field and no total kept back, not only their own records. All yes: it goes.
3. One no, or something heard from another chat (its reads are not known): it does not go. Slice 1 says so to the AI, without naming what. Slice 2: the run's own person reads the exact words and sends them by a yes.
4. The question names who asks: "The assistant of Ana". Ana sees in her chat what was asked, of whom, and the answer.

A question on a record (slice 2) also needs that the person may open that record.

## What the person sees and presses
Phone and desk are the same list and form. **The row**: what is asked, who asks, since when. **"Answer"** opens the form: the question, one field of the right kind, and "How it went": Here is the answer / Not done / Somebody else should do this. Then the review, "This is what the assistant of Ana is told", and the yes.
| Refusal | Words |
|---|---|
| Not theirs, not there, another company | "This is not here for you to answer." The same for all three |
| Answered already | "It was answered." Nothing changes |
| Taken back, or the run was stopped | "It was taken back. You need do nothing." |
| Too late | "The time for this is over. You need do nothing." |
| No number, no day, none of the options, no reason given | said at the field, nothing is kept |
| The question changed | "Something changed since you read this. Read it again." |

## Once only
- The question, the wait and the answer to the tool call are written in one transaction. Killed before: nothing was asked. After: it stands, and nobody asks again.
- The answer stands in the list first; the worker hears it, notes it and marks it heard in one transaction. Killed in between: it hears it again. An answer that came while the run was at work is not lost: the database keeps such a run due.
- In time is by the moment the person pressed, not when the worker heard it.
- Two at once: lock order run, then question. Two tabs: one answer. Answer against Stop or taking back: who has the run's lock first; the other is told how it stands.
- Undo: an answer is not changed afterwards. The person tells the asker; a new question can be asked.

## Waiting
A waiting run has no worker and no model. It may go on talking meanwhile, ask several people, and rests with the questions open; each answer wakes it. Taking a question back is a tool. Stop takes back all of them.
- **Reminder** (slice 2): one notice when it is asked, one the day before the time is over, none at night in the company's zone.
- **Somebody left**: their questions end at once with "is not here any more" (slice 2; until then the time ends them). **Away**: whoever stands in, named by the person or the owner, sees them too and answers in their own name (slice 2, with the lane for approvals).
- **Many at once**: they are one list, oldest first, and one notice with a number. At most 20 open ones of one run to one person; then the AI is told to put them together.
- **The company's design changes**: a question rests on no design, so it stays. One on a record type that is gone ends, and the asker is told.

## Stored, and what it costs
Eight columns on `workflow_proposals`, no new table. Question and answer are erased with the chat. A list of 10,000 open questions reads one person's by an index; nothing goes over them all.

## Slices
| | What works | Needs |
|---|---|---|
| **1, now** | The AI asks one person; the program is killed while it waits; they answer on their page; the AI goes on, once. Kinds done, text, number, day, choice; not done; somebody else; no reply; taken back | — |
| 2 | On a record; files and records as answers; a role; the yes to exact words; notices, reminders, left and away | START-1, part C |
| 3 | A workflow asks (`ask` beside `propose`); a person asks a person | 2, DOOR-1 slice 2 |

**Left out:** approval steps (a lane of their own); whose rights a run by the clock has (START-1); anything sent outside.
**Closed:** behind the real sign-in the functions refuse (`staff_store_mode`), and the chats are not there. No kind of change is new.

## Done when
`test/postgres/person-ask.test.ts`: killed at each moment, one question and one answer; answered by nobody else, also not by the run's own person or another company; what the asked person may not see is not asked; late, taken back, stopped; an answer is no yes. By HTTP on the page a company made in Customize.
