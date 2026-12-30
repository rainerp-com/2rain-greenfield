# AI-SEND-1, slice 1: the AI tells a colleague something by itself

Status: BUILDING (PAUSED by the orchestrator's note 8443e743db; the merge and the four points are built and pushed, some last checks are not run: see 'On the join')
CI tier: pull request
Branch `packet/AI-SEND-1` on the accepted join of the AI pieces 24ca2bebca. Built after the read of the design (REVISE at 4145047e5d; all seven cures and the shoulds are in [the design](AI-SEND-1-design.md), first commit b92a291fbd). Slices 2a, 2b and 3 (email) are not begun; nothing of MAIL-1 is here. Critical: rights, company separation, once only.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The step `send` of the step catalogue behind a button on any list or record ("Send a message"), the list "Asked of you" with a view "Not read", and the list and form of limits. Yes: in Customize a company puts the button on a type it made itself, words it, fixes who receives, moves it and takes it off. The AI presses the same block by its name; there is no wire from it to a list or a message. No type, page, list or role is named. The proof stands on two made-up types, Barrels and Moorings.

## What was built
- **`send`** in `step-catalog.ts`, with `send-ways.ts` as the one list of ways (one today: in the program, to a person of the company) and its engine half `send-step.ts`. It knows no way by name.
- **One new form of a plan step** (`step-acts.ts`, twice): an entry of the catalogue by its name, only one that says `aiMay`. The host has the engine read it, so the plan card is the review that a person gets. The same `run` does it, under the key of the step, after it was read again.
- **`person_tell`** and the row kind `tells` with `told_by`. It holds no chat up and outlives it; its only answer is "Read". From the AI it reads "The AI, for Ana Birch".
- **What is kept from the receiver** is looked for before anything is planned, by what ASK-PERSON-1 has, for all receivers at once; amounts once more right before it goes.
- **`above_many`**: a limit with a number for every kind of deed. Records count once each, a job all of its own, and of messages and questions the people. Added up over the chat and those it opened, from one yes to the next.
- **"Not read"** with the count that views of a list have. "Waiting for an answer" now holds what does wait for one.
- **ADR-0088 and ADR-0095** are amended on the owner's words of 29 December 2026.
- **Widened for all**: a button's page opens at once where of that very row nothing is asked; an engine may say what the yes to it is called.

Decided on the way, one line each: a message names the record it is about, and who may not open that record reads "A record that you cannot open". Whoever the AI works for sees each message in the chat ("Sent to Ben Cole"). A question to a colleague counts in the number too. Two rows of the design's table were made exact: `person_tell` also says who there is to write to, and the guard on questions was widened in place of a second one.

![The plan card in the panel](../evidence/AI-SEND-1/plan-card-phone.png)
![Asked of you, with a message](../evidence/AI-SEND-1/asked-of-you-phone.png)

## On the join
`packet/AI-JOIN-1` 293d33724d is merged in one commit, 567ccbddd6. No other branch is in it. The parts below this one tell of slice 1 alone at 87e501ec12, but for the owner's part, which is of today.

**What clashed (six files), and what was kept**
| File | Kept |
|---|---|
| `step-catalog.ts` | the steps of both |
| `ci.yml`, `package.json`, the number in `expected-red-live-target.test.ts` | those of the join, made anew by `regen-shared.mjs --after-merge`; compared: only the shards 862 and 863, `send-step.test.ts` and three controls more; no job stands there twice |
| `ASK-PERSON-1.expected-red.json` | the join's; its two controls on a function that slice 1 writes anew point at 0412 |
| `company-rule-pins.json` | taken again, compared with the join as text: the act `send` on each page, one ask more of a limit, the kind "Message", "What it says" |

**The migration** is `0414_person_tells.sql`, provisional: **at the landing it comes after 0413 of BOOKS-ASK-1.** `person_asks`, `person_ask_answer`, `agent_limits_of` and `agent_limit_add` were compared with the join: the four AI migrations there have the very bytes slice 1 was written on, and no other migration writes these functions, so no line of anybody is lost.
**Looked at, and right:** no test of slice 1 stands on a built-in order; a message names no record in its row, so it makes no part on a record's page; the new acts of main are pressed by a person alone, so none enters the sum with a number.

**The four points**
- **(a) The proof.** A message leaves the ordinary receipt of an act, in the transaction in which it is written (`act-receipt.ts`): who, when, by which step (`northstar.steps:act.send`), about which record, to how many people, and `AGENT` where the AI did it. Neither the words nor who got it are in it, only a digest. The step hands its way that transaction, so a later way of sending has the proof too. No new function, right or table. Proved: the connection cut between message and receipt leaves neither.
- **Looked at with 0413 of BOOKS-ASK-1 in a scratch copy, not kept:** its guard ties the receipt to a proof, and `agent_trail_rows` gives the row. **Three things are still to do where the two meet, or its list does not show a message:** (1) the act branch of `session.ts` (`#runAct`) writes the proof first, as `#proveAct` does for operations, with the type and record of `act.asked.on`, and never `answers`, which holds the words; without it the guard makes a row without a type, and the page drops that; (2) a message about no record has no type: `TrailHead.recordTypeId` has to allow none, and `agent_trail_rows` to give such a row to its own person; (3) `actOf` should take the words of the step from the catalogue ("Send a message").
- **(b) The look under a key** answers whoever sent the message, also without a role, and says only whether it went. Proved by a test in which the last role goes right after the message was written: the worker finds "done", the chat goes to rest, no trouble; without the cure it is red (`agent.unavailable`).
- **(c)** A value of a row may say that the row is only opened, and by which word (`opens` of an option in `engine-sources.ts`). The button beside a message says "Open" where its company left it the word of the step; a button that a company worded stays. Tested with one worded "See to it". The column is called "What it says", with a workflow too.
- **(d)** The picture of the list is new.

**What ran** (Node 22.22.2, PostgreSQL 16, the machine's Chromium)
| On | What | Result |
|---|---|---|
| 567ccbddd6, the merge | types, both projects; `check-expected-red`; `regen-shared --check`; `company-rule`; `person-tell`, `person-tell-clicks`, `standing-authority` | green |
| c2d33e0669, all four points | types of all but the PostgreSQL tests; eslint on what changed | green |
| c2d33e0669 | PostgreSQL, 16 files: `person-tell` 15, `person-tell-clicks` 7, `person-ask` 17, `ai-five-together` 7, `agent-limits-amount` 29, `ai-limits-button` 7, `agent-run-worker` 25, `agent-run-store` 12, `workflow-proposals-clicks` 8, `workflow-proposals-design` 4, `source-rights-everywhere` 2, `standing-authority` 15, `application-grants` 4, `company-code-together-clicks` 7, `clock-corrections` 16, `step-buttons-clicks` 8 | 0 red |
| c2d33e0669 and ae2833660d (one test differs) | 72 unit, agent and integration files that use what changed, with `design-writes`, `role-shared-tables`, `company-rule` | 0 red |
| ae2833660d | `bulk-agent` | 12 of 12 |
| ae2833660d | `test/architecture`, 55 of 56 files | red are only four tests that need a real Docker or a user who is not root: `dependency-boundaries` 17 to 19, `repository-hygiene` 10 |
| ae2833660d | controls `ask-only-the-asked`, `ask-right-gone-meanwhile` | red as declared, restored |
| aa10db6dd8 | controls `tell-own-company`, `tell-own-name`; `person-tell` without a mutation, 15 of 15 | red as declared, restored; green |

**Every red, and its cause**
- `bulk-agent`, "a status with money": the test dated its bills by UTC, a day ahead of the company after midnight there. A test of the join; dated a day back now.
- **The control `tell-once`** no longer fitted, twice. The new tests that hang on the key turn red with it; they are declared. And "killed at each moment" now stays green under it, because the receipt under the same key holds back the second message by itself. That one was taken out of the control in the last commit. **The control was not run again after that.**
- `workflow-proposals-clicks` was red in slice 1; the join cured it, green now.

**What comes next, for whoever goes on**
1. The controls `tell-once` and `tell-number-adds-up` (`node test/helpers/expected-red.mjs run --manifest test/evidence/AI-SEND-1.expected-red.json tell-once tell-number-adds-up`).
2. Types of the PostgreSQL tests (`tsconfig.types-postgres.json`), which the points changed; `test-lock-observability` (broken off); `check:schema`, `check:boundaries`, `check-expected-red`, `regen-shared --check`, eslint and prettier over the whole difference.
3. Then line 3 says BUILT, and the last commit CODE FINAL AI-SEND-1 slice 1 on the join.

**What a reader reads now** (only what is new since 87e501ec12)
1. `packages/postgres-provider/src/act-receipt.ts`, whole, and its use in `send-step.ts` (`run`, `WayHalf.send`, `tellPerson`).
2. In 0412, `person_tell`: the look under a key, now before the question who works here.
3. `opens` in `engine-sources.ts` and `workflow-sources.ts`, and `rowStepButtons` in `surface-runtime.ts`.
4. `catalogueActId` in `step-catalog.ts`: the same name as before in a plan, a limit and now the receipt.
5. In `person-tell.test.ts`: "stopped between the message and its proof", "her last role goes"; the control `tell-once`.

## FOR THE OWNER: everything new in slice 1
Nothing lands before your yes. "The pages" is the program that answers a person's browser. **No new table, login or role, and no right on a table.**

| New or changed | In plain words: what it does, who can use it, what it can never do |
|---|---|
| New column `workflow_proposals.told_by` | Who sent a message; it is always the signed-in person, never a machine. |
| New column `agent_limits.above_many` | A limit may say "more than so many"; it stands in place of an amount, never beside one. |
| New function `person_tell` | The pages alone can use it, for the signed-in person: it puts one message into the list of one colleague of the same company, once, and says before that who there is to write to, by name (at most 50 at a time). Who sent a message can also ask whether it went, even after they left the company; that says yes or no and nothing else. It can never write to a machine, to somebody who left, to another company or in somebody else's name, and never says "the AI wrote it" unless that AI had begun it. |
| Changed function `person_asks` | The pages alone, as before: a person also sees the messages that were sent to them, and still nothing of anybody else. |
| Changed function `person_ask_answer` | The pages alone, as before: who got a message can mark it as read, and nothing else can be said to it or follows from it. |
| Changed function `agent_limit_add` | An owner of the business alone, as before: a limit may have a number; it still only takes away. |
| Changed function `agent_limits_of` | The pages and the worker, as before: it also reads that number. |
| Changed guard `standing_never_a_person` on the questions | It acts by itself: neither who gets something nor who sends it can be a robot. |
| Changed rule of `workflow_proposals`, two new rules of `agent_limits` | They hold by themselves: a message has a sender, another person who gets it and words, and only that person can have read it; a number is 1 or more, and never stands beside an amount. |

**What is different for people**
- **Each message leaves a receipt**, as every other act does: who sent it, when, about which record and to how many people. It never holds the words or who got it.
- **The AI tells colleagues something without asking first**, when the person it works for wants it. No limit is there by default and no cap of any kind. An owner can add one: ask first, never, only when nobody is in the chat, or above a number.
- **Every person of a company can see the names of its other people** when they write a message. Until now only their AI knew them.
- **A company can put a button "Send a message"** on any list or record. Without it no page changes.
- **Nobody gets a signal.** A message is seen when its reader opens their list. The number in the menu is a packet of its own.
- **A message cannot be taken back**, and erasing the chat does not erase it.
- **The limit "Asking another person something" is now called "Asking or telling a colleague something"**, so one that a company set already holds for messages too.
- **The button to add a limit asks one thing more**, so one that a company placed before has to be put there again.

**Closed behind the real sign-in**: all of it, in the database as well. No email, no real AI service.

This list was held against the difference of the database picture between 293d33724d and this branch: 2 columns, 1 new function, 4 changed ones, 1 changed guard, 1 changed and 2 new rules, and no right but to run `person_tell` and the new form of `agent_limit_add`. All stand above; nothing else differs. The receipt uses tables and rights that were there.

## What ran in slice 1 alone, at 87e501ec12 (Node 22.22.2, PostgreSQL 16, the machine's Chromium)
| What | Result |
|---|---|
| `person-tell` (new): killed at each of 8 moments, one message; who may be written to; whose name; what Ben may not see; four people; "more than 3", "never"; ten times one; a limit set after the plan; the real sign-in | 12 of 12 |
| `person-tell-clicks` (new), Chromium at 390 points: the form of a limit, the plan card, "Not read" with its count, the button on a list and on a record, without scripts, two "Read" at once, forged receivers | 6 of 6 |
| `send-step` (new, unit) | 8 of 8 |
| Controls, by the official runner, each red as declared and restored: `tell-once`, `tell-number-adds-up`, `tell-own-company`, `tell-own-name`; and two of ASK-PERSON-1 that quote a function 0412 writes anew: `ask-only-the-asked`, `ask-right-gone-meanwhile` | 6 of 6 |
| AI-BASE-1, ASK-PERSON-1, BULK-1 on PostgreSQL: `agent-limits-amount`, `ai-limits-button`, `agent-run-worker`, `agent-run-store`, `person-ask`, `ai-five-together`, `bulk-agent`, `bulk-jobs`, `bulk-rest` | 9 files, 140 tests, 0 red at the end |
| Buttons, lists, workflows, rights on PostgreSQL: 22 more files, with `source-rights-everywhere`, `application-grants`, `standing-authority` | 21 green, one red, below |
| Unit, agent and integration files that touch what changed: 56 | 943 tests, 0 red at the end |
| The whole `test/architecture`: 56 files | red at the end only the five tests that need a real Docker or a user who is not root, as in AI-JOIN-1 |
| Types (both projects), eslint, prettier, `check:schema`, `check:boundaries`, `regen-shared --check`, `check-expected-red`, the compiled release | clean |

**What a customer without rules is offered** was pinned again; compared line by line with 4145047e5d only these moved: the act `send` on each page, the one ask more of a limit, and the kind "Message" of the list. The picture of a replayed company names none of it and does not change.

**Every red seen, and its cause**
- **Older than this lane, cured by the join since: `workflow-proposals-clicks`, "the owner takes the workflow off again by clicking".** It is red at the same line on 4145047e5d: since ASK-PERSON-1 the source of questions is there without a workflow, so its part stays on a record's page, empty, after the workflow is gone.
- Older, cured here: `standing-authority` asked no robot whether it works in a company (`person_works_in`, 0410). It does now, and a robot tells nobody.
- Mine, cured: `agent-run-worker` called the function that adds a limit with eleven answers; a refusal without a sentence, the list of who reads a name, the count of acts on a type, "On: Record without a name" on the card (seen in the picture), and a yes to "Read" that did not fit its own look.
- Four long workflow files ran out of a time limit of my own beside other runs, and ran again without it. One run of the types was killed for lack of memory and ran again.
- For a machine with a real Docker, or a user who is not root: `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"; `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline"; `test-lock-observability` "the matrix refuses to run when it cannot record its lease".

## Limits, and what is not proven
- **The same said in other words is not stopped**, as for questions: copies of amounts are caught, not meaning.
- **A step that fails stops the plan**, as everywhere: if the second of four has left since the plan was made, the third and fourth are not told; the AI hears it and plans them again.
- **A message is about a record that is there**, not one that an earlier step of the same plan makes.
- **The button needs a page with a company**: on the page of a thing that all companies share it is not shown.
- **Two chats that ask questions at the very same moment** may pass a number by one; messages and all other deeds are counted under a lock.
- More than 500 unread messages of one person are named as "not read", not shown; the questions stay.
- No real AI: whether one writes to colleagues too often, or words it well, is not known. Not run: the full CI, other browsers, a real phone, a screen reader, the real sign-in.

## Test it yourself (local demo, ten minutes)
1. In Customize add the list "Asked of you", and on a list of your own the button "Send a message".
2. In the panel: "Tell Ben that the pump is ready." It goes at once, and the chat shows it.
3. As Ben open "Asked of you", "Not read"; open the message and press "Read".
4. On the page of your company, "Hold the AI back": "Asking or telling a colleague something", above 1. Ask the AI to tell two people: now it asks.
