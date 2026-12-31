# AI-BASE-1: the base every AI in 2rain runs on

Status: BUILT (gates green in lane, the cures of the review too; the full run is the pull request's)
CI tier: pull request

Slices 1, 2 and 3 are built, 28 December 2026. In the local demo the assistant's chats run on them, many side by side. Behind the real sign-in they are closed: no kept chat, no limit, no worker. Two things of the old chat changed there: the card for a yes names and links its record, and the loop stops after eight equal rounds. Owner, 28 December 2026: "our ai must be able to do everythign ... work really quickly on small tasks and work long term on long compelx tasks and set up routnies"; "just worry about the architecture and impeletnation within the software". It widens S2 of [AI-EMPLOYEE](../../design-notes/AI-EMPLOYEE.md), section 3, and keeps ADR-0009 and ADR-0095.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The list of limits and its two buttons: yes, from the general part and button. The chat panel: no, it is drawn for itself under the owner's exception of 17 November for the demo, not widened here; a lane of its own turns it into blocks.

## A limit on a step, by an amount of the record (LIMIT-STEP), 29 December 2026

"Ask me above 5,000", and the AI places a purchase order of 20,000: it asks, also where the company set no approval by amount. The owner writes: *Asks first before Place order on purchase orders, above 5,000.00 CAD by Total with taxes and charges.*

- **Which blocks, and can a company do it without us?** The same button and list as before, widened for all: a group of asks may be left empty (`optional`), and beside an ask on which others depend stands "Update the choices below" (`after`, until now only written down). No new block.
- **Steps**: every operation of the type that the AI can take, as the design names it. Two moves with one name ("Cancel order" on a draft and on a placed one) are one step. None chosen: every step.
- **A step that comes later is held too.** The limit keeps which steps the type had when it was set. One that was not there then was left out by nobody, so the limit holds for it as well, for the plan and right before the step. The page names it: "Approve. New since then, and held as well: Approve at once." The review says so in one sentence. Not meant: lift the limit and set it again. A step of the lines, or of a record that is opened beside it, is not a new step of the type.
- **A limit stored without that knowledge asks**: every other step of the type may be a new one, so the AI asks first, also where the limit says "never" (the steps it names are still never done). The form always stores it; only the table allows such a row.
- **The amount**: every amount or total of the type that is money and is made only of the record itself, the same list as for an approval by amount (`ownMoneyOf`). An amount always in USD takes no limit in CAD.
- **Which amount counts:** the one the step names for its approval, or that stands on its review; else the one the limit goes by; else, for a limit that names none, what a posting rule books on the step (the larger of its two sides, all lines read). None of these is known: it asks, as today.
- **Read twice**, for the plan and right before the step. What a step writes itself counts as written: an amount changed from 1.00 to 6,000.00 is 6,000.00. Where a change may move a total, it is not known.
- **Once for each record and step**, the larger one if it changed in between. A yes covers what its card showed, no more.
- **A limit that stands reads as before.** Limits without steps and amount are unchanged, in the database and in words. One thing they do differently: a limit on money above an amount asked at every step that a posting rule books, because the amount was not known. It is known now, so a step of 3,000.00 under a limit of 5,000.00 runs.
- **An AI employee's own settings** now see a step that posts, or that names an amount for its approval, as a change AND as money: either set to "ask" asks. So with "money: ask, changes: run" such a step asks now, where it ran before. It only asks more. Behind the real sign-in nothing changes today: the chat there has no AI employees.
- **Database:** three columns of `agent_limits` (`step_ids`, `goes_by`, `step_ids_then`) and three more answers in the form of `agent_limit_add`, inside `0409` (the limits stand there, not in 0408; neither is on main). No new function, right or role.

**QUESTION FOR THE ORCHESTRATOR: setting a limit by talking.** By hand it is built. By talking it is not: the AI has no tool that reaches the limits, and that is the only wall against an AI that lifts its own limit, as the database cannot tell it from the person it talks for. Three ways: (a) the AI answers with a link to the form, filled in, and the owner reads it and presses yes with their own hand; (b) a tool that writes after a yes on a card; (c) by hand only. **I advise (a)**: the wall stays whole and the owner still only has to talk and press. It needs a form that can be opened filled in, for every button: a small general block of its own.

**Tests**, on two made-up types and the shipped purchase order (`agent-limits-amount`): a step by its amount, under and over; another step of the type; once for each record and step; not known; written by the step itself; what a rule books, with lines; the purchase order of 20,000; the employee's settings both ways. Each red without its part, in two runs with parts taken out. `agent-run-rights`: the sum, the yes and the words. `ai-limits-button`: the form, the review, the list.

**Changed on purpose:** the test "the server hands the limits to a chat with an AI employee" now takes a step that is only a change; the old one names an amount, so the employee's settings ask about it.

**Two controls repaired** (`AI-EMPLOYEE-S1`: `ai-settings-decide-asking`, `ai-mixed-plan-asks`): they quoted two lines that changed. The claims are the same; both run here, red as declared, restored.

**Filed:**
- A limit by amount on a type with every step also asks when a line is added, or a field is changed on a type that goes by a total: what that comes to is not known. Choosing the steps avoids it.
- What the lines of an unissued invoice or bill add up to is not offered. Its Issue knows its amount without that.
- Plain numbers without a currency are not offered (the amount of a payment in the shipped design is one).
- **The form is cramped**: labels and fields of every such button's form run on in one line. The page has no layout for them, on any type; seen in the pictures of this one.
- "Enter" in the form now brings the choices up to date first, as in forms that look up a record.

## The fourth read, 29 December 2026

Read at `e407fbc87b`: REVISE, one fault (`reviews/AI-BASE-1-code-4.md` on `claude/review-AI-BASE-1-code-4`).

| Point | Now | Test |
|---|---|---|
| **F1** a step that the design gets later was silently outside a limit that names steps | See "A step that comes later is held too" | `agent-limits-amount`, "a step that the design gets later is held by a limit that names others": a real second release, for the plan and right before the step, an old step and a line left alone; `ai-limits-button`, "the page names a step that the design got after the limit was set"; `agent-run-rights`. Each red without its part |
| Words | "by an amount that the step itself names or books", on the form and on the page; one sentence that a limit on "Place order" is not about changing the lines of a placed order | `ai-limits-button` |
| This record | what holds behind the real sign-in; what a limit on money now lets run | |

A yes to a limit that was read before a new release is refused, as for every button: nobody can leave out a step they were not shown.

**Counts after F1**, Node 22.22.2, PostgreSQL 16: `agent-limits-amount` 22, `ai-limits-button` 7, `agent-run-worker` 25 (each count includes the test around the parts); `operations-agent` 21; unit `agent-*`, `step-buttons` and `learn-tour` 100; none red. Types, lint, the schema snapshot, `regen-shared --check` and `check-expected-red` clean. Not run again: the browser, the store, the other files.

## The third read, 29 December 2026

F1 and F2 are right at `555236cce4` (`claude/review-AI-BASE-1-code-3`); one sentence of the form was not true: closing, reopening or cancelling a placed order is money, while placing it is a change. Now: "Not every step of an order is 'Money, stock and postings': one that only changes its stage, such as placing a purchase order, can be 'Adding and changing records'. 'Everything it does' covers every step." The case asked for by name has its test: an AI employee set to "changes: ask, money: run" is still asked for a step that posts.

## The second read, 29 December 2026

Read at `056a7c1d44`: REVISE, two faults (`reviews/AI-BASE-1-code-2.md` on `claude/review-AI-BASE-1-code-2`). B1, B2, B3 and the sum are right.

| Point | Now | Test |
|---|---|---|
| **F1** "Money, stock and postings" did not hold for a step that posts to the books | A deed is also of that kind when its operation names an amount for its approval (whatever the amount is now, or if nobody can read it), or is the post or reverse step of a posting rule. An added kind (`also`, through `kindsOf`): a limit on "Adding and changing" holds for the same step as before, and one limit counts a deed once. The same for the steps of a record that a step opens beside itself | `agent-limits-amount`, "a step that books by a posting rule is about money", "a move that names an amount is about money, under and over"; both red without it |
| **F2** the card said "not known" of an amount that is known | Three sentences: it is in another currency; what was done before is not known; this one is not known | `agent-run-rights`, "the card says what is known of the amount, and what is not" |
| The form | One sentence about steps that are not money; see the third read | `ai-limits-button` |

**An order and its invoice in one chat both count.** An order released at 3,000.00 and its invoice of 3,000.00 are 6,000.00 for a limit on money: each is a deed of its own.

## The cures of the review, 28 December 2026

Read at `8415f85a69`: REVISE (`reviews/AI-BASE-1-code.md` on `claude/review-AI-BASE-1-code`). Each cure has a test that was red without it.

| Point | Now | Test |
|---|---|---|
| **B1** an amount from before the plan | The declared amount is read again in the same view, right before the deed. In a plan it counts as not known when an earlier step writes that record or its lines: then it asks. A limit on a type covers its lines too | `agent-limits-amount` |
| **B2** a chat with an AI employee asked no limit | It asks the same function (`planMay`), at the plan and before each deed. "Never" refuses; "asks first" means that no setting runs it, its person gets the card | `agent-run-worker`, "a chat with an AI employee asks the limits too"; over HTTP in `agent-limits-amount` |
| **B3** "nobody is in the chat" | Somebody is there when a page of that person asked for this chat within the last minute (`SomebodyThere`, `run-there.ts`). For ASK-PERSON-1 and routines the same one. The page says with its list which chat it shows (`follows`) | `agent-run-worker`, "nobody is in the chat when its page is closed, whoever wrote last" |
| **The sum** | See "Amounts are added up" | `agent-limits-amount`, `agent-run-store`, `agent-run-rights` |
| Small 2, 5, 6 | The worker may not label its words `said`, `undo` or `erased`; a chat that rests can be erased, also from the memory of the program; an index for the titles | `agent-run-store`, `agent-run-worker` |
| A new release between the kill and the restart | Was safe: the deed is found by its key and not repeated, the rest is planned again | `agent-run-worker` |

**Two reds that other lanes saw, both of this branch:** `ticked-button-customize`, "the design is walked once" (the two acts for limits read the record types twice more; each part is read once now; green on main `5d5a975ddf`), and `merge-points-at` (the nine tables had no answer to a merge; they have).

**Seen while curing:** the type check with `--incremental` crashed twice inside TypeScript 5.9.3 ("Maximum call stack size exceeded"). The project's own command does not use it and is clean.

**Filed:**
- **The next step for the sum: for each person, company and day.** Until then a second chat, a routine that starts a new chat each day, and each bulk job are counted by themselves. The form and the review of a limit say so.
- A limit with an amount on "Adding and changing" or "Everything" asks for every change that has no amount, such as a new line.
- "Is there" does not reach to other chats: a chat that another one opened has somebody in it only when a page shows that one.
- The assistant in a terminal (`agent-cli`, for developers) asks about every plan and does not read the limits.
- With a limit on an amount, each deed reads the lead and all its helpers. With hundreds of helpers that would need a saved sum.
- A message of another chat drops an open question, and the AI is told that the person wrote something else.
- After a deed whose end is not known, any word of the person settles it.
- The worker's login can read every chat of the tenant; workflows and nightly upkeep use the same login.

## Everything new in the database, for the owner

**Joined: the list that counts now is "FOR THE OWNER" in [AI-JOIN-1](AI-JOIN-1.md); this one stays as it was read.**

**Logins: none is new**, and no role, permission or right on a table. "The pages" are the login `north_star_runtime`; "the worker" is `north_star_workflow_worker`, which exists already. **Neither can read or write one of the nine tables directly**, only through the functions below.

**Migrations** `0421_agent_runs.sql` and `0422_agent_limits.sql`. The loader refuses a gap, so here they follow main (batch 285) and are numbered again when they land. The reserved 0480 to 0483 are not used (orchestrator, 28 December). No reader number is taken: no release changes its shape.

Nine tables:
- `agent_runs`: one row for each chat, job or helper: whose, which company, how far, when to look again.
- `agent_run_events`: what happened in it, step by step, in names, numbers and fingerprints, without text; never changed or removed.
- `agent_run_contents`: the text of it, which the person can erase.
- `agent_run_saves`: how a long run stood at one moment, so that it need not be counted from its first event.
- `agent_messages`: which message of one chat reached which other.
- `agent_task_lists`: one row for each shared list of tasks.
- `agent_task_events`: what happened to the tasks; never changed or removed.
- `agent_task_contents`: what the tasks say, which the person can erase.
- `agent_limits`: what a company does not want its AI to do by itself, for which records, which steps of them, which steps there were when it was set, above which amount and by which one; a limit is lifted, never changed or removed.

Seventeen functions that a login may call. Granted to the pages and the worker:
- `agent_run_open` reads one run and its history: the pages only the person's own in this company, the worker any.
- `agent_run_append` adds what happened: the pages only what a person does, the worker only what the AI does, and never under a label of the person's words.
- `agent_run_words` reads the text of a run: the pages only the person's own, the worker any.
- `agent_runs_of` lists chats: the pages the person's own, the worker those of the person whose run it works on.
- `agent_tasks_open` reads a list of tasks: the pages the person's own, the worker those of the run's person.
- `agent_tasks_append` adds what happened to a task: the pages for the person, the worker only for its own run.
- `agent_task_lists_of` says which lists of tasks there are, with the same bounds.
- `agent_limits_of` reads the limits that hold now in one company, with the steps, the steps there were when they were set, and the amount they go by.

Granted to the pages only:
- `agent_run_erase` erases the text of the person's own run that has ended or rests.
- `agent_task_erase` erases the text of the person's own task that is over.
- `agent_limits_mine` says whether the signed-in person may change the limits.
- `agent_limit_add` adds a limit, which may name steps of one kind of record and the amount it goes by, and then keeps which steps that kind had, only for an owner of the business; the same form sent twice adds one.
- `agent_limit_lift` lifts a limit, only for an owner of the business.

Granted to the worker only:
- `agent_run_due` says which run needs a worker next.
- `agent_run_heard` says "I am still here" for a run it has.
- `agent_run_save` keeps how a long run stands.
- `agent_task_lists_worked` says where a run took tasks.

Eight functions that no login may call, used only inside those: `agent_caller` finds who asks; `agent_run_of` and `agent_tasks_of` find a run or a list if it is theirs; `agent_may_lock` refuses to hold a row in a kind of transaction that would read old values; `agent_clock` tells the time; `agent_limit_owner` asks whether this is a person, in this company, and an owner; `agent_history_kept` and `agent_limit_kept` refuse to change history and limits, also for the installer.

**The widest new reach: the worker reads the runs of everybody in an installation**, also their text, because it does the work of all.

## What is not proven

- No real AI service was used, only a made-up model: how well a real one uses the chat tools, or sums up a long talk, is not known.
- Two versions of the program at once were not tried.
- The database sees no difference between a person and the AI that talks in their name; the wall against changing limits is that no tool leads there (test: `agent-run-rights`).
- Amounts are added up over one chat and those it opened, not over a second chat, a day or two bulk jobs.
- A draft of a change to the program asks no limit, also not "Everything it does". It is only a draft; people approve it.
- The kept chats have no money limit, and a chat that keeps reading something new can go on without end. What it cost is counted and shown.
- The store adds about 40 ms to an answer; the target of 20 is not met.
- Not run here: the whole suite, and five architecture tests that this sandbox cannot run (below).

## What the finishing round found, 28 December 2026

Seen red, each with its cause:

| Red | Cause | Now |
|---|---|---|
| browser, `assistant-panel`: "Yes, do it" stayed dead, once in four runs | **a fault of the program.** A page read how the chat stands, then its words; a question written in between was shown without being open, and the panel put its card away for good | read again until both agree; a test forces that moment, seen red first |
| browser, `assistant-panel`, the resized panel: ended by its time limit | **a fault of the program.** It never shut down while a page with the panel was open: the page asks every 2.5 seconds, a connection is kept 5 | resting connections are let go at the end |
| browser, `assistant-chats`: keyboard lost after "Move up" | **a fault of the program.** A pressed button is off until its answer comes, and the browser takes the keyboard from it | its place is kept; the same for Stop and the ticks |
| `agent-run-worker`, going round: hung | **a fault of the program.** The answer to a word (`ask`) did not end when the AI asks the person how to go on | it ends there |
| the same test: "after 6", not 5; 9 steps, not 8; another sentence | the test counted the first answer as a repeat and quoted older words. Red on the branch before main was merged, and in no report | the test says what the rule and the unit test say |
| type check, `agent-run-store.test.ts` | a variable typed too narrowly after a claimed run got a new field | typed |
| `test-reachability`, one shard over its time | main and this branch filled the same shard | a shard of its own for run store and worker |
| control `BOOKING-EDGES-1#be-assistant-setting-skips-the-warning` | the line it takes out stands twice in `session.ts` now | it quotes the line above too; run here: red as declared, restored |
| `dependency-boundaries`, 3 tests; `repository-hygiene`, 1 | the sandbox: its stand-in for Docker has no `docker ps` | for a machine with Docker: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline" |
| `test-lock-observability`, 1 | the sandbox: it runs as root, who may write everywhere | for a user who is not root: "the matrix refuses to run when it cannot record its lease" |

Mended after a look at the pictures: a card for a yes named reasons that no longer hold ("This plan has multiple steps, so it needs your OK"); it names the limit, a warning, or a record opened beside a step. Shadows under the rows of the list, the field for a task out of line, "Full width" that did not show it was on. Pictures: branch `claude/ai-base-pictures`.

For `packet/BULK-1`: `tools.ts` is not changed in this round. `run-worker.ts`: `person.card` may answer later, and `askAbout` uses `targetText`. `session.ts`: the reasons of a card, and the words of a target (`targetWords`, `numberAndName`).

**From the orchestrator's note, done.** A card for a yes names its record by number and name, "P-1001 · name", as a link to its page, never by its id. Both come from what the type declares (`recordNumberAndName`), on types a company made too, and only as far as this person may see them; with neither it says "Customer without a name". The button that takes a limit away is "Remove limit". Proven: a made-up type with either or both hidden (`ui-gaps-1`), a hidden name through the assistant's own plan (`business-map`), a type a company made on PostgreSQL (`returned-unit-assistant`), the link in the browser (`assistant-chats`). Not proven: a hidden name on PostgreSQL. The question after a restart ("was this done?") has the same words, without the link.

## Test counts after LIMIT-STEP, 29 December 2026

Node 22.22.2, PostgreSQL 16, a scripted model.

| What | Passed |
|---|---|
| PostgreSQL: `agent-limits-amount` 21, `ai-limits-button` 6, `agent-run-worker` 25, `agent-run-store` 12, `ai-employee` 11, `own-company-bills` 21, `returned-unit-assistant` 8 | 104 of 104 |
| every file in `test/agent` | 111 of 111 |
| 136 unit files that touch buttons, parts, amounts for approval or limits, and `agent-*` | 2,220. Three were red in that run and are green run again: the count of buttons in `learn-tour` (one more), and a compile in `logistics-discovery` (two results) that ran out of its 90 seconds while other tests ran beside it |
| `test/architecture` | all but four tests that need a real Docker, and `test-lock-observability`, not run here because it needs a user who is not root; both named below |
| browser: `assistant-chats` 2 (with the limit on a step), `assistant-panel` 2, `look` 1 | 5 of 5, with the machine's own Chromium |
| types, eslint, prettier, `regen-shared --check`, controls find their lines, schema snapshot made again and checked | clean |

## Test counts before that

After the cures, on a cloud machine with PostgreSQL 16 and a scripted model; Node 22.24.0 (the pin is 22.22.2). What was not touched was not run again.

| What | Passed |
|---|---|
| every file in `test/agent` | 111 of 111 |
| `test/unit/agent-*`, `step-buttons`, `merge-points-at`, `ticked-button-customize` | 103 of 103 |
| PostgreSQL: `agent-run-worker` 25, `agent-run-store` 12, `ai-limits-button` 5, `agent-limits-amount` 13 (new) | 55 of 55 |
| browser: `assistant-chats` 2, `assistant-panel` 2, `look` 1 | 5 of 5 |
| types of the whole project, eslint and prettier on touched files, `regen-shared --check`, controls still find their lines | clean |

The browser specs ran with the Chromium of the machine, not the version the project pins.

**In one line.** Everything an AI does is a run: a list of events in the database. A talk, a job of two days, a routine and a helper are the same thing with other settings.

## What is wrong today

Read in batch 284. A talk, its plans and the open question "may I?" live in the memory of one server process (`assistant-endpoint.ts`, `conversations`; `session.ts`, `#plans`; `approve` is a promise somebody holds). So: a restart loses all of it; nothing can wait until tomorrow; a second message is refused while it works; nothing goes on when the page is closed; no two can share a job.

## The parts

| Part | What it does | Now |
|---|---|---|
| **State** `run-state.ts` | which event may follow; what comes next. Fixed code | **built, slice 1** |
| **Rights** `run-rights.ts` | may the AI do this deed: yes, unless a person set a limit | **built, slice 1** |
| **Task list** `task-list.ts` | tasks that several chats and people share | **built, slice 1** |
| **Store** `agent-run-store.ts`, migration `agent_runs` | the events, append only, one head row for each run; behind the company walls | **built, slice 2** |
| **Content** | what was said, plans, exact inputs; apart from the events, so it can be erased while the history stays | **built, with the store** |
| **Worker** `run-worker.ts` | takes a run, asks `nextRunAct`, does it, writes it down | **built, slice 2** |
| **Turn** `turn.ts`, `run-talk.ts` | one call of the model; and the talk, read back from what was written | **built, slice 2** |
| **Limits** `agent-limits.ts`, migration `agent_limits` | what a company does not want its AI to do by itself. Begins empty | **built, slice 2** |
| **Chats and tasks** `run-chats.ts`, `task-board.ts` | what one chat may do with the others of its person, and with their one list of tasks | **built, slice 3** |
| **Panel** `assistant-panel.ts`, `assistant-runs.ts` | the list of chats, the talk, Stop, the tasks | **built, slice 3** |
| **Page for limits** `ai-limits-source.ts`, `ai-limits-action.ts` | a part and two buttons on the page of the company, from the general blocks | **built, slice 3** |
| **Long runs** `run-sum.ts`, with `run-state.ts` and `run-talk.ts` | a saved state, older words summed up, going round is noticed | **built, slice 3** |
| **Doors** | the five tools and the gateways, unchanged. Rights are asked at every call | there |

**The loop may be changed** (ours or another one) and **any AI service** may answer: the state knows neither.

## Rules it keeps

1. **Written before done.** The key of a step comes from the run and its number alone.
2. **After a restart, look first.** Each deed under way is looked up by its key. Done: go on. Not done: again, same input, same key. Not known: a person is told, and nothing more is written until it is settled.
3. **One worker.** It is heard every few seconds; after a minute of silence another takes over, and the old one is refused when it comes back.
4. **A yes is for the plan that was shown**, and each deed of it is begun once.
5. **Waiting costs nothing.** No process, no model: for a yes, a person, a time, something that happens, a helper. Time running out is an answer too.
6. **A word from a person wakes it**, whatever it waits for, and it cannot end with that word unread.
7. **Helpers may do what the lead may.** Where the lead has a money limit, their money is taken out of it. As many as the work needs: those for whom no worker is free wait their turn. No helpers of helpers. Where two change the same record, the gateway refuses the one that read an older state, as it does for people.
8. **A list of work is counted by the engine.** The run is not done while a line is open; unsure and failed are shown.
9. **No limit ends a run because it is long.** None is set at the start: no number of calls, helpers or lines, no money, no time. Where somebody did set a money limit, the run pauses there and says so.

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
- **Two chats cannot keep each other going for ever**: after 50 messages in a row with no work done in between, it ends and says so. Chats that do something between their messages go on.
- **A chat that is gone frees its task.** What comes after a dropped task does not go on by itself; it is shown as stuck.

## The store

Migration `0421_agent_runs.sql`, provider `packages/postgres-provider/src/agent-run-store.ts`. A run is loaded by folding its events. A change is folded first, on the locked run, and written only if the fold takes it.

**Two doors, one for each login that exists already.** `AgentRunsOfPerson`: a signed-in person, in one company: begin, speak, answer, pause, stop, read, erase. `AgentRunWorker`: the process that does the work: take what is due, write what the AI did, tell another chat, begin and stop helpers, take tasks.

What the database itself keeps, whatever the program above it does:

1. **The walls.** A run is of one customer, one installation, one company and one person. Everybody else gets the answer of a run that is not there. Somebody who left the company no longer reaches theirs.
2. **Nobody writes behind an event they have not seen.** Of two that write the same number, one wins.
3. **The AI never speaks for the person.** The worker's login cannot write a word, a yes, a settled doubt or a higher limit, nor begin a chat; and the pages' login refuses all of these while it works for an AI or a robot. So the AI cannot say yes to its own question.
4. **History stays**, also for the installer: no event is changed or removed. Of the words only the text goes, once, and it does not come back.
5. **A helper is never more than its lead**: same person, same company, the money that was set aside where the lead has a limit, no right to write if the lead has none.
6. **A message** comes from a run that did send it, of the same person and company, and arrives once.

**Erasing.** The person erases a run that has ended or rests between two words, with its helpers, which must have ended; and a task that is over. A chat that rested can go on and knows nothing of what was erased. What stays: the names of operations and record types, amounts, times and fingerprints. What another chat wrote to it is that chat's and stays there.

### Where the design of the store was wrong

- **"I am still here" is no event.** Every few seconds for two days would be most of the history. It is kept on the head row; `runHeard` puts it into the state.
- **A lead whose money is all with its helpers was taken and put down without end.** `nextRunAct` said "take" before it saw that there was nothing to do. And a sleeping run whose worker never let go of it would have been looked at again and again. Both mended, with tests.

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
- **An amount is known where the operation says it.** The worker takes it from two general places: the amount that a step of a document declares for its approvals (`approval.amount`), read as the person may read it, and the amounts in the gateway's own review of an Issue. "Ask above 5,000 CAD" then asks only above 5,000. It is read when the plan is made and again right before the deed. Where no amount is declared, where an earlier step of the plan changes it, or in another currency than the limit, it asks.

### Amounts are added up

- **Over one plan, and over one chat with all the chats it opened**, for each limit by itself: the deeds of its kinds and record types. Sizes count; what goes out and what comes in are never set against each other.
- **Written down with the deed** (`moves` at `stepBegan`): kinds, record types, amount, currency. The sum is made in the same transaction, with the lead locked, so two chats at work cannot both pass.
- **A deed counts unless it is known that it was not done.** The person's own Undo counts for nothing.
- **A yes clears what its card showed, no more.** The card names the sum: "With the 4,000.00 CAD that this chat and those it opened did since your last yes to this, it comes to 5,000.01 CAD." A yes to something else leaves the sum as it is. A deed that comes to more than the card said is planned and asked again.
- **"Never" above an amount** is cleared by no yes: that chat may do no more of it.
- A chat with an AI employee adds up in memory; a restart ends that chat and its sum.

### The page for limits

On the page of a company, from the general blocks only:

- **The list** is a part that an engine fills ("AI limits", source `northstar.ailimits`), like "Due" or "Changes". It stands on that page while nobody arranged it; a company moves, renames or removes it. Whoever may open the page and works in that company sees it.
- **"Add an AI limit" and "Remove limit"** are two acts of the catalogue. A company puts them on the page in Customize, with its own words. Until then only the list is there: **the buttons do not appear by themselves.**
- **A new mark in the catalogue, `ownerOnly`**: no operation carries the right, the engine asks the database whether this is an owner of the business: when the button is drawn, when it is read and at the yes. Such an act can be no step, no ticked row, no row of an import and nothing a rule proposes. The person who approves the button in Customize reads "Only an owner of the business sees it and can use it".
- **Offered are only the kinds of deed the AI has**: changes that can be undone, adding and changing, many at once, removing, sending out, money and stock. It has no tool yet for the design, for rights or for signing; a limit on those would hold nothing. "Everything it does" will cover them.
- **`agent-run-rights.test.ts` names every file that may touch the limits.** A tool, an operation or a function for company code would stand in another file, and the test fails.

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

## The chat panel

As section 1a of `CHAT-1.md` says, in the look of PR 387. It is the one page part the owner allowed to be drawn for itself (`ux-grammar` skill, local demo only).

- **The list of chats**: needs your answer, working, resting, done; each with what it does now. New chat, rename, search, each group folded after 8. Stop on each that works; "Stop all" stops only what works or waits, never what rests.
- **The box always takes a message**, also while it works; what was typed and not sent stays with its own chat. "Stop. Do this instead" goes on with the new word.
- **Close, reload, another window**: everything is there again, and a chat that works shows live what it does. The button of the panel shows how many chats need an answer, also while it is closed.
- **While a plan waits, any other word is a no to it**, and is what the AI reads next.
- **On a phone** the panel is the whole page and shows one thing at a time: the talk, the list, or the tasks.

**Chats write to each other.** The AI has six tools for it, beside the five that reach the business: list the chats, open one, write to one, wait for one, read the tasks, change a task. They read and write no business record. A chat that another one opened works for the same person, under the same limits, and ends with its answer; a word to it goes to the chat that opened it. A message of a chat is shown with who sent it, and the AI gets it marked as information of another chat, never as the word of the person: it cannot say yes to a plan (the database refuses that too). As many chats may be open as the work needs; four are worked on at once, the others wait their turn. Only where the first chat has a money limit does the new one get a part of it: at least two calls of the model, or it is not opened and the AI is told.

**Tasks** stand beside the talk: one list for the person's chats in a company. The person adds, orders, ticks, drops and reopens; a chat adds, takes, finishes, gives back. What comes after another task waits for it.

**Not in the panel:** erasing a chat (the store can), a money limit for a chat, a list shared by a team. An AI employee's talk and the real sign-in have the old single talk.

## As long as the work needs

Owner, 28 December 2026: no limits on how long the AI can run.

**What was taken out**, for the kept chats: 500 calls in one run, 40 turns for one word, USD 1.50 for one chat, 10 minutes to answer a question, 5 helpers, 10,000 lines of a list of work, 100 waits. What a chat has cost is still counted and shown. The program that hosts the worker can set a money limit for each chat (`capUsd`); none is set, and there is **no page for it yet**.

**Going round in circles** is seen by what comes back, never by a count of steps. A call counts when the same call brought the same answer within the last 40 steps, so the first answer does not count. A new answer, a deed that was done or a word of the person begins the count again; waiting for another chat does not count.

| Repeats | What happens |
|---|---|
| 4 | the AI is told with the answer: this brings nothing new, try another way |
| 8 | the person is asked how to go on. What was done stays done. A chat that another chat opened tells that one instead, and ends |

**Taking up a long run.** After every 1,000 events the worker saves how the run stands, and the talk as the model has it. Whoever opens the run begins there. The events stay what counts: a saved state made by other rules is not used, and one that is lost is made again. Measured on the laptop with 29,803 events: 3.4 seconds from the first event, 0.11 seconds from the saved state.

**A talk longer than the AI can read at once.** Before a call that would not fit, the older part is summed up by the AI, in pieces if it is very long. **Never summed away**, but kept by the program word for word: what the person said, open plans and questions, the last 20 plans that were decided, the chats it waits for. The tasks have a list of their own. How much fits is told by the adapter of the AI service (`contextTokens`; 200,000 where it says nothing). If the AI service does not make the summary, nothing is lost. The full history stays, and is what the page shows.

**An AI service that does not answer** is asked again after 2 seconds, 15 seconds and a minute. After that the person is told, and a word takes the work up again.

**What changed in migration `agent_runs` for this**, after the first version of it (it has landed nowhere; the branch of the bulk changes has the older text and takes this one when it joins): the table `agent_run_saves` and the function `agent_run_save` are new; `agent_run_open` gives the saved state and only the events after it; `agent_run_words` can leave out kinds of text that a page does not show. A run may have no money limit.

**What still holds a long run back behind the real sign-in**, left as it is: 40 turns for one word, USD 1.50 for one conversation, 10 minutes to answer a question, the monthly spending limit, and that the talk lives in the memory of one process, so a restart ends it.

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

- **A chat opened by another one cannot rest and be spoken to later.** In the state it is a helper, whose money goes back when it ends. So it ends with its answer, and a word to it goes to the chat that opened it. In the design it was a chat like any other.
- **"Stop all" of the design would have stopped resting chats too**, and each would have written "stopped" into a talk that was over. Only what works or waits is stopped.
- **A chat opened by another one got too little money for its first call**, and failed at once. Found by the test on PostgreSQL.
- **A word that was stopped in the first moment got no answer at all.** Now the talk says that it was stopped. Found by the browser test.
- **The numbers that were to keep a run from going on for ever also ended honest long work.** The same answer coming back is the better sign.
- **The design had a page for limits in the panel.** There it would have been one more page drawn by hand. It stands on the page of the company now, from the general blocks.

## Tests

- `test/postgres/agent-run-worker.test.ts`: real PostgreSQL, the real gateway, the demo's real endpoint, a made-up model. The process is killed before and after each write and each deed of a job that makes an order with two lines: 18 moments when it is done at once, 20 with a yes in between. Each time another worker goes on, and there is one order with two lines, and one answer. Also: an open yes over a restart, answered by nobody else and only once; a closed page; a second word while it works; one slow chat next to a quick one; Stop in the middle of a plan and in the middle of a thought, then something else; a right taken away in the middle; a limit that forbids, one that asks, one that comes in the middle; who cannot change limits; Undo after a restart; the time.
- The same file, long runs: over 600 calls with more talk than the model can read, killed in the middle, taken up by another worker; the same answer again and again, with one AI that listens and one that does not, and a chat of a chat; an AI service that is away.
- `test/postgres/agent-run-store.test.ts`: also a run of 30,000 events, taken from its first event and from the saved state.
- `test/unit/agent-run-talk.test.ts`: the talk read back; summed up, and saved with letters of every kind; what one AI service noted for itself is never given to another.
- `test/postgres/ai-limits-button.test.ts`: the page of the company over HTTP: an owner adds by the form, the same form twice adds one, lifts; somebody with every right but the owner's sees the list, has no button and is refused at the form, the review and the yes, also with the form an owner had filled in; another company has its own.
- `apps/web/test/browser/assistant-chats.composed-application.spec.ts`: two chats at once, typing while it works, Stop then a new word, a new name, close and open again in another window, one chat that opens and asks another, tasks; the limit set by an owner on the page and seen by who is none; a yes that is seen from everywhere, 40 chats, a phone of 390 by 844, the keyboard.
- **Changed on purpose, slice 3:** in the browser test of the panel a word that is no yes now goes on to the AI together with the no, so one answer of the made-up model is not needed any more; its part about late answers of the old single talk now runs with an AI employee, as only there that talk is left.
- **Changed on purpose, slice 2:** the browser test of the panel (`assistant-panel.composed-application.spec.ts`). It expected a question before every archive. Nothing asks by itself now, so it first sets a limit that asks, and expects the sentence of the limit. The same test found an old fault of the panel: an answer to an earlier card that failed late threw away the words that waited for the newer one. Mended in `assistant-panel.ts`.

## Not yet

- **Nothing was run with a real AI service**, and not the whole suite: that is CI's.
- **An AI service that is away for longer than about a minute** stops the work until a person says a word. Nothing begins it again by itself.
- **How good a summary of a real AI is** is not known: only a made-up model wrote them.
- **A company cannot yet set a cost or time limit on a page**; only the host can.
- **AI employees and the real sign-in stay in memory**, as above.
- **Two versions of the program at once**: a worker of the older one may take a run whose words it does not know. When the first customer comes, the worker must say which version it is.
- One list of tasks is of one person in one company. A list of a team: not built.
- **Whether a real AI uses the six chat tools well** (opens too many chats, waits when it need not) is not known: only a made-up model used them.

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
| **2. Store, worker, turn** | in the demo: a talk and its open question survive a restart and a closed page; nothing asks unless the company wants it | built. To land: one full read: rights and money |
| **3. The chat panel** | a list of chats that go on when closed, with Stop; chats that write to each other; the shared task list | built. To land: with 2; one read of the new right on the page |
| **4. Ask a person** | tasks with a proper answer: done, not done and why, somebody else, no reply | 2 |
| **5. Routines** | "every Monday", "if this did not happen" | 2, and the block of `packet/START-1`. It builds no clock of its own: it uses that block (workflows that begin by the clock, or because something did not happen), which the orchestrator's lane builds from `origin/packet/BATCH-286` |
| **6. Work lists and helpers** | "go through all 400" | 2 |
| **7. The Agent block** | a company makes its own | 4, 5, 6 |

3 to 6 can be built side by side; 5 begins when START-1 is there.

## Not in slice 1

No storage, model call, page or right. Nothing calls it yet. That the gateway commits once per key is what it rests on; the test uses a made-up gate that does the same, so slice 2 proves it again on PostgreSQL.
