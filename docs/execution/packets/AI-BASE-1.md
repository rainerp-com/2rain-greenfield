# AI-BASE-1: the base every AI in 2rain runs on

CI tier: pull request

Status: BUILDING, 28 December 2026. Slices 1 and 2 are built. In the local demo the assistant's chats run on them; behind the real sign-in everything is as it was, and closed. Owner, 28 December 2026: "our ai must be able to do everythign ... work really quickly on small tasks and work long term on long compelx tasks and set up routnies"; "just worry about the architecture and impeletnation within the software". It widens S2 of [AI-EMPLOYEE](../../design-notes/AI-EMPLOYEE.md), section 3, and keeps ADR-0009 and ADR-0095.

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
| **Worker** `run-worker.ts` | takes a run, asks `nextRunAct`, does it, writes it down | **built, slice 2** |
| **Turn** `turn.ts`, `run-talk.ts` | one call of the model; and the talk, read back from what was written | **built, slice 2** |
| **Limits** `agent-limits.ts`, migration `0395` | what a company does not want its AI to do by itself. Begins empty | **built, slice 2** |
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

**Quick stays quick.** A small question is one run with one turn. A look need not be on disk before it is done: its two events are written together. Only a deed is written first. Target: under 20 ms added to an answer. Measured on the laptop, one write to the store: 5 ms in the middle of 200, 7 ms at 95 of 100. A whole turn: see Speed.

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

### Where the design of the store was wrong

- **"I am still here" is no event.** Every few seconds for two days would be most of the history. It is kept on the head row; `runHeard` puts it into the state.
- **A lead whose money is all with its helpers was taken and put down without end.** `nextRunAct` said "take" before it saw that there was nothing to do. And a sleeping run whose worker never let go of it would have been looked at again and again. Both mended, with tests.
- **The number `0394` is also that of batch 284.** The loader refuses a gap, so a branch cannot leave one out. `scripts/renumber-migrations.mjs` moves it when it lands.

## The worker and the turn

**One act at a time.** The worker takes a run, asks `nextRunAct` what comes next, writes it down, does it, and asks again. It never holds a talk in its head that is not in the store: after a restart another one reads the words back and goes on. Up to four runs at once in one process; a slow one holds up no other.

| Moment | What happens |
|---|---|
| A word of a person | put to the model with the screen they look at. Words that come while it works are read before the next call |
| The model answers | the answer is written, then shown |
| It asks for a tool that only reads | done; result written together with the next thing |
| It makes a plan | the plan, its fingerprint and its exact inputs are written. Then either it is done at once, or it waits for a yes that is bound to the fingerprint |
| Each deed of a plan | a step of its own, written before it is done. Its key at the gateway is `runStepKey(run, step)` |
| The process was killed | the deed is looked up in the books of the gateway by that key and the operation, in any release, before anything else. Done: go on. Not done: again, same input, same key |
| Stop | the call of the model is broken off; the deed that is being done is finished and read back; the rest of the plan is given up, and the yes with it |
| It goes wrong | tried three times, further apart each time; then the person is told. Other runs go on |
| The program is shut down | the deed that is being done is finished, every run is let go, and the next start goes on at once |

**A yes** comes only from the person's own page, for the plan that was shown. If what the plan would do has changed by the time of the yes (another price, another warning), it is not done, as before. A confirmation of the gateway is never kept: it is asked for freshly at the deed.

**Undo** works after a restart too.

`runOperationsAgent` works as before for its other callers; it uses the same turn.

### Rights in practice

- **Nothing asks by itself any more.** One change or a plan of ten steps: done at once, and said. Before, a plan of several steps, a new record, a link and an archive each asked.
- **What still waits for a yes:** a limit of the company that asks; the company's own booking warnings; a plan that first opens a booked document again.
- **`aiMay` is asked twice**: when the plan is made, and again before each deed. A limit set in the middle of a plan stops the rest of it.
- **The AI has the rights of the person it talks with, as they are at that moment**: every deed goes through their own sign-in and the real gateway. A right that was taken away in the middle: that deed is refused, the ones after it are not done, and the AI is told.
- **An amount is not known to the worker yet.** A limit "above 1,000 dollars" therefore counts for every amount: it asks too often, never too seldom.
- **No page for limits yet.** An owner's session can add and lift them (`AgentLimitsOfPerson`); the page comes with the chat panel.

### For the owner: what is new in the database for limits

No new login, role or permission. One table, `agent_limits`: which company, which kinds of deed, which record types, ask or never, only when nobody is there, above which amount, who added it and when, who lifted it and when. Neither login can read or write it directly.

Three functions that may be called:

| Function | What it does | Pages | Worker |
|---|---|---|---|
| `agent_limits_of` | the limits that hold now in one company | yes | yes |
| `agent_limit_add` | adds one | only an owner of the business | no |
| `agent_limit_lift` | lifts one. It stays readable | only an owner of the business | no |

Two are used only inside these: `agent_limit_owner` (is this a person, in this company, and an owner?) and `agent_limit_kept` (a limit is never changed or removed, only lifted; also for the installer). An older guard (`standing_never_a_person`) also looks at both names.

**What keeps the AI from changing limits, exactly.** An AI employee is refused, also with all the rights of its owner. The worker's login has no function for it. And the AI has no tool and the gateway no operation for it. One thing the database cannot see: in a talk the AI works in the person's own name, so the database cannot tell the two apart. There the wall is that no tool leads to it. **Whoever adds such a tool later opens this door**; company code must not get one either.

### The real sign-in: what it would need. A decision for later

The kept chats are open in the local demo only (`agentRuns` is empty behind the real sign-in). There the assistant works as before, in memory. Nothing was built around it.

A run goes on when its person has closed the page, or signed out, or it is Monday morning and nobody has signed in yet. Today every deed needs the living session of a person. So the question is: **as whom does a run act when nobody is signed in?**

| Way | For | Against |
|---|---|---|
| **A. A lent right for each run.** When the person begins it, the program notes "this run acts for this person, in this company, until it is over". At each deed their rights are read live, as at each click | the person's rights and no more; ends when they leave or lose a right; the books name the person and the AI | a new kind of proof next to the session, and that is the most sensitive part of the program |
| **B. Each AI is an AI employee** with rights of its own, begun by a person | exists already, with its own name in the books | the AI could do more, or less, than who asks it; needs the rule "never more than who asked" for talks |
| **C. Only while the person is signed in** | nothing new | work stops at night. That is not what was asked for |

My advice: **A for talks and jobs of a person, B for routines and Agents** that belong to the company. Both need the full review for rights, and the owner's yes, before anything is opened. Signing for a customer stays with people in all three.

## Speed

A short answer, without the time of the AI service, on the laptop while other work ran, middle of 40:

| | First word | Whole answer |
|---|---|---|
| In memory, as before | 32 ms | 32 ms |
| Kept | 63 ms | 71 ms |

**So the store adds about 30 ms to the first word and 40 ms in all. The target of 20 ms is not met.** The first version added 70. What went: a second reading of the same talk (the worker now keeps the talks it just had), a look before each word, and finding the person of the run again each time. What is left is three writes that cannot be left out: the word of the person, "I take it", the answer. Each is a transaction of its own, with the checks of who is asking around it, 6 to 9 trips to the database. Next step if it matters: hand a new word straight to the worker of the same process, so that the first two become one. Next to the seconds of an AI service nobody feels 30 ms, so it was not done.

## Where the design was wrong

- **What was stopped could still happen.** A deed that was under way at the Stop, and found not to have been done, stayed "try again" after the end. The next word of the person would have done it. It is given up now, with a test.
- **A plan could be neither done nor put down** when its yes had been dropped by a Stop. `nextRunAct` had no way to say "given up"; now it has.
- **"Do this instead" had lost what it was about.** A word that was stopped before the AI read it was gone for the AI. Now it is told: this was said before, and stopped.
- **The first version was five times too slow**: see Speed.
- **A yes for a plan of several steps was never a rule of money or rights**, only a habit of the old panel. With full rights it is gone, and the browser test of the panel had to be changed for it (below).

## Tests

- `test/postgres/agent-run-worker.test.ts`: real PostgreSQL, the real gateway, the demo's real endpoint, a made-up model. The process is killed before and after each write and each deed of a job that makes an order with two lines: 18 moments when it is done at once, 20 with a yes in between. Each time another worker goes on, and there is one order with two lines, and one answer. Also: an open yes over a restart, answered by nobody else and only once; a closed page; a second word while it works; one slow chat next to a quick one; Stop in the middle of a plan and in the middle of a thought, then something else; a right taken away in the middle; a limit that forbids, one that asks, one that comes in the middle; who cannot change limits; Undo after a restart; the time.
- `test/unit/agent-run-talk.test.ts`: the talk read back; what one AI service noted for itself is never given to another.
- **Changed on purpose:** the browser test of the panel (`assistant-panel.composed-application.spec.ts`). It expected a question before every archive. Nothing asks by itself now, so it first sets a limit that asks, and expects the sentence of the limit. The same test found an old fault of the panel: an answer to an earlier card that failed late threw away the words that waited for the newer one. Mended in `assistant-panel.ts`.

## Not yet

- **A new release between the kill and the restart** was not tried: the look-up does not ask for the release, but no test changes it in between.
- **Nothing was run with a real AI service**, and not the whole suite: that is CI's.
- **The panel's look is the old one.** One chat at a time is shown, and it lets nobody type while it works, though the server takes it. The list of chats, Stop from the list and the page for limits: slice 3.
- **Chats cannot write to each other or share tasks yet.** The store can; the AI has no tool for it. Helpers neither.
- **A chat at its spending limit cannot be raised** from the page; one begins a new one.
- **A call to the AI service that fails is not tried again** by itself; the person is told, as today.
- **AI employees and the real sign-in stay in memory**, as above.
- **Two versions of the program at once**: a worker of the older one may take a run whose words it does not know. When the first customer comes, the worker must say which version it is.
- **A very big job is slow to pick up**: all 30,000 events of a list of 10,000 lines take about 4 seconds to fold, once for each worker that takes it and each page that opens it; 2,000 lines 0.3 seconds. After that only what is new is read. The list of chats reads no events at all.
- One list of tasks is of one person. Lists of a team come with the panel.
- The snapshot of a full replay (`fresh-tenant-full-replay-schema.snapshot.json`) is made when it lands, after the number is final. The same goes for the number of `0395`.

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
| **2. Store, worker, turn** | in the demo: a talk and its open question survive a restart and a closed page; nothing asks unless the company wants it | built. To land: batches 283 and 284 on `main`; one full read: rights and money |
| **3. The chat panel** | a list of chats that go on when closed, with Stop; chats that write to each other; the shared task list | 2 |
| **4. Ask a person** | tasks with a proper answer: done, not done and why, somebody else, no reply | 2 |
| **5. Routines** | "every Monday", "if this did not happen" | 2; widens the trigger block |
| **6. Work lists and helpers** | "go through all 400" | 2 |
| **7. The Agent block** | a company makes its own | 4, 5, 6 |

3 to 6 can be built side by side.

## Not in slice 1

No storage, model call, page or right. Nothing calls it yet. That the gateway commits once per key is what it rests on; the test uses a made-up gate that does the same, so slice 2 proves it again on PostgreSQL.
