# AI-BASE-1: the base every AI in 2rain runs on

CI tier: pull request

Status: BUILDING, 28 December 2026. Slice 1 is built. Owner, 28 December 2026: "our ai must be able to do everythign ... work really quickly on small tasks and work long term on long compelx tasks and set up routnies"; "just worry about the architecture and impeletnation within the software". It widens S2 of [AI-EMPLOYEE](../../design-notes/AI-EMPLOYEE.md), section 3, and keeps ADR-0009 and ADR-0095.

**In one line.** Everything an AI does is a run: a list of events in the database. A talk, a job of two days, a routine and a helper are the same thing with other settings.

## What is wrong today

Read in batch 284. A talk, its plans and the open question "may I?" live in the memory of one server process (`assistant-endpoint.ts`, `conversations`; `session.ts`, `#plans`; `approve` is a promise somebody holds). So: a restart loses all of it; nothing can wait until tomorrow; a second message is refused while it works; nothing goes on when the page is closed; no two can share a job.

## The parts

| Part | What it does | Now |
|---|---|---|
| **State** `run-state.ts` | which event may follow; what comes next. Fixed code | **built, slice 1** |
| **Rights** `run-rights.ts` | may the AI do this deed: yes, unless a person set a limit | **built, slice 1** |
| **Task list** `task-list.ts` | tasks that several chats and people share | **built, slice 1** |
| **Store** | the events, append only, one head row for each run; behind the company walls | slice 2 |
| **Content** | what was said, plans, exact inputs; apart from the events, so it can be erased while the history stays | slice 2 |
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

**Quick stays quick.** A small question is one run with one turn. A look need not be on disk before it is done: its two events are written together. Only a deed is written first. Target: under 20 ms added to an answer, to be measured in slice 2.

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
| **2. Store, worker, turn** | a talk and its open question survive a restart and a closed page | batches 283 and 284 on `main` (storage, `session.ts`); one full read: rights and money |
| **3. The chat panel** | a list of chats that go on when closed, with Stop; chats that write to each other; the shared task list | 2 |
| **4. Ask a person** | tasks with a proper answer: done, not done and why, somebody else, no reply | 2 |
| **5. Routines** | "every Monday", "if this did not happen" | 2; widens the trigger block |
| **6. Work lists and helpers** | "go through all 400" | 2 |
| **7. The Agent block** | a company makes its own | 4, 5, 6 |

3 to 6 can be built side by side.

## Not in slice 1

No storage, model call, page or right. Nothing calls it yet. That the gateway commits once per key is what it rests on; the test uses a made-up gate that does the same, so slice 2 proves it again on PostgreSQL.
