# AI-BASE-1: the base every AI in 2rain runs on

CI tier: pull request

Status: BUILDING, 28 December 2026. Slice 1 and the store of slice 2 are built; nothing calls them yet. Owner, 28 December 2026: "our ai must be able to do everythign ... work really quickly on small tasks and work long term on long compelx tasks and set up routnies"; "just worry about the architecture and impeletnation within the software". It widens S2 of [AI-EMPLOYEE](../../design-notes/AI-EMPLOYEE.md), section 3, and keeps ADR-0009 and ADR-0095.

**In one line.** Everything an AI does is a run: a list of events in the database. A talk, a job of two days, a routine and a helper are the same thing with other settings.

## What is wrong today

Read in batch 284. A talk, its plans and the open question "may I?" live in the memory of one server process (`assistant-endpoint.ts`, `conversations`; `session.ts`, `#plans`; `approve` is a promise somebody holds). So: a restart loses all of it; nothing can wait until tomorrow; a second message is refused while it works; nothing goes on when the page is closed; no two can share a job.

## The parts

| Part | What it does | Now |
|---|---|---|
| **State** `run-state.ts` | which event may follow; what comes next. Fixed code | **built, slice 1** |
| **Rights** `run-rights.ts` | may the AI do this deed: yes, unless a person set a limit | **built, slice 1** |
| **Task list** `task-list.ts` | tasks that several chats and people share | **built, slice 1** |
| **Store** `agent-run-store.ts`, migration `0394` | the events, append only, one head row for each run; behind the company walls | **built, slice 2** |
| **Content** | what was said, plans, exact inputs; apart from the events, so it can be erased while the history stays | **built, with the store** |
| **Worker** | takes a run, asks `nextRunAct`, does it, writes it down | slice 2 |
| **Turn** | one call of the model and the tools it asks for; today's loop, cut after each turn | slice 2 |
| **Doors** | the five tools and the gateways, unchanged. Rights are asked at every call | there |

**The loop may be changed** (ours or another one) and **any AI service** may answer: the state knows neither.

## Rules it keeps

1. **Written before done.** The key of a step comes from the run and its number alone.
2. **After a restart, look first.** Each deed under way is looked up by its key. Done: go on. Not done: again, same input, same key. Not known: a person is told, and nothing more is written until it is settled.
3. **One worker.** It is heard every few seconds; after a minute of silence another takes over, and the old one is refused when it comes back.
4. **A yes is for the plan that was shown**, and each deed of it is begun once.
5. **Waiting costs nothing.** No process, no model: for a yes, a person, a time, something that happens, a helper. Time running out is an answer too.
6. **A word from a person wakes it**, whatever it waits for, and it cannot end with that word unread.
7. **Helpers may do what the lead may.** Their money is taken out of the lead's. No helpers of helpers. Where two change the same record, the gateway refuses the one that read an older state, as it does for people.
8. **A list of work is counted by the engine.** The run is not done while a line is open; unsure and failed are shown.
9. **At its limit it pauses** and says so; it never goes over in silence.

**Quick stays quick.** A small question is one run with one turn. A look need not be on disk before it is done: its two events are written together. Only a deed is written first. Target: under 20 ms added to an answer. Measured on the laptop, one write to the store: 5 ms in the middle of 200, 7 ms at 95 of 100. A whole turn: with the worker.

## Rights: everything, until a person sets a limit

Owner, 28 December 2026: "ai can do whatever it needs to, build ti with all permissions and then fi needed restrcitions can be applied". This settles the defaults of AI-EMPLOYEE 5.1 and ADR-0095, decision 3: they were "asks before money and before sending"; they become **no limit at all**.

- **The beginning is an empty list.** Money, sending, deleting, changing the program, rights of people, routines of its own: done at once, with nobody there, also after the page is closed or the person has signed out.
- **A limit is a row a person adds**: for which kinds of deed, which record types, always or only when nobody is there, above which amount; it asks first, or forbids. Off again with one press.
- **What is not a limit on the AI and stays:** one customer's data never reaches another; everything is written down with who asked; a switch that stops all; only people set or lift the limits; it never signs as the customer.
- **Who asks still counts.** Runs of the owner, of routines and of Agents have full rights. In a talk with a member of staff the AI does what that person may do: otherwise anybody could read wages by asking for them. The company may lift that for a role.
- **Money needs a human of record** in the ledger: that is the owner who switched the AI on.

## Chats, as in Claude Code

Owner, 28 December 2026: "the way the chat panel should work is same as claude code, where multiple chats are running and even if i close it threr running and i can go to the chat and stop it if needed and different chatsc can communicate with each other and keep track of tasks".

| Wish | In the base |
|---|---|
| Many chats side by side | each is a run of its own |
| Closing it changes nothing | the page only shows events; the worker is elsewhere |
| Go back and stop it | Stop reaches it at any time; what was under way is found out first |
| Go on after Stop | a word takes it up again. An old yes counts no more. "Stop. Do this instead" is not lost |
| Chats write to each other | `told` and `wasTold`; one may wait for the other's answer |
| Keep track of tasks | one list, shared by the chats of a person or a team; one chat for each task |

- **The word of a chat is not the word of a person.** It says who sent it, gives no yes, and does not undo a Stop.
- **Two chats cannot keep each other going for ever**: after 50 messages in a row without a person, it ends and says so.
- **A chat that is gone frees its task.** What comes after a dropped task does not go on by itself; it is shown as stuck.

## The store

Migration `0394_agent_runs.sql`, provider `packages/postgres-provider/src/agent-run-store.ts`. A run is loaded by folding its events. A change is folded first, on the locked run, and written only if the fold takes it.

**Two doors, one for each login that exists already.** `AgentRunsOfPerson`: a signed-in person, in one company: begin, speak, answer, pause, stop, read, erase. `AgentRunWorker`: the process that does the work: take what is due, write what the AI did, tell another chat, begin and stop helpers, take tasks.

What the database itself keeps, whatever the program above it does:

1. **The walls.** A run is of one customer, one installation, one company and one person. Everybody else gets the answer of a run that is not there. Somebody who left the company no longer reaches theirs.
2. **Nobody writes behind an event they have not seen.** Of two that write the same number, one wins.
3. **The AI never speaks for the person.** The worker's login cannot write a word, a yes, a settled doubt or a higher limit, nor begin a chat; and the pages' login refuses all of these while it works for an AI or a robot. So the AI cannot say yes to its own question.
4. **History stays**, also for the installer: no event is changed or removed. Of the words only the text goes, once, and it does not come back.
5. **A helper is never more than its lead**: same person, same company, the money that was set aside, no right to write if the lead has none.
6. **A message** comes from a run that did send it, of the same person and company, and arrives once.

**Erasing.** The person erases a run that has ended, with its helpers; and a task that is over. What another chat wrote to it is that chat's and stays there.

### For the owner: everything new in the database

No new login, role, permission or right on a table. Seven tables, which neither login can read or write directly:

| Table | What is in it |
|---|---|
| `agent_runs` | one row for each chat, job or helper: whose, which company, how far, when to look again |
| `agent_run_events` | what happened in it, step by step. Names, numbers, fingerprints of inputs; no text |
| `agent_run_contents` | the text: what was said, plans, inputs. Can be erased |
| `agent_messages` | which message of one chat reached which other |
| `agent_task_lists` | one row for each shared list of tasks |
| `agent_task_events` | what happened to the tasks |
| `agent_task_contents` | what the tasks say. Can be erased |

Twelve functions that may be called. "Pages" is `north_star_runtime`, "worker" is `north_star_workflow_worker`:

| Function | What it does | Pages | Worker |
|---|---|---|---|
| `agent_run_open` | reads one run and its history | own, in this company | yes |
| `agent_run_append` | adds what happened | only what a person does | only what the AI does |
| `agent_run_words` | reads the text of a run | own | yes |
| `agent_runs_of` | the list of my chats | own | no |
| `agent_run_erase` | erases the text of an ended run | own | no |
| `agent_run_due` | the next run that needs a worker | no | yes |
| `agent_run_heard` | "I am still here" | no | yes |
| `agent_tasks_open` | reads a list of tasks | own | lists of the run's person |
| `agent_tasks_append` | adds what happened to a task | own | only for its own run |
| `agent_task_lists_of` | which lists there are | own | lists of the run's person |
| `agent_task_lists_worked` | where a run took tasks | no | yes |
| `agent_task_erase` | erases the text of a task that is over | own | no |

Five more are used only inside these and can be called by nobody: `agent_caller` (who asks), `agent_run_of`, `agent_tasks_of`, `agent_may_lock`, `agent_clock`. One guards the history: `agent_history_kept`.

**The worker reads the runs of everybody in an installation**, also their text: it does the work of all. That is the widest new reach here.

### Where the design was wrong

- **"I am still here" is no event.** Every few seconds for two days would be most of the history. It is kept on the head row; `runHeard` puts it into the state.
- **A lead whose money is all with its helpers was taken and put down without end.** `nextRunAct` said "take" before it saw that there was nothing to do. And a sleeping run whose worker never let go of it would have been looked at again and again. Both mended, with tests.
- **The number `0394` is also that of batch 284.** The loader refuses a gap, so a branch cannot leave one out. `scripts/renumber-migrations.mjs` moves it when it lands.

### Not yet

- **Proven on PostgreSQL** (`test/postgres/agent-run-store.test.ts`): the walls, who may say what, two at once, a program killed at each of 14 moments of a job of four deeds, a connection cut while it writes, an open question over a restart, chats, helpers, tasks, erasing, history, and one unreadable run that holds up no other. **Not run here:** the whole suite; that is CI's.
- The worker, the turn and the chat panel. Nothing takes a run in the program.
- **The real gateway.** That a deed is done once was proven with a made-up deed under the same kind of key, on PostgreSQL. With the gateway: with the worker.
- **Limits are not in the store.** `aiMay` is asked by the worker at each deed. The rows of the limits have no table yet.
- **A very big job is slow to pick up**: all 30,000 events of a list of 10,000 lines take about 4 seconds to fold, once for each worker that takes it and each page that opens it; 2,000 lines 0.3 seconds. After that only what is new is read. The list of chats reads no events at all.
- One list of tasks is of one person. Lists of a team come with the panel.
- The snapshot of a full replay (`fresh-tenant-full-replay-schema.snapshot.json`) is made when it lands, after the number is final.

## How the wishes rest on it

| Wish | Is then only |
|---|---|
| Several chats at once | several runs; the panel lists their standing (`runStanding`) |
| "Ask a person" | a wait for a person, a task on their page, an answer that wakes the run |
| A routine | something that begins a run: a time, something that happened, something that did not |
| An Agent of a company | saved instructions, tools, limit, and what wakes it; each wake is a new run |
| Going through 400 records | a list of work, helpers with 20 each |
| The builder, the repairer | runs with other tools |

## Slices

| | What a person notices | Waits for |
|---|---|---|
| **1. State** | nothing yet | done |
| **2. Store, worker, turn** | a talk and its open question survive a restart and a closed page | the store is built. Worker and turn: batch 284 on `main` (`session.ts`); one full read: rights and money |
| **3. The chat panel** | a list of chats that go on when closed, with Stop; chats that write to each other; the shared task list | 2 |
| **4. Ask a person** | tasks with a proper answer: done, not done and why, somebody else, no reply | 2 |
| **5. Routines** | "every Monday", "if this did not happen" | 2; widens the trigger block |
| **6. Work lists and helpers** | "go through all 400" | 2 |
| **7. The Agent block** | a company makes its own | 4, 5, 6 |

3 to 6 can be built side by side.

## Not in slice 1

No storage, model call, page or right. Nothing calls it yet. That the gateway commits once per key is what it rests on; the test uses a made-up gate that does the same, so slice 2 proves it again on PostgreSQL.
