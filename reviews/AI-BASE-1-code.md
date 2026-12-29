Verdict: REVISE
8415f85a697316872c35cd4392d072055f0eb650

Read with git only, against main `5d5a975ddf`. Nothing was run. What is called proven below is proven by reading.

The base itself is sound: the tables, the functions, the yes, "once only" and the closed door all hold. Three faults block. All three are in the limits an owner sets: each lets the AI act where the owner was told that it would ask or stop. No table has to change for them.

## Blocking

**B1. A limit with an amount looks at the amount from before the plan, not at the deed.**
`packages/operations-agent/src/session.ts:2517` reads the amount once, while the plan is made. `:3549` (`#factsOf`) uses the same figure again just before the deed.
- Example: the limit is "Asks first, money, above 5,000 CAD". Order P-7 stands at 100. One plan adds a line of 20,000 and then moves P-7 on, by a step whose approval declares the order's total. The limit sees 100 both times, so nobody is asked.
- It applies to a move that declares an amount (`approval.amount`: a field, a total, an order total, or its lines) when an earlier step of the same plan changes that amount. An Issue is safe: its review is made again and must be identical.
- The record says "too often, never too seldom" (`AI-BASE-1.md`, "An amount is known where the operation says it"). For this case that is false.
- Smallest cure: read the declared amount again in the same view, right before `keeper.begin` (`:3548`), and hand that one over. While planning, treat the amount as not known when an earlier step of the plan writes that record or its lines; then it asks.
- Test: a plan of two steps, a line and then the move, once under and once over the limit.

**B2. A chat with an AI employee does not ask the limits at all, though the page says it does.**
`apps/api/src/assistant-endpoint.ts:493` sends a chat to the new base only without an employee. The old way (`:379`) makes its session without a `keeper`, so only the employee's own settings decide.
- Example: Dana, the owner, sets "Never does it, money". The company also has an AI employee whose settings let it book by itself. Asked by Sam, it books.
- Dana read, before pressing yes: "It holds from now on, for the AI of everybody in this company, also in chats that are at work" (`packages/postgres-provider/src/ai-limits-action.ts:177`). The record says these chats stay in memory. It does not say that limits do not hold there.
- Smallest true cure: ask `aiMay` in that path too. Never refuses; ask means the settings cannot run it alone.
- If that waits for a later part: say it in the review sentence, on the list and in the record ("Not yet for AI employees; their own settings hold").

**B3. "Only when nobody is in the chat" does not mean that.**
`packages/operations-agent/src/run-worker.ts:511`: somebody counts as there while `chain === 0`, that is, while no other chat has written since the person last spoke. Whether a page is open is never looked at.
- Example: the limit is "Asks first, money, Only when nobody is in the chat". Sam asks for a long job at five, closes the page and goes home. The job books at seven and asks nobody. This is the case for which an owner picks these words.
- The other way round, after a helper has reported, it counts as "nobody" while Sam sits and watches.
- Smallest cure: change the words (`limit-words.ts:43`) to what it does, for example "Only in work that other chats keep going", in the record too. Better, and still small: somebody is there only if a page of that person followed this chat within the last minute.
- Decide it now: ASK-PERSON-1 already builds on the same number (`chain`), and routines will.
- Test: a run in the worker with the page closed. Today only the rule by itself is tested, with the answer given to it.

## Known, not counted as a new fault: amounts are not added up

- **It holds as described.** `#may` (`run-worker.ts:501`) asks for each deed alone. Ten payments of 1,000 pass a limit of 5,000. The record says so; the page where the owner sets the limit does not.
- **Smallest place to cure:** `#may` and `#begin` in `run-worker.ts`. At the plan: this plan's amounts plus what the run did without a yes. At the deed: what was done, plus this one. Cure B1 first, or old figures are added up.
- **The planned rule is right, with two points.** A deed whose end is not known counts as done. A yes should clear only what the card showed: if any yes sets the sum to zero, a yes to 10 clears 4,900. So the card should show the sum.
- **Another currency, or an amount that cannot be read, asks.** `aiMay` does this already for one deed; the sum must do the same as soon as one part is not known.
- **Where a job could still split itself:**
  - a helper: a run of its own, and several work at once. Add up over the lead with all its helpers, under the lock of the lead;
  - a second chat of the same person, or a chat it writes to;
  - a routine that starts a new run every day;
  - a bulk job: BULK-1 gives one amount for all its records, which is right for one job, but two jobs are two sums.
- So a sum over one run closes the plain case only. For the rest, add up over person, company and a day. Until then the words must say "in one chat".
- **Can the tables carry it? Yes, without a change of a table.** But no amount is written down today: `stepBegan` holds the operation, a digest and the yes, not the money. Put amount and currency into that event now (`run-worker.ts:554`, `run-state.ts:601`, and `RUN_STATE_VERSION` one up). Its data is free JSON. What is written before that can never be added up later. A sum over several runs then needs one new function for the worker, no new table.

## A new release between the kill of a worker and its restart

Safe by reading; not tested, as the record says.
- The key is made of the run and the step number. The receipt is found by tenant, environment, operation and key. The release is no part of it, so the look-up finds a deed of the old release.
- Found: it counts as done and is not repeated. Not found: the plan is compared with the release of now (`session.ts:3381`, again for each step at `:3483`) and refused. Nothing runs from an old design, also not with an old yes. The writers' own fence covers a release that moves during the save.
- What is left: a worker silent for more than 60 seconds whose save still goes through. The person may read "not done" though it was. A second deed is not possible, the key is the same.
- One test is worth it: kill after the deed, activate a release, start again, look for one record and one receipt.

## What to run once, after the cures, on the joined head

1. The three browser specs `assistant-chats`, `assistant-panel`, `look`. By the record's own count they last ran before the change of the card, so they prove neither the card nor its link. The link is asserted in `assistant-chats`, about line 598.
2. `test/postgres/agent-run-store`, `agent-run-worker`, `ai-limits-button`; the files of `test/agent`; `test/unit/agent-*`, `step-buttons`.
3. The five architecture tests that the builder's sandbox could not run, and the control `BOOKING-EDGES-1#be-assistant-setting-skips-the-warning`.

One full CI run on the joined head covers 1 and 2 and the architecture tests. Nothing needs a second run.

## Small (none blocks)

1. **Lines are a type of their own.** "Never, adding and changing, Purchase orders" still lets the AI change purchase order lines (`session.ts:1401`). An owner can pick the lines too, where they have a list, but is not told. Best cured with B1: count the parent type as well.
2. `db/migrations/0398_agent_runs.sql:245`: the worker may label a content of its own event `said` or `undo`, and the talk would show it as the person's words. It can never become a yes. One line in `agent_run_append` closes it.
3. A message of another chat drops an open question; the AI is told "the person did not answer, but wrote something else". Safe, but the question is gone and the reason is wrong.
4. After a deed whose end is not known, any word of the person settles it, though the card asks them to look first.
5. **Erasing:** `agent_run_erase` refuses a chat that rests (status `open`), and most chats rest. There is no button yet. Settle it before one is built, with how long chats are kept and who erases when a person has left. After erasing, names of operations, times and digests stay; the text does not.
6. `agent_runs_of` looks for the title through all contents of a run, for up to 200 chats, every 2.5 seconds. An index only for titles belongs in this migration.
7. The worker's login can read every chat of the tenant. It needs that for the work, but workflows and nightly upkeep use the same login. Tell the owner, or give it a login of its own, before this opens behind the real sign-in.
8. A draft of a change to the program (`handOff`) asks no limit, also not "Everything it does". It is only a draft; say so.
9. The new chats have no money limit, and chats that keep reading something can go on without end. This is counted and shown, and the owner wished for no caps. It should be said beside the figure.
10. "Behind the real sign-in everything is as it was" is a little too strong: the card now names and links its record, and the loop stops after eight equal rounds. Both are better, and neither opens anything.

## The functions that can be called

"Page" is the login of the web pages, always for the person signed in, never for an AI or a robot. "Worker" is the program that goes on when the page is closed.

| Function | Who | What it asks first | What it can reach at most |
|---|---|---|---|
| `agent_run_open` | page, worker | page: your chat, a company you work in | one chat's course; the worker any chat of the tenant |
| `agent_run_append` | page, worker | nobody wrote in between; who may say what | page: a word, a yes, stop, a name. Worker: what the AI did, never a yes |
| `agent_run_words` | page, worker | as `agent_run_open` | the text of one chat |
| `agent_runs_of` | page, worker | your own, in this company | names and state of 200 chats |
| `agent_run_erase` | page | your own, and over | the text of that chat and its helpers |
| `agent_run_due` | worker | nothing waits for longer | the number of one chat that is due |
| `agent_run_heard` | worker | it still holds the chat | says "still at work" |
| `agent_run_save` | worker | the chat has not moved on | a shorter copy of the state, no text |
| `agent_tasks_open` | page, worker | your list; for a chat, its person's | one task list |
| `agent_tasks_append` | page, worker | the same; a chat speaks only for itself | adds, takes, ends tasks; only a person reopens |
| `agent_task_lists_of` | page, worker | the same | which lists there are |
| `agent_task_lists_worked` | worker | nothing | the lists one chat works on |
| `agent_task_erase` | page | your own list | the words of one task |
| `agent_limits_of` | page, worker | you work in this company | reads its limits |
| `agent_limits_mine` | page | the same | whether you may set them |
| `agent_limit_add` | page | an owner of the business | adds one limit; the same form twice adds one |
| `agent_limit_lift` | page | an owner of the business | ends one limit; the history stays |

Eight more are internal and nobody may call them. All have a fixed search path, nothing is granted to everybody, and no login has a right on the tables.

## What I looked for and found

1. **Functions:** as in the table. The database trusts the program for tenant and person, as elsewhere here.
2. **A yes:** bound to the exact plan, its records' versions and the release. Only the page's login can write it. No text of a record, file or other chat can become one. A limit "never" set after the yes still stops the deed.
3. **Rights at the time of work:** read live at each deed, as the person. A right taken away stops the rest.
4. **Once only:** written down before the deed, one key, receipt looked up after a failure. Of two workers one is fenced off.
5. **Limits:** B1 to B3. If they cannot be read, nothing is done; it never counts as "no limit".
6. **Erase:** small 5.
7. **Closed behind the sign-in:** yes. Runs, worker and limits exist only with the demo identity. On the day it lands a store gets nine empty tables and the functions; nothing begins.
8. **Panel:** text is put in as text, links come only from the host, and the checks on origin stand.
9. **Cost:** small 6 and 9. The 40 ms are told honestly.
10. **Rule zero:** the list and buttons of the limits are general blocks, and the mark `ownerOnly` is general. The panel is drawn by hand under the owner's exception of 17 November. It is now much larger (list of chats, tasks, names), so the owner should hear that. CHAT-BLOCK-1 replaces it with blocks.
11. **Tests:** no limit raised and no assertion weakened in what I read. The changed control of BOOKING-EDGES-1 is honest: its line occurs twice now, so it quotes the line above as well. Missing: the tests under B1, B2, B3 and the release.

## Not read

`run-sum.ts`, `turn.ts`, `metering.ts`, `task-list.ts`; the panel after about line 960; the schema snapshot; most test bodies; the full lists in `package.json` and CI. Of the five other branches only the files that meet and parts of the differences.

## For the join

- **Numbers:** BATCH-286 holds 0398 to 0403. The two migrations here need new ones, also in comments that name them. Their text is identical in BULK-1, ASK-PERSON-1 and CHAT-BLOCK-1 under three different numbers: keep one copy. BULK-1's 0400 and ASK-PERSON-1's 0405 move too.
- **BULK-1** changes `#may`, `#factsOf` and `#execute`, the same lines as B1, and has its own worker. Cure B1 here first. Then check that its jobs ask the limits again after a pause, and count in the sum.
- **ASK-PERSON-1** sets `chain` to 1 after another person's answer and adds a kind of limit. It must follow the cure of B3.
- **LINES-AT-ONCE-1** makes a record with its lines in one step: that step must name the line types too (small 1).
- **CHAT-BLOCK-1** changes the browser specs and the endpoint. Run the three specs on the joined head, not before.
- All of them touch the snapshot, the tenant list, the CI shards, `run-matrix.sh` and `reachability-producers.ts`: make these anew, do not merge by hand.
